// Lantern Drift Grand Prix — an original top-down kart racer.
// A night-market festival circuit: 8 karts on a starting grid, item lanterns to
// pick up (chili turbo, paper-umbrella shield, coconut-oil slick), gold coins,
// drifting, 3 laps, live positions and a finish you can cross first.
// Keyboard: arrows / WASD drive, SPACE uses the item, SHIFT drifts.
// Mouse: click to start; hold the button and the kart steers toward the pointer.
'use strict';
const cv = document.getElementById('cv'), ctx = cv.getContext('2d');
const W = 1280, H = 720;
const params = new URLSearchParams(location.search);
const SHOT = params.get('shot') || '';
let seed = parseInt(params.get('seed') || '7', 10);
function rnd(){ seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; }

// ---------- track: closed Catmull-Rom spline through control points ----------
const CTRL = [
  [0,-980],[620,-940],[1080,-620],[1120,-60],[760,240],[900,700],[520,1020],
  [-60,900],[-420,1080],[-940,820],[-820,300],[-1180,-80],[-980,-640],[-520,-860]
];
function splinePoint(t){
  const n = CTRL.length, i = Math.floor(t * n) % n, f = t * n - Math.floor(t * n);
  const p0 = CTRL[(i - 1 + n) % n], p1 = CTRL[i], p2 = CTRL[(i + 1) % n], p3 = CTRL[(i + 2) % n];
  const cr = (a,b,c,d) => 0.5*((2*b) + (-a+c)*f + (2*a-5*b+4*c-d)*f*f + (-a+3*b-3*c+d)*f*f*f);
  return [cr(p0[0],p1[0],p2[0],p3[0]), cr(p0[1],p1[1],p2[1],p3[1])];
}
const SAMPLES = 900, PTS = [], TANG = [];
for (let i = 0; i < SAMPLES; i++){
  const p = splinePoint(i / SAMPLES), q = splinePoint((i + 1) / SAMPLES);
  PTS.push(p); TANG.push(Math.atan2(q[1]-p[1], q[0]-p[0]));
}
const ROAD = 168; // half-width
function nearestIdx(x, y, hint){
  let best = hint, bd = 1e18;
  for (let d = -60; d <= 60; d++){
    const i = (hint + d + SAMPLES) % SAMPLES;
    const dx = PTS[i][0]-x, dy = PTS[i][1]-y, dd = dx*dx + dy*dy;
    if (dd < bd){ bd = dd; best = i; }
  }
  return [best, Math.sqrt(bd)];
}

// ---------- racers ----------
const RACERS = [
  ['You',    '#ffcf3f', '#e2543e'], ['Sinta', '#ff6b9d', '#8e2a5c'],
  ['Bimo',   '#4fc3f7', '#1565c0'], ['Rara',  '#ba68c8', '#5e35b1'],
  ['Dimas',  '#81c784', '#2e7d32'], ['Putri', '#ffb74d', '#e65100'],
  ['Galih',  '#e0e0e0', '#455a64'], ['Nadia', '#4db6ac', '#00695c']
];
const ITEMS = ['chili','shield','oil'];
const ITEM_LABEL = { chili:'🌶 CABAI TURBO', shield:'☂ PAYUNG SHIELD', oil:'🛢 MINYAK LICIN' };
let karts = [], boxes = [], coins = [], slicks = [], particles = [];
let state = 'title', countdown = 3.6, raceTime = 0, finishOrder = [], msg = '', msgT = 0;
const keys = {}; let mouse = { x:0, y:0, down:false };

function gridSlot(i){
  // two columns behind the start line (sample 0), staggered
  const back = 30 + Math.floor(i/2) * 82, lane = (i % 2 === 0 ? -44 : 44);
  const idx = (SAMPLES - Math.round(back / 7)) % SAMPLES;
  const a = TANG[idx];
  return { x: PTS[idx][0] + Math.cos(a + Math.PI/2) * lane,
           y: PTS[idx][1] + Math.sin(a + Math.PI/2) * lane, angle: a, idx };
}
function reset(){
  karts = RACERS.map((r, i) => {
    const g = gridSlot(i);
    return { name:r[0], color:r[1], dark:r[2], x:g.x, y:g.y, angle:g.angle, speed:0,
      idx:g.idx, prog:-Math.floor(i/2)*8 - (i%2)*4, lap:1, item:null, boost:0, shield:0,
      spin:0, drift:0, driftCharge:0, coins:0, finished:0, ai:i>0,
      skill:0.86 + rnd()*0.16, lane:(rnd()*2-1)*70, laneT:rnd()*4, wob:rnd()*9 };
  });
  boxes = []; coins = []; slicks = []; particles = []; finishOrder = [];
  for (let i = 0; i < 14; i++){
    const idx = Math.floor((i + 0.5) / 14 * SAMPLES);
    for (const lane of [-72, 0, 72]){
      const a = TANG[idx];
      boxes.push({ x: PTS[idx][0] + Math.cos(a+Math.PI/2)*lane,
                   y: PTS[idx][1] + Math.sin(a+Math.PI/2)*lane, t:0, bob:rnd()*6 });
    }
  }
  for (let i = 0; i < 90; i++){
    const idx = Math.floor(rnd() * SAMPLES), lane = (rnd()*2-1) * 110, a = TANG[idx];
    coins.push({ x: PTS[idx][0] + Math.cos(a+Math.PI/2)*lane,
                 y: PTS[idx][1] + Math.sin(a+Math.PI/2)*lane, got:false, bob:rnd()*6 });
  }
  raceTime = 0; countdown = 3.6;
}
function rankOf(k){
  const sorted = [...karts].sort((a,b) => (b.finished?1e9-b.finished:b.prog) - (a.finished?1e9-a.finished:a.prog));
  return sorted.indexOf(k) + 1;
}
function say(t){ msg = t; msgT = 2.6; }

