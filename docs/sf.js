/* Ponte com o Stockfish 19 (WebAssembly, pasta stockfish/). Uma tarefa por vez, por comandos UCI.
 * SF.run({ moves: ['e2e4', ...], go: 'movetime 10000' | 'infinite', onInfo(i), onDone(i, uci) }) — interrompe a tarefa atual.
 * i = { depth, cp | mate (do lado a jogar), nodes, nps, pv: [uci] } */
(function (g) {
  'use strict';
  const isolated = !!g.crossOriginIsolated && typeof SharedArrayBuffer !== 'undefined';
  const hc = navigator.hardwareConcurrency || 2;
  const TH = hc >= 8 ? 6 : hc > 2 ? Math.min(4, hc - 1) : 1; // núcleos usados
  const HASH = (navigator.deviceMemory || 4) >= 8 ? 256 : 128;
  // versão completa (rede neural grande, 95 MB): baixada em partes e guardada no aparelho; as leves vêm com o app
  const FULL = { url: 'stockfish/stockfish-19.js', wasm: 'stockfish/stockfish-19.wasm', parts: 10, bytes: 99076105, sha: 'a599d78d72e0722d8895be84aca8b492d12e8bba3cdfcbcbc4a64017888c6667', cache: 'xadrez-sf19-completo' };
  const FULL_ITEM = [FULL.url, TH, true];
  const list = (isolated ? [['stockfish/stockfish-19-lite.js', TH]] : []).concat([['stockfish/stockfish-19-lite-single.js', 1]]);
  const SF = { state: 'off', full: false, threads: 1, cur: null, next: null, onState: null, dl: { state: isolated ? 'verificando' : 'indisponivel', pct: 0 }, onDl: null };
  let w = null, timer = 0, upgrade = false;
  const TRY = 'xadrez.sfcompleto.tentativas'; // se a página cair 2 vezes ao abrir a versão completa (falta de memória), volta para a leve
  const tries = v => { try { if (v === undefined) return +(localStorage.getItem(TRY) || 0); localStorage.setItem(TRY, v); } catch (e) {} return 0; };
  const send = s => w.postMessage(s);
  function setState(s) { SF.state = s; if (SF.onState) SF.onState(s); }
  function fail() {
    clearTimeout(timer); if (w) { try { w.terminate(); } catch (e) {} } w = null;
    const lost = SF.next || SF.cur; SF.cur = null; SF.next = lost && !lost.dead ? lost : null;
    const bad = list.shift(); if (bad && bad[2]) { tries(2); dl('falhou-abrir'); }
    if (list.length) load(); else { SF.next = null; setState('fail'); }
  }
  function load() {
    setState('loading');
    const [url, th, full] = list[0]; SF.threads = th; SF.full = !!full; if (full) tries(tries() + 1);
    try { w = new Worker(url); } catch (e) { fail(); return; }
    const me = w;
    w.onerror = e => { try { e.preventDefault(); } catch (x) {} if (w === me) fail(); };
    w.onmessage = e => { if (w === me) String(e.data).split('\n').forEach(line); };
    timer = setTimeout(() => { if (w === me && SF.state === 'loading') fail(); }, full ? 60000 : 25000);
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
      send('setoption name Hash value ' + (isolated ? HASH : 64));
      send('isready'); return;
    }
    if (l === 'readyok') { clearTimeout(timer); if (SF.full) { tries(0); dl('pronta'); } setState('ready'); if (SF.next) start(SF.next); return; }
    const job = SF.cur; if (!job) return;
    if (l.startsWith('info ')) {
      if (/ (lower|upper)bound /.test(l)) return;
      const m = l.match(/ depth (\d+) .*score (cp|mate) (-?\d+)(?:.* nodes (\d+))?(?:.* nps (\d+))?.* pv (.+)$/); if (!m) return;
      job.last = { full: SF.full, depth: +m[1], [m[2]]: +m[3], nodes: +m[4] || 0, nps: +m[5] || 0, pv: m[6].trim().split(/\s+/) };
      if (!job.dead && job.onInfo) job.onInfo(job.last);
    } else if (l.startsWith('bestmove')) {
      SF.cur = null; const next = SF.next;
      if (next && !trySwap(next)) start(next); // primeiro a tarefa nova, para não perder tempo
      if (job.onDone) job.onDone(job.last, l.split(' ')[1], !!job.dead);
      if (!SF.cur && !SF.next) trySwap(null);
    }
  }
  // troca para a versão completa num momento em que ninguém espera a resposta (parado ou na vez do adversário)
  function trySwap(job) {
    if (!upgrade || SF.state !== 'ready' || (job && job.go !== 'infinite')) return false;
    upgrade = false; list.unshift(FULL_ITEM);
    const old = w; w = null; try { old.postMessage('quit'); old.terminate(); } catch (e) {}
    SF.cur = null; SF.next = job; load(); return true;
  }
  function dl(state, pct) { SF.dl = { state, pct: pct || 0 }; if (SF.onDl) SF.onDl(SF.dl); }
  const wasmUrl = () => new URL(FULL.wasm, location.href).href;
  SF.download = async () => {
    if (SF.dl.state === 'baixando' || SF.full) return;
    try {
      dl('baixando', 0); tries(0);
      try { if (navigator.storage && navigator.storage.persist) navigator.storage.persist().catch(() => {}); } catch (e) {}
      const c = await caches.open(FULL.cache), blobs = []; let got = 0;
      const swapNow = () => { dl('abrindo'); upgrade = true; if (SF.state === 'ready' && (!SF.cur || SF.cur.go === 'infinite')) { const j = SF.cur; if (j && j.onDone) j.onDone(j.last, '', true); trySwap(j); } };
      if (await c.match(wasmUrl())) { swapNow(); return; } // já baixada
      for (let i = 0; i < FULL.parts; i++) {
        const u = new URL('stockfish/completo/parte-' + String(i).padStart(2, '0') + '.bin', location.href).href;
        let r = await c.match(u), b;
        if (r) { b = await r.blob(); got += b.size; }
        else {
          r = await fetch(u); if (!r.ok) throw new Error('http ' + r.status);
          const rd = r.body.getReader(), chunks = [];
          for (;;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); got += value.length; const p = Math.floor(got / FULL.bytes * 100); if (p !== SF.dl.pct) dl('baixando', p); }
          b = new Blob(chunks); await c.put(u, new Response(b));
        }
        blobs.push(b); dl('baixando', Math.floor(got / FULL.bytes * 100));
      }
      const all = new Blob(blobs, { type: 'application/wasm' });
      const sha = [...new Uint8Array(await crypto.subtle.digest('SHA-256', await all.arrayBuffer()))].map(x => x.toString(16).padStart(2, '0')).join('');
      const clear = async () => { for (const k of await c.keys()) if (k.url.includes('/completo/')) await c.delete(k); };
      if (sha !== FULL.sha) { await clear(); throw new Error('arquivo corrompido'); }
      await clear(); await c.put(wasmUrl(), new Response(all, { headers: { 'Content-Type': 'application/wasm', 'Content-Length': String(all.size) } }));
      swapNow();
    } catch (e) { console.warn('download do Stockfish completo:', e); dl('erro', SF.dl.pct); }
  };
  SF.load = async () => {
    if (SF.state !== 'off') return;
    setState('loading');
    if (isolated) {
      let have = false; try { have = !!(await caches.match(wasmUrl())); } catch (e) {}
      if (have && tries() < 2) { list.unshift(FULL_ITEM); dl('abrindo'); }
      else if (have) dl('falhou-abrir');
      else { const n = navigator.connection || {}; if (n.saveData || n.type === 'cellular') dl('perguntar'); else setTimeout(SF.download, 3000); }
    }
    load();
  };
  SF.stop = () => { SF.next = null; const c = SF.cur; if (c) { c.dead = true; if (!c.stopping) { c.stopping = true; send('stop'); } } };
  SF.run = job => {
    if (SF.state === 'off') SF.load();
    if (SF.state === 'fail') return false;
    if (SF.state === 'loading') { SF.next = job; return true; }
    if (SF.cur) { SF.stop(); SF.next = job; } else start(job);
    return true;
  };
  g.SF = SF;
})(window);
