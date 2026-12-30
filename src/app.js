import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

const GROUPS = [
  ['foundation', 'Foundation'], ['framing', 'Framing'], ['decking', 'Decking'],
  ['hot_tub', 'Hot tub'], ['screen', 'Privacy screen'], ['site', 'House and site'],
];
const PRESETS = [
  ['Everything', ['foundation', 'framing', 'decking', 'hot_tub', 'screen', 'site']],
  ['Deck only', ['foundation', 'framing', 'decking', 'hot_tub', 'screen']],
  ['Structure', ['foundation', 'framing', 'hot_tub']],
  ['Framing only', ['framing']],
  ['Foundation only', ['foundation', 'hot_tub']],
  ['Decking only', ['decking', 'hot_tub', 'screen']],
];
const $ = id => document.getElementById(id);
const IN = 25.4, view = $('view');
const P = (x, n, z) => new THREE.Vector3(x * IN, -n * IN, z * IN);   // model inches -> model mm
const fi = mm => { const t = Math.round(Math.abs(mm) / IN * 4) / 4, ft = Math.floor(t / 12), i = +(t - ft * 12).toFixed(2); return (mm < 0 ? '-' : '') + (ft ? `${ft}' ${i}"` : `${i}"`); };
const num = v => Math.round(v).toLocaleString('en-US');
const pct = r => Math.round(r * 100) + '%';
const rcol = r => r == null ? '#5b7089' : r >= 1 ? '#d6453d' : r >= 0.75 ? '#c98a10' : '#2e9e5b';

// ---------- renderer, cameras
const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2)); renderer.localClippingEnabled = true; renderer.autoClear = false;
view.prepend(renderer.domElement);
const scene = new THREE.Scene();
const persp = new THREE.PerspectiveCamera(35, 1, 0.05, 600);
const ortho = new THREE.OrthographicCamera(-1, 1, 1, -1, -300, 600);
let cam = persp;
const controls = new OrbitControls(cam, renderer.domElement);
controls.enableDamping = true; controls.dampingFactor = 0.15; controls.zoomToCursor = true;
scene.add(new THREE.HemisphereLight(0xffffff, 0x9aa3ad, 1.5));
const head = new THREE.DirectionalLight(0xffffff, 1.6); scene.add(head, head.target);
const grid = new THREE.GridHelper(60.96, 200, 0x8c97a3, 0xc6ccd3); grid.material.transparent = true; grid.material.opacity = 0.55; grid.position.y = -0.003; scene.add(grid);
const ground = new THREE.Mesh(new THREE.CircleGeometry(60, 64), new THREE.MeshBasicMaterial({ color: 0xa9c58f, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
ground.rotation.x = -Math.PI / 2; ground.position.y = -0.006; ground.visible = false; scene.add(ground);
const root = new THREE.Group(); root.rotation.x = -Math.PI / 2; root.scale.setScalar(0.001); scene.add(root);
const over = new THREE.Group(); root.add(over);   // overlays in model mm

// ---------- model
const b64 = s => { const b = atob(s), u = new Uint8Array(b.length); for (let i = 0; i < b.length; i++) u[i] = b.charCodeAt(i); return u.buffer; };
const data = JSON.parse($('deck-data').textContent);
const geos = {}, egeos = {};
for (const [k, s] of Object.entries(data.shapes)) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(b64(s.p)), 3));
  g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(b64(s.n)), 3));
  g.setIndex(new THREE.BufferAttribute(new Uint32Array(b64(s.i)), 1));
  g.computeBoundingBox(); geos[k] = g; egeos[k] = new THREE.EdgesGeometry(g, 25);
}
const clip = new THREE.Plane(new THREE.Vector3(0, 0, -1), 0); let clipOn = false;
const edgeMat = new THREE.LineBasicMaterial({ color: 0x14181c, transparent: true, opacity: 0.35 });
const groups = {}, bodies = [], byId = {};
for (const b of data.bodies) {
  const gid = b.path.length > 2 ? b.path[1] : 'site', type = b.path[b.path.length - 1];
  if (!groups[gid]) { groups[gid] = { obj: new THREE.Group(), types: {} }; root.add(groups[gid].obj); }
  const G = groups[gid];
  if (!G.types[type]) { G.types[type] = { obj: new THREE.Group(), list: [], color: b.color }; G.obj.add(G.types[type].obj); }
  const m = new THREE.Mesh(geos[b.shape], new THREE.MeshLambertMaterial({ color: b.color }));
  m.matrixAutoUpdate = false; m.matrix.fromArray(b.m);
  m.userData = { b, gid, type, base: new THREE.Color(b.color) };
  const e = new THREE.LineSegments(egeos[b.shape], edgeMat); e.raycast = () => {}; m.add(e); m.userData.edge = e;
  G.types[type].obj.add(m); G.types[type].list.push(m); bodies.push(m); byId[b.id] = m;
}
root.updateMatrixWorld(true);
const wbox = m => new THREE.Box3().setFromObject(m);
const mbox = m => m.geometry.boundingBox.clone().applyMatrix4(m.matrix);       // model mm
const shown = m => m.visible && m.parent.visible && m.parent.parent.visible;
$('load').remove();

