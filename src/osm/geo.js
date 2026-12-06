// Conversion latitude/longitude ↔ mètres autour d'un centre (projection locale, assez précise sur quelques km).
const R = 6378137;
export function makeProjection(lat0, lon0) {
  const k = Math.cos(lat0 * Math.PI / 180);
  return {
    // x vers l'est, z vers le sud (le jeu avance vers -Z, donc le nord est -Z)
    toXZ: (lat, lon) => [(lon - lon0) * Math.PI / 180 * R * k, -(lat - lat0) * Math.PI / 180 * R],
    toLatLon: (x, z) => [lat0 - z / R * 180 / Math.PI, lon0 + x / (R * k) * 180 / Math.PI],
  };
}
export function haversine(a, b) {
  const t = Math.PI / 180, dLat = (b[0] - a[0]) * t, dLon = (b[1] - a[1]) * t;
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * t) * Math.cos(b[0] * t) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}
