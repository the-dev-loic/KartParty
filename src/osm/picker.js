// Écran « Ma ville » (sur l'hôte) : carte, recherche d'adresse, points touchés → boucle sur les vraies rues → circuit.
import { CONFIG } from '../core/config.js';
import { makeProjection, haversine } from './geo.js';
import { fetchArea, searchPlace } from './overpass.js';
import { buildGraph, routeLoop } from './graph.js';
import { buildCityTrack, loopLength } from './toTrack.js';

let leafletReady = null;
function loadLeaflet() {
  if (window.L) return Promise.resolve();
  if (leafletReady) return leafletReady;
  leafletReady = new Promise((resolve, reject) => {
    const css = document.createElement('link'); css.rel = 'stylesheet'; css.href = 'vendor/leaflet/leaflet.css'; document.head.appendChild(css);
    const js = document.createElement('script'); js.src = 'vendor/leaflet/leaflet.js'; js.onload = resolve; js.onerror = reject; document.head.appendChild(js);
  });
  return leafletReady;
}

export function createCityPicker({ el, onCreate, toast }) {
  const $ = sel => el.querySelector(sel);
  let map = null, markers = [], line = null, points = []; // points = [lat, lon]
  let area = null; // { bbox, osm, proj, graph, center }
  let route = null, busy = false, reqId = 0;

  async function open(defaultCenter) {
    el.classList.remove('hidden');
    await loadLeaflet();
    if (!map) {
      const L = window.L;
      map = L.map($('#cityMap'), { zoomControl: true }).setView(defaultCenter || [46.52, 6.63], 15);
      L.tileLayer(CONFIG.osm.tileUrl, { maxZoom: 19, attribution: '© contributeurs <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>' }).addTo(map);
      map.on('click', e => addPoint(e.latlng.lat, e.latlng.lng));
    }
    setTimeout(() => map.invalidateSize(), 50);
    render();
  }
  function close() { el.classList.add('hidden'); }

  function addPoint(lat, lon) {
    if (busy) return;
    if (points.length >= CONFIG.osm.maxPoints) { toast?.(`${CONFIG.osm.maxPoints} points maximum`); return; }
    points.push([lat, lon]);
    const L = window.L;
    if (L && map) markers.push(L.marker([lat, lon], { title: 'Point ' + points.length }).addTo(map).bindTooltip(String(points.length), { permanent: true, direction: 'top' }));
    update();
  }
  function undo() { points.pop(); markers.pop()?.remove(); update(); }
  function clear() { points = []; markers.forEach(m => m.remove()); markers = []; route = null; drawRoute(); update(); }

  function bboxFor(pts) {
    const m = CONFIG.osm.areaMargin;
    const lats = pts.map(p => p[0]), lons = pts.map(p => p[1]);
    const c = [(Math.min(...lats) + Math.max(...lats)) / 2, (Math.min(...lons) + Math.max(...lons)) / 2];
    const dLat = m / 111320, dLon = m / (111320 * Math.cos(c[0] * Math.PI / 180));
    return { bbox: [Math.min(...lats) - dLat, Math.min(...lons) - dLon, Math.max(...lats) + dLat, Math.max(...lons) + dLon], center: c };
  }
  const inside = (b, p) => p[0] >= b[0] && p[0] <= b[2] && p[1] >= b[1] && p[1] <= b[3];

  // Recalcule la boucle à chaque point ajouté (avec une seule requête Overpass tant que la zone suffit).
  async function update() {
    render();
    if (points.length < 2) { route = null; drawRoute(); return; }
    const id = ++reqId;
    const { bbox, center } = bboxFor(points);
    const sizeKm = Math.max(haversine([bbox[0], bbox[1]], [bbox[2], bbox[1]]), haversine([bbox[0], bbox[1]], [bbox[0], bbox[3]])) / 1000;
    if (sizeKm > CONFIG.osm.maxAreaKm) { status(`Zone trop grande (${sizeKm.toFixed(1)} km) : rapproche les points.`, 'err'); return; }
    try {
      if (!area || !points.every(p => inside(area.bbox, p))) {
        status('Chargement des rues… 🗺️');
        busy = true; render();
        const osm = await fetchArea(bbox);
        busy = false;
        if (id !== reqId) return;
        const proj = makeProjection(center[0], center[1]);
        area = { bbox, osm, proj, graph: buildGraph(osm, proj), center };
      }
      const wp = points.map(p => area.proj.toXZ(p[0], p[1]));
      route = routeLoop(area.graph, wp);
      if (!route) { status('Pas de chemin par les rues entre ces points.', 'err'); drawRoute(); render(); return; }
      drawRoute();
      const L = loopLength(route.map(n => [n.x, n.z]));
      const ok = L >= CONFIG.osm.minLength && L <= CONFIG.osm.maxLength;
      status(`Boucle : ${(L / 1000).toFixed(2)} km ${ok ? '✅' : L < CONFIG.osm.minLength ? '— un peu courte, ajoute un point plus loin' : '— trop longue, rapproche les points'}`, ok ? 'ok' : 'err');
      route.length_m = L;
    } catch (e) {
      busy = false; status(e.message || 'Erreur OpenStreetMap', 'err');
    }
    render();
  }

  function drawRoute() {
    const L = window.L; if (!L || !map) return;
    line?.remove(); line = null;
    if (route) line = L.polyline(route.map(n => [n.lat, n.lon]), { color: '#ff5d73', weight: 7, opacity: 0.85 }).addTo(map);
  }

  function status(t, cls = '') { const s = $('#cityStatus'); s.textContent = t; s.className = 'status ' + cls; }
  function render() {
    $('#cityCount').textContent = `${points.length} / ${CONFIG.osm.maxPoints} points`;
    const L = route?.length_m || 0;
    $('#cityCreate').disabled = busy || !route || points.length < CONFIG.osm.minPoints || L < CONFIG.osm.minLength || L > CONFIG.osm.maxLength;
    $('#cityUndo').disabled = !points.length || busy;
  }

  function create() {
    if (!route || !area) return;
    const name = $('#cityName').value.trim() || 'Ma ville';
    const def = buildCityTrack({ name, center: area.center, waypoints: points, route, osm: area.osm, proj: area.proj });
    onCreate?.(def);
    close();
  }

  // Recherche d'adresse
  async function search() {
    const q = $('#citySearch').value.trim(); if (!q) return;
    status('Recherche…');
    try {
      const res = await searchPlace(q);
      $('#cityResults').innerHTML = res.map((r, i) => `<li data-i="${i}">${r.name.replace(/[<>&]/g, '')}</li>`).join('') || '<li>Aucun résultat</li>';
      $('#cityResults').onclick = e => { const r = res[e.target.dataset.i]; if (r) { map.setView([r.lat, r.lon], 16); $('#cityResults').innerHTML = ''; status('Touche la carte dans des rues pour placer tes points.'); if (!$('#cityName').value) $('#cityName').value = r.name.split(',')[0]; } };
      status(res.length ? 'Choisis un lieu dans la liste.' : 'Aucun lieu trouvé.');
    } catch (e) { status(e.message, 'err'); }
  }
  function locate() {
    if (!navigator.geolocation) { status('Position indisponible sur cet appareil.', 'err'); return; }
    status('Recherche de ta position…');
    navigator.geolocation.getCurrentPosition(p => { map.setView([p.coords.latitude, p.coords.longitude], 16); status('Touche la carte dans des rues pour placer tes points.'); },
      () => status('Position refusée ou introuvable.', 'err'), { timeout: 10000 });
  }

  $('#citySearchBtn').addEventListener('click', search);
  $('#citySearch').addEventListener('keydown', e => { if (e.key === 'Enter') { e.stopPropagation(); search(); } });
  $('#cityLocate').addEventListener('click', locate);
  $('#cityUndo').addEventListener('click', undo);
  $('#cityClear').addEventListener('click', clear);
  $('#cityCreate').addEventListener('click', create);
  $('#cityClose').addEventListener('click', close);

  return { open, close, addPoint, undo, clear, create, get route() { return route; }, get points() { return points; }, get busy() { return busy; }, update };
}