// ---------- display state
const st = { style: 'edges', ghost: false, loads: false, dims: false, measure: false, hover: null, sel: new Set() };
let L = null;                                // latest load results
const ratioOf = {};                          // body id -> ratio (or null for "by others")
function paint() {
  for (const m of bodies) {
    const u = m.userData, mat = m.material;
    let op = st.style === 'xray' ? 0.22 : 1;
    if (st.ghost && u.gid === 'decking') op = Math.min(op, 0.14);
    if (st.loads && u.gid === 'site') op = Math.min(op, 0.35);
    mat.visible = st.style !== 'wire';
    mat.transparent = op < 1; mat.opacity = op; mat.depthWrite = op >= 1;
    mat.side = clipOn ? THREE.DoubleSide : THREE.FrontSide;
    mat.clippingPlanes = clipOn ? [clip] : null;
    const r = st.loads && u.b.id in ratioOf ? ratioOf[u.b.id] : undefined;
    mat.color.copy(r === undefined ? u.base : new THREE.Color(rcol(r)));
    mat.emissive.setHex(st.sel.has(m) ? 0x0d4fa3 : st.hover === m ? 0x23384f : 0);
    if (st.sel.has(m)) mat.color.lerp(new THREE.Color(0x4d9bf5), 0.55);
    u.edge.visible = st.style !== 'shaded';
    mat.needsUpdate = true;
  }
  edgeMat.opacity = st.style === 'wire' ? 0.85 : 0.35; edgeMat.clippingPlanes = clipOn ? [clip] : null; edgeMat.needsUpdate = true;
}

// ---------- camera moves
const tanH = () => Math.tan(THREE.MathUtils.degToRad(persp.fov / 2));
let tween = null;
function go(target, pos, hh) {
  tween = { t0: performance.now(), p0: cam.position.clone(), q0: controls.target.clone(), p1: pos, q1: target, h0: ortho.top / ortho.zoom, h1: hh };
}
function setOrtho(hh) { const a = view.clientWidth / view.clientHeight; ortho.top = hh; ortho.bottom = -hh; ortho.left = -hh * a; ortho.right = hh * a; ortho.zoom = 1; ortho.updateProjectionMatrix(); }
function frame(box, dir) {
  if (box.isEmpty()) return;
  const d = (dir ? dir.clone() : cam.position.clone().sub(controls.target)).normalize(), f = fitDist(box, d, box.parts);
  go(f.c, f.c.clone().addScaledVector(d, f.dist), f.hh);
}
function fitDist(box, d, parts) {
  const c = box.getCenter(new THREE.Vector3()), up = Math.abs(d.y) > 0.999 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
  const rt = new THREE.Vector3().crossVectors(up, d).normalize(), u2 = new THREE.Vector3().crossVectors(d, rt), asp = view.clientWidth / view.clientHeight;
  let mx = 0.2, my = 0.2, mz = 0;
  for (const bx of (parts && parts.length ? parts : [box])) for (let i = 0; i < 8; i++) { const p = new THREE.Vector3(i & 1 ? bx.max.x : bx.min.x, i & 2 ? bx.max.y : bx.min.y, i & 4 ? bx.max.z : bx.min.z).sub(c); mx = Math.max(mx, Math.abs(p.dot(rt))); my = Math.max(my, Math.abs(p.dot(u2))); mz = Math.max(mz, p.dot(d)); }
  const hh = Math.max(my, mx / asp) * 1.07;
  return { c, hh, dist: hh / tanH() + mz };
}
function visBox(sel) {
  const box = new THREE.Box3(); const list = sel && sel.size ? [...sel] : bodies.filter(m => shown(m) && (m.userData.gid !== 'site'));
  box.parts = (list.length ? list : bodies.filter(shown)).map(wbox); box.parts.forEach(b => box.union(b));
  return box;
}
const VIEWS = { Iso: [0.55, 0.5, 0.95], Top: [0, 1, -0.0005], Yard: [0, 0.0001, 1], House: [0, 0.0001, -1], East: [-1, 0.0001, 0], West: [1, 0.0001, 0], Below: [0.5, -0.35, 1] };
const lookFrom = name => frame(visBox(), new THREE.Vector3(...VIEWS[name]));
for (const n of Object.keys(VIEWS)) { const b = document.createElement('button'); b.className = 'tb'; b.textContent = n; b.title = n === 'Yard' ? 'Elevation seen from the yard (north)' : n === 'House' ? 'Elevation seen from the house (south)' : n + ' view'; b.onclick = () => lookFrom(n); $('viewBtns').append(b); }
$('fit').onclick = () => frame(visBox(st.sel));
function setProj(toOrtho) {
  if ((cam === ortho) === toOrtho) return;
  const t = controls.target, dir = cam.position.clone().sub(t);
  if (toOrtho) { setOrtho(dir.length() * tanH()); ortho.position.copy(persp.position); ortho.quaternion.copy(persp.quaternion); cam = ortho; }
  else { const hh = ortho.top / ortho.zoom; persp.position.copy(t).addScaledVector(dir.normalize(), hh / tanH()); cam = persp; }
  controls.object = cam; controls.update(); $('proj').textContent = toOrtho ? 'Orthographic' : 'Perspective'; $('proj').classList.toggle('on', toOrtho);
}
$('proj').onclick = () => setProj(cam !== ortho);

// ---------- view cube
const cubeScene = new THREE.Scene(), cubeCam = new THREE.PerspectiveCamera(30, 1, 0.1, 20), CUBE = 92;
const face = (t) => { const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d'); x.fillStyle = '#f4f6f8'; x.fillRect(0, 0, 128, 128); x.strokeStyle = '#7d8894'; x.lineWidth = 6; x.strokeRect(0, 0, 128, 128); x.fillStyle = '#26303b'; x.font = '600 24px sans-serif'; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(t, 64, 66); const tx = new THREE.CanvasTexture(c); tx.colorSpace = THREE.SRGBColorSpace; if (t === 'TOP') { tx.center.set(0.5, 0.5); tx.rotation = Math.PI; } return new THREE.MeshBasicMaterial({ map: tx }); };
const cubeFaces = [['WEST', 'West'], ['EAST', 'East'], ['TOP', 'Top'], ['BELOW', 'Below'], ['YARD', 'Yard'], ['HOUSE', 'House']];
const cube = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), cubeFaces.map(f => face(f[0]))); cubeScene.add(cube);
const cubeRect = () => { const w = view.clientWidth; return { x: w - CUBE - 10, y: 10, s: CUBE }; };