// ---------- audio: tiny synth, no files ----------
let AC = null;
function beep(f, d, type, vol){
  if (!AC) return;
  const o = AC.createOscillator(), g = AC.createGain();
  o.type = type || 'square'; o.frequency.value = f;
  g.gain.setValueAtTime(vol || 0.05, AC.currentTime);
  g.gain.exponentialRampToValueAtTime(0.0001, AC.currentTime + d);
  o.connect(g).connect(AC.destination); o.start(); o.stop(AC.currentTime + d);
}
function jingle(notes){ notes.forEach((f,i) => setTimeout(() => beep(f, .22, 'triangle', .09), i*130)); }

// ---------- simulation ----------
function useItem(k){
  if (!k.item || k.finished) return;
  if (k.item === 'chili'){ k.boost = Math.max(k.boost, 1.6); if (!k.ai){ beep(880,.3,'sawtooth',.06); say('🌶 CABAI TURBO!'); } }
  if (k.item === 'shield'){ k.shield = 6; if (!k.ai){ beep(660,.25,'sine',.08); say('☂ PAYUNG SHIELD AKTIF'); } }
  if (k.item === 'oil'){
    slicks.push({ x: k.x - Math.cos(k.angle)*46, y: k.y - Math.sin(k.angle)*46, t: 14, owner: k });
    if (!k.ai){ beep(330,.2,'square',.05); say('🛢 MINYAK DITUMPAHKAN!'); }
  }
  k.item = null;
}
function stepKart(k, dt){
  const [ni, dist] = nearestIdx(k.x, k.y, k.idx);
  let dIdx = ni - k.idx;
  if (dIdx > SAMPLES/2) dIdx -= SAMPLES; if (dIdx < -SAMPLES/2) dIdx += SAMPLES;
  k.prog += dIdx; k.idx = ni;
  const newLap = Math.floor(k.prog / SAMPLES) + 1;
  if (newLap > k.lap && !k.finished){
    k.lap = newLap;
    if (!k.ai && k.lap <= 3){ say(k.lap === 3 ? '🏁 LAP TERAKHIR!' : 'LAP ' + k.lap + ' / 3'); jingle([523,659,784]); }
    if (k.lap > 3){ k.finished = raceTime; finishOrder.push(k);
      if (!k.ai){ state = 'finish'; jingle([523,659,784,1046,784,1046]); } }
  }
  const offroad = dist > ROAD - 14;
  let steer = 0, throttle = 0, brake = false, driftKey = false;
  if (!k.ai && state === 'race' && !k.finished){
    if (keys.ArrowLeft || keys.KeyA) steer -= 1;
    if (keys.ArrowRight || keys.KeyD) steer += 1;
    if (keys.ArrowUp || keys.KeyW) throttle = 1;
    if (keys.ArrowDown || keys.KeyS) brake = true;
    if (keys.ShiftLeft || keys.ShiftRight) driftKey = true;
    if (mouse.down){
      const cam = camera(), wx = cam.x + (mouse.x - W/2)/cam.z, wy = cam.y + (mouse.y - H/2)/cam.z;
      let da = Math.atan2(wy-k.y, wx-k.x) - k.angle;
      while (da > Math.PI) da -= 2*Math.PI; while (da < -Math.PI) da += 2*Math.PI;
      steer = Math.max(-1, Math.min(1, da * 2.2)); throttle = 1;
    }
  } else if (k.ai && state === 'race' && !k.finished){
    k.laneT -= dt;
    if (k.laneT <= 0){ k.lane = (rnd()*2-1)*78; k.laneT = 2 + rnd()*4; }
    const look = (k.idx + 34 + Math.floor(k.speed/9)) % SAMPLES, a = TANG[look];
    const tx = PTS[look][0] + Math.cos(a+Math.PI/2)*k.lane;
    const ty = PTS[look][1] + Math.sin(a+Math.PI/2)*k.lane;
    let da = Math.atan2(ty-k.y, tx-k.x) - k.angle;
    while (da > Math.PI) da -= 2*Math.PI; while (da < -Math.PI) da += 2*Math.PI;
    steer = Math.max(-1, Math.min(1, da * 2.4));
    throttle = Math.abs(da) > 1.15 ? 0.25 : 1;
    driftKey = Math.abs(da) > 0.55 && k.speed > 260;
    if (k.item && rnd() < dt * 0.35) useItem(k);
  }
  if (k.spin > 0){ k.spin -= dt; k.angle += dt * 9; k.speed *= Math.pow(0.25, dt); }
  else {
    const maxBase = (k.ai ? 392 * k.skill : 408) * (offroad ? 0.52 : 1);
    const max = maxBase + (k.boost > 0 ? 215 : 0) + Math.min(38, k.coins * 2);
    if (throttle) k.speed += (k.boost > 0 ? 460 : 300) * dt * throttle;
    if (brake) k.speed -= 420 * dt;
    k.speed -= k.speed * (throttle ? 0.32 : 0.85) * dt;
    k.speed = Math.max(brake ? -110 : 0, Math.min(max, k.speed));
    const grip = driftKey && Math.abs(steer) > 0.2 && k.speed > 210;
    if (grip){ k.drift = steer; k.driftCharge += dt; }
    else {
      if (k.drift !== 0 && k.driftCharge > 0.55){ k.boost = Math.max(k.boost, 0.55 + Math.min(0.7, k.driftCharge*0.35)); if (!k.ai) beep(990,.18,'sawtooth',.05); }
      k.drift = 0; k.driftCharge = 0;
    }
    k.angle += steer * dt * (grip ? 2.75 : 2.05) * Math.min(1, Math.abs(k.speed)/190) * (k.speed < 0 ? -1 : 1);
  }
  k.boost = Math.max(0, k.boost - dt); k.shield = Math.max(0, k.shield - dt);
  k.x += Math.cos(k.angle) * k.speed * dt;
  k.y += Math.sin(k.angle) * k.speed * dt;
  // pickups
  for (const b of boxes){
    if (b.t > 0) continue;
    if ((b.x-k.x)**2 + (b.y-k.y)**2 < 42*42 && !k.item){
      k.item = ITEMS[Math.floor(rnd()*3)]; b.t = 7;
      if (!k.ai){ beep(1175,.15,'triangle',.08); say('DAPAT ITEM: ' + ITEM_LABEL[k.item] + ' — SPACE!'); }
    }
  }
  for (const c of coins){
    if (!c.got && (c.x-k.x)**2 + (c.y-k.y)**2 < 34*34){
      c.got = true; k.coins++;
      if (!k.ai) beep(1568,.09,'sine',.05);
    }
  }
  for (const s of slicks){
    if (s.owner !== k && k.spin <= 0 && (s.x-k.x)**2 + (s.y-k.y)**2 < 36*36){
      if (k.shield > 0){ k.shield = 0; if (!k.ai) say('☂ SHIELD MENYELAMATKANMU!'); }
      else { k.spin = 1.15; if (!k.ai){ say('💫 KENA MINYAK LICIN!'); beep(220,.4,'square',.06); } }
      s.t = 0;
    }
  }
  if (k.boost > 0 && rnd() < 0.85)
    particles.push({ x:k.x-Math.cos(k.angle)*30, y:k.y-Math.sin(k.angle)*30,
      vx:-Math.cos(k.angle)*160+(rnd()*2-1)*40, vy:-Math.sin(k.angle)*160+(rnd()*2-1)*40,
      t:.4, c: rnd()<.5 ? '#ff7043' : '#ffca28', r:7+rnd()*7 });
  if (k.drift !== 0)
    particles.push({ x:k.x, y:k.y, vx:(rnd()*2-1)*50, vy:(rnd()*2-1)*50, t:.55, c:'rgba(255,255,255,.75)', r:6+rnd()*6 });
}
function step(dt){
  if (state === 'count'){
    countdown -= dt;
    if (countdown <= 0){ state = 'race'; say('GO! GO! GO!'); jingle([784,1046]); }
  }
  if (state === 'race' || state === 'finish'){
    raceTime += dt;
    for (const k of karts) stepKart(k, dt);
    // gentle kart-vs-kart bumps
    for (let i = 0; i < karts.length; i++) for (let j = i+1; j < karts.length; j++){
      const a = karts[i], b = karts[j], dx = b.x-a.x, dy = b.y-a.y, d2 = dx*dx+dy*dy;
      if (d2 < 44*44 && d2 > 0.01){
        const d = Math.sqrt(d2), push = (44-d)/2, ux = dx/d, uy = dy/d;
        a.x -= ux*push; a.y -= uy*push; b.x += ux*push; b.y += uy*push;
        const sp = (a.speed + b.speed)/2; a.speed = sp*0.97; b.speed = sp*0.97;
      }
    }
  }
  for (const b of boxes) b.t = Math.max(0, b.t - dt);
  slicks = slicks.filter(s => (s.t -= dt) > 0);
  particles = particles.filter(p => { p.t -= dt; p.x += p.vx*dt; p.y += p.vy*dt; return p.t > 0; });
  msgT = Math.max(0, msgT - dt);
}
function camera(){
  const p = karts[0] || { x:0, y:0, speed:0 };
  return { x: p.x + Math.cos(p.angle)*70, y: p.y + Math.sin(p.angle)*70,
           z: 0.92 - Math.min(0.22, Math.abs(p.speed)/2600) };
}

