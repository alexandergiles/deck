// Hand-estimate load path for the deck frame. Units: inches, pounds. n = inches north of the house wall (model -Y).
// Every beam is treated as a single span on two supports with overhangs; loads reach it by tributary strips.
const SEC = (b, d, n = 1) => ({ S: n * b * d * d / 6, I: n * b * d * d * d / 12, A: n * b * d, d });
const PSL = { name: 'Treated PSL, service level 2', Fb: 1885, Fv: 180, E: 1.49e6, depthExp: 0.111 };
const SYP = { name: 'Treated southern pine No. 2, wet use', Fb: 800, Fv: 170, E: 1.26e6 };
const XT = 195.75, XM1 = 34, XM2 = -127.5, XE = -289.25, XW = 347.25;
const mid = (a, b) => (a + b) / 2;
const UP = 30.25, TIER = 15.25;

function beamDefs() {
  const B = [];
  const ns = (id, body, name, x, sec, mat, a, b, s1, s2, loads) => B.push({ id, body, name, dir: 'n', at: x, a, b, sup: [s1, s2], loads, sec, mat });
  const ew = (id, body, name, n, sec, mat, a, b, s1, s2, loads) => B.push({ id, body, name, dir: 'x', at: n, a, b, sup: [s1, s2], loads, sec, mat });
  ns('T', 'framing.beam_t_1', 'Beam T', XT, SEC(3.5, 11.875), PSL, 0, 156, [30, 'foundation.footing_1'], [150, 'foundation.footing_2'], [
    { from: 0, to: 156, lo: mid(XM1, XT), hi: XT, z: UP },
    { from: 0, to: 53, lo: XT, hi: mid(XT, XW), z: UP },
    { from: 61.5, to: 156, lo: XT, hi: XT + 8.5, z: UP }]);
  ns('M1', 'framing.beam_m_1', 'Beam M1', XM1, SEC(5.25, 11.875), PSL, 0, 156, [12, 'foundation.pile_1'], [150, 'foundation.footing_3'], [
    { from: 0, to: 156, lo: mid(XM2, XM1), hi: mid(XM1, XT), z: UP }]);
  ns('M2', 'framing.beam_m_2', 'Beam M2', XM2, SEC(5.25, 11.875), PSL, 0, 156, [12, 'foundation.pile_2'], [150, 'foundation.footing_4'], [
    { from: 0, to: 156, lo: mid(XE, XM2), hi: mid(XM2, XM1), z: UP }]);
  ns('E', 'framing.beam_e_1', 'Beam E', XE, SEC(3.5, 11.875), PSL, 0, 156, [12, 'foundation.pile_3'], [150, 'foundation.footing_5'], [
    { from: 0, to: 156, lo: XE, hi: mid(XE, XM2), z: UP }]);
  ns('W', 'framing.beam_w_1', 'Beam W', XW, SEC(1.5, 9.25, 3), SYP, 0, 170, [26, 'foundation.alley_pier_1'], [150, 'foundation.alley_pier_2'], [
    { from: 0, to: 53, lo: mid(XT, XW), hi: XW, z: UP },
    { from: 53, to: 156, lo: XW - 17.75, hi: XW, z: UP }]);
  // Lower tier: step plus tier decking between n = 156 and 224, shared by the south and north tier beams.
  const xs = [194, 34, -127.5, -289.25, -338];
  const sFoot = ['foundation.footing_2', 'foundation.footing_3', 'foundation.footing_4', 'foundation.footing_5', 'foundation.tier_pier_7'];
  const nPier = [1, 2, 3, 4, 5].map(i => 'foundation.tier_pier_' + i);
  for (let i = 0; i < 4; i++) {
    const a = xs[i + 1], b = xs[i], T3 = SEC(1.5, 9.25, 3);
    ew('TS' + (i + 1), 'framing.tier_beam_south_' + (i + 1), 'Tier beam S' + (i + 1), 157.25, T3, SYP, a, b, [a, sFoot[i + 1]], [b, sFoot[i]],
      [{ from: a, to: b, lo: 156, hi: 195, z: TIER }]);
    ew('TN' + (i + 1), 'framing.tier_beam_north_' + (i + 1), 'Tier beam N' + (i + 1), 221.75, T3, SYP, a, b, [a, nPier[i + 1]], [b, nPier[i]],
      [{ from: a, to: b, lo: 195, hi: 224, z: TIER }]);
  }
  ns('RW', 'framing.tier_beam_west_1', 'East return beam, inner', -300.5, SEC(1.5, 9.25, 2), SYP, 0, 155, [12, 'foundation.tier_pier_8'], [150, 'foundation.footing_5'], [
    { from: 0, to: 156, lo: -323, hi: -291, z: TIER }]);
  ns('RE', 'framing.tier_beam_east_1', 'East return beam, outer', -343.5, SEC(1.5, 9.25, 2), SYP, 0, 156, [12, 'foundation.tier_pier_6'], [150, 'foundation.tier_pier_7'], [
    { from: 0, to: 156, lo: -345, hi: -323, z: TIER }]);
  return B;
}

