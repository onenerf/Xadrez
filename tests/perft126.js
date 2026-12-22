const X = require('./' + process.argv[2]); const e = X.createEngine({ ttBits: 8 }); const fs = require('fs');
let ok = 0, bad = 0, nodes = 0;
for (const line of fs.readFileSync(process.argv[3], 'utf8').trim().split('\n')) {
  const [fen, ...ds] = line.split(';').map(s => s.trim());
  for (const d of ds) { const [k, v] = d.split(' '); const depth = +k.slice(1), want = +v; if (want > 3e6) break;
    e.loadFen(fen); const n = e.perft(depth); nodes += n; if (n === want) ok++; else { bad++; console.log('FALHOU', fen, depth, n, want); } }
}
console.log(`perft: ${ok} contagens corretas, ${bad} erradas (${(nodes / 1e6).toFixed(0)} milhões de posições)`);
