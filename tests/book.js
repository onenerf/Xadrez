// Livro de aberturas analisado pelo Stockfish. node book.js saida.json nPosições ms
// Expande primeiro as linhas mais prováveis (peso = produto das chances de cada lance).
const fs = require('fs'), { spawn } = require('child_process');
const X = require('./v/deployed2.js');
const [OUT, BUDGET = 4000, MS = 1000] = process.argv.slice(2);
const e = X.createEngine({ ttBits: 8 });
const book = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT)) : {};
const sf = spawn(__dirname + '/sf'); let buf = '', waiter = null;
sf.stdout.on('data', d => { buf += d; if (waiter) waiter(); });
const send = s => sf.stdin.write(s + '\n');
const until = re => new Promise(r => { const chk = () => { const m = buf.match(re); if (m) { const out = buf; buf = ''; waiter = null; r(out); } }; waiter = chk; chk(); });
const key = f => f.split(' ').slice(0, 4).join(' ');
async function analyse(fen, mpv) {
  send('setoption name MultiPV value ' + mpv); send('position fen ' + fen); send('go movetime ' + MS);
  const out = await until(/bestmove \S+/);
  const best = {}; let depth = 0;
  for (const l of out.split('\n')) {
    const m = l.match(/^info depth (\d+) .*multipv (\d+) score (cp|mate) (-?\d+).* pv (\S+)/); if (!m) continue;
    const d = +m[1], k = +m[2]; if (d < depth && k === 1) continue; if (k === 1) depth = d;
    const sc = m[3] === 'cp' ? +m[4] : (+m[4] > 0 ? 30000 - +m[4] : -30000 - +m[4]);
    best[k] = { uci: m[5], sc, d };
  }
  return Object.keys(best).map(Number).sort((a, b) => a - b).map(k => best[k]);
}
(async () => {
  send('uci'); send('setoption name Threads value 4'); send('setoption name Hash value 1024'); send('isready'); await until(/readyok/);
  const heap = [{ moves: [], w: 1 }];
  // linhas das partidas jogadas no app entram com prioridade
  for (const f of (process.env.GAMES || '').split(',').filter(Boolean)) {
    const toks = fs.readFileSync(f, 'utf8').replace(/\d+\./g, ' ').trim().split(/\s+/); e.loadFen(X.START); const mv = [];
    for (const t of toks.slice(0, 36)) { const m = e.legalMoves().find(x => e.san(x).replace(/[+#]/g, '') === t.replace(/[+#]/g, '')); if (!m) break; mv.push(X.uci(m)); e.play(m); heap.push({ moves: mv.slice(), w: 0.9 }); }
  } const seen = new Set(); let n = 0; const t0 = Date.now();
  while (heap.length && n < +BUDGET) {
    heap.sort((a, b) => b.w - a.w); const node = heap.shift();
    e.loadFen(X.START); for (const u of node.moves) e.play(e.legalMoves().find(m => X.uci(m) === u));
    const fen = e.fen(), k = key(fen); if (seen.has(k)) continue; seen.add(k);
    const st = e.status(); if (st.over) continue;
    const white = fen.split(' ')[1] === 'w', ply = node.moves.length;
    const lines = await analyse(fen, white ? 4 : 2); if (!lines.length) continue; n++;
    const b0 = lines[0];
    book[k] = [b0.uci, white ? b0.sc : -b0.sc, b0.d]; // nota do ponto de vista das brancas
    if (ply >= 36) continue;
    if (white) {
      const maxN = ply < 4 ? 4 : ply < 12 ? 3 : 2;
      lines.slice(0, maxN).forEach(l => { const gap = b0.sc - l.sc; if (gap <= 70) heap.push({ moves: node.moves.concat(l.uci), w: node.w * Math.exp(-gap / 35) / (1 + 0.15 * lines.indexOf(l)) }); });
    } else {
      heap.push({ moves: node.moves.concat(b0.uci), w: node.w });
      const l = lines[1]; if (l && ply <= 16 && b0.sc - l.sc <= 30) heap.push({ moves: node.moves.concat(l.uci), w: node.w * 0.35 });
    }
    if (n % 50 === 0) { fs.writeFileSync(OUT, JSON.stringify(book)); console.log(n, 'posições', Object.keys(book).length, 'fila', heap.length, 'ply', ply, 'peso', node.w.toExponential(1), ((Date.now() - t0) / 1000 | 0) + 's'); }
  }
  fs.writeFileSync(OUT, JSON.stringify(book)); console.log('fim', Object.keys(book).length); send('quit');
})();
