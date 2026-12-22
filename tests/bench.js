const X = require('./' + process.argv[2]); const e = X.createEngine({ ttBits: 20 });
const F = ['r3k2r/p1ppqpb1/bn2pnp1/3PN3/1p2P3/2N2Q1p/PPPBBPPP/R3K2R w KQkq - 0 1', X.START, 'r1bq1rk1/pp2bppp/2n1pn2/3p4/2PP4/2N1PN2/PP3PPP/R2QKB1R w KQ - 0 8', '8/5pk1/6p1/3P4/2P5/1K4P1/8/8 w - - 0 1', 'r2q1rk1/1b1nbppp/p2ppn2/1p6/3NP3/1BN1BP2/PPPQ2PP/2KR3R w - - 0 12'];
let n = 0, t = 0; const D = +process.argv[3] || 12;
for (const f of F) { e.loadFen(f); const t0 = Date.now(); const r = e.think({ maxDepth: D }); t += Date.now() - t0; n += r.nodes; }
console.log(process.argv[2], 'nós', n, 'ms', t, 'nps', Math.round(n / t * 1000));