// ---------- labels and overlay lines
const tags = [];
function tag(html, pos, cls, kind, onclick) {
  const el = document.createElement('div'); el.className = 'tag ' + (cls || ''); el.innerHTML = html; $('labels').append(el);
  if (onclick) el.onclick = onclick;
  const t = { el, pos, kind }; tags.push(t); return t;
}
function clearKind(kind) { for (let i = tags.length - 1; i >= 0; i--) if (tags[i].kind === kind) { tags[i].el.remove(); tags.splice(i, 1); } }
const lineMat = c => new THREE.LineBasicMaterial({ color: c, depthTest: false, transparent: true });
function seg(group, pts, color) { const l = new THREE.LineSegments(new THREE.BufferGeometry().setFromPoints(pts), lineMat(color)); l.renderOrder = 20; group.add(l); return l; }
const v3 = new THREE.Vector3();
function placeTags() {
  const w = view.clientWidth, h = view.clientHeight;
  const placed = [];
  for (const t of tags.slice().sort((a, b) => (b.pri || 9) - (a.pri || 9))) {
    if (t.el.hidden) continue;
    v3.copy(t.pos).applyMatrix4(root.matrixWorld).project(cam);
    let ok = v3.z < 1 && v3.z > -1 && Math.abs(v3.x) < 1.05 && Math.abs(v3.y) < 1.05;
    const x = (v3.x + 1) / 2 * w, y = (1 - v3.y) / 2 * h;
    if (ok && t.kind !== 'meas') {
      if (!t.w) { t.el.style.display = ''; t.w = t.el.offsetWidth; t.h = t.el.offsetHeight; }
      const r = [x - t.w / 2 - 2, y - t.h / 2 - 1, x + t.w / 2 + 2, y + t.h / 2 + 1];
      if (placed.some(p => r[0] < p[2] && r[2] > p[0] && r[1] < p[3] && r[3] > p[1])) ok = false; else placed.push(r);
    }
    t.el.style.display = ok ? '' : 'none';
    if (ok) { t.el.style.left = x.toFixed(1) + 'px'; t.el.style.top = y.toFixed(1) + 'px'; }
  }
}

// ---------- dimensions
const dimG = new THREE.Group(); dimG.visible = false; over.add(dimG);
function dim(a, b, tick, text) {
  const t = tick.clone().multiplyScalar(4 * IN);
  seg(dimG, [a, b, a.clone().add(t), a.clone().sub(t), b.clone().add(t), b.clone().sub(t)], 0x1c2f43);
  tag((text ? text + ' ' : '') + '<b>' + fi(a.distanceTo(b)) + '</b>', a.clone().lerp(b, 0.5), 'dim', 'dim');
}
function buildDims() {
  const Y = new THREE.Vector3(0, 1, 0), X = new THREE.Vector3(1, 0, 0);
  dim(P(-345, 238, 15), P(345, 238, 15), Y, 'Overall');
  dim(P(-291, 6, 30.5), P(345, 6, 30.5), Y, 'Upper deck');
  dim(P(-297, 0, 30.5), P(-297, 156, 30.5), X, 'Upper deck');
  dim(P(-352, 0, 15), P(-352, 224, 15), X, 'To tier edge');
  dim(P(195.75, 120, 30.5), P(34, 120, 30.5), Y, 'Beam T to M1');
  dim(P(34, 120, 30.5), P(-127.5, 120, 30.5), Y, 'M1 to M2');
  dim(P(-127.5, 120, 30.5), P(-289.25, 120, 30.5), Y, 'M2 to E');
  dim(P(347.25, 26, 30.5), P(347.25, 150, 30.5), X, 'Beam W span');
  dim(P(-127.5, 12, 30.5), P(-127.5, 150, 30.5), X, 'Beam span');
  dim(P(-296, 162, 0), P(-296, 162, 30), X, 'Deck height');
  dim(P(-350, 229, 0), P(-350, 229, 15), X, 'Tier height');
  dim(P(215, 59, 49), P(309, 59, 49), Y, 'Tub');
}
function setDims(on) { st.dims = on; dimG.visible = on; $('bDims').classList.toggle('on', on); if (on && !dimG.children.length) buildDims(); for (const t of tags) if (t.kind === 'dim') t.el.hidden = !on; }
$('bDims').onclick = () => setDims(!st.dims);

