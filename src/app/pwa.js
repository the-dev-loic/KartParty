// Appli installable (PWA) commune à l'écran et à la manette : service worker,
// bouton « Installer », partage du lien, rechargement sans perdre sa place.
let deferred = null;
const listeners = new Set();

export function initPwa() {
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('sw.js').catch(() => {});
  }
  addEventListener('beforeinstallprompt', e => { e.preventDefault(); deferred = e; listeners.forEach(f => f()); });
  addEventListener('appinstalled', () => { deferred = null; listeners.forEach(f => f()); });
}

export const isStandalone = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
export const isIOS = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
export const canPromptInstall = () => !!deferred;
export function onInstallChange(f) { listeners.add(f); }

// Renvoie un texte d'aide si l'installation se fait à la main (iPhone).
export async function install() {
  if (deferred) { deferred.prompt(); await deferred.userChoice.catch(() => {}); deferred = null; listeners.forEach(f => f()); return null; }
  if (isStandalone()) return 'L’appli est déjà installée 👍';
  if (isIOS()) return 'Sur iPhone : touche le bouton Partager de Safari ⬆️ puis « Sur l’écran d’accueil ».';
  return 'Menu du navigateur ⋮ puis « Installer l’application » ou « Ajouter à l’écran d’accueil ».';
}

// Partage natif, sinon copie dans le presse-papiers. Renvoie un message à afficher (ou null).
export async function share({ title, text, url }) {
  try {
    if (navigator.share) { await navigator.share({ title, text, url }); return null; }
  } catch (e) { if (e && e.name === 'AbortError') return null; }
  try { await navigator.clipboard.writeText(url); return 'Lien copié 📋'; } catch { return url; }
}

// Recharger en gardant sa place : on note qu'il faut rejoindre automatiquement au retour.
export function reloadKeepingSeat(flagKey) {
  try { sessionStorage.setItem(flagKey, '1'); } catch {}
  location.reload();
}
export function takeReloadFlag(flagKey) {
  try { const v = sessionStorage.getItem(flagKey) === '1'; sessionStorage.removeItem(flagKey); return v; } catch { return false; }
}