// One beam on two supports with overhangs, loaded by strips of w(pos) lb/in. Numerical statics and double integration.
function solveBeam(b, psf) {
  const N = 600, L = b.b - b.a, h = L / N, s1 = b.sup[0][0], s2 = b.sup[1][0];
  const w = new Float64Array(N + 1);
  let peak = 0;
  for (let i = 0; i <= N; i++) {
    const p = b.a + i * h;
    for (const l of b.loads) if (p >= l.from && p <= l.to) w[i] += psf * (l.hi - l.lo) / 144;
    peak = Math.max(peak, w[i]);
  }
  let W = 0, Mom = 0;
  for (const l of b.loads) { const f = psf * (l.hi - l.lo) / 144 * (l.to - l.from); W += f; Mom += f * (mid(l.from, l.to) - s1); }
  const R2 = Mom / (s2 - s1), R1 = W - R2;
  const V = new Float64Array(N + 1), M = new Float64Array(N + 1);
  let v = 0, m = 0, Vmax = 0, Mmax = 0;
  for (let i = 0; i <= N; i++) {
    const p = b.a + i * h;
    if (i) { m += (V[i - 1]) * h; }
    let jump = 0;
    if (Math.abs(p - s1) < h / 2) jump += R1;
    if (Math.abs(p - s2) < h / 2) jump += R2;
    v += jump; V[i] = v; M[i] = m;
    Vmax = Math.max(Vmax, Math.abs(v), Math.abs(v - jump)); Mmax = Math.max(Mmax, Math.abs(m));
    v -= w[i] * h; V[i] = v + 0; // shear just right of the station, after this slice of load
  }
  const EI = b.mat.E * b.sec.I, th = new Float64Array(N + 1), y = new Float64Array(N + 1);
  for (let i = 1; i <= N; i++) { th[i] = th[i - 1] + (M[i - 1] + M[i]) / 2 / EI * h; y[i] = y[i - 1] + (th[i - 1] + th[i]) / 2 * h; }
  const i1 = Math.round((s1 - b.a) / h), i2 = Math.round((s2 - b.a) / h), slope = (y[i2] - y[i1]) / (i2 - i1);
  let dmax = 0;
  for (let i = i1; i <= i2; i++) dmax = Math.max(dmax, Math.abs(y[i] - y[i1] - slope * (i - i1)));
  const Fb = b.mat.Fb * (b.mat.depthExp ? Math.pow(12 / b.sec.d, b.mat.depthExp) : 1);
  const fb = Mmax / b.sec.S, fv = 1.5 * Vmax / b.sec.A, span = s2 - s1, dLim = span / 360;
  return { W, R1, R2, plf: peak * 12, Mmax, Vmax, fb, Fb, fv, Fv: b.mat.Fv, defl: dmax, dLim, span,
    rBend: fb / Fb, rShear: fv / b.mat.Fv, rDefl: dmax / dLim };
}

function calcLoads(cfg, footings) {
  const psf = cfg.live + cfg.dead, beams = beamDefs(), sup = {};
  for (const b of beams) {
    b.r = solveBeam(b, psf); b.ratio = Math.max(b.r.rBend, b.r.rShear, b.r.rDefl);
    b.sup.forEach((s, i) => { (sup[s[1]] = sup[s[1]] || { id: s[1], load: 0, from: [] }).load += i ? b.r.R2 : b.r.R1; sup[s[1]].from.push(b.name); });
  }
  const supports = Object.values(sup);
  for (const s of supports) {
    const f = footings[s.id] || {};
    s.pile = s.id.includes('pile');
    if (!s.pile && f.dia) { s.dia = f.dia; s.area = Math.PI * f.dia * f.dia / 4 / 144; s.psf = s.load / s.area; s.ratio = s.psf / cfg.soil; }
  }
  // Typical joists, uniform load on a simple span.
  const jo = (name, type, span, sp, sec) => {
    const w = psf * sp / 144, M = w * span * span / 8, fb = M / sec.S, Fb = SYP.Fb * 1.15, d = 5 * w * Math.pow(span, 4) / (384 * SYP.E * sec.I);
    return { name, type, span, plf: w * 12, fb, Fb, defl: d, dLim: span / 360, rBend: fb / Fb, rDefl: d / (span / 360), ratio: Math.max(fb / Fb, d / (span / 360)) };
  };
  const joists = [jo('Upper deck joist, 2x10 at 12 in', '2x10 joist', 157.4, 12, SEC(1.5, 9.25)), jo('Tier joist, 2x6 at 12 in', '2x6 tier joist', 60, 12, SEC(1.5, 5.5))];
  const tubLb = cfg.tubDry + cfg.tubGal * 8.34 + cfg.people * 175, tubPsf = tubLb / (94 * 94 / 144);
  return { psf, beams, supports, joists, tub: { lb: tubLb, psf: tubPsf }, mats: [PSL, SYP] };
}
if (typeof module !== 'undefined') module.exports = { calcLoads, beamDefs };
