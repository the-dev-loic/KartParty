// Écran « Ma ville » (sur l'hôte).
//  1) On touche la carte là où on veut courir → le jeu propose 3 circuits sur les vraies rues.
//  2) Ou « ✏️ Dessiner » : on suit les rues avec le doigt, le tracé est aimanté aux rues.
// Chaque circuit est vérifié (jamais trop près de lui-même) avant d'être proposé.
import { CONFIG } from '../core/config.js';
import { makeProjection } from './geo.js';
import { fetchRoads, fetchDecor, searchPlace } from './overpass.js';
import { buildGraph } from './graph.js';
import { buildCityTrack } from './toTrack.js';
import { proposeLoops, snapDrawing, checkLoop } from './generate.js';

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

const COLORS = ['#ff5d73', '#4cc9f0', '#7bd389'];

export function createCityPicker({ el, onCreate, toast }) {
  const $ = sel => el.querySelector(sel);
  let map = null, layers = [], pin = null, drawLine = null;
  let area = null;         // { center, bbox, proj, graph }
  let proposals = [];      // [{ route, length, hairpins }]
  let chosen = -1, busy = false, drawing = false, sizeKey = 'moyen', seed = 1, lastPoint = null;

  async function open(defaultCenter) {
    el.classList.remove('hidden');
    try { await loadLeaflet(); } catch { status('Impossible de charger la carte (connexion ?).', 'err'); return; }
    if (!map) {
      const L = window.L;
      map = L.map($('#cityMap'), { zoomControl: true }).setView(defaultCenter || [46.52, 6.63], 15);
      L.tileLayer(CONFIG.osm.tileUrl, { maxZoom: 19, attribution: '© contributeurs <a href="https://www.openstreetmap.org/copyright" target="_blank">OpenStreetMap</a>' }).addTo(map);
      map.on('click', e => { if (!drawing) pickPoint(e.latlng.lat, e.latlng.lng); });
      setupDrawing();
    }
    setTimeout(() => map.invalidateSize(), 50);
    render();
  }
  function close() { setDrawing(false); el.classList.add('hidden'); }

  // ---------- Rues de la zone (une requête légère, gardée tant qu'on reste dans la zone) ----------
  async function ensureArea(lat, lon) {
    if (area) {
      const [x, z] = area.proj.toXZ(lat, lon);
      if (Math.hypot(x, z) < CONFIG.osm.roadRadius * 0.55) return area;
    }
    const R = CONFIG.osm.roadRadius, dLat = R / 111320, dLon = R / (111320 * Math.cos(lat * Math.PI / 180));
    const bbox = [lat - dLat, lon - dLon, lat + dLat, lon + dLon];
    status('Chargement des rues… 🗺️'); busy = true; render();
    try {
      const osm = await fetchRoads(bbox);
      const proj = makeProjection(lat, lon);
      const graph = buildGraph(osm, proj);
      if (graph.nodes.size < 20) throw new Error('Pas assez de rues ici. Essaie plus près d’une ville ou d’un village.');
      area = { center: [lat, lon], bbox, proj, graph };
      return area;
    } finally { busy = false; render(); }
  }

  // ---------- 1) Un point → des propositions ----------
  async function pickPoint(lat, lon) {
    if (busy) return;
    lastPoint = [lat, lon];
    const L = window.L;
    pin?.remove(); if (L && map) pin = L.marker([lat, lon], { title: 'Départ' }).addTo(map);
    clearLayers(); proposals = []; chosen = -1; render();
    try {
      await ensureArea(lat, lon);
      generate();
    } catch (e) { status(e.message || 'Erreur OpenStreetMap', 'err'); }
  }
  function generate() {
    if (!area || !lastPoint) return;
    status('Je cherche des circuits… 🔎'); busy = true; render();
    setTimeout(() => { // laisse l'écran se rafraîchir
      const [x, z] = area.proj.toXZ(lastPoint[0], lastPoint[1]);
      proposals = proposeLoops(area.graph, x, z, CONFIG.osm.lengths[sizeKey], 3, seed++);
      busy = false;
      if (!proposals.length) { status('Aucun circuit jouable ici 😕 Essaie un autre endroit, une autre longueur, ou ✏️ dessine-le.', 'err'); render(); return; }
      status(`${proposals.length} circuit${proposals.length > 1 ? 's' : ''} trouvé${proposals.length > 1 ? 's' : ''} : choisis-en un.`, 'ok');
      choose(0); drawProposals(); render();
    }, 30);
  }

  // ---------- 2) Dessin au doigt ----------
  function setupDrawing() {
    const box = $('#cityMap');
    let pts = [];
    const ll = e => { const t = e.touches ? e.touches[0] : e; const r = box.getBoundingClientRect(); return map.containerPointToLatLng([t.clientX - r.left, t.clientY - r.top]); };
    const down = e => { if (!drawing || busy) return; e.preventDefault(); pts = [ll(e)]; drawLine?.remove(); drawLine = window.L.polyline(pts, { color: '#6a4c93', weight: 5, dashArray: '6 8' }).addTo(map); };
    const move = e => { if (!drawing || !pts.length) return; e.preventDefault(); pts.push(ll(e)); drawLine.setLatLngs(pts); };
    const up = async () => { if (!drawing || pts.length < 2) { pts = []; return; } const done = pts.map(p => [p.lat, p.lng]); pts = []; await finishDrawing(done); };
    box.addEventListener('pointerdown', down); box.addEventListener('pointermove', move); addEventListener('pointerup', up);
  }
  function setDrawing(on) {
    drawing = on;
    if (map) { on ? map.dragging.disable() : map.dragging.enable(); }
    $('#cityDraw').classList.toggle('sel', on);
    $('#cityMap').classList.toggle('drawing', on);
    if (on) status('✏️ Suis les rues avec le doigt et reviens près du départ.');
  }
  async function finishDrawing(latlons) {
    const mid = latlons[Math.floor(latlons.length / 2)];
    try {
      await ensureArea(latlons[0][0], latlons[0][1]);
      const xz = latlons.map(p => area.proj.toXZ(p[0], p[1]));
      const route = snapDrawing(area.graph, xz);
      const q = checkLoop(route);
      clearLayers();
      if (!route) { status('Je n’arrive pas à suivre ce tracé par les rues. Dessine plus près des rues.', 'err'); proposals = []; render(); return; }
      proposals = [{ route, length: q.length || 0, hairpins: q.hairpins || 0, check: q }];
      choose(0); drawProposals(q);
      status(q.ok ? `Tracé OK : ${(q.length / 1000).toFixed(2)} km ✅` : `Tracé pas jouable : ${q.reason}. Corrige le dessin.`, q.ok ? 'ok' : 'err');
      setDrawing(false); render();
    } catch (e) { status(e.message || 'Erreur', 'err'); }
    void mid;
  }

  // ---------- Affichage ----------
  function clearLayers() { layers.forEach(l => l.remove()); layers = []; drawLine?.remove(); drawLine = null; }
  function drawProposals(check) {
    const L = window.L; if (!L || !map) return;
    clearLayers();
    proposals.forEach((p, i) => {
      const line = L.polyline(p.route.map(n => [n.lat, n.lon]), { color: COLORS[i % 3], weight: i === chosen ? 8 : 5, opacity: i === chosen ? 0.95 : 0.45 }).addTo(map);
      line.on('click', () => { choose(i); drawProposals(check); render(); });
      layers.push(line);
    });
    // endroits où le tracé passe trop près de lui-même
    if (check?.closeSpots) for (const [a] of check.closeSpots.slice(0, 20)) {
      const [la, lo] = area.proj.toLatLon(check.points[a][0], check.points[a][1]);
      layers.push(L.circleMarker([la, lo], { radius: 10, color: '#ff0000', fillOpacity: 0.3 }).addTo(map));
    }
    const sel = proposals[chosen];
    map.invalidateSize();
    if (sel) map.fitBounds(L.polyline(sel.route.map(n => [n.lat, n.lon])).getBounds(), { padding: [40, 40], maxZoom: 17 });
  }
  function choose(i) { chosen = i; }

  function status(t, cls = '') { const s = $('#cityStatus'); s.textContent = t; s.className = 'status ' + cls; }
  function render() {
    $('#cityProps').innerHTML = proposals.map((p, i) => `<button data-i="${i}" class="${i === chosen ? 'sel' : ''}" style="--c:${COLORS[i % 3]}"><b>${['Rouge', 'Bleu', 'Vert'][i % 3]}</b> ${(p.length / 1000).toFixed(2)} km${p.check && !p.check.ok ? ' ⚠️' : ''}</button>`).join('');
    document.querySelectorAll('#citySizes button').forEach(b => b.classList.toggle('sel', b.dataset.size === sizeKey));
    const sel = proposals[chosen];
    $('#cityCreate').disabled = busy || !sel || (sel.check && !sel.check.ok);
    $('#cityMore').disabled = busy || !lastPoint || !area;
  }

  async function create() {
    const sel = proposals[chosen]; if (!sel || !area) return;
    const name = $('#cityName').value.trim() || 'Ma ville';
    status('Construction du quartier… 🏗️'); busy = true; render();
    // décor : bâtiments et arbres autour du circuit choisi (2e requête, plus lourde, seulement maintenant)
    let decor = null;
    try {
      const lats = sel.route.map(n => n.lat), lons = sel.route.map(n => n.lon), m = CONFIG.osm.decorMargin;
      const dLat = m / 111320, dLon = m / (111320 * Math.cos(area.center[0] * Math.PI / 180));
      decor = await fetchDecor([Math.min(...lats) - dLat, Math.min(...lons) - dLon, Math.max(...lats) + dLat, Math.max(...lons) + dLon]);
    } catch { toast?.('Bâtiments indisponibles : circuit créé sans eux.'); }
    const def = buildCityTrack({ name, center: area.center, waypoints: lastPoint ? [lastPoint] : [], route: sel.route, osm: decor, proj: area.proj });
    busy = false; render();
    onCreate?.(def);
    close();
  }

  // ---------- Recherche, position ----------
  async function search() {
    const q = $('#citySearch').value.trim(); if (!q) return;
    status('Recherche…');
    try {
      const res = await searchPlace(q);
      $('#cityResults').innerHTML = res.map((r, i) => `<li data-i="${i}">${r.name.replace(/[<>&]/g, '')}</li>`).join('') || '<li>Aucun résultat</li>';
      $('#cityResults').onclick = e => { const r = res[e.target.dataset.i]; if (r) { map.setView([r.lat, r.lon], 16); $('#cityResults').innerHTML = ''; if (!$('#cityName').value) $('#cityName').value = r.name.split(',')[0]; status('Touche la carte là où tu veux courir.'); } };
      status(res.length ? 'Choisis un lieu dans la liste.' : 'Aucun lieu trouvé.');
    } catch (e) { status(e.message, 'err'); }
  }
  function locate() {
    if (!navigator.geolocation) { status('Position indisponible sur cet appareil.', 'err'); return; }
    status('Recherche de ta position…');
    navigator.geolocation.getCurrentPosition(p => { map.setView([p.coords.latitude, p.coords.longitude], 16); pickPoint(p.coords.latitude, p.coords.longitude); },
      () => status('Position refusée ou introuvable.', 'err'), { timeout: 10000 });
  }

  $('#citySearchBtn').addEventListener('click', search);
  $('#citySearch').addEventListener('keydown', e => { if (e.key === 'Enter') { e.stopPropagation(); search(); } });
  $('#cityLocate').addEventListener('click', locate);
  $('#cityProps').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) { choose(+b.dataset.i); drawProposals(proposals[chosen]?.check); render(); } });
  $('#citySizes').addEventListener('click', e => { const b = e.target.closest('[data-size]'); if (!b) return; sizeKey = b.dataset.size; render(); if (lastPoint && area) generate(); });
  $('#cityMore').addEventListener('click', generate);
  $('#cityDraw').addEventListener('click', () => setDrawing(!drawing));
  $('#cityCreate').addEventListener('click', create);
  $('#cityClose').addEventListener('click', close);

  return {
    open, close, pickPoint, generate, create, finishDrawing, setDrawing,
    get proposals() { return proposals; }, get chosen() { return chosen; }, get busy() { return busy; },
  };
}
