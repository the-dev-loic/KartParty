// Récupère routes, bâtiments, parcs et arbres d'une zone via l'API Overpass (OpenStreetMap).
// Une seule requête par zone, mise en cache en mémoire (le circuit final est ensuite gardé en IndexedDB).
import { CONFIG } from '../core/config.js';

const cache = new Map();

const bbStr = ([s, w, n, e]) => `${s.toFixed(5)},${w.toFixed(5)},${n.toFixed(5)},${e.toFixed(5)}`;
// 1) les rues seulement (léger) — pour proposer/dessiner les circuits
export function roadsQuery(bbox) {
  return `[out:json][timeout:25];way["highway"~"^(${CONFIG.osm.roadTypes.join('|')})$"]["area"!="yes"](${bbStr(bbox)});out body;>;out skel qt;`;
}
// 2) le décor (bâtiments, arbres) autour du circuit choisi
export function decorQuery(bbox) {
  return `[out:json][timeout:25];(way["building"](${bbStr(bbox)});node["natural"="tree"](${bbStr(bbox)}););out body;>;out skel qt;`;
}
export const fetchRoads = bbox => fetchArea(bbox, roadsQuery(bbox));
export const fetchDecor = bbox => fetchArea(bbox, decorQuery(bbox));

export async function fetchArea(bbox, query) {
  const key = query;
  if (cache.has(key)) return cache.get(key);
  const body = 'data=' + encodeURIComponent(query);
  let lastErr = null;
  for (const url of CONFIG.osm.overpassUrls) {
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), CONFIG.osm.timeoutMs);
      const res = await fetch(url, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctl.signal });
      clearTimeout(t);
      if (res.status === 429 || res.status === 504) { console.warn('[overpass]', url, res.status); lastErr = new Error('Serveur OpenStreetMap saturé, réessaie dans un instant.'); continue; }
      if (!res.ok) { console.warn('[overpass]', url, res.status, (await res.text()).slice(0, 200)); lastErr = new Error('Erreur ' + res.status); continue; }
      const text = await res.text();
      let json;
      try { json = JSON.parse(text); }
      catch { // Overpass répond parfois par une page d'erreur (serveur saturé, requête refusée) : on essaie le suivant
        const msg = (text.match(/<strong[^>]*>([^<]+)<\/strong>\s*([^<]*)/) || [])[0]?.replace(/<[^>]+>/g, '') || text.slice(0, 160);
        lastErr = new Error('OpenStreetMap a refusé la demande : ' + msg.trim()); console.warn('[overpass]', url, text.slice(0, 400)); continue;
      }
      if (json.remark && !json.elements?.length) { lastErr = new Error('OpenStreetMap : ' + json.remark); continue; }
      cache.set(key, json);
      return json;
    } catch (e) { console.warn('[overpass]', url, e.name, e.message); lastErr = e.name === 'AbortError' ? new Error('OpenStreetMap ne répond pas (délai dépassé).') : e; }
  }
  throw lastErr || new Error('OpenStreetMap injoignable');
}

// Recherche d'adresse (Nominatim) — à appeler seulement sur une action de l'utilisateur.
export async function searchPlace(q) {
  const u = new URL(CONFIG.osm.nominatimUrl);
  u.search = new URLSearchParams({ q, format: 'json', limit: '6', 'accept-language': 'fr' });
  const res = await fetch(u, { headers: { Accept: 'application/json' } });
  if (!res.ok) throw new Error('Recherche indisponible');
  return (await res.json()).map(r => ({ name: r.display_name, lat: +r.lat, lon: +r.lon }));
}
