// Garde la manette en PAYSAGE. iOS ne sait pas verrouiller l'orientation :
// si l'écran est en portrait, on tourne #app de 90° (même technique qu'Envol).
let rotated = false;

export function viewportSize() {
  const w = innerWidth, h = innerHeight;
  return rotated ? { w: h, h: w } : { w, h };
}
export const isRotated = () => rotated;

export function keepLandscape(app) {
  function apply() {
    const w = innerWidth, h = innerHeight;
    rotated = h > w;
    if (rotated) {
      app.style.width = h + 'px'; app.style.height = w + 'px';
      app.style.transform = `translate(${w}px, 0) rotate(90deg)`;
    } else {
      app.style.width = w + 'px'; app.style.height = h + 'px';
      app.style.transform = 'none';
    }
  }
  addEventListener('resize', apply);
  addEventListener('orientationchange', () => setTimeout(apply, 120));
  apply();
}