// ---------- loads
const loadG = new THREE.Group(); loadG.visible = false; over.add(loadG);
const HUES = ['#3b82c4', '#d0782a', '#7a5cc7', '#2a9d8f', '#c44e88', '#6c8f2b', '#b8862b', '#5876b8'];
const cfg = { live: 40, dead: 10, soil: 1500, tubDry: 1300, tubGal: 480, people: 8 };
const footings = {};
for (const m of bodies) if (m.userData.gid === 'foundation') { const bb = mbox(m); footings[m.userData.b.id] = { dia: (bb.max.x - bb.min.x) / IN, top: bb }; }
const supShort = id => { const k = id.split('.')[1], n = k.split('_').pop(); return (k.startsWith('pile') ? 'P' : k.startsWith('footing') ? 'F' : k.startsWith('alley') ? 'WP' : 'TP') + n; };
const supName = id => { const k = id.split('.')[1], n = k.split('_').pop(); return (k.startsWith('pile') ? 'Pile ' : k.startsWith('footing') ? 'Footing ' : k.startsWith('alley') ? 'West pier ' : 'Tier pier ') + n; };
function runLoads() {
  L = calcLoads(cfg, footings);
  for (const k in ratioOf) delete ratioOf[k];
  for (const b of L.beams) ratioOf[b.body] = b.ratio;
  for (const s of L.supports) ratioOf[s.id] = s.pile ? null : s.ratio;
  for (const j of L.joists) for (const m of bodies) if (m.userData.type === j.type) ratioOf[m.userData.b.id] = j.ratio;
  // overlay
  loadG.clear(); clearKind('load');
  L.beams.forEach((b, i) => {
    const col = HUES[i % HUES.length];
    for (const l of b.loads) {
      const c = b.dir === 'n' ? [P(l.lo, l.from, l.z), P(l.hi, l.from, l.z), P(l.hi, l.to, l.z), P(l.lo, l.to, l.z)] : [P(l.from, l.lo, l.z), P(l.to, l.lo, l.z), P(l.to, l.hi, l.z), P(l.from, l.hi, l.z)];
      const g = new THREE.BufferGeometry().setFromPoints([c[0], c[1], c[2], c[0], c[2], c[3]]);
      const q = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color: col, transparent: true, opacity: 0.2, side: THREE.DoubleSide, depthWrite: false })); q.raycast = () => {}; q.renderOrder = 5; loadG.add(q);
      seg(loadG, [c[0], c[1], c[1], c[2], c[2], c[3], c[3], c[0]], col);
    }
    const c = mbox(byId[b.body]).getCenter(new THREE.Vector3()); c.z += 8 * IN;
    const t = tag(`<span class="dot" style="background:${rcol(b.ratio)}"></span><b>${b.id}</b> ${pct(b.ratio)}`, c, '', 'load', () => pick(byId[b.body]));
    t.pri = 1 + b.ratio; t.el.title = `${b.name}: ${num(b.r.plf)} plf, ${pct(b.ratio)} of assumed limit`;
  });
  for (const s of L.supports) {
    const bb = footings[s.id].top, c = bb.getCenter(new THREE.Vector3()); c.z = Math.min(bb.max.z, 4 * IN);
    const t = tag(`<span class="dot" style="background:${rcol(s.pile ? null : s.ratio)}"></span>${supShort(s.id)} <b>${num(s.load)} lb</b>${s.pile ? '' : ' ' + pct(s.ratio)}`, c, '', 'load', () => pick(byId[s.id]));
    t.pri = 2 + (s.ratio || 0.5); t.el.title = `${supName(s.id)}: ${num(s.load)} lb from ${s.from.join(', ')}`;
  }
  tag(`Tub, filled, ${cfg.people} people <b>about ${num(L.tub.lb)} lb</b>`, P(262, 109, 52), '', 'load', () => pick(byId['hot_tub.tub'])).pri = 5;
  for (const t of tags) if (t.kind === 'load') t.el.hidden = !st.loads;
  loadsPanel(); paint(); if (st.sel.size) showProps();
}
function loadsPanel() {
  const el = $('loads'), over1 = [...L.beams.filter(b => b.ratio >= 1).map(b => b.name), ...L.supports.filter(s => s.ratio >= 1).map(s => supName(s.id))];
  const near = [...L.beams.filter(b => b.ratio >= 0.9 && b.ratio < 1).map(b => b.name), ...L.supports.filter(s => s.ratio >= 0.9 && s.ratio < 1).map(s => supName(s.id))];
  const d = r => `<span class="dot" style="background:${rcol(r)}"></span>`;
  el.innerHTML = `
    <h3>Design loads</h3>
    <div class="inp">
      <label for="cLive">Live load, psf</label><input type="number" id="cLive" value="${cfg.live}" min="0" step="5">
      <label for="cDead">Dead load, psf</label><input type="number" id="cDead" value="${cfg.dead}" min="0" step="1">
      <label for="cSoil">Soil bearing assumed, psf</label><input type="number" id="cSoil" value="${cfg.soil}" min="500" step="250">
    </div>
    ${over1.length ? `<div class="flag"><b>Over the assumed limit in this estimate:</b> ${over1.join(', ')}. Resize these or have the loads checked before building.</div>` : `<div class="flag none">No member or footing is over its assumed limit in this estimate.</div>`}
    ${near.length ? `<div class="note">Within 10% of the assumed limit: ${near.join(', ')}.</div>` : ''}
    <h3>Beams</h3>
    <table><tr><th>Beam</th><th>plf</th><th>Bend</th><th>Shear</th><th>Sag, in</th></tr>
    ${L.beams.map(b => `<tr class="rowc" data-id="${b.body}"><td>${d(b.ratio)}${b.name.replace('East return beam', 'Return')}</td><td>${num(b.r.plf)}</td><td>${pct(b.r.rBend)}</td><td>${pct(b.r.rShear)}</td><td>${b.r.defl.toFixed(2)} / ${b.r.dLim.toFixed(2)}</td></tr>`).join('')}</table>
    <h3>Joists (typical)</h3>
    <table><tr><th>Joist</th><th>Span</th><th>Bend</th><th>Sag, in</th></tr>
    ${L.joists.map(j => `<tr><td>${d(j.ratio)}${j.name.split(',')[0]}</td><td>${fi(j.span * IN)}</td><td>${pct(j.rBend)}</td><td>${j.defl.toFixed(2)} / ${j.dLim.toFixed(2)}</td></tr>`).join('')}</table>
    <h3>Supports</h3>
    <table><tr><th>Support</th><th>Load, lb</th><th>Size</th><th>psf</th><th>Of limit</th></tr>
    ${L.supports.slice().sort((a, b) => b.load - a.load).map(s => `<tr class="rowc" data-id="${s.id}"><td>${d(s.pile ? null : s.ratio)}${supName(s.id)}</td><td>${num(s.load)}</td><td>${s.pile ? 'pile' : Math.round(s.dia) + '" dia'}</td><td>${s.pile ? '' : num(s.psf)}</td><td>${s.pile ? 'installer' : pct(s.ratio)}</td></tr>`).join('')}</table>
    <h3>Other loads</h3>
    <div class="kv"><span class="k">Hot tub on its pad</span><span>about ${num(L.tub.lb)} lb, ${num(L.tub.psf)} psf (assumes ${cfg.tubGal} gal and ${cfg.people} people; the pad carries it, the deck frame does not)</span>
    <span class="k">Privacy screen</span><span>about 400 lb of wind per post at 20 psf, from the earlier post bending test</span></div>
    <div class="note box"><b>How this is worked out.</b> Deck load of ${L.psf} psf is shared to each beam by tributary strips (the coloured areas), each beam is treated as one span on two supports, and footing pressure is the load divided by the footing area, with the footing's own weight left out. Sag is under full load against span/360. Limits assumed: treated PSL at service level 2 (bending 1,885 psi, shear 180 psi, E 1.49 million psi); treated southern pine No. 2 in wet use (bending 800 psi, shear 170 psi, E 1.26 million psi). Helical pile capacity comes from the installer's torque record.<br><br>Not included: snow drift, sway and uplift, connections and hangers, post buckling, point loads from furniture or a grill. This is a hand estimate to review with a builder. Have a qualified engineer check the design before it is built or used.</div>`;
  for (const [id, k] of [['cLive', 'live'], ['cDead', 'dead'], ['cSoil', 'soil']]) $(id).onchange = e => { cfg[k] = Math.max(0, +e.target.value || 0); runLoads(); };
  el.querySelectorAll('tr.rowc').forEach(r => { r.onclick = () => { select([byId[r.dataset.id]]); frame(wbox(byId[r.dataset.id]).expandByScalar(1.2)); }; });
  $('legend').innerHTML = `<b>Share of assumed limit</b><br><span class="dot" style="background:#2e9e5b"></span>under 75% <span class="dot" style="background:#c98a10;margin-left:8px"></span>75 to 100% <span class="dot" style="background:#d6453d;margin-left:8px"></span>over <span class="dot" style="background:#5b7089;margin-left:8px"></span>by installer<br>Tinted areas show which beam carries each part of the deck.`;
}
function setLoads(on) {
  st.loads = on; $('bLoads').classList.toggle('on', on); loadG.visible = on; $('legend').classList.toggle('on', on);
  if (on) { setGhost(true); tab('loads'); if (!L) runLoads(); }
  for (const t of tags) if (t.kind === 'load') t.el.hidden = !on;
  paint();
}
$('bLoads').onclick = () => setLoads(!st.loads);
function setGhost(on) { st.ghost = on; $('bGhost').classList.toggle('on', on); paint(); }
$('bGhost').onclick = () => setGhost(!st.ghost);
$('bGrid').onclick = e => { grid.visible = !grid.visible; e.target.classList.toggle('on', grid.visible); };
$('bGround').onclick = e => { ground.visible = !ground.visible; e.target.classList.toggle('on', ground.visible); };
$('style').onchange = e => { st.style = e.target.value; paint(); };

