// node tune.js engine.js dados.lab saida.json iters [inicial.json]
const fs = require('fs');
const [EF, DATA, OUT, IT = 1500, INIT] = process.argv.slice(2);
const X = require('./' + EF); const e = X.createEngine({ ttBits: 8 });
if (INIT) { const t = JSON.parse(fs.readFileSync(INIT)); X.setParams(t.m, t.e); }
const lines = fs.readFileSync(DATA, 'utf8').trim().split('\n');
const N = lines.length; let F = 0;
const off = new Int32Array(N + 1), ph = new Float32Array(N), sc = new Float32Array(N), fx = new Float32Array(N), tg = new Float32Array(N);
let idx = new Int16Array(N * 90), cf = new Int8Array(N * 90);
const NK = X.NKD || 0, KO = X.PI.kd; const kOff = new Int32Array(N + 1); let kS = [], kF = []; let KN = 0;
const K = Math.LN10 / 400, sig = x => 1 / (1 + Math.exp(-K * x));
for (let n = 0; n < N; n++) {
  const [fen, cp] = lines[n].split(';'); const t = e.trace(fen);
  // junta índices repetidos
  const acc = new Map(); for (let j = 0; j < t.i.length; j++) acc.set(t.i[j], (acc.get(t.i[j]) || 0) + t.c[j]);
  off[n] = F; kOff[n] = KN; for (const [sg, f] of (t.kd || [])) { kS.push(sg); for (let k = 0; k < NK; k++) kF.push(f[k]); KN++; }
  for (const [i, c] of acc) { if (!c) continue; if (F >= idx.length) { const a = new Int16Array(idx.length * 2); a.set(idx); idx = a; const b = new Int8Array(cf.length * 2); b.set(cf); cf = b; } idx[F] = i; cf[F] = c; F++; }
  ph[n] = t.ph / 24; sc[n] = t.scale; fx[n] = t.fixed; tg[n] = sig(+cp);
}
off[N] = F; kOff[N] = KN; kS = Int8Array.from(kS); kF = Int8Array.from(kF);
console.log('posições', N, 'termos', F);
const NP = X.NP, P = new Float64Array(2 * NP);
const cur = INIT ? JSON.parse(fs.readFileSync(INIT)) : { m: X.DEF_M, e: X.DEF_E };
for (let i = 0; i < NP; i++) { P[i] = cur.m[i] ?? X.DEF_M[i]; P[NP + i] = cur.e[i] ?? X.DEF_E[i]; }
const isVal = n => n % 20 === 0;
const KD = new Float64Array(64);
function evalN(n) { let m = 0, g = 0; for (let j = off[n]; j < off[n + 1]; j++) { m += cf[j] * P[idx[j]]; g += cf[j] * P[NP + idx[j]]; }
  for (let q = kOff[n]; q < kOff[n + 1]; q++) { let D = 0; const b = q * NK; for (let k = 0; k < NK; k++) D += kF[b + k] * P[KO + k]; KD[q - kOff[n]] = D; if (D > 0) { m += kS[q] * D * D / 1024; g += kS[q] * D / 16; } }
  return sc[n] * (m * ph[n] + g * (1 - ph[n])) + fx[n]; }
function loss(val) { let s = 0, c = 0; for (let n = 0; n < N; n++) { if (isVal(n) !== val) continue; const d = sig(evalN(n)) - tg[n]; s += d * d; c++; } return s / c; }
const G = new Float64Array(2 * NP), M1 = new Float64Array(2 * NP), M2 = new Float64Array(2 * NP);
const lr = 1.0, b1 = 0.9, b2 = 0.999, LAM = +(process.env.LAM || 1e-4);
// tabelas suavizadas (penalidade nas diferenças entre vizinhos)
const TAB = [['mobN', 9], ['mobB', 14], ['mobR', 15], ['mobQ', 28], ['safety', 40], ['passed', 8], ['passFree', 8]].map(([k, n]) => [X.PI[k], n]);
console.log('inicial treino', loss(false).toFixed(6), 'validação', loss(true).toFixed(6));
for (let it = 1; it <= +IT; it++) {
  G.fill(0);
  for (let n = 0; n < N; n++) {
    if (isVal(n)) continue;
    const E = evalN(n), s = sig(E), d = 2 * (s - tg[n]) * s * (1 - s) * K * sc[n];
    const a = d * ph[n], bq = d * (1 - ph[n]);
    for (let j = off[n]; j < off[n + 1]; j++) { G[idx[j]] += a * cf[j]; G[NP + idx[j]] += bq * cf[j]; }
    for (let q = kOff[n]; q < kOff[n + 1]; q++) { const D = KD[q - kOff[n]]; if (D <= 0) continue; const w = kS[q] * (a * 2 * D / 1024 + bq / 16), b = q * NK; for (let k = 0; k < NK; k++) G[KO + k] += w * kF[b + k]; }
  }
  for (let i = 0; i < 2 * NP; i++) G[i] = G[i] / N * 1e4;
  for (const [o, n] of TAB) for (const h of [0, NP]) for (let j = o + 1; j < o + n; j++) { const d = 2 * LAM * (P[h + j] - P[h + j - 1]); G[h + j] += d; G[h + j - 1] -= d; }
  for (let i = 0; i < 2 * NP; i++) {
    const g = G[i];
    M1[i] = b1 * M1[i] + (1 - b1) * g; M2[i] = b2 * M2[i] + (1 - b2) * g * g;
    P[i] -= lr * (M1[i] / (1 - b1 ** it)) / (Math.sqrt(M2[i] / (1 - b2 ** it)) + 1e-8);
  }
  if (it % 100 === 0 || it === +IT) {
    console.log(it, 'treino', loss(false).toFixed(6), 'validação', loss(true).toFixed(6));
    fs.writeFileSync(OUT, JSON.stringify({ m: Array.from(P.slice(0, NP), x => Math.round(x)), e: Array.from(P.slice(NP), x => Math.round(x)) }));
  }
}
