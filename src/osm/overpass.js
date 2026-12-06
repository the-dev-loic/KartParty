// Récupère routes, bâtiments, parcs et arbres d'une zone via l'API Overpass (OpenStreetMap).
// Une seule requête par zone, mise en cache en mémoire (le circuit final est ensuite gardé en IndexedDB).
import { CONFIG } from '../core/config.js';

const cache = new Map();

export function buildQuery([s, w, n, e]) {
  const bb = `${s.toFixed(5)},${w.toFixed(5)},${n.toFixed(5)},${e.toFixed(5)}`;
  const roads = CONFIG.osm.roadTypes.join('|');
  return `[out:json][timeout:25];(
    way["highway"~"^(${roads})$"]["area"!="yes"](${bb});
    way["building"](${bb});
    node["natural"="tree"](${bb});
  );out body;>;out skel qt;`;
}

export async function fetchArea(bbox) {
  const key = bbox.map(v => v.toFixed(4)).join(',');
  if (cache.has(key)) return cache.get(key);
  const body = 'data=' + encodeURIComponent(buildQuery(bbox));
  let lastErr = null;
  for (const url of CONFIG.osm.overpassUrls) {
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), CONFIG.osm.timeoutMs);
      const res = await fetch(url, { method: 'POST', body, headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: ctl.signal });
      clearTimeout(t);
      if (res.status === 429 || res.status === 504) { lastErr = new Error('Serveur OpenStreetMap saturé, réessaie dans un instant.'); continue; }
      if (!res.ok) { lastErr = new Error('Erreur ' + res.status); continue; }
      const json = await res.json();
      cache.set(key, json);
      return json;
    } catch (e) { lastErr = e.name === 'AbortError' ? new Error('OpenStreetMap ne répond pas (délai dépassé).') : e; }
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
