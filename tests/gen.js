// Gera posições variadas por autojogo rápido com aberturas aleatórias. node gen.js saida.txt jogos
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const fs = require('fs');
if (isMainThread) {
  const [out, N = 1000] = process.argv.slice(2);
  const fd = fs.openSync(out, 'w'); let games = 0, pos = 0;
  for (let k = 0; k < 4; k++) {
    const w = new Worker(__filename, { workerData: { n: Math.ceil(N / 4), seed: k * 7919 + Date.now() % 1000 } });
    w.on('message', m => { fs.writeSync(fd, m.join('\n') + '\n'); games++; pos += m.length; if (games % 200 === 0) console.log(games, pos); });
  }
} else {
  const X = require(process.env.ENG || './v/e1.js');
  let seed = workerData.seed; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
  const e = X.createEngine({ ttBits: 16 });
  for (let g = 0; g < workerData.n; g++) {
    e.loadFen(X.START);
    const nr = 4 + Math.floor(rnd() * 7); let ok = true;
    for (let i = 0; i < nr; i++) { const L = e.legalMoves(); if (!L.length) { ok = false; break; } e.play(L[Math.floor(rnd() * L.length)]); }
    if (!ok) continue;
    const out = [];
    for (let ply = 0; ply < 300; ply++) {
      const s = e.status(); if (s.over) break;
      const r = e.think({ maxDepth: 5 + Math.floor(rnd() * 3) });
      if (Math.abs(r.score) > 3000) break;
      if (!s.check && rnd() < 0.5) out.push(e.fen());
      // um pouco de ruído: às vezes joga o 2º melhor da linha aleatória
      let m = r.best;
      if (rnd() < 0.08) { const L = s.moves; m = L[Math.floor(rnd() * L.length)]; }
      e.play(m);
    }
    parentPort.postMessage(out);
  }
}
