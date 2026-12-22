// node label.js entrada.txt saida.txt profundidade — filtra posições calmas e anota com a nota do Stockfish (pov brancas)
const fs = require('fs'), { spawn } = require('child_process');
const X = require('./v/e2.js'); const e = X.createEngine({ ttBits: 12 });
const [inp, out, DEP = 9] = process.argv.slice(2);
const seen = new Set(), list = [];
for (const fen of fs.readFileSync(inp, 'utf8').split('\n')) {
  if (!fen) continue; const key = fen.split(' ').slice(0, 4).join(' ');
  if (seen.has(key)) continue; seen.add(key);
  e.loadFen(fen); if (e.inCheck()) continue;
  const ev = e.evaluate(), q = e.qs(); if (Math.abs(q - ev) > 0) continue;
  list.push(fen);
}
console.log('posições calmas', list.length, 'de', seen.size);
const fd = fs.openSync(out, 'w'); let next = 0, done = 0; const t0 = Date.now();
for (let k = 0; k < 4; k++) {
  const p = spawn(__dirname + '/sf'); let buf = '', cur = null, last = null;
  const send = s => p.stdin.write(s + '\n');
  send('setoption name Threads value 1'); send('setoption name Hash value 16');
  const feed = () => { if (next >= list.length) { send('quit'); return; } cur = list[next++]; last = null; send('position fen ' + cur); send('go depth ' + DEP); };
  p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const l = buf.slice(0, i); buf = buf.slice(i + 1);
    if (l.startsWith('info depth') && l.includes(' score ')) last = l;
    else if (l.startsWith('bestmove')) {
      const m = last && last.match(/score (cp|mate) (-?\d+)/);
      if (m && m[1] === 'cp' && Math.abs(+m[2]) < 2500) { const stm = cur.split(' ')[1] === 'w' ? 1 : -1; fs.writeSync(fd, cur + ';' + (+m[2] * stm) + '\n'); }
      if (++done % 20000 === 0) console.log(done, ((Date.now() - t0) / 1000).toFixed(0) + 's');
      feed();
    } } });
  feed();
}
