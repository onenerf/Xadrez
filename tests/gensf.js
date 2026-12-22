// Posições de partidas Stockfish x Stockfish (nós limitados, aberturas aleatórias). node gensf.js saida.txt jogos
const fs = require('fs'), { spawn } = require('child_process');
const X = require('./v/e7.js');
const [out, N = 1000] = process.argv.slice(2);
const fd = fs.openSync(out, 'w'); let games = 0, pos = 0, started = 0; const t0 = Date.now();
let seed = Date.now() % 100000; const rnd = () => ((seed = (seed * 1103515245 + 12345) >>> 0) / 4294967296);
function runner() {
  const p = spawn(__dirname + '/sf'); let buf = '', cb = null;
  p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1); if (l.startsWith('bestmove') && cb) { const c = cb; cb = null; c(l.split(' ')[1]); } } });
  const send = s => p.stdin.write(s + '\n');
  send('setoption name Threads value 1'); send('setoption name Hash value 16');
  const e = X.createEngine({ ttBits: 8 });
  const game = () => {
    if (started >= +N) { send('quit'); return; } started++;
    e.loadFen(X.START); const mv = [];
    const nr = 2 + Math.floor(rnd() * 8);
    for (let i = 0; i < nr; i++) { const L = e.legalMoves(); const m = L[Math.floor(rnd() * L.length)]; mv.push(X.uci(m)); e.play(m); }
    const nodes = [2000, 6000, 15000, 40000][Math.floor(rnd() * 4)]; const res = [];
    const step = () => {
      const s = e.status(); if (s.over || mv.length > 250) { if (res.length) fs.writeSync(fd, res.join('\n') + '\n'); games++; pos += res.length; if (games % 100 === 0) console.log(games, pos, ((Date.now() - t0) / 1000 | 0) + 's'); return game(); }
      if (!s.check && rnd() < 0.35) res.push(e.fen());
      if (rnd() < 0.03) { const L = e.legalMoves(); const m = L[Math.floor(rnd() * L.length)]; mv.push(X.uci(m)); e.play(m); return setImmediate(step); }
      cb = u => { const m = e.legalMoves().find(x => X.uci(x) === u); if (!m) { games++; return game(); } mv.push(u); e.play(m); step(); };
      send('position startpos moves ' + mv.join(' ')); send('go nodes ' + nodes);
    };
    step();
  };
  game();
}
for (let k = 0; k < 4; k++) runner();
