// node wac.js engine.js arquivo.epd ms — resolve a bateria tática com N threads (1 posição por thread)
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const fs = require('fs');
if (isMainThread) {
  const [EF, FILE, MS = 1000, TH = 4] = process.argv.slice(2);
  const L = fs.readFileSync(FILE, 'utf8').trim().split('\n');
  let ok = 0, done = 0; const fail = [];
  for (let k = 0; k < +TH; k++) {
    const w = new Worker(__filename, { workerData: { EF, L: L.filter((_, i) => i % +TH === k), MS: +MS } });
    w.on('message', r => { done++; if (r.ok) ok++; else fail.push(r.id + ' ' + r.got + ' (esperado ' + r.want + ')');
      if (done === L.length) { console.log(`${EF} ${MS}ms: ${ok}/${L.length} resolvidas`); console.log('falhas:', fail.sort().join('; ')); } });
  }
} else {
  const X = require('./' + workerData.EF);
  for (const line of workerData.L) {
    const fen = line.split(' ').slice(0, 4).join(' ') + ' 0 1';
    const bm = (line.match(/bm ([^;]+);/) || [])[1], am = (line.match(/am ([^;]+);/) || [])[1], id = (line.match(/id "([^"]+)"/) || [])[1];
    const e = X.createEngine({ ttBits: 20 }); e.loadFen(fen);
    const r = e.think({ timeMs: workerData.MS });
    const got = e.san(r.best).replace(/[+#]/g, '');
    const norm = s => s.split(/\s+/).map(x => x.replace(/[+#!?]/g, ''));
    const ok = bm ? norm(bm).includes(got) : !norm(am).includes(got);
    parentPort.postMessage({ id, ok, got, want: bm || ('evitar ' + am) });
  }
}
