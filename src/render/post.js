// v3.0 — Post-traitement « cinéma » : la scène est rendue en HDR (demi-flottants + MSAA) dans une texture,
// puis : halo lumineux (bloom, chaîne de mip), flou de vitesse radial par vue (turbo), aberration chromatique légère,
// étalonnage (contraste, saturation, teinte chaude), vignette par vue, grain de film, tone mapping + sRGB.
// Aucune dépendance : quelques passes plein écran sur un triangle.
import * as THREE from 'three';

const VERT = 'varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

// Réduction 13 échantillons (Jimenez 2014) : halo stable, sans scintillement ; 1re passe = seuil doux.
const DOWN = `
uniform sampler2D src; uniform vec2 texel; uniform float threshold; uniform bool prefilter; varying vec2 vUv;
vec3 s(vec2 o){ return texture2D(src, vUv + o * texel).rgb; }
void main(){
  vec3 a = s(vec2(-2.,-2.)), b = s(vec2(0.,-2.)), c = s(vec2(2.,-2.)), d = s(vec2(-1.,-1.)), e = s(vec2(1.,-1.)),
       f = s(vec2(-2.,0.)), g = s(vec2(0.)), h = s(vec2(2.,0.)), i = s(vec2(-1.,1.)), j = s(vec2(1.,1.)),
       k = s(vec2(-2.,2.)), l = s(vec2(0.,2.)), m = s(vec2(2.,2.));
  vec3 col = (d+e+i+j) * 0.125 + (a+b+f+g) * 0.03125 + (b+c+g+h) * 0.03125 + (f+g+k+l) * 0.03125 + (g+h+l+m) * 0.03125;
  if (!(col.r + col.g + col.b < 1e4)) col = vec3(0.0); // NaN / infini → noir (sinon le halo fait une tache)
  if (prefilter) { float br = max(col.r, max(col.g, col.b)); float soft = clamp(br - threshold + 0.5, 0.0, 1.0); soft = soft * soft * 0.5;
    col *= max(soft, br - threshold) / max(br, 1e-4); col = min(col, vec3(40.0)); }
  gl_FragColor = vec4(col, 1.0);
}`;
// Remontée en tente 3×3, additionnée au niveau du dessus.
const UP = `
uniform sampler2D src; uniform vec2 texel; uniform float radius; varying vec2 vUv;
vec3 s(vec2 o){ return texture2D(src, vUv + o * texel * radius).rgb; }
void main(){
  vec3 col = s(vec2(0.)) * 4.0 + (s(vec2(-1.,0.)) + s(vec2(1.,0.)) + s(vec2(0.,-1.)) + s(vec2(0.,1.))) * 2.0
           + s(vec2(-1.,-1.)) + s(vec2(1.,-1.)) + s(vec2(-1.,1.)) + s(vec2(1.,1.));
  gl_FragColor = vec4(col / 16.0, 1.0);
}`;
const FINAL = `
uniform sampler2D scene; uniform sampler2D bloom; uniform float bloomStrength; uniform float time; uniform vec2 res;
uniform vec4 rects[4]; uniform float speed[4]; uniform int nRects;
uniform float contrast; uniform float saturation; uniform vec3 tint; uniform float vignette; uniform float grain; uniform float aberration;
varying vec2 vUv;
float hash(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233)) + time * 7.13) * 43758.5453); }
void main(){
  // dans quelle vue est ce pixel ? (vignette et flou de vitesse propres à chaque vue de l'écran partagé)
  vec4 R = vec4(0., 0., 1., 1.); float spd = 0.0;
  for (int k = 0; k < 4; k++) { if (k >= nRects) break; vec4 r = rects[k];
    if (vUv.x >= r.x && vUv.x <= r.x + r.z && vUv.y >= r.y && vUv.y <= r.y + r.w) { R = r; spd = speed[k]; } }
  vec2 lp = (vUv - R.xy) / R.zw;                 // 0..1 dans la vue
  vec2 ctr = R.xy + R.zw * vec2(0.5, 0.55);       // point de fuite (un peu au-dessus du kart)
  vec2 dir = vUv - ctr; float edge = length((lp - vec2(0.5, 0.55)) * vec2(1.0, 0.8));
  vec2 lo = R.xy + 0.5 / res, hi = R.xy + R.zw - 0.5 / res;   // jamais lire la vue voisine
  // aberration chromatique : seulement sur les bords
  float ab = aberration * edge * edge;
  vec3 col = vec3(texture2D(scene, clamp(vUv - dir * ab, lo, hi)).r, texture2D(scene, vUv).g, texture2D(scene, clamp(vUv + dir * ab, lo, hi)).b);
  // flou de vitesse radial (turbo) : plus fort sur les bords, le kart reste net
  if (spd > 0.01) {
    float amt = spd * smoothstep(0.15, 0.75, edge) * 0.06; vec3 acc = col; float wsum = 1.0;
    for (int i = 1; i <= 7; i++) { float t = float(i) / 7.0; acc += texture2D(scene, clamp(vUv - dir * amt * t, lo, hi)).rgb * (1.0 - t * 0.5); wsum += 1.0 - t * 0.5; }
    col = acc / wsum;
  }
  col += texture2D(bloom, vUv).rgb * bloomStrength;
  col *= tint;
  col = toneMapping(col);
  // étalonnage dans l'espace affiché : contraste en S doux + saturation
  float l = dot(col, vec3(0.2126, 0.7152, 0.0722));
  col = mix(vec3(l), col, saturation);
  col = clamp(col, 0.0, 1.0);
  col = mix(col, col * col * (3.0 - 2.0 * col), contrast);
  // vignette par vue
  vec2 vv = (lp - 0.5) * vec2(1.0, 0.9);
  col *= mix(1.0, smoothstep(0.85, 0.2, length(vv)), vignette);
  gl_FragColor = vec4(col, 1.0);
  gl_FragColor = linearToOutputTexel(gl_FragColor);
  gl_FragColor.rgb += (hash(vUv * res) - 0.5) * grain;   // grain de film (après sRGB : régulier à l'écran)
}`;

