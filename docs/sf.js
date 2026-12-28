/* Ponte com o Stockfish 19 (WebAssembly, pasta stockfish/). Uma tarefa por vez, por comandos UCI.
 * SF.run({ moves: ['e2e4', ...], go: 'movetime 10000' | 'infinite', onInfo(i), onDone(i, uci) }) — interrompe a tarefa atual.
 * i = { depth, cp | mate (do lado a jogar), nodes, nps, pv: [uci] } */
(function (g) {
  'use strict';
  const isolated = !!g.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined';
  const hc = navigator.hardwareConcurrency || 2;
  const list = (isolated && hc > 2 ? [['stockfish/stockfish-19-lite.js', Math.min(4, hc - 1)]] : []).concat([['stockfish/stockfish-19-lite-single.js', 1]]);
  const SF = { state: 'off', threads: 1, cur: null, next: null, onState: null };
  let w = null, timer = 0;
  const send = s => w.postMessage(s);
  function setState(s) { SF.state = s; if (SF.onState) SF.onState(s); }
  function fail() {
    clearTimeout(timer); if (w) { try { w.terminate(); } catch (e) {} } w = null;
    const lost = SF.next || SF.cur; SF.cur = null; SF.next = lost && !lost.dead ? lost : null;
    list.shift();
    if (list.length) load(); else { SF.next = null; setState('fail'); }
  }
  function load() {
    setState('loading');
    const [url, th] = list[0]; SF.threads = th;
    try { w = new Worker(url); } catch (e) { fail(); return; }
    const me = w;
    w.onerror = e => { try { e.preventDefault(); } catch (x) {} if (w === me) fail(); };
    w.onmessage = e => { if (w === me) String(e.data).split('\n').forEach(line); };
    timer = setTimeout(() => { if (w === me && SF.state === 'loading') fail(); }, 25000);
    send('uci');
  }
  function start(job) {
    SF.cur = job; SF.next = null; job.last = null; job.stopping = false;
    send('position startpos' + (job.moves.length ? ' moves ' + job.moves.join(' ') : ''));
    send('go ' + job.go);
  }
  function line(l) {
    if (l === 'uciok') {
      if (SF.threads > 1) send('setoption name Threads value ' + SF.threads);
      send('setoption name Hash value ' + (SF.threads > 1 ? 128 : 64));
      send('isready'); return;
    }
    if (l === 'readyok') { clearTimeout(timer); setState('ready'); if (SF.next) start(SF.next); return; }
    const job = SF.cur; if (!job) return;
    if (l.startsWith('info ')) {
      if (/ (lower|upper)bound /.test(l)) return;
      const m = l.match(/ depth (\d+) .*score (cp|mate) (-?\d+)(?:.* nodes (\d+))?(?:.* nps (\d+))?.* pv (.+)$/); if (!m) return;
      job.last = { depth: +m[1], [m[2]]: +m[3], nodes: +m[4] || 0, nps: +m[5] || 0, pv: m[6].trim().split(/\s+/) };
      if (!job.dead && job.onInfo) job.onInfo(job.last);
    } else if (l.startsWith('bestmove')) {
      SF.cur = null; const next = SF.next;
      if (next) start(next); // primeiro a tarefa nova, para não perder tempo
      if (job.onDone) job.onDone(job.last, l.split(' ')[1], !!job.dead);
    }
  }
  SF.load = () => { if (SF.state === 'off') load(); };
  SF.stop = () => { SF.next = null; const c = SF.cur; if (c) { c.dead = true; if (!c.stopping) { c.stopping = true; send('stop'); } } };
  SF.run = job => {
    if (SF.state === 'off') load();
    if (SF.state === 'fail') return false;
    if (SF.state === 'loading') { SF.next = job; return true; }
    if (SF.cur) { SF.stop(); SF.next = job; } else start(job);
    return true;
  };
  g.SF = SF;
})(window);
