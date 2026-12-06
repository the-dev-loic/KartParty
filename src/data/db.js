// Seule porte vers les données de l'hôte (IndexedDB). Si IndexedDB est indisponible
// (navigation privée…), tout continue en mémoire.
const NAME = 'kartparty', VERSION = 3;
const STORES = { profiles: 'id', records: 'id', history: 'id', settings: 'key', ghosts: 'id', osmTracks: 'id' };
let dbp = null;
const mem = Object.fromEntries(Object.keys(STORES).map(k => [k, new Map()]));

function open() {
  if (dbp) return dbp;
  dbp = new Promise(resolve => {
    try {
      const req = indexedDB.open(NAME, VERSION);
      req.onupgradeneeded = () => { for (const [s, key] of Object.entries(STORES)) if (!req.result.objectStoreNames.contains(s)) req.result.createObjectStore(s, { keyPath: key }); };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch { resolve(null); }
  });
  return dbp;
}
async function tx(store, mode, fn) {
  const db = await open();
  if (!db) return fn(null);
  return new Promise(resolve => {
    const t = db.transaction(store, mode), s = t.objectStore(store);
    const r = fn(s);
    if (r && 'onsuccess' in r) { r.onsuccess = () => resolve(r.result); r.onerror = () => resolve(undefined); }
    else t.oncomplete = () => resolve(r);
  });
}
const key = s => STORES[s];

export const db = {
  async get(store, id) { const v = await tx(store, 'readonly', s => s ? s.get(id) : null); return v ?? mem[store].get(id) ?? null; },
  async put(store, obj) { mem[store].set(obj[key(store)], obj); await tx(store, 'readwrite', s => s ? s.put(obj) : null); return obj; },
  async all(store) { const v = await tx(store, 'readonly', s => s ? s.getAll() : null); return v ?? [...mem[store].values()]; },
};

// ---------- Profils (un par téléphone, clé = jeton du téléphone) ----------
export async function saveProfile(p) {
  const old = (await db.get('profiles', p.token)) || { id: p.token, createdAt: new Date().toISOString(), races: 0, wins: 0, podiums: 0 };
  return db.put('profiles', { ...old, name: p.name, color: p.color, character: p.character || old.character || null });
}
export const getProfile = token => db.get('profiles', token);

// ---------- Records par circuit ----------
export async function recordResult(trackId, results) {
  // results : [{ token, name, character, position, time, bestLap, bot }]
  const out = { newRecord: null, newBestLap: null };
  const rec = (await db.get('records', trackId)) || { id: trackId, bestTime: null, bestLap: null };
  for (const r of results) {
    if (r.bot || r.time == null) continue;
    if (!rec.bestTime || r.time < rec.bestTime.time) { rec.bestTime = { time: r.time, name: r.name, character: r.character, date: new Date().toISOString() }; out.newRecord = r; }
    if (r.bestLap && (!rec.bestLap || r.bestLap < rec.bestLap.time)) { rec.bestLap = { time: r.bestLap, name: r.name, character: r.character, date: new Date().toISOString() }; out.newBestLap = r; }
    if (r.token) {
      const p = await db.get('profiles', r.token);
      if (p) { p.races++; if (r.position === 1) p.wins++; if (r.position <= 3) p.podiums++; await db.put('profiles', p); }
    }
  }
  await db.put('records', rec);
  const id = crypto.randomUUID ? crypto.randomUUID() : String(Date.now());
  await db.put('history', { id, date: new Date().toISOString(), trackId, results });
  return out;
}
export const getRecord = trackId => db.get('records', trackId);
export async function getSetting(k, def) { const v = await db.get('settings', k); return v ? v.value : def; }
export const setSetting = (k, value) => db.put('settings', { key: k, value });

// ---------- Fantôme du record (positions 10 fois par seconde) ----------
export const saveGhost = (trackId, g) => db.put('ghosts', { id: trackId, ...g, date: new Date().toISOString() });
export const getGhost = trackId => db.get('ghosts', trackId);

// ---------- Circuits « Ma ville » (OpenStreetMap), rejouables sans réseau ----------
export const saveOsmTrack = def => db.put('osmTracks', def);
export async function listOsmTracks() { return (await db.all('osmTracks')).sort((a, b) => (b.createdAt || '').localeCompare(a.createdAt || '')); }
export async function deleteOsmTrack(id) {
  mem.osmTracks.delete(id);
  const d = await open(); if (!d) return;
  await new Promise(r => { const t = d.transaction('osmTracks', 'readwrite'); t.objectStore('osmTracks').delete(id); t.oncomplete = r; t.onerror = r; });
}