export function createPost(renderer) {
  const tri = new THREE.BufferGeometry();
  tri.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 3, -1, 0, -1, 3, 0], 3));
  tri.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 2, 0, 0, 2], 2));
  const cam = new THREE.Camera(), quad = new THREE.Mesh(tri), qs = new THREE.Scene(); quad.frustumCulled = false; qs.add(quad);
  const mat = (frag, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: frag, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
  const down = mat(DOWN, { src: { value: null }, texel: { value: new THREE.Vector2() }, threshold: { value: 1.0 }, prefilter: { value: false } });
  const up = mat(UP, { src: { value: null }, texel: { value: new THREE.Vector2() }, radius: { value: 1 } }, { blending: THREE.AdditiveBlending, transparent: true });
  const finalU = {
    scene: { value: null }, bloom: { value: null }, bloomStrength: { value: 0.06 }, time: { value: 0 }, res: { value: new THREE.Vector2(1, 1) },
    rects: { value: [0, 1, 2, 3].map(() => new THREE.Vector4(0, 0, 1, 1)) }, speed: { value: [0, 0, 0, 0] }, nRects: { value: 1 },
    contrast: { value: 0.18 }, saturation: { value: 1.08 }, tint: { value: new THREE.Vector3(1.03, 1.0, 0.96) }, vignette: { value: 0.32 }, grain: { value: 0.025 }, aberration: { value: 0.012 },
  };
  const final = mat(FINAL, finalU, { toneMapped: true });

  const hdr = { type: THREE.HalfFloatType, depthBuffer: false, colorSpace: THREE.LinearSRGBColorSpace };
  let main = null, mips = [], w = 0, h = 0, samples = 4, levels = 5, bloomOn = true;
  function size(W, H) {
    if (W === w && H === h && main?.samples === samples) return;
    w = W; h = H;
    main?.dispose(); mips.forEach(m => m.dispose());
    main = new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, samples, colorSpace: THREE.LinearSRGBColorSpace });
    mips = []; let mw = W, mh = H;
    for (let i = 0; i < levels; i++) { mw = Math.max(1, mw >> 1); mh = Math.max(1, mh >> 1); mips.push(new THREE.WebGLRenderTarget(mw, mh, hdr)); }
    finalU.res.value.set(W, H);
  }
  function pass(material, target) { quad.material = material; renderer.setRenderTarget(target); renderer.render(qs, cam); }

  return {
    get target() { return main; },
    configure({ msaa = 4, bloom = true } = {}) { samples = msaa; bloomOn = bloom; w = 0; },
    // Taille en pixels réels du canvas (avec pixelRatio).
    setSize(W, H) { size(W, H); },
    // Prépare le rendu de la scène dans la texture HDR : rect en pixels réels (origine en bas à gauche).
    begin() { renderer.setRenderTarget(main); main.scissorTest = true; },
    rect(x, y, rw, rh) { main.viewport.set(x, y, rw, rh); main.scissor.set(x, y, rw, rh); renderer.setRenderTarget(main); },
    clear(color) { const prev = renderer.getClearColor(new THREE.Color()), a = renderer.getClearAlpha(); renderer.setClearColor(color); renderer.clear(true, true, false); renderer.setClearColor(prev, a); },
    // views : [{ x, y, w, h (0..1, origine en haut à gauche), speed (0..1) }]
    end(views, grade = {}, t = 0) {
      main.scissorTest = false; main.viewport.set(0, 0, w, h);
      const prevAuto = renderer.autoClear; renderer.autoClear = false;
      if (bloomOn) {
        let src = main.texture;
        mips.forEach((m, i) => { down.uniforms.src.value = src; down.uniforms.texel.value.set(1 / (i ? mips[i - 1].width : w), 1 / (i ? mips[i - 1].height : h)); down.uniforms.prefilter.value = i === 0; pass(down, m); src = m.texture; });
        for (let i = mips.length - 1; i > 0; i--) { up.uniforms.src.value = mips[i].texture; up.uniforms.texel.value.set(1 / mips[i].width, 1 / mips[i].height); pass(up, mips[i - 1]); }
        finalU.bloom.value = mips[0].texture;
      }
      finalU.bloomStrength.value = bloomOn ? (grade.bloom ?? 0.06) : 0;
      finalU.contrast.value = grade.contrast ?? 0.18; finalU.saturation.value = grade.saturation ?? 1.08; finalU.vignette.value = grade.vignette ?? 0.32;
      if (grade.tint) finalU.tint.value.set(...grade.tint); else finalU.tint.value.set(1.03, 1.0, 0.96);
      finalU.scene.value = main.texture; finalU.time.value = t % 100;
      finalU.nRects.value = Math.min(4, views.length || 1);
      (views.length ? views : [{ x: 0, y: 0, w: 1, h: 1, speed: 0 }]).slice(0, 4).forEach((v, i) => { finalU.rects.value[i].set(v.x, 1 - v.y - v.h, v.w, v.h); finalU.speed.value[i] = v.speed || 0; });
      renderer.setScissorTest(false);
      pass(final, null);
      renderer.autoClear = prevAuto;
    },
    dispose() { main?.dispose(); mips.forEach(m => m.dispose()); },
  };
}