// ---------- section
const secRange = () => { const b = new THREE.Box3(); bodies.filter(m => m.userData.gid !== 'site').forEach(m => b.union(wbox(m))); return b; };
let secBox = null;
function updSection() {
  clipOn = $('bSection').classList.contains('on'); $('pop').classList.toggle('on', clipOn);
  if (clipOn) {
    secBox = secBox || secRange();
    const ax = $('secAxis').value, k = ax === 'n' ? 'z' : ax === 'x' ? 'x' : 'y', t = $('secPos').value / 1000, flip = $('secFlip').checked;
    const v = secBox.min[k] - 0.05 + (secBox.max[k] - secBox.min[k] + 0.1) * t, nrm = new THREE.Vector3(); nrm[k] = flip ? 1 : -1;
    clip.set(nrm, flip ? -v : v);
  }
  paint();
}
$('bSection').onclick = e => { e.target.classList.toggle('on'); updSection(); };
$('secAxis').onchange = $('secPos').oninput = $('secFlip').onchange = updSection;

// ---------- tree
const rows = [];
function row(parent, depth, name, color, count, obj, meshes) {
  const r = document.createElement('div'); r.className = 'tr'; r.style.paddingLeft = (4 + depth * 14) + 'px';
  r.innerHTML = `<span class="car"></span><button class="eye" title="Show or hide">&#128065;</button><span class="sw" style="background:${color}"></span><span class="nm"></span><span class="ct">${count > 1 ? count : ''}</span>`;
  r.querySelector('.nm').textContent = name; r.title = name;
  r.querySelector('.eye').onclick = ev => { ev.stopPropagation(); obj.visible = !obj.visible; syncTree(); };
  r.querySelector('.nm').onclick = ev => { select(meshes, ev.shiftKey || ev.metaKey || ev.ctrlKey); tab('props'); };
  r.ondblclick = () => { const b = new THREE.Box3(); meshes.forEach(m => b.union(wbox(m))); frame(b); };
  parent.append(r); const rec = { r, obj, meshes }; rows.push(rec); return rec;
}
function kids(rec, parent, build) {
  const k = document.createElement('div'); k.className = 'kids'; parent.append(k); let built = false;
  const car = rec.r.querySelector('.car'); car.textContent = '▸';
  car.onclick = () => { if (!built) { build(k); built = true; syncTree(); } k.classList.toggle('open'); car.textContent = k.classList.contains('open') ? '▾' : '▸'; };
  return { k, car };
}
const tb = $('treeBody');
for (const [gid, label] of GROUPS) {
  const G = groups[gid]; if (!G) continue;
  const all = Object.values(G.types).flatMap(t => t.list), first = Object.values(G.types)[0];
  const gr = row(tb, 0, label, { foundation: '#c3c4c6', framing: '#b9a56e', decking: '#a7abaf', hot_tub: '#6fc3e6', screen: '#3a3d42', site: '#e9e6df' }[gid] || first.color, all.length, G.obj, all);
  gr.r.querySelector('.nm').style.fontWeight = 600;
  const gk = kids(gr, tb, k => {
    for (const [tn, T] of Object.entries(G.types).sort((a, b) => a[0].localeCompare(b[0]))) {
      const tr = row(k, 1, tn, T.color, T.list.length, T.list.length > 1 ? T.obj : T.list[0], T.list);
      if (T.list.length > 1) kids(tr, k, kk => T.list.forEach((m, i) => row(kk, 2, tn + ' ' + (i + 1), T.color, 1, m, [m])));
    }
  });
  if (gid !== 'site') gk.car.onclick();
}
function syncTree() {
  for (const x of rows) { x.r.classList.toggle('off', !x.obj.visible); x.r.classList.toggle('sel', x.meshes.length > 0 && x.meshes.every(m => st.sel.has(m))); }
  const on = GROUPS.map(g => g[0]).filter(id => groups[id] && groups[id].obj.visible).sort().join();
  const i = PRESETS.findIndex(p => [...p[1]].sort().join() === on); $('preset').value = i < 0 ? '' : String(i);
}
const ps = $('preset'); ps.innerHTML = '<option value="">Custom</option>' + PRESETS.map((p, i) => `<option value="${i}">${p[0]}</option>`).join('');
function setGroups(ids) { for (const id in groups) groups[id].obj.visible = ids.includes(id); syncTree(); }
ps.onchange = () => { if (ps.value !== '') setGroups(PRESETS[+ps.value][1]); };
function showAll() { for (const id in groups) { groups[id].obj.visible = true; for (const t of Object.values(groups[id].types)) t.obj.visible = true; } bodies.forEach(m => m.visible = true); syncTree(); }
$('showAll').onclick = showAll;

