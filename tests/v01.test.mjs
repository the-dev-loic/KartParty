import { createRequire } from 'module'; const puppeteer = createRequire(import.meta.url)('puppeteer-core');
import { readFileSync } from 'fs';
const mock = readFileSync(new URL('./mock-peer.js', import.meta.url), 'utf8');
const base = 'http://localhost:8765/';
const browser = await puppeteer.launch({ executablePath: '/usr/bin/google-chrome', args: ['--no-sandbox','--use-gl=swiftshader','--enable-unsafe-swiftshader'] });
const errors = [];
const open = async (url, w=900, h=420, ns='') => { const p = await browser.newPage(); if(ns) await p.evaluateOnNewDocument(ns=>{ const g=Storage.prototype.getItem, st=Storage.prototype.setItem; Storage.prototype.getItem=function(k){return g.call(this,ns+k)}; Storage.prototype.setItem=function(k,v){return st.call(this,ns+k,v)}; }, ns); await p.setViewport({width:w,height:h});
  p.on('pageerror', e => errors.push(url+': '+e.message)); await p.evaluateOnNewDocument(mock); await p.goto(base+url); return p; };
const host = await open('index.html', 1280, 720);
await host.waitForFunction(() => document.getElementById('status').classList.contains('ok'));
const code = await host.evaluate(() => window.__kp.code);
console.log('code', code);
const pads = [];
for (let i=0;i<4;i++){ const p = await open('pad.html?room='+code, 390, 844, 'pad'+i+':');
  await p.evaluate(n=>{document.getElementById('name').value=n; document.getElementById('go').click();}, 'J'+(i+1)); await p.waitForSelector('#pad:not(.hidden)'); pads.push(p); }
let n = await host.evaluate(() => window.__kp.room.players.filter(p=>p.connected).length);
console.log('connectés', n); if (n!==4) throw 'attendu 4';
// commandes : gaz + droite sur J1
await pads[0].evaluate(() => document.getElementById('tryBtn').click()); // dans le salon on roule seulement en « Essayer »
await pads[0].evaluate(() => { const b=document.querySelector('[data-k=g]'); b.dispatchEvent(new PointerEvent('pointerdown',{pointerId:1,bubbles:true})); });
await new Promise(r=>setTimeout(r,500));
const inp = await host.evaluate(() => window.__kp.room.players[0].input);
console.log('input J1', inp); if (!inp.g) throw 'gaz non reçu';
// latence affichée
await new Promise(r=>setTimeout(r,1500));
console.log('rtt pad', await pads[0].$eval('#rtt', e=>e.textContent));
// reconnexion : on ferme J2 puis rouvre (même navigateur = même jeton)
const slot2 = await host.evaluate(() => window.__kp.room.players[1].slot);
await pads[1].close(); await host.bringToFront();
await host.waitForFunction(() => !window.__kp.room.players[1].connected, {timeout: 20000});
console.log('J2 déconnecté, place gardée:', await host.evaluate(()=>window.__kp.room.players.length));
const p2 = await open('pad.html?room='+code, 390, 844, 'pad1:');
await p2.evaluate(() => document.getElementById('go').click()); // prénom déjà mémorisé : un seul tap
await p2.waitForSelector('#pad:not(.hidden)', {timeout: 8000});
const r = await host.evaluate(() => ({ n: window.__kp.room.players.length, c: window.__kp.room.players.filter(p=>p.connected).length, slot: window.__kp.room.players[1].slot, name: window.__kp.room.players[1].name }));
console.log('après reconnexion', r); if (r.n!==4||r.c!==4||r.slot!==slot2) throw 'reconnexion ratée';
// paysage forcé sur téléphone en portrait
console.log('rotation pad', await p2.$eval('#app', e=>e.style.transform));
await host.screenshot({path:'tests/host.png'}); await p2.screenshot({path:'tests/pad.png'});
console.log('erreurs', errors);
await browser.close(); if (errors.length) process.exit(1); console.log('OK v0.1');
