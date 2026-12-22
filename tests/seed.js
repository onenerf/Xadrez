// Memória de fábrica: analisa a fundo posições de abertura. node seed.js engine.js saida.json segundos
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const fs = require('fs');
if (isMainThread) {
  const [EF, OUT, SEC = 20] = process.argv.slice(2);
  const X = require('./' + EF); const e = X.createEngine({ ttBits: 10 });
  const OPEN = fs.readFileSync(__dirname + '/openings.txt', 'utf8').trim().split('\n').map(l => l.trim().split(/\s+/));
  const toInts = us => { e.loadFen(X.START); return us.map(u => { const m = e.legalMoves().find(x => X.uci(x) === u); e.play(m); return m; }); };
  // posições: prefixos das aberturas + respostas a todos os primeiros lances
  const lines = new Map();
  const addLine = us => { const k = us.join(' '); if (!lines.has(k)) lines.set(k, toInts(us)); };
  addLine([]);
  for (const o of OPEN) for (let i = 1; i <= o.length; i++) addLine(o.slice(0, i));
  e.loadFen(X.START); for (const m of e.legalMoves()) addLine([X.uci(m)]);
  // segundas jogadas comuns das brancas depois das respostas mais comuns
  const queue = [...lines.values()];
  console.log('posições', queue.length);
  const out = []; let next = 0, done = 0; const t0 = Date.now();
  const extra = []; // continuações pelo melhor lance (até 8 meios-lances)
  for (let k = 0; k < 4; k++) {
    const w = new Worker(__filename, { workerData: { EF, SEC: +SEC } });
    const feed = () => {
      if (next < queue.length) w.postMessage(queue[next++]);
      else if (extra.length) w.postMessage(extra.shift());
      else w.postMessage(null);
    };
    w.on('message', r => {
      done++;
      if (r.entry) out.push(...r.entry);
      if (r.child && r.child.length <= 8 && !lines.has(r.childKey)) { lines.set(r.childKey, r.child); extra.push(r.child); }
      if (done % 20 === 0) console.log(done, 'feitas', ((Date.now() - t0) / 1000) | 0, 's');
      fs.writeFileSync(OUT, JSON.stringify(out));
      feed();
    });
    w.on('online', feed);
  }
} else {
  const X = require('./' + workerData.EF); const e = X.createEngine({ ttBits: 22 });
  parentPort.on('message', moves => {
    if (!moves) { process.exit(0); }
    e.loadFen(X.START); for (const m of moves) e.play(m);
    const r = e.think({ timeMs: workerData.SEC * 1000 });
    const entry = r && r.best ? [r.lk[0], r.lk[1], r.score, r.depth, r.best] : null;
    const child = r && r.best ? moves.concat([r.best]) : null;
    parentPort.postMessage({ entry, child, childKey: child ? child.map(X.uci).join(' ') : '' });
  });
}