// ---------- selection and properties
function select(meshes, add) {
  if (!add) st.sel.clear();
  for (const m of meshes) (add && st.sel.has(m) && meshes.length === 1) ? st.sel.delete(m) : st.sel.add(m);
  paint(); syncTree(); showProps();
}
const pick = m => { select([m]); tab('props'); };
function tab(n) { $('tProps').classList.toggle('on', n === 'props'); $('tLoads').classList.toggle('on', n === 'loads'); $('props').classList.toggle('on', n === 'props'); $('loads').classList.toggle('on', n === 'loads'); }
$('tProps').onclick = () => tab('props');
$('tLoads').onclick = () => { if (!L) runLoads(); tab('loads'); };
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const glabel = gid => (GROUPS.find(g => g[0] === gid) || [0, gid])[1];
const NOTE = '<div class="note box">Preliminary design, not for construction. Member, footing and pile sizes are estimates, the ground is drawn flat, and fasteners and sway bracing are not shown. Have a qualified engineer check the design before it is built or used.</div>';
function showProps() {
  const el = $('props'), sel = [...st.sel];
  const acts = '<div class="acts"><button data-a="zoom">Zoom to</button><button data-a="hide">Hide</button><button data-a="iso">Isolate</button><button data-a="all">Show all</button></div>';
  if (!sel.length) {
    const w = {}; let tot = 0; for (const m of bodies) if (m.userData.gid !== 'site') { w[m.userData.gid] = (w[m.userData.gid] || 0) + (m.userData.b.lb || 0); tot += m.userData.b.lb || 0; }
    el.innerHTML = `<div class="big">Assembly</div><div class="note">${bodies.length} parts. Click a part or a tree row to inspect it. Shift-click adds to the selection; double-click a tree row zooms to it.</div>
      <h3>Systems</h3><table><tr><th>System</th><th>Parts</th><th>Weight, lb</th></tr>${GROUPS.filter(g => groups[g[0]] && g[0] !== 'site').map(g => `<tr><td>${g[1]}</td><td>${Object.values(groups[g[0]].types).reduce((a, t) => a + t.list.length, 0)}</td><td>${num(w[g[0]] || 0)}</td></tr>`).join('')}<tr><td><b>Total</b></td><td></td><td><b>${num(tot)}</b></td></tr></table>
      <h3>Keys</h3><div class="kv"><span class="k">F</span><span>Fit view</span><span class="k">O</span><span>Perspective / orthographic</span><span class="k">H / I</span><span>Hide / isolate selection</span><span class="k">M</span><span>Measure</span><span class="k">L</span><span>Loads</span><span class="k">Esc</span><span>Clear selection or tool</span></div>${NOTE}`;
    return;
  }
  if (sel.length === 1) {
    const u = sel[0].userData, bb = sel[0].geometry.boundingBox, s = [bb.max.x - bb.min.x, bb.max.y - bb.min.y, bb.max.z - bb.min.z].sort((a, b) => b - a), wb = mbox(sel[0]);
    let h = `<div class="big">${esc(u.type)}</div><div class="kv"><span class="k">System</span><span>${glabel(u.gid)}</span><span class="k">Part</span><span>${esc(u.b.id)}</span><span class="k">Material</span><span>${esc(u.b.material || 'n/a')}</span><span class="k">Overall size</span><span>${s.map(fi).join(' × ')}</span>${u.b.lb ? `<span class="k">Weight (est.)</span><span>${u.b.lb >= 100 ? num(u.b.lb) : u.b.lb} lb</span>` : ''}<span class="k">Top above grade</span><span>${fi(wb.max.z)}</span></div>${acts}`;
    if (L) {
      const b = L.beams.find(x => x.body === u.b.id), sp = L.supports.find(x => x.id === u.b.id), j = L.joists.find(x => x.type === u.type);
      if (b) h += `<h3>Load estimate</h3><div class="kv"><span class="k">Carries</span><span>${num(b.r.W)} lb, up to ${num(b.r.plf)} plf</span><span class="k">Span</span><span>${fi(b.r.span * IN)} between supports</span><span class="k">Reactions</span><span>${num(b.r.R1)} lb to ${supName(b.sup[0][1])}, ${num(b.r.R2)} lb to ${supName(b.sup[1][1])}</span><span class="k">Bending</span><span>${num(b.r.fb)} of ${num(b.r.Fb)} psi (${pct(b.r.rBend)})</span><span class="k">Shear</span><span>${num(b.r.fv)} of ${num(b.r.Fv)} psi (${pct(b.r.rShear)})</span><span class="k">Sag</span><span>${b.r.defl.toFixed(2)} in of ${b.r.dLim.toFixed(2)} in (${pct(b.r.rDefl)})</span></div>`;
      if (sp) h += `<h3>Load estimate</h3><div class="kv"><span class="k">Load</span><span>${num(sp.load)} lb</span><span class="k">From</span><span>${sp.from.join(', ')}</span>${sp.pile ? '<span class="k">Capacity</span><span>set by the installer from torque</span>' : `<span class="k">Bearing</span><span>${num(sp.psf)} psf on a ${Math.round(sp.dia)} in footing</span><span class="k">Of limit</span><span>${pct(sp.ratio)} of ${num(cfg.soil)} psf assumed</span>`}</div>`;
      if (j && !b) h += `<h3>Load estimate (typical)</h3><div class="kv"><span class="k">Load</span><span>${num(j.plf)} plf over ${fi(j.span * IN)}</span><span class="k">Bending</span><span>${num(j.fb)} of ${num(j.Fb)} psi (${pct(j.rBend)})</span><span class="k">Sag</span><span>${j.defl.toFixed(2)} in of ${j.dLim.toFixed(2)} in</span></div>`;
    }
    el.innerHTML = h + NOTE;
  } else {
    const types = {}; let lb = 0; sel.forEach(m => { types[m.userData.type] = (types[m.userData.type] || 0) + 1; lb += m.userData.b.lb || 0; });
    el.innerHTML = `<div class="big">${sel.length} parts selected</div><div class="kv"><span class="k">Weight (est.)</span><span>${num(lb)} lb</span></div>${acts}<table><tr><th>Type</th><th>Count</th></tr>${Object.entries(types).map(([t, n]) => `<tr><td>${esc(t)}</td><td>${n}</td></tr>`).join('')}</table>${NOTE}`;
  }
  el.querySelectorAll('.acts button').forEach(b => b.onclick = () => act(b.dataset.a));
}
function act(a) {
  const sel = [...st.sel];
  if (a === 'zoom' && sel.length) frame(visBox(st.sel));
  if (a === 'hide') { sel.forEach(m => m.visible = false); select([]); }
  if (a === 'iso' && sel.length) { showAll(); bodies.forEach(m => m.visible = st.sel.has(m)); syncTree(); frame(visBox(st.sel)); }
  if (a === 'all') showAll();
}