// ---------- drawing ----------
function rr(x,y,w,h,r){ ctx.beginPath(); ctx.roundRect(x,y,w,h,r); }
function drawWorld(cam){
  ctx.save();
  ctx.translate(W/2, H/2); ctx.scale(cam.z, cam.z); ctx.translate(-cam.x, -cam.y);
  // festival ground
  ctx.fillStyle = '#2e7d4f'; ctx.fillRect(cam.x-1100, cam.y-800, 2200, 1600);
  ctx.fillStyle = 'rgba(255,255,255,.045)';
  for (let gx = Math.floor((cam.x-1100)/160)*160; gx < cam.x+1100; gx += 160)
    for (let gy = Math.floor((cam.y-800)/160)*160; gy < cam.y+800; gy += 160)
      if (((gx+gy)/160) % 2 === 0) ctx.fillRect(gx, gy, 160, 160);
  // market stalls + trees scattered off-track (deterministic)
  let s2 = 99; const srnd = () => { s2 = (s2*1103515245+12345)&0x7fffffff; return s2/0x7fffffff; };
  for (let i = 0; i < 130; i++){
    const x = -1500 + srnd()*3000, y = -1400 + srnd()*2800;
    if (Math.abs(x-cam.x) > 1150 || Math.abs(y-cam.y) > 850) continue;
    const [, d] = nearestIdx(x, y, Math.floor(srnd()*SAMPLES));
    if (d < ROAD + 70) continue;
    if (i % 3 === 0){ // stall tent
      ctx.fillStyle = 'rgba(0,0,0,.25)'; ctx.beginPath(); ctx.ellipse(x+6,y+16,44,14,0,0,7); ctx.fill();
      ctx.fillStyle = ['#ef5350','#ab47bc','#26a69a','#ffa726'][i%4];
      ctx.beginPath(); ctx.moveTo(x-46,y+18); ctx.lineTo(x,y-34); ctx.lineTo(x+46,y+18); ctx.closePath(); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,255,.85)';
      ctx.beginPath(); ctx.moveTo(x-16,y+18); ctx.lineTo(x,y-34); ctx.lineTo(x+16,y+18); ctx.closePath(); ctx.fill();
      ctx.fillStyle = '#6d4c41'; ctx.fillRect(x-40,y+18,80,16);
    } else { // tree
      ctx.fillStyle = 'rgba(0,0,0,.22)'; ctx.beginPath(); ctx.ellipse(x+8,y+14,34,12,0,0,7); ctx.fill();
      ctx.fillStyle = '#1b5e20'; ctx.beginPath(); ctx.arc(x,y,34,0,7); ctx.fill();
      ctx.fillStyle = '#2e7d32'; ctx.beginPath(); ctx.arc(x-9,y-9,24,0,7); ctx.fill();
      ctx.fillStyle = '#43a047'; ctx.beginPath(); ctx.arc(x+10,y-4,17,0,7); ctx.fill();
    }
  }
  // road: border, asphalt, edge lines, dashes
  const path = (w, style) => {
    ctx.beginPath();
    for (let i = 0; i <= SAMPLES; i += 3){ const p = PTS[i % SAMPLES]; i === 0 ? ctx.moveTo(p[0],p[1]) : ctx.lineTo(p[0],p[1]); }
    ctx.closePath(); ctx.lineWidth = w; ctx.strokeStyle = style; ctx.lineJoin = 'round'; ctx.stroke();
  };
  path(ROAD*2 + 34, '#c62828'); path(ROAD*2 + 18, '#fafafa'); path(ROAD*2, '#3d4451');
  path(ROAD*2 - 46, 'rgba(255,255,255,.06)');
  ctx.setLineDash([46, 54]); path(7, 'rgba(255,235,160,.75)'); ctx.setLineDash([]);
  // start / finish checker band
  ctx.save(); ctx.translate(PTS[0][0], PTS[0][1]); ctx.rotate(TANG[0]);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 14; c++){
    ctx.fillStyle = (r+c)%2 ? '#111' : '#fff';
    ctx.fillRect(-24 + r*16, -ROAD + c*(ROAD*2/14), 16, ROAD*2/14);
  }
  ctx.restore();
  // lantern strings across the track
  for (let i = 0; i < 22; i++){
    const idx = Math.floor(i/22*SAMPLES), a = TANG[idx], p = PTS[idx];
    if (Math.abs(p[0]-cam.x) > 1100 || Math.abs(p[1]-cam.y) > 800) continue;
    const nx = Math.cos(a+Math.PI/2), ny = Math.sin(a+Math.PI/2);
    ctx.strokeStyle = 'rgba(20,16,40,.55)'; ctx.lineWidth = 3; ctx.beginPath();
    ctx.moveTo(p[0]-nx*(ROAD+40), p[1]-ny*(ROAD+40));
    ctx.quadraticCurveTo(p[0], p[1], p[0]+nx*(ROAD+40), p[1]+ny*(ROAD+40)); ctx.stroke();
    for (let j = -4; j <= 4; j++){
      const t = j/4, sag = 26*(1-t*t);
      const lx = p[0] + nx*t*(ROAD+34), ly = p[1] + ny*t*(ROAD+34) + sag*0.35;
      ctx.fillStyle = ['#ff5252','#ffd740','#69f0ae','#40c4ff','#ff80ab'][(i+j+9)%5];
      ctx.beginPath(); ctx.ellipse(lx, ly, 11, 14, 0, 0, 7); ctx.fill();
      ctx.fillStyle = 'rgba(255,255,220,.9)'; ctx.beginPath(); ctx.ellipse(lx-3, ly-4, 4, 5, 0, 0, 7); ctx.fill();
    }
  }
  // coins, item lanterns, slicks
  const now = performance.now()/1000;
  for (const c of coins){
    if (c.got || Math.abs(c.x-cam.x) > 1050 || Math.abs(c.y-cam.y) > 780) continue;
    const bob = Math.sin(now*3 + c.bob)*3;
    ctx.fillStyle = '#ffd740'; ctx.beginPath(); ctx.arc(c.x, c.y+bob, 13, 0, 7); ctx.fill();
    ctx.strokeStyle = '#ff8f00'; ctx.lineWidth = 4; ctx.stroke();
    ctx.fillStyle = '#ff8f00'; ctx.font = 'bold 15px Trebuchet MS'; ctx.textAlign = 'center';
    ctx.fillText('★', c.x, c.y+bob+5);
  }
  for (const b of boxes){
    if (b.t > 0 || Math.abs(b.x-cam.x) > 1050 || Math.abs(b.y-cam.y) > 780) continue;
    const bob = Math.sin(now*2.6 + b.bob)*5;
    ctx.fillStyle = 'rgba(255,213,79,.35)'; ctx.beginPath(); ctx.arc(b.x, b.y+bob, 30, 0, 7); ctx.fill();
    ctx.fillStyle = '#ff7043'; rr(b.x-19, b.y-19+bob, 38, 38, 9); ctx.fill();
    ctx.strokeStyle = '#fff3e0'; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.font = 'bold 26px Trebuchet MS'; ctx.textAlign = 'center';
    ctx.fillText('?', b.x, b.y+bob+9);
  }
  for (const s of slicks){
    ctx.fillStyle = 'rgba(38,30,20,.78)'; ctx.beginPath(); ctx.ellipse(s.x, s.y, 30, 21, 0.6, 0, 7); ctx.fill();
    ctx.fillStyle = 'rgba(180,220,255,.5)'; ctx.beginPath(); ctx.ellipse(s.x-8, s.y-6, 11, 5, 0.6, 0, 7); ctx.fill();
  }
  for (const p of particles){
    ctx.globalAlpha = Math.min(1, p.t*2.4); ctx.fillStyle = p.c;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
  }
  // karts (sorted so lower ones draw last)
  for (const k of [...karts].sort((a,b) => a.y-b.y)) drawKart(k, now);
  ctx.restore();
}
function drawKart(k, now){
  ctx.save(); ctx.translate(k.x, k.y);
  ctx.fillStyle = 'rgba(0,0,0,.32)'; ctx.beginPath(); ctx.ellipse(4, 12, 34, 17, k.angle, 0, 7); ctx.fill();
  ctx.rotate(k.angle + (k.drift ? k.drift*0.34 : 0));
  // wheels
  ctx.fillStyle = '#17181c';
  for (const [wx,wy] of [[17,-21],[17,21],[-17,-21],[-17,21]]){ rr(wx-10, wy-6, 20, 12, 5); ctx.fill(); }
  ctx.fillStyle = '#90a4ae';
  for (const [wx,wy] of [[17,-21],[17,21],[-17,-21],[-17,21]]){ ctx.beginPath(); ctx.arc(wx,wy,4.5,0,7); ctx.fill(); }
  // body
  ctx.fillStyle = k.color; rr(-30,-19,62,38,13); ctx.fill();
  ctx.fillStyle = k.dark; rr(-30,-19,20,38,10); ctx.fill();          // rear + spoiler base
  ctx.fillRect(-36,-24,9,48);                                          // spoiler wing
  ctx.fillStyle = 'rgba(255,255,255,.92)'; rr(2,-13,26,26,9); ctx.fill(); // nose stripe panel
  ctx.fillStyle = k.dark; ctx.font = 'bold 17px Trebuchet MS'; ctx.textAlign = 'center';
  ctx.fillText(String(RACERS.findIndex(r => r[0] === k.name)+1), 15, 6);
  // driver + helmet
  ctx.fillStyle = k.dark; ctx.beginPath(); ctx.arc(-6,0,13,0,7); ctx.fill();
  ctx.fillStyle = k.color; ctx.beginPath(); ctx.arc(-6,0,11,Math.PI*0.55,Math.PI*1.85); ctx.fill();
  ctx.fillStyle = '#263238'; rr(0,-8,9,16,4); ctx.fill();              // visor
  if (k.boost > 0){
    ctx.fillStyle = '#ff9100'; ctx.beginPath();
    ctx.moveTo(-38,-9); ctx.lineTo(-38-26-Math.sin(now*40)*8,0); ctx.lineTo(-38,9); ctx.closePath(); ctx.fill();
    ctx.fillStyle = '#ffe082'; ctx.beginPath();
    ctx.moveTo(-38,-5); ctx.lineTo(-38-15,0); ctx.lineTo(-38,5); ctx.closePath(); ctx.fill();
  }
  ctx.restore();
  if (k.shield > 0){
    ctx.strokeStyle = 'rgba(120,220,255,.9)'; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.arc(k.x, k.y, 44 + Math.sin(now*6)*3, 0, 7); ctx.stroke();
    ctx.fillStyle = 'rgba(120,220,255,.14)'; ctx.fill();
  }
  // name tag
  ctx.font = 'bold 15px Trebuchet MS'; ctx.textAlign = 'center';
  const label = k.ai ? k.name : '★ YOU';
  ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(10,8,30,.8)';
  ctx.strokeText(label, k.x, k.y-40); ctx.fillStyle = k.ai ? '#fff' : '#ffd740';
  ctx.fillText(label, k.x, k.y-40);
}
function panel(x,y,w,h){
  ctx.fillStyle = 'rgba(16,12,42,.78)'; rr(x,y,w,h,14); ctx.fill();
  ctx.strokeStyle = 'rgba(255,213,79,.65)'; ctx.lineWidth = 2; ctx.stroke();
}
function fmtTime(t){ const m = Math.floor(t/60), s = t - m*60; return m + ':' + s.toFixed(1).padStart(4,'0'); }
function drawHUD(){
  const p = karts[0];
  panel(18,16,300,104);
  ctx.textAlign = 'left'; ctx.fillStyle = '#ffd740'; ctx.font = 'bold 21px Trebuchet MS';
  ctx.fillText('🏮 LANTERN DRIFT GP', 34, 46);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 30px Trebuchet MS';
  ctx.fillText('LAP ' + Math.min(3,p.lap) + ' / 3', 34, 84);
  ctx.font = '17px Trebuchet MS'; ctx.fillStyle = '#cfd8ff';
  ctx.fillText('⏱ ' + fmtTime(raceTime) + '   ★ ' + p.coins, 178, 84);
  // position
  panel(W-178,16,160,104);
  ctx.textAlign = 'center'; ctx.fillStyle = '#fff'; ctx.font = 'bold 58px Trebuchet MS';
  ctx.fillText(rankOf(p) + ['', 'st','nd','rd'][rankOf(p)] || rankOf(p)+'th', W-98, 80);
  ctx.font = 'bold 16px Trebuchet MS'; ctx.fillStyle = '#ffd740';
  ctx.fillText('POSITION / 8', W-98, 106);
  // standings
  panel(18,134,196,8*27+34);
  ctx.textAlign = 'left'; ctx.fillStyle = '#ffd740'; ctx.font = 'bold 16px Trebuchet MS';
  ctx.fillText('STANDINGS', 34, 160);
  const sorted = [...karts].sort((a,b) => (b.finished?1e9-b.finished:b.prog) - (a.finished?1e9-a.finished:a.prog));
  sorted.forEach((k,i) => {
    const y = 186 + i*27;
    ctx.fillStyle = k.color; rr(32,y-14,16,16,4); ctx.fill();
    ctx.fillStyle = k.ai ? '#fff' : '#ffd740'; ctx.font = (k.ai?'':'bold ') + '16px Trebuchet MS';
    ctx.fillText((i+1) + '. ' + k.name + (k.finished ? ' 🏁' : ''), 56, y);
  });
  // item slot + speed
  panel(W-238,H-118,220,100);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#ffd740'; ctx.font = 'bold 15px Trebuchet MS';
  ctx.fillText('ITEM — SPACE TO USE', W-128, H-92);
  ctx.fillStyle = '#fff'; ctx.font = 'bold 21px Trebuchet MS';
  ctx.fillText(p.item ? ITEM_LABEL[p.item] : '— pick a ? lantern —', W-128, H-62);
  ctx.fillStyle = '#cfd8ff'; ctx.font = 'bold 19px Trebuchet MS';
  ctx.fillText(Math.round(Math.abs(p.speed)*0.36) + ' km/h' + (p.driftCharge > .55 ? '  🔥 DRIFT!' : ''), W-128, H-32);
  // minimap
  panel(W-238,134,220,196);
  ctx.save(); ctx.translate(W-128, 232); ctx.scale(0.072, 0.072);
  ctx.beginPath();
  for (let i = 0; i <= SAMPLES; i += 6){ const q = PTS[i%SAMPLES]; i===0 ? ctx.moveTo(q[0],q[1]) : ctx.lineTo(q[0],q[1]); }
  ctx.closePath(); ctx.lineWidth = 130; ctx.strokeStyle = '#546e7a'; ctx.stroke();
  ctx.lineWidth = 60; ctx.strokeStyle = '#eceff1'; ctx.stroke();
  for (const k of karts){
    ctx.fillStyle = k.color; ctx.beginPath(); ctx.arc(k.x, k.y, k.ai ? 62 : 92, 0, 7); ctx.fill();
    ctx.lineWidth = 26; ctx.strokeStyle = '#14102e'; ctx.stroke();
  }
  ctx.restore();
  ctx.textAlign = 'center'; ctx.fillStyle = '#ffd740'; ctx.font = 'bold 14px Trebuchet MS';
  ctx.fillText('CIRCUIT MAP', W-128, 154);
  if (msgT > 0){
    ctx.textAlign = 'center'; ctx.font = 'bold 40px Trebuchet MS';
    ctx.lineWidth = 8; ctx.strokeStyle = 'rgba(10,8,30,.85)';
    ctx.strokeText(msg, W/2, 96); ctx.fillStyle = '#ffd740'; ctx.fillText(msg, W/2, 96);
  }
}
function drawTitle(){
  drawWorld({ x: PTS[0][0], y: PTS[0][1], z: 0.62 });
  ctx.fillStyle = 'rgba(12,8,36,.55)'; ctx.fillRect(0,0,W,H);
  ctx.textAlign = 'center';
  ctx.font = 'bold 84px Trebuchet MS'; ctx.lineWidth = 12; ctx.strokeStyle = '#4a148c';
  ctx.strokeText('LANTERN DRIFT', W/2, 218); ctx.fillStyle = '#ffd740'; ctx.fillText('LANTERN DRIFT', W/2, 218);
  ctx.font = 'bold 54px Trebuchet MS'; ctx.strokeText('GRAND PRIX 🏮', W/2, 288);
  ctx.fillStyle = '#ff8a65'; ctx.fillText('GRAND PRIX 🏮', W/2, 288);
  panel(W/2-360, 330, 720, 196);
  ctx.fillStyle = '#fff'; ctx.font = '22px Trebuchet MS';
  ctx.fillText('8 karts on the grid · 3 laps · items, coins & drifting', W/2, 376);
  ctx.font = '19px Trebuchet MS'; ctx.fillStyle = '#cfd8ff';
  ctx.fillText('Drive: ↑ ↓ ← → or WASD      Item: SPACE      Drift: SHIFT + steer', W/2, 416);
  ctx.fillText('Mouse: hold the button and your kart steers toward the pointer', W/2, 448);
  ctx.fillText('🌶 chili turbo   ☂ umbrella shield   🛢 coconut-oil slick   ★ coins = speed', W/2, 480);
  const pulse = 1 + Math.sin(performance.now()/280)*0.04;
  ctx.save(); ctx.translate(W/2, 592); ctx.scale(pulse, pulse);
  ctx.fillStyle = '#e2543e'; rr(-190,-34,380,68,34); ctx.fill();
  ctx.strokeStyle = '#ffd740'; ctx.lineWidth = 4; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 30px Trebuchet MS';
  ctx.fillText('▶  START RACE', 0, 10); ctx.restore();
}
function drawFinish(){
  drawWorld(camera()); drawHUD();
  ctx.fillStyle = 'rgba(12,8,36,.62)'; ctx.fillRect(0,0,W,H);
  const p = karts[0], pos = finishOrder.indexOf(p) + 1;
  ctx.textAlign = 'center';
  ctx.font = 'bold 76px Trebuchet MS'; ctx.lineWidth = 11; ctx.strokeStyle = '#4a148c';
  const head = pos === 1 ? '🏆 YOU WIN!' : '🏁 FINISHED ' + pos + (['','st','nd','rd'][pos] || 'th');
  ctx.strokeText(head, W/2, 150); ctx.fillStyle = '#ffd740'; ctx.fillText(head, W/2, 150);
  ctx.font = '24px Trebuchet MS'; ctx.fillStyle = '#fff';
  ctx.fillText('Your time ' + fmtTime(p.finished) + ' · ★ ' + p.coins + ' coins', W/2, 196);
  panel(W/2-270, 228, 540, 8*36+58);
  ctx.fillStyle = '#ffd740'; ctx.font = 'bold 20px Trebuchet MS';
  ctx.fillText('FINAL STANDINGS', W/2, 264);
  const sorted = [...karts].sort((a,b) => (a.finished||1e9) - (b.finished||1e9) || b.prog - a.prog);
  sorted.forEach((k,i) => {
    const y = 302 + i*36;
    ctx.fillStyle = k.color; rr(W/2-220, y-19, 22, 22, 5); ctx.fill();
    ctx.textAlign = 'left'; ctx.fillStyle = k.ai ? '#fff' : '#ffd740';
    ctx.font = (k.ai?'':'bold ') + '21px Trebuchet MS';
    ctx.fillText((i+1) + '.  ' + k.name, W/2-186, y);
    ctx.textAlign = 'right'; ctx.fillStyle = '#cfd8ff';
    ctx.fillText(k.finished ? fmtTime(k.finished) : 'lap ' + Math.min(3,k.lap), W/2+220, y);
    ctx.textAlign = 'center';
  });
  ctx.fillStyle = '#e2543e'; rr(W/2-170, H-104, 340, 60, 30); ctx.fill();
  ctx.strokeStyle = '#ffd740'; ctx.lineWidth = 4; ctx.stroke();
  ctx.fillStyle = '#fff'; ctx.font = 'bold 26px Trebuchet MS';
  ctx.fillText('↻  RACE AGAIN (R)', W/2, H-65);
  // confetti
  let s3 = 7; const sr = () => { s3=(s3*1103515245+12345)&0x7fffffff; return s3/0x7fffffff; };
  for (let i = 0; i < 90; i++){
    ctx.fillStyle = ['#ff5252','#ffd740','#69f0ae','#40c4ff','#ff80ab'][i%5];
    ctx.save(); ctx.translate(sr()*W, sr()*H*0.7); ctx.rotate(sr()*3);
    ctx.fillRect(-6,-3,12,6); ctx.restore();
  }
}
function draw(){
  ctx.fillStyle = '#14102e'; ctx.fillRect(0,0,W,H);
  if (state === 'title'){ drawTitle(); return; }
  if (state === 'finish'){ drawFinish(); return; }
  drawWorld(camera()); drawHUD();
  if (state === 'count'){
    const n = Math.ceil(countdown - 0.6);
    ctx.textAlign = 'center';
    ctx.font = 'bold 150px Trebuchet MS'; ctx.lineWidth = 16; ctx.strokeStyle = 'rgba(10,8,30,.9)';
    const t = n >= 1 ? String(n) : 'GO!';
    ctx.strokeText(t, W/2, H/2+40); ctx.fillStyle = n >= 1 ? '#ffd740' : '#69f0ae';
    ctx.fillText(t, W/2, H/2+40);
    ctx.font = 'bold 26px Trebuchet MS'; ctx.fillStyle = '#fff';
    ctx.fillText('8 karts on the grid — 3 laps — good luck!', W/2, H/2+96);
  }
}

