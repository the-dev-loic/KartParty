// v0.1 : petite scène de test — un cube cartoon par joueur, piloté par sa manette.
// Sera remplacée par le circuit + écran partagé en v0.2/v0.3.
import * as THREE from 'three';
import { CONFIG } from '../core/config.js';

export function createScene(canvas) {
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0xbfe9ff);
  scene.fog = new THREE.Fog(0xbfe9ff, 60, 140);
  const camera = new THREE.PerspectiveCamera(50, 1, 0.1, 300);
  camera.position.set(0, 42, 46);
  camera.lookAt(0, 0, 0);

  scene.add(new THREE.HemisphereLight(0xffffff, 0x9ad08a, 1.4));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(20, 40, 10);
  scene.add(sun);

  const tones = new Uint8Array([90, 180, 255]);
  const grad = new THREE.DataTexture(tones, 3, 1, THREE.RedFormat);
  grad.minFilter = grad.magFilter = THREE.NearestFilter; grad.needsUpdate = true;
  const toon = color => new THREE.MeshToonMaterial({ color, gradientMap: grad });

  const A = CONFIG.testCube.arena;
  const ground = new THREE.Mesh(new THREE.CircleGeometry(A + 6, 48), toon(0x8fd694));
  ground.rotation.x = -Math.PI / 2;
  scene.add(ground);
  const ring = new THREE.Mesh(new THREE.TorusGeometry(A, 0.8, 8, 64), toon(0xffffff));
  ring.rotation.x = Math.PI / 2; ring.position.y = 0.4;
  scene.add(ring);

  const karts = new Map(); // playerId -> { mesh, x, z, angle }

  function ensure(player) {
    let k = karts.get(player.id);
    if (!k) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.BoxGeometry(2.4, 1.2, 3.4), toon(player.color));
      body.position.y = 0.9;
      const nose = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 8), toon(0xffffff));
      nose.position.set(0, 1.1, -1.9);
      g.add(body, nose);
      const angle = player.slot * (Math.PI / 4);
      k = { mesh: g, x: Math.sin(angle) * 8, z: Math.cos(angle) * 8, angle: 0 };
      scene.add(g);
      karts.set(player.id, k);
    }
    k.mesh.children[0].material.color.set(player.color);
    return k;
  }

  function remove(id) { const k = karts.get(id); if (k) { scene.remove(k.mesh); karts.delete(id); } }

  function update(players, dt) {
    const C = CONFIG.testCube;
    for (const p of players) {
      const k = ensure(p);
      const inp = p.input;
      const v = inp.g ? C.speed : inp.b ? -C.reverse : 0;
      if (v) k.angle -= inp.s * C.turn * dt * Math.sign(v);
      k.x += -Math.sin(k.angle) * v * dt;
      k.z += -Math.cos(k.angle) * v * dt;
      const r = Math.hypot(k.x, k.z);
      if (r > A - 2) { k.x *= (A - 2) / r; k.z *= (A - 2) / r; }
      k.mesh.position.set(k.x, p.connected ? 0 : -0.6, k.z);
      k.mesh.rotation.y = k.angle;
      k.mesh.scale.setScalar(p.connected ? 1 : 0.8);
    }
  }

  function resize() {
    const w = canvas.clientWidth, h = canvas.clientHeight;
    renderer.setSize(w, h, false);
    camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  addEventListener('resize', resize); resize();

  return { update, remove, render: () => renderer.render(scene, camera), renderer };
}