// ---------- picking, hover, measure
const ray = new THREE.Raycaster(), ptr = new THREE.Vector2(); let down = null, lastMove = null;
const measG = new THREE.Group(); over.add(measG); let m1 = null;
function cast(e) {
  const r = renderer.domElement.getBoundingClientRect();
  ptr.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(ptr, cam);
  const hits = ray.intersectObjects(bodies.filter(shown), false);
  return hits.find(h => !clipOn || clip.distanceToPoint(h.point) >= 0);
}
function snap(hit, e) {
  const g = hit.object.geometry.attributes.position, r = renderer.domElement.getBoundingClientRect(); let best = hit.point.clone(), bd = 12;
  for (const i of [hit.face.a, hit.face.b, hit.face.c]) {
    const w = new THREE.Vector3().fromBufferAttribute(g, i).applyMatrix4(hit.object.matrixWorld), s = w.clone().project(cam);
    const d = Math.hypot((s.x + 1) / 2 * r.width + r.left - e.clientX, (1 - s.y) / 2 * r.height + r.top - e.clientY);
    if (d < bd) { bd = d; best = w; }
  }
  return root.worldToLocal(best);
}
function setMeasure(on) { st.measure = on; m1 = null; $('bMeasure').classList.toggle('on', on); renderer.domElement.style.cursor = on ? 'crosshair' : ''; if (!on) { measG.clear(); clearKind('meas'); } msg(); }
$('bMeasure').onclick = () => setMeasure(!st.measure);
function msg(t) { $('stMsg').innerHTML = t || (st.measure ? (m1 ? 'Measure: click the second point' : 'Measure: click the first point (snaps to corners) · Esc to finish and clear') : 'Drag to rotate · right-drag to pan · scroll to zoom · click a part'); }
const inCube = e => { const r = renderer.domElement.getBoundingClientRect(), c = cubeRect(), x = e.clientX - r.left, y = e.clientY - r.top; return x >= c.x && x <= c.x + c.s && y >= c.y && y <= c.y + c.s ? [(x - c.x) / c.s * 2 - 1, -((y - c.y) / c.s * 2 - 1)] : null; };
renderer.domElement.addEventListener('pointerdown', e => down = [e.clientX, e.clientY]);
renderer.domElement.addEventListener('pointermove', e => { lastMove = e; });
renderer.domElement.addEventListener('pointerleave', () => { lastMove = null; if (st.hover) { st.hover = null; paint(); } $('stPos').textContent = ''; });
renderer.domElement.addEventListener('pointerup', e => {
  if (!down || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 5) return;
  const c = inCube(e);
  if (c) { ray.setFromCamera(new THREE.Vector2(c[0], c[1]), cubeCam); const h = ray.intersectObject(cube)[0]; if (h) lookFrom(cubeFaces[h.face.materialIndex][1]); return; }
  const hit = cast(e);
  if (st.measure) {
    if (!hit) return; const p = snap(hit, e);
    if (!m1) { m1 = p; tag('•', p.clone(), 'meas', 'meas'); msg(); return; }
    seg(measG, [m1, p], 0x1b6fd1);
    const d = p.clone().sub(m1);
    tag(`<b>${fi(d.length())}</b><small>along ${fi(Math.abs(d.x))} · out ${fi(Math.abs(d.y))} · rise ${fi(Math.abs(d.z))}</small>`, m1.clone().lerp(p, 0.5), 'meas', 'meas');
    tag('•', p.clone(), 'meas', 'meas'); m1 = null; msg(); return;
  }
  if (hit) { select([hit.object], e.shiftKey || e.metaKey || e.ctrlKey); tab('props'); } else if (!e.shiftKey) select([]);
});
function hover() {
  if (!lastMove || tween) return; const e = lastMove; lastMove = null;
  if (e.buttons) return;
  const hit = inCube(e) ? null : cast(e), m = hit ? hit.object : null;
  if (m !== st.hover) { st.hover = m; paint(); }
  if (hit) { const p = root.worldToLocal(hit.point.clone()); $('stPos').innerHTML = `<b>${esc(m.userData.type)}</b> · ${fi(345 * IN - p.x)} from west end · ${fi(-p.y)} from house · ${fi(p.z)} above grade`; }
  else $('stPos').textContent = '';
}
addEventListener('keydown', e => {
  if (/INPUT|SELECT|TEXTAREA/.test(e.target.tagName) || e.metaKey || e.ctrlKey) return;
  const k = e.key.toLowerCase();
  if (k === 'f') frame(visBox(st.sel)); else if (k === 'o') setProj(cam !== ortho); else if (k === 'h') act('hide'); else if (k === 'i') act('iso');
  else if (k === 'm') setMeasure(!st.measure); else if (k === 'l') setLoads(!st.loads);
  else if (k === 'escape') { if (st.measure) setMeasure(false); else select([]); }
});
$('mTree').onclick = () => { $('tree').classList.toggle('open'); $('insp').classList.remove('open'); };
$('mInsp').onclick = () => { $('insp').classList.toggle('open'); $('tree').classList.remove('open'); };