// ---------- input / loop ----------
function startRace(){
  if (!AC){ try { AC = new (window.AudioContext || window.webkitAudioContext)(); } catch(e){} }
  reset(); state = 'count'; beep(523,.2,'triangle',.08);
}
addEventListener('keydown', e => {
  keys[e.code] = true;
  if (['ArrowUp','ArrowDown','ArrowLeft','ArrowRight','Space'].includes(e.code)) e.preventDefault();
  if (e.code === 'Space'){ if (state === 'title') startRace(); else if (state === 'race') useItem(karts[0]); }
  if (e.code === 'Enter' && state === 'title') startRace();
  if (e.code === 'KeyR' && state === 'finish') startRace();
});
addEventListener('keyup', e => keys[e.code] = false);
cv.addEventListener('pointermove', e => {
  const r = cv.getBoundingClientRect();
  mouse.x = (e.clientX-r.left) * W/r.width; mouse.y = (e.clientY-r.top) * H/r.height;
});
cv.addEventListener('pointerdown', e => {
  mouse.down = true;
  const r = cv.getBoundingClientRect();
  mouse.x = (e.clientX-r.left) * W/r.width; mouse.y = (e.clientY-r.top) * H/r.height;
  if (state === 'title' || state === 'finish') startRace();
});
addEventListener('pointerup', () => mouse.down = false);

