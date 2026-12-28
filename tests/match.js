// Juiz de partidas: node match.js A B jogos ms [threads]
// A/B = caminho de um engine JS (v/e0.js) ou sf:ELO (Stockfish limitado) ou sf (pleno)
const { Worker, isMainThread, parentPort, workerData } = require('worker_threads');
const path = require('path'), fs = require('fs'), { spawn } = require('child_process');
const REF = require('./v/e0.js');
const OPEN = process.env.STARTPOS ? [[]] : fs.readFileSync(__dirname + '/openings.txt', 'utf8').trim().split('\n').map(l => l.trim().split(/\s+/));

function uciToInt(eng, u) { return eng.legalMoves().find(m => REF.uci(m) === u); }

function jsPlayer(spec) {
  const [file, q] = spec.split('?');
  const X = require(path.resolve(__dirname, file));
  const opts = Object.fromEntries(new URLSearchParams(q || ''));
  for (const k in opts) opts[k] = isNaN(+opts[k]) ? opts[k] : +opts[k];
  const BOOK = opts.book ? JSON.parse(fs.readFileSync(path.resolve(__dirname, opts.book))) : null; delete opts.book;
  let eng;
  return {
    async newGame() { eng = X.createEngine(Object.assign({ ttBits: 20 }, opts)); },
    async go(moves, ms) {
      eng.loadFen(X.START);
      for (const u of moves) { const m = eng.legalMoves().find(m => X.uci(m) === u); eng.play(m); }
      if (BOOK) { const b = BOOK[eng.fen().split(' ').slice(0, 4).join(' ')]; if (b && eng.legalMoves().some(m => X.uci(m) === b[0])) return { move: b[0], depth: 0, score: 0 }; }
      const r = eng.think({ timeMs: ms });
      return { move: X.uci(r.best), depth: r.depth, score: r.score };
    },
    quit() {},
  };
}
function sfPlayer(spec) {
  const elo = spec.split(':')[1];
  const lite = /^sf(lite|full)/.test(spec), jsf = spec.startsWith('sffull') ? 'stockfish-19-single.js' : 'stockfish-19-lite-single.js'; // sflite = Stockfish 19 lite em WebAssembly (o mesmo arquivo do app)
  const p = lite ? spawn(process.execPath, [__dirname + '/sfjs/' + jsf]) : spawn(__dirname + '/sf'); let buf = '', waiters = [];
  p.stdout.on('data', d => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const line = buf.slice(0, i); buf = buf.slice(i + 1); waiters = waiters.filter(w => !w(line)); } });
  const send = s => p.stdin.write(s + '\n');
  const wait = pred => new Promise(res => waiters.push(l => { if (pred(l)) { res(l); return true; } return false; }));
  send('uci'); send('setoption name Threads value 1'); send('setoption name Hash value 16');
  if (elo) { send('setoption name UCI_LimitStrength value true'); send('setoption name UCI_Elo value ' + elo); }
  return {
    async newGame() { send('ucinewgame'); send('isready'); await wait(l => l === 'readyok'); },
    async go(moves, ms) { send('position startpos' + (moves.length ? ' moves ' + moves.join(' ') : '')); send('go movetime ' + ms); const l = await wait(l => l.startsWith('bestmove')); return { move: l.split(' ')[1] }; },
    quit() { send('quit'); },
  };
}
const SUB = `const {parentPort, workerData}=require('worker_threads'); const X=require(workerData.file);
const e=X.createEngine(Object.assign({ttBits:20}, workerData.opts));
parentPort.on('message', m=>{ e.loadFen(X.START); for (const u of m.moves) e.play(e.legalMoves().find(x=>X.uci(x)===u));
 const it=[]; e.think({timeMs:m.ms, split:{k:m.k,n:m.n}, onIter:i=>it.push({d:i.depth,s:i.score,b:X.uci(i.best)})}); parentPort.postMessage(it); });`;