// ---------- start-up, render loop
function resize() {
  const w = view.clientWidth, h = view.clientHeight; renderer.setSize(w, h, false);
  persp.aspect = w / h; persp.updateProjectionMatrix();
  const hh = ortho.top; ortho.left = -hh * w / h; ortho.right = hh * w / h; ortho.updateProjectionMatrix();
}
addEventListener('resize', resize); resize();
const q = new URLSearchParams(location.search);
if (q.get('show')) setGroups(q.get('show').split(','));
syncTree(); showProps(); paint();
{ const d = new THREE.Vector3(...(VIEWS[q.get('view')] || VIEWS.Iso)).normalize(), vb = visBox(), f = fitDist(vb, d, vb.parts);
  controls.target.copy(f.c); persp.position.copy(f.c).addScaledVector(d, f.dist); controls.update(); }
if (q.get('proj') === 'ortho') setProj(true);
if (q.get('style')) { $('style').value = q.get('style'); st.style = $('style').value; paint(); }
if (q.get('dims')) setDims(true);
if (q.get('loads')) setLoads(true);
if (q.get('section')) { $('bSection').classList.add('on'); $('secAxis').value = q.get('section'); updSection(); }

renderer.setAnimationLoop(() => {
  if (tween) {
    const k = Math.min(1, (performance.now() - tween.t0) / 320), s = k * k * (3 - 2 * k);
    cam.position.lerpVectors(tween.p0, tween.p1, s); controls.target.lerpVectors(tween.q0, tween.q1, s);
    if (cam === ortho) setOrtho(tween.h0 + (tween.h1 - tween.h0) * s);
    if (k >= 1) tween = null;
  }
  controls.update(); hover();
  head.position.copy(cam.position); head.target.position.copy(controls.target);
  const w = view.clientWidth, h = view.clientHeight;
  renderer.setViewport(0, 0, w, h); renderer.setScissorTest(false); renderer.clear(); renderer.render(scene, cam);
  const c = cubeRect(); cubeCam.position.copy(cam.position).sub(controls.target).normalize().multiplyScalar(3.4); cubeCam.up.copy(cam.up); cubeCam.lookAt(0, 0, 0);
  renderer.clearDepth(); renderer.setViewport(c.x, h - c.y - c.s, c.s, c.s); renderer.setScissor(c.x, h - c.y - c.s, c.s, c.s); renderer.setScissorTest(true); renderer.render(cubeScene, cubeCam); renderer.setScissorTest(false);
  placeTags();
});
window.__ready = true;
window.__dbg = { st, bodies, byId, select, setLoads, setDims, frame, wbox, lookFrom, setProj };