reset();
// screenshot staging: deterministic pre-simulation so shots show real gameplay
if (SHOT){
  if (SHOT === 'title'){ state = 'title'; }
  else if (SHOT === 'grid'){ state = 'count'; countdown = 2.4; }
  else {
    state = 'race';
    const secs = SHOT === 'race' ? 26 : SHOT === 'item' ? 40 : 120;
    // scripted player: AI-drive the hero kart for staging, then hand back
    karts[0].ai = true; karts[0].skill = SHOT === 'finish' ? 1.14 : 1.02; karts[0].lane = 0;
    for (let t = 0; t < secs; t += 1/30){ step(1/30); if (karts[0].finished) { state = 'finish'; break; } }
    karts[0].ai = false;
    if (SHOT === 'item'){ karts[0].item = 'chili'; useItem(karts[0]); karts[0].item = 'shield';
      for (let t = 0; t < 0.5; t += 1/30) step(1/30); }
    if (SHOT === 'finish' && state !== 'finish'){
      // fast-forward hero across the line for the podium shot
      karts[0].prog = SAMPLES*3 - 4; karts[0].lap = 3;
      for (let t = 0; t < 8 && state !== 'finish'; t += 1/30){ karts[0].ai = true; step(1/30); }
      karts[0].ai = false;
      if (state !== 'finish'){ karts[0].finished = raceTime; finishOrder.unshift(karts[0]); state = 'finish'; }
    }
    if (SHOT === 'race') say('🌶 CABAI TURBO!');
  }
  draw();
} else {
  state = 'title';
  let last = performance.now();
  (function loop(now){
    const dt = Math.min(0.033, (now-last)/1000); last = now;
    step(dt); draw();
    requestAnimationFrame(loop);
  })(last);
}
