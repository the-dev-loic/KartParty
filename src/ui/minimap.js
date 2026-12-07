// Mini-carte (v2.5) : tracé du circuit vu du dessus, lacs, bandes d'accélération, un point par kart.
// Le fond est dessiné une seule fois par circuit ; à chaque image on ne redessine que les points.
const DPR = () => Math.min(2, window.devicePixelRatio || 1);

export function createMinimap(canvas) {
  const ctx = canvas.getContext('2d');
  let bg = null, sp = null, def = null, fit = null, size = 0;

  function layout(track, d) {
    sp = track; def = d;
    const css = canvas.clientWidth || 180; size = Math.round(css * DPR());
    canvas.width = canvas.height = size;
    let x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    for (const [x, z] of sp.pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); z0 = Math.min(z0, z); z1 = Math.max(z1, z); }
    const pad = size * 0.1, sc = (size - pad * 2) / Math.max(x1 - x0, z1 - z0);
    const ox = pad + ((size - pad * 2) - (x1 - x0) * sc) / 2, oz = pad + ((size - pad * 2) - (z1 - z0) * sc) / 2;
    fit = { map: (x, z) => [ox + (x - x0) * sc, oz + (z - z0) * sc], sc };
    // fond : disque sombre + lacs + route + ligne de départ
    bg = document.createElement('canvas'); bg.width = bg.height = size;
    const b = bg.getContext('2d');
    b.fillStyle = 'rgba(15, 20, 28, 0.55)'; b.beginPath(); b.roundRect(0, 0, size, size, size * 0.12); b.fill();
    for (const L of def.terrain?.lakes || []) {
      const [cx, cz] = fit.map(L.x, L.z);
      b.fillStyle = L.lava ? 'rgba(255, 90, 31, 0.75)' : L.ice ? 'rgba(207, 233, 243, 0.7)' : 'rgba(64, 140, 190, 0.75)';
      b.beginPath(); b.arc(cx, cz, L.r * 1.1 * sc, 0, Math.PI * 2); b.fill();
    }
    const path = () => { b.beginPath(); sp.pts.forEach(([x, z], i) => { const [px, pz] = fit.map(x, z); i ? b.lineTo(px, pz) : b.moveTo(px, pz); }); b.closePath(); };
    b.lineJoin = 'round'; b.lineCap = 'round';
    path(); b.strokeStyle = 'rgba(255,255,255,0.9)'; b.lineWidth = Math.max(5, sp.width * sc + 4 * DPR()); b.stroke();
    path(); b.strokeStyle = '#3d4250'; b.lineWidth = Math.max(3, sp.width * sc); b.stroke();
    for (const p of def.pads || []) { const q = sp.pts[p.i % sp.N], [px, pz] = fit.map(q[0], q[1]); b.fillStyle = '#ffd23f'; b.beginPath(); b.arc(px, pz, 2.2 * DPR(), 0, Math.PI * 2); b.fill(); }
    // ligne de départ (damier simplifié)
    const p0 = sp.pts[0], t0 = sp.tan[0], w = sp.width / 2 + 2;
    const [ax, az] = fit.map(p0[0] - t0[1] * w, p0[1] + t0[0] * w), [bx, bz] = fit.map(p0[0] + t0[1] * w, p0[1] - t0[0] * w);
    b.strokeStyle = '#ffffff'; b.lineWidth = 3 * DPR(); b.beginPath(); b.moveTo(ax, az); b.lineTo(bx, bz); b.stroke();
  }

  // racers : Map de { kart, player, position } ; me : ids mis en avant (les karts suivis par les vues)
  function draw(racers, me = []) {
    if (!bg) return;
    ctx.clearRect(0, 0, size, size); ctx.drawImage(bg, 0, 0);
    const list = [...racers.values()].sort((a, b) => (me.includes(a.player.id) ? 1 : 0) - (me.includes(b.player.id) ? 1 : 0) || b.position - a.position); // les miens par-dessus, le 1er au-dessus des autres
    for (const r of list) {
      const k = r.kart, [x, z] = fit.map(k.x, k.z), mine = me.includes(r.player.id), rad = (mine ? 6 : 4.2) * DPR();
      if (mine) { // flèche dans le sens de la course
        const fx = -Math.sin(k.heading), fz = -Math.cos(k.heading);
        ctx.fillStyle = '#ffffff'; ctx.beginPath(); ctx.moveTo(x + fx * rad * 2.1, z + fz * rad * 2.1); ctx.lineTo(x - fz * rad, z + fx * rad); ctx.lineTo(x + fz * rad, z - fx * rad); ctx.closePath(); ctx.fill();
      }
      ctx.fillStyle = r.player.color || '#fff'; ctx.strokeStyle = mine ? '#ffffff' : 'rgba(0,0,0,0.6)'; ctx.lineWidth = (mine ? 2.5 : 1.5) * DPR();
      ctx.beginPath(); ctx.arc(x, z, rad, 0, Math.PI * 2); ctx.fill(); ctx.stroke();
      if (r.position === 1 && !mine) { ctx.fillStyle = '#ffd23f'; ctx.font = `${10 * DPR()}px sans-serif`; ctx.textAlign = 'center'; ctx.fillText('👑', x, z - rad - 2 * DPR()); }
    }
  }
  return { layout, draw, get ready() { return !!bg; } };
}