function splitPlayer(spec) {
  const [file, q] = spec.split('?');
  const opts = Object.fromEntries(new URLSearchParams(q || '')); const n = +opts.threads; delete opts.threads;
  for (const k in opts) opts[k] = isNaN(+opts[k]) ? opts[k] : +opts[k];
  const subs = []; for (let k = 0; k < n; k++) subs.push(new Worker(SUB, { eval: true, workerData: { file: path.resolve(__dirname, file), opts } }));
  return {
    async newGame() {},
    async go(moves, ms) {
      const res = await Promise.all(subs.map((w, k) => new Promise(r => { w.once('message', r); w.postMessage({ moves, ms, k, n }); })));
      return { move: combine(res) };
    },
    quit() { subs.forEach(w => w.terminate()); },
  };
}
// combina: na maior profundidade que todos completaram, fica a maior nota
function combine(res) {
  const per = res.filter(it => it.length).map(it => { const m = {}; for (const x of it) m[x.d] = x; return m; });
  let D = Math.min(...per.map(m => Math.max(...Object.keys(m).map(Number))));
  let best = null; for (const m of per) { const x = m[D]; if (x && (!best || x.s > best.s)) best = x; }
  return best.b;
}
const mk = s => s.startsWith('sf') ? sfPlayer(s) : /threads=/.test(s) ? splitPlayer(s) : jsPlayer(s);

async function playGame(W, B, open, ms) {
  const ref = REF.createEngine({ ttBits: 8 }); const moves = open.slice();
  ref.loadFen(REF.START); for (const u of moves) ref.play(uciToInt(ref, u));
  await W.newGame(); await B.newGame();
  for (let ply = 0; ply < 400; ply++) {
    const s = ref.status();
    if (s.over) return { r: s.winner, why: s.reason, moves };
    const P = ref.side > 0 ? W : B;
    const res = await P.go(moves, ms);
    const m = uciToInt(ref, res.move);
    if (!m) return { r: -ref.side, why: 'lance ilegal ' + res.move, moves };
    ref.play(m); moves.push(res.move);
  }
  return { r: 0, why: 'limite', moves };
}

if (isMainThread) {
  const [A, B, N = 40, MS = 100, TH = 4] = process.argv.slice(2);
  const n = +N, th = Math.min(+TH, n);
  let w = 0, d = 0, l = 0, done = 0; const reasons = {};
  const t0 = Date.now();
  const ws = [];
  for (let k = 0; k < th; k++) {
    const idx = []; for (let i = k; i < n; i += th) idx.push(i);
    const wk = new Worker(__filename, { workerData: { A, B, idx, ms: +MS } });
    wk.on('message', g => {
      done++; reasons[g.why] = (reasons[g.why] || 0) + 1;
      if (g.score === 1) w++; else if (g.score === 0) l++; else d++;
      if (process.env.V) console.log(g.i, g.score, g.why, g.moves.length);
    });
    ws.push(new Promise(r => wk.on('exit', r)));
  }
  Promise.all(ws).then(() => {
    const N = w + d + l, sc = (w + d / 2) / N;
    const elo = sc <= 0 ? -999 : sc >= 1 ? 999 : -400 * Math.log10(1 / sc - 1);
    // erro aproximado (95%)
    const varr = (w * (1 - sc) ** 2 + d * (0.5 - sc) ** 2 + l * sc ** 2) / N, se = Math.sqrt(varr / N);
    const lo = Math.max(0.001, sc - 1.96 * se), hi = Math.min(0.999, sc + 1.96 * se);
    const e = x => -400 * Math.log10(1 / x - 1);
    console.log(`${A} vs ${B}: +${w} =${d} -${l}  (${(sc * 100).toFixed(1)}%)  Elo ${elo.toFixed(0)} [${e(lo).toFixed(0)}, ${e(hi).toFixed(0)}]  ${((Date.now() - t0) / 1000).toFixed(0)}s`, JSON.stringify(reasons));
  });
} else {
  (async () => {
    const { A, B, idx, ms } = workerData;
    const pa = mk(A), pb = mk(B);
    for (const i of idx) {
      const open = OPEN[(i >> 1) % OPEN.length], aWhite = (i & 1) === 0;
      const g = await playGame(aWhite ? pa : pb, aWhite ? pb : pa, open, ms);
      const score = g.r === 0 ? 0.5 : ((g.r > 0) === aWhite ? 1 : 0);
      parentPort.postMessage({ i, score, why: g.why, moves: g.moves });
    }
    pa.quit(); pb.quit();
  })();
}
