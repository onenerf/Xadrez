/* Motor de xadrez: tabuleiro 0x88, busca alfa-beta com aprofundamento iterativo,
 * tabela de transposição, lance nulo, redução de lances tardios e quiescência.
 * Funciona no navegador, num Web Worker e no Node. Sem dependências.
 * Peças: 1 peão, 2 cavalo, 3 bispo, 4 torre, 5 dama, 6 rei; brancas positivas, pretas negativas.
 * Casa 0x88 = linha*16 + coluna, linha 0 = 1ª fileira (brancas). Lado: 1 brancas, -1 pretas.
 * Lance (inteiro): de | para<<7 | promoção<<14 | marcas<<17
 * marcas: 1 en passant, 2 roque, 4 avanço duplo, 8 captura, 16 promoção.
 */
(function (global) {
  'use strict';
  const WIN = 30000, MATE_TH = 29000, INF = 32000, MAXPLY = 100, MAXM = 256;
  const NDIR = [33, 31, 18, 14, -33, -31, -18, -14], KDIR = [1, -1, 16, -16, 15, 17, -15, -17];
  const BDIR = [15, 17, -15, -17], RDIR = [1, -1, 16, -16];
  const START = 'rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1';
  const VAL = [0, 100, 320, 330, 500, 900, 0];
  const PH = [0, 0, 1, 1, 2, 4, 0];
  const FILES = 'abcdefgh';

  // tabelas por casa (do ponto de vista das brancas, da 8ª fileira para a 1ª)
  const SRC = {
    1: [0, 0, 0, 0, 0, 0, 0, 0, 50, 50, 50, 50, 50, 50, 50, 50, 10, 10, 20, 30, 30, 20, 10, 10, 5, 5, 10, 25, 25, 10, 5, 5, 0, 0, 0, 20, 20, 0, 0, 0, 5, -5, -10, 0, 0, -10, -5, 5, 5, 10, 10, -20, -20, 10, 10, 5, 0, 0, 0, 0, 0, 0, 0, 0],
    2: [-50, -40, -30, -30, -30, -30, -40, -50, -40, -20, 0, 0, 0, 0, -20, -40, -30, 0, 10, 15, 15, 10, 0, -30, -30, 5, 15, 20, 20, 15, 5, -30, -30, 0, 15, 20, 20, 15, 0, -30, -30, 5, 10, 15, 15, 10, 5, -30, -40, -20, 0, 5, 5, 0, -20, -40, -50, -40, -30, -30, -30, -30, -40, -50],
    3: [-20, -10, -10, -10, -10, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 10, 10, 5, 0, -10, -10, 5, 5, 10, 10, 5, 5, -10, -10, 0, 10, 10, 10, 10, 0, -10, -10, 10, 10, 10, 10, 10, 10, -10, -10, 5, 0, 0, 0, 0, 5, -10, -20, -10, -10, -10, -10, -10, -10, -20],
    4: [0, 0, 0, 0, 0, 0, 0, 0, 5, 10, 10, 10, 10, 10, 10, 5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, -5, 0, 0, 0, 0, 0, 0, -5, 0, 0, 0, 5, 5, 0, 0, 0],
    5: [-20, -10, -10, -5, -5, -10, -10, -20, -10, 0, 0, 0, 0, 0, 0, -10, -10, 0, 5, 5, 5, 5, 0, -10, -5, 0, 5, 5, 5, 5, 0, -5, 0, 0, 5, 5, 5, 5, 0, -5, -10, 5, 5, 5, 5, 5, 0, -10, -10, 0, 5, 0, 0, 0, 0, -10, -20, -10, -10, -5, -5, -10, -10, -20],
    6: [-30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -30, -40, -40, -50, -50, -40, -40, -30, -20, -30, -30, -40, -40, -30, -30, -20, -10, -20, -20, -20, -20, -20, -20, -10, 20, 20, 0, 0, 0, 0, 20, 20, 20, 30, 10, 0, 0, 10, 30, 20],
    7: [-50, -40, -30, -20, -20, -30, -40, -50, -30, -20, -10, 0, 0, -10, -20, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 30, 40, 40, 30, -10, -30, -30, -10, 20, 30, 30, 20, -10, -30, -30, -30, 0, 0, 0, 0, -30, -30, -50, -30, -30, -30, -30, -30, -30, -50],
  };
  const MG = new Int16Array(13 * 128), EG = new Int16Array(13 * 128);
  for (let t = 1; t <= 6; t++) {
    const ms = SRC[t], es = t === 6 ? SRC[7] : SRC[t], ev = t === 1 ? 110 : VAL[t];
    for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const sq = r * 16 + f, iw = (7 - r) * 8 + f, ib = r * 8 + f;
      MG[(t + 6) * 128 + sq] = VAL[t] + ms[iw]; EG[(t + 6) * 128 + sq] = ev + es[iw];
      MG[(6 - t) * 128 + sq] = -(VAL[t] + ms[ib]); EG[(6 - t) * 128 + sq] = -(ev + es[ib]);
    }
  }
  const PASS_MG = [0, 5, 10, 15, 25, 40, 60, 0], PASS_EG = [0, 10, 20, 35, 55, 85, 120, 0];
  const CR = new Uint8Array(128).fill(15);
  CR[0] = 13; CR[7] = 14; CR[4] = 12; CR[112] = 7; CR[119] = 11; CR[116] = 3;

  function prng(seed) { return function () { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0); }; }
  const rnd = prng(0x2545F491);
  const Z1 = new Int32Array(13 * 128), Z2 = new Int32Array(13 * 128);
  for (let i = 0; i < Z1.length; i++) { Z1[i] = rnd() | 0; Z2[i] = rnd() | 0; }
  const ZC1 = new Int32Array(16), ZC2 = new Int32Array(16), ZE1 = new Int32Array(8), ZE2 = new Int32Array(8);
  for (let i = 0; i < 16; i++) { ZC1[i] = rnd() | 0; ZC2[i] = rnd() | 0; }
  for (let i = 0; i < 8; i++) { ZE1[i] = rnd() | 0; ZE2[i] = rnd() | 0; }
  const ZS1 = rnd() | 0, ZS2 = rnd() | 0;

  const to64 = s => (s >> 4) * 8 + (s & 7), to88 = s => (s >> 3) * 16 + (s & 7);
  const mFrom = m => to64(m & 127), mTo = m => to64((m >> 7) & 127), mPromo = m => (m >> 14) & 7, mFlags = m => m >>> 17;
  const sqName = s => FILES[s & 7] + ((s >> 3) + 1);
  const uci = m => sqName(mFrom(m)) + sqName(mTo(m)) + (mPromo(m) ? ' pnbrqk'[mPromo(m)] : '');

  function createEngine(opts) {
    opts = opts || {};
    const TT_BITS = opts.ttBits || 20, TT_MASK = (1 << TT_BITS) - 1;
    const b = new Int8Array(128), cnt = new Int8Array(13), kingSq = [4, 116];
    let side = 1, castle = 0, ep = -1, half = 0, h1 = 0, h2 = 0, gamePly = 0;
    const HMAX = 2048;
    const hh1 = new Int32Array(HMAX), hh2 = new Int32Array(HMAX); let hp = 0;
    const uCap = new Int8Array(HMAX), uCastle = new Uint8Array(HMAX), uEp = new Int16Array(HMAX), uHalf = new Int16Array(HMAX), uH1 = new Int32Array(HMAX), uH2 = new Int32Array(HMAX); let up = 0;
    const MV = new Int32Array(MAXPLY * MAXM), MSC = new Int32Array(MAXPLY * MAXM);
    const ttK1 = new Int32Array(TT_MASK + 1), ttK2 = new Int32Array(TT_MASK + 1), ttMv = new Int32Array(TT_MASK + 1), ttSc = new Int16Array(TT_MASK + 1), ttDp = new Int8Array(TT_MASK + 1), ttFl = new Uint8Array(TT_MASK + 1);
    const killer1 = new Int32Array(MAXPLY), killer2 = new Int32Array(MAXPLY), hist = new Int32Array(128 * 128);

    function xorP(p, sq) { const i = (p + 6) * 128 + sq; h1 ^= Z1[i]; h2 ^= Z2[i]; }
    function computeHash() {
      h1 = 0; h2 = 0;
      for (let sq = 0; sq < 128; sq++) if (!(sq & 0x88) && b[sq]) xorP(b[sq], sq);
      h1 ^= ZC1[castle]; h2 ^= ZC2[castle];
      if (ep >= 0) { h1 ^= ZE1[ep & 7]; h2 ^= ZE2[ep & 7]; }
      if (side < 0) { h1 ^= ZS1; h2 ^= ZS2; }
    }

    function loadFen(fen) {
      const parts = (fen || START).trim().split(/\s+/);
      b.fill(0); cnt.fill(0);
      let r = 7, f = 0;
      for (const ch of parts[0]) {
        if (ch === '/') { r--; f = 0; continue; }
        if (ch >= '1' && ch <= '8') { f += +ch; continue; }
        const t = ' pnbrqk'.indexOf(ch.toLowerCase()), p = ch === ch.toUpperCase() ? t : -t, sq = r * 16 + f;
        b[sq] = p; cnt[p + 6]++; if (t === 6) kingSq[p > 0 ? 0 : 1] = sq; f++;
      }
      side = parts[1] === 'b' ? -1 : 1;
      castle = 0; const c = parts[2] || '-';
      if (c.includes('K')) castle |= 1; if (c.includes('Q')) castle |= 2; if (c.includes('k')) castle |= 4; if (c.includes('q')) castle |= 8;
      ep = parts[3] && parts[3] !== '-' ? (parts[3].charCodeAt(1) - 49) * 16 + (parts[3].charCodeAt(0) - 97) : -1;
      half = +(parts[4] || 0); gamePly = 0; up = 0; hp = 0;
      computeHash(); hh1[hp] = h1; hh2[hp] = h2; hp++;
    }

    function attacked(sq, by) {
      let s;
      if (by > 0) { s = sq - 15; if (!(s & 0x88) && b[s] === 1) return true; s = sq - 17; if (!(s & 0x88) && b[s] === 1) return true; }
      else { s = sq + 15; if (!(s & 0x88) && b[s] === -1) return true; s = sq + 17; if (!(s & 0x88) && b[s] === -1) return true; }
      const n = 2 * by, k = 6 * by, bi = 3 * by, ro = 4 * by, q = 5 * by;
      for (let i = 0; i < 8; i++) {
        s = sq + NDIR[i]; if (!(s & 0x88) && b[s] === n) return true;
        s = sq + KDIR[i]; if (!(s & 0x88) && b[s] === k) return true;
      }
      for (let i = 0; i < 4; i++) {
        let d = BDIR[i]; s = sq + d;
        while (!(s & 0x88)) { const p = b[s]; if (p) { if (p === bi || p === q) return true; break; } s += d; }
        d = RDIR[i]; s = sq + d;
        while (!(s & 0x88)) { const p = b[s]; if (p) { if (p === ro || p === q) return true; break; } s += d; }
      }
      return false;
    }
    const inCheck = () => attacked(kingSq[side > 0 ? 0 : 1], -side);

    // ---- gerador de lances (pseudo-legais; a legalidade é vista ao fazer o lance) ----
    let gBase = 0, gN = 0;
    function add(f, t, pr, fl) { MV[gBase + gN++] = f | (t << 7) | (pr << 14) | (fl << 17); }
    function addPawn(f, t, fl, prow, capsOnly) {
      if ((t >> 4) === prow) { add(f, t, 5, fl | 16); if (!capsOnly) { add(f, t, 2, fl | 16); add(f, t, 4, fl | 16); add(f, t, 3, fl | 16); } }
      else add(f, t, 0, fl);
    }
    function genMoves(ply, capsOnly) {
      gBase = ply * MAXM; gN = 0;
      const us = side;
      for (let sq = 0; sq < 120; sq++) {
        if (sq & 0x88) { sq += 7; continue; }
        const p = b[sq]; if (p * us <= 0) continue;
        const t = p * us;
        if (t === 1) {
          const fwd = 16 * us, prow = us > 0 ? 7 : 0, srow = us > 0 ? 1 : 6;
          let to = sq + fwd;
          if (!(to & 0x88) && b[to] === 0) {
            if ((to >> 4) === prow) addPawn(sq, to, 0, prow, capsOnly);
            else if (!capsOnly) { add(sq, to, 0, 0); if ((sq >> 4) === srow && b[to + fwd] === 0) add(sq, to + fwd, 0, 4); }
          }
          for (let k = 0; k < 2; k++) {
            to = sq + fwd + (k ? 1 : -1); if (to & 0x88) continue;
            if (b[to] * us < 0) addPawn(sq, to, 8, prow, capsOnly);
            else if (to === ep) add(sq, to, 0, 9);
          }
        } else if (t === 2 || t === 6) {
          const D = t === 2 ? NDIR : KDIR;
          for (let i = 0; i < 8; i++) {
            const to = sq + D[i]; if (to & 0x88) continue;
            const q = b[to]; if (q * us > 0) continue;
            if (q) add(sq, to, 0, 8); else if (!capsOnly) add(sq, to, 0, 0);
          }
          if (t === 6 && !capsOnly) {
            if (us > 0 && sq === 4) {
              if ((castle & 1) && !b[5] && !b[6] && b[7] === 4 && !attacked(4, -1) && !attacked(5, -1) && !attacked(6, -1)) add(4, 6, 0, 2);
              if ((castle & 2) && !b[3] && !b[2] && !b[1] && b[0] === 4 && !attacked(4, -1) && !attacked(3, -1) && !attacked(2, -1)) add(4, 2, 0, 2);
            } else if (us < 0 && sq === 116) {
              if ((castle & 4) && !b[117] && !b[118] && b[119] === -4 && !attacked(116, 1) && !attacked(117, 1) && !attacked(118, 1)) add(116, 118, 0, 2);
              if ((castle & 8) && !b[115] && !b[114] && !b[113] && b[112] === -4 && !attacked(116, 1) && !attacked(115, 1) && !attacked(114, 1)) add(116, 114, 0, 2);
            }
          }
        } else {
          const D = t === 3 ? BDIR : t === 4 ? RDIR : KDIR;
          for (let i = 0; i < D.length; i++) {
            const d = D[i]; let to = sq + d;
            while (!(to & 0x88)) {
              const q = b[to];
              if (q) { if (q * us < 0) add(sq, to, 0, 8); break; }
              if (!capsOnly) add(sq, to, 0, 0);
              to += d;
            }
          }
        }
      }
      return gN;
    }

    // ---- fazer / desfazer ----
    function mvRook(a, c) { const r = b[a]; b[c] = r; b[a] = 0; xorP(r, a); xorP(r, c); }
    function makeMove(m) {
      const from = m & 127, to = (m >> 7) & 127, pr = (m >> 14) & 7, fl = m >>> 17;
      const p = b[from], us = side, cap = b[to];
      uCap[up] = cap; uCastle[up] = castle; uEp[up] = ep; uHalf[up] = half; uH1[up] = h1; uH2[up] = h2; up++;
      if (ep >= 0) { h1 ^= ZE1[ep & 7]; h2 ^= ZE2[ep & 7]; }
      h1 ^= ZC1[castle]; h2 ^= ZC2[castle];
      if (cap) { xorP(cap, to); cnt[cap + 6]--; }
      xorP(p, from); b[from] = 0;
      let np = p;
      if (pr) { np = pr * us; cnt[p + 6]--; cnt[np + 6]++; }
      b[to] = np; xorP(np, to);
      if (fl & 1) { const cs = to - 16 * us; uCap[up - 1] = b[cs]; xorP(b[cs], cs); cnt[b[cs] + 6]--; b[cs] = 0; }
      if (fl & 2) { if (to === 6) mvRook(7, 5); else if (to === 2) mvRook(0, 3); else if (to === 118) mvRook(119, 117); else mvRook(112, 115); }
      if (p === 6 * us) kingSq[us > 0 ? 0 : 1] = to;
      castle &= CR[from] & CR[to];
      h1 ^= ZC1[castle]; h2 ^= ZC2[castle];
      ep = (fl & 4) ? from + 16 * us : -1;
      if (ep >= 0) { h1 ^= ZE1[ep & 7]; h2 ^= ZE2[ep & 7]; }
      half = (cap || p === us || (fl & 1)) ? 0 : half + 1;
      side = -us; h1 ^= ZS1; h2 ^= ZS2;
      hh1[hp] = h1; hh2[hp] = h2; hp++;
      return !attacked(kingSq[us > 0 ? 0 : 1], side);
    }
    function unmakeMove(m) {
      hp--; up--;
      side = -side; const us = side;
      const from = m & 127, to = (m >> 7) & 127, pr = (m >> 14) & 7, fl = m >>> 17;
      let p = b[to];
      if (pr) { cnt[p + 6]--; p = us; cnt[p + 6]++; }
      b[from] = p;
      if (fl & 1) { b[to] = 0; const cs = to - 16 * us; b[cs] = uCap[up]; cnt[uCap[up] + 6]++; }
      else { b[to] = uCap[up]; if (uCap[up]) cnt[uCap[up] + 6]++; }
      if (fl & 2) {
        if (to === 6) { b[7] = b[5]; b[5] = 0; } else if (to === 2) { b[0] = b[3]; b[3] = 0; }
        else if (to === 118) { b[119] = b[117]; b[117] = 0; } else { b[112] = b[115]; b[115] = 0; }
      }
      if (p === 6 * us) kingSq[us > 0 ? 0 : 1] = from;
      castle = uCastle[up]; ep = uEp[up]; half = uHalf[up]; h1 = uH1[up]; h2 = uH2[up];
    }
    function makeNull() {
      uCastle[up] = castle; uEp[up] = ep; uHalf[up] = half; uH1[up] = h1; uH2[up] = h2; up++;
      if (ep >= 0) { h1 ^= ZE1[ep & 7]; h2 ^= ZE2[ep & 7]; }
      ep = -1; half = 0; side = -side; h1 ^= ZS1; h2 ^= ZS2;
      hh1[hp] = h1; hh2[hp] = h2; hp++;
    }
    function unmakeNull() { hp--; up--; side = -side; ep = uEp[up]; half = uHalf[up]; h1 = uH1[up]; h2 = uH2[up]; castle = uCastle[up]; }

    // ---- regras de empate ----
    function isRep() {
      const lim = hp - 1 - half;
      for (let i = hp - 3; i >= 0 && i >= lim; i -= 2) if (hh1[i] === h1 && hh2[i] === h2) return true;
      return false;
    }
    function repCount() {
      let c = 0; const lim = hp - 1 - half;
      for (let i = hp - 3; i >= 0 && i >= lim; i -= 2) if (hh1[i] === h1 && hh2[i] === h2) c++;
      return c;
    }
    function insufficient() {
      if (cnt[7] || cnt[5] || cnt[10] || cnt[2] || cnt[11] || cnt[1]) return false;
      return cnt[8] + cnt[9] + cnt[4] + cnt[3] <= 1;
    }
    const hasPieces = us => us > 0 ? (cnt[8] + cnt[9] + cnt[10] + cnt[11]) > 0 : (cnt[4] + cnt[3] + cnt[2] + cnt[1]) > 0;

    // ---- avaliação ----
    const wMin = new Int8Array(10), bMax = new Int8Array(10), wC = new Int8Array(10), bC = new Int8Array(10);
    const pawns = new Int16Array(16), rooks = new Int16Array(10);
    function evaluate() {
      let mg = 0, eg = 0, ph = 0, wb = 0, bb = 0, np = 0, nr = 0;
      wMin.fill(8); bMax.fill(-1); wC.fill(0); bC.fill(0);
      for (let sq = 0; sq < 120; sq++) {
        if (sq & 0x88) { sq += 7; continue; }
        const p = b[sq]; if (!p) continue;
        const i = (p + 6) * 128 + sq; mg += MG[i]; eg += EG[i];
        const t = p > 0 ? p : -p; ph += PH[t];
        if (t === 1) {
          const r = sq >> 4, f = (sq & 7) + 1;
          if (p > 0) { wC[f]++; if (r < wMin[f]) wMin[f] = r; } else { bC[f]++; if (r > bMax[f]) bMax[f] = r; }
          if (np < 16) pawns[np++] = sq * (p > 0 ? 1 : -1) + (p > 0 ? 0 : -1000);
        } else if (t >= 2 && t <= 5) {
          let c = 0;
          if (t === 2) { for (let k = 0; k < 8; k++) { const s = sq + NDIR[k]; if (!(s & 0x88) && b[s] * p <= 0) c++; } }
          else {
            const D = t === 3 ? BDIR : t === 4 ? RDIR : KDIR;
            for (let k = 0; k < D.length; k++) { const d = D[k]; let s = sq + d; while (!(s & 0x88)) { const q = b[s]; if (q) { if (q * p < 0) c++; break; } c++; s += d; } }
          }
          let vm, ve;
          if (t === 2) { vm = 4 * c; ve = 4 * c; } else if (t === 3) { vm = 5 * c; ve = 5 * c; if (p > 0) wb++; else bb++; }
          else if (t === 4) { vm = 2 * c; ve = 4 * c; if (nr < 10) rooks[nr++] = p > 0 ? sq : -sq - 1; } else { vm = c; ve = 2 * c; }
          if (p > 0) { mg += vm; eg += ve; } else { mg -= vm; eg -= ve; }
        }
      }
      // estrutura de peões
      for (let k = 0; k < np; k++) {
        let v = pawns[k];
        if (v >= 0) {
          const sq = v, r = sq >> 4, f = (sq & 7) + 1;
          if (bMax[f - 1] <= r && bMax[f] <= r && bMax[f + 1] <= r) { mg += PASS_MG[r]; eg += PASS_EG[r]; }
          if (!wC[f - 1] && !wC[f + 1]) { mg -= 12; eg -= 15; }
        } else {
          const sq = -(v + 1000), r = sq >> 4, f = (sq & 7) + 1;
          if (wMin[f - 1] >= r && wMin[f] >= r && wMin[f + 1] >= r) { mg -= PASS_MG[7 - r]; eg -= PASS_EG[7 - r]; }
          if (!bC[f - 1] && !bC[f + 1]) { mg += 12; eg += 15; }
        }
      }
      for (let f = 1; f <= 8; f++) {
        if (wC[f] > 1) { mg -= 10 * (wC[f] - 1); eg -= 20 * (wC[f] - 1); }
        if (bC[f] > 1) { mg += 10 * (bC[f] - 1); eg += 20 * (bC[f] - 1); }
      }
      for (let k = 0; k < nr; k++) {
        const v = rooks[k], white = v >= 0, sq = white ? v : -v - 1, f = (sq & 7) + 1;
        const own = white ? wC[f] : bC[f], opp = white ? bC[f] : wC[f];
        let a = 0, e = 0;
        if (!own && !opp) { a = 20; e = 10; } else if (!own) { a = 10; e = 5; }
        if (white) { mg += a; eg += e; } else { mg -= a; eg -= e; }
      }
      if (wb >= 2) { mg += 30; eg += 50; }
      if (bb >= 2) { mg -= 30; eg -= 50; }
      // abrigo do rei
      for (let c = 0; c < 2; c++) {
        const ks = kingSq[c], kr = ks >> 4, kf = ks & 7, sg = c === 0 ? 1 : -1, rel = c === 0 ? kr : 7 - kr;
        if (rel > 1) continue;
        let s = 0;
        for (let x = kf - 1; x <= kf + 1; x++) {
          if (x < 0 || x > 7) continue;
          const r1 = kr + sg, r2 = kr + 2 * sg;
          if (b[r1 * 16 + x] === sg) s += 12; else if (r2 >= 0 && r2 <= 7 && b[r2 * 16 + x] === sg) s += 6; else s -= 10;
        }
        mg += sg * s;
      }
      if (ph > 24) ph = 24;
      let sc = ((mg * ph + eg * (24 - ph)) / 24) | 0;
      // finais: material sem peões e vantagem pequena tende ao empate; vantagem grande empurra o rei para a borda
      const wNP = cnt[8] * 320 + cnt[9] * 330 + cnt[10] * 500 + cnt[11] * 900, bNP = cnt[4] * 320 + cnt[3] * 330 + cnt[2] * 500 + cnt[1] * 900;
      if (sc > 0 && cnt[7] === 0 && wNP - bNP < 400) sc = (sc / 4) | 0;
      if (sc < 0 && cnt[5] === 0 && bNP - wNP < 400) sc = (sc / 4) | 0;
      const mop = (win, lose) => {
        const lk = kingSq[lose], wk = kingSq[win], r = lk >> 4, f = lk & 7;
        const cmd = (r < 4 ? 3 - r : r - 4) + (f < 4 ? 3 - f : f - 4);
        const dist = Math.abs((lk >> 4) - (wk >> 4)) + Math.abs((lk & 7) - (wk & 7));
        return 10 * cmd + 4 * (14 - dist);
      };
      if (cnt[5] === 0 && wNP - bNP >= 400) sc += mop(0, 1);
      if (cnt[7] === 0 && bNP - wNP >= 400) sc -= mop(1, 0);
      sc += 10 * side;
      return sc * side;
    }

    // ---- busca ----
    let nodes = 0, stopFlag = false, deadline = 0, selDepth = 0;
    const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
    function checkTime() { if (deadline && now() >= deadline) stopFlag = true; }

    function scoreMoves(ply, n, ttm) {
      const base = ply * MAXM, k1 = killer1[ply], k2 = killer2[ply];
      for (let i = 0; i < n; i++) {
        const m = MV[base + i], fl = m >>> 17;
        let s;
        if (m === ttm) s = 1 << 30;
        else if (fl & 8) {
          const vt = (fl & 1) ? 1 : Math.abs(b[(m >> 7) & 127]), at = Math.abs(b[m & 127]);
          s = (1 << 24) + vt * 100 - at + ((m >> 14) & 7) * 10;
        } else if ((m >> 14) & 7) s = (1 << 23) + ((m >> 14) & 7);
        else if (m === k1) s = (1 << 22);
        else if (m === k2) s = (1 << 22) - 1;
        else s = hist[(m & 127) * 128 + ((m >> 7) & 127)];
        MSC[base + i] = s;
      }
    }
    function pick(base, i, n) {
      let bi = i, bs = MSC[base + i];
      for (let j = i + 1; j < n; j++) if (MSC[base + j] > bs) { bs = MSC[base + j]; bi = j; }
      if (bi !== i) { const t = MV[base + i]; MV[base + i] = MV[base + bi]; MV[base + bi] = t; MSC[base + bi] = MSC[base + i]; MSC[base + i] = bs; }
      return MV[base + i];
    }

    function qsearch(alpha, beta, ply) {
      if ((++nodes & 2047) === 0) checkTime();
      if (stopFlag) return 0;
      if (ply > selDepth) selDepth = ply;
      const sp = evaluate();
      if (sp >= beta || ply >= MAXPLY - 2) return sp;
      if (sp > alpha) alpha = sp;
      const n = genMoves(ply, true), base = ply * MAXM;
      scoreMoves(ply, n, 0);
      let best = sp;
      for (let i = 0; i < n; i++) {
        const m = pick(base, i, n), fl = m >>> 17;
        if (!(fl & 16)) { const vt = (fl & 1) ? 1 : Math.abs(b[(m >> 7) & 127]); if (sp + VAL[vt] + 200 < alpha) continue; }
        if (!makeMove(m)) { unmakeMove(m); continue; }
        const s = -qsearch(-beta, -alpha, ply + 1);
        unmakeMove(m);
        if (stopFlag) return 0;
        if (s > best) { best = s; if (s > alpha) { alpha = s; if (s >= beta) break; } }
      }
      return best;
    }

    function search(depth, alpha, beta, ply, pv, nullOk) {
      if ((++nodes & 2047) === 0) checkTime();
      if (stopFlag) return 0;
      if (ply > selDepth) selDepth = ply;
      if (half >= 100 || isRep() || insufficient()) return 0;
      const ma = -WIN + ply; if (alpha < ma) { alpha = ma; if (alpha >= beta) return alpha; }
      const mb = WIN - ply - 1; if (beta > mb) { beta = mb; if (alpha >= beta) return alpha; }
      if (ply >= MAXPLY - 2) return evaluate();
      const us = side, check = attacked(kingSq[us > 0 ? 0 : 1], -us);
      if (check) depth++;
      if (depth <= 0) return qsearch(alpha, beta, ply);
      const idx = h1 & TT_MASK;
      let ttm = 0;
      if (ttK1[idx] === h1 && ttK2[idx] === h2) {
        ttm = ttMv[idx];
        if (!pv && ttDp[idx] >= depth) {
          let s = ttSc[idx];
          if (s > MATE_TH) s -= ply; else if (s < -MATE_TH) s += ply;
          const f = ttFl[idx];
          if (f === 3 || (f === 2 && s >= beta) || (f === 1 && s <= alpha)) return s;
        }
      }
      let ev = 0;
      if (!pv && !check) {
        ev = evaluate();
        if (depth <= 3 && ev - 120 * depth >= beta && Math.abs(beta) < MATE_TH) return ev;
        if (nullOk && depth >= 3 && ev >= beta && hasPieces(us)) {
          const R = depth >= 7 ? 3 : 2;
          makeNull();
          const s = -search(depth - 1 - R, -beta, -beta + 1, ply + 1, false, false);
          unmakeNull();
          if (stopFlag) return 0;
          if (s >= beta) return s >= MATE_TH ? beta : s;
        }
      }
      const futile = !pv && !check && depth <= 2 && Math.abs(alpha) < MATE_TH && ev + 150 * depth <= alpha;
      const n = genMoves(ply, false), base = ply * MAXM;
      scoreMoves(ply, n, ttm);
      let legal = 0, best = -INF, bestM = 0;
      const oldAlpha = alpha;
      for (let i = 0; i < n; i++) {
        const m = pick(base, i, n), fl = m >>> 17, quiet = !(fl & 24);
        if (!makeMove(m)) { unmakeMove(m); continue; }
        legal++;
        const gives = attacked(kingSq[side > 0 ? 0 : 1], -side);
        if (futile && legal > 1 && quiet && !gives) { unmakeMove(m); continue; }
        let s;
        if (legal === 1) s = -search(depth - 1, -beta, -alpha, ply + 1, pv, true);
        else {
          let r = 0;
          if (depth >= 3 && legal > 3 && quiet && !check && !gives && m !== killer1[ply] && m !== killer2[ply]) {
            r = 1; if (legal > 6 && depth >= 5) r = 2; if (pv && r > 0) r--;
          }
          s = -search(depth - 1 - r, -alpha - 1, -alpha, ply + 1, false, true);
          if (r && s > alpha && !stopFlag) s = -search(depth - 1, -alpha - 1, -alpha, ply + 1, false, true);
          if (s > alpha && s < beta && !stopFlag) s = -search(depth - 1, -beta, -alpha, ply + 1, true, true);
        }
        unmakeMove(m);
        if (stopFlag) return 0;
        if (s > best) {
          best = s; bestM = m;
          if (s > alpha) {
            alpha = s;
            if (s >= beta) {
              if (quiet) {
                if (m !== killer1[ply]) { killer2[ply] = killer1[ply]; killer1[ply] = m; }
                const hi = (m & 127) * 128 + ((m >> 7) & 127);
                hist[hi] += depth * depth;
                if (hist[hi] > 2000000) for (let z = 0; z < hist.length; z++) hist[z] >>= 1;
              }
              break;
            }
          }
        }
      }
      if (legal === 0) return check ? -WIN + ply : 0;
      if (best === -INF) best = alpha; // todos os lances podados
      const flag = best >= beta ? 2 : best > oldAlpha ? 3 : 1;
      if (ttDp[idx] <= depth || ttK1[idx] !== h1) {
        let s = best; if (s > MATE_TH) s += ply; else if (s < -MATE_TH) s -= ply;
        ttK1[idx] = h1; ttK2[idx] = h2; ttMv[idx] = bestM || ttm; ttSc[idx] = s; ttDp[idx] = depth; ttFl[idx] = flag;
      }
      return best;
    }

    // ---- API de partida ----
    const SP = MAXPLY - 1, SP2 = MAXPLY - 2; // níveis de rascunho do gerador fora da busca
    function legalAt(ply) {
      const n = genMoves(ply, false), out = [];
      for (let i = 0; i < n; i++) { const m = MV[ply * MAXM + i]; if (makeMove(m)) out.push(m); unmakeMove(m); }
      return out;
    }
    const legalMoves = () => legalAt(SP);
    function isLegal(m) { return legalAt(SP2).indexOf(m) >= 0; }
    function san(m, L) {
      L = L || ' PNBRQK';
      const from = m & 127, to = (m >> 7) & 127, pr = (m >> 14) & 7, fl = m >>> 17, p = b[from], t = Math.abs(p);
      let s;
      if (fl & 2) s = (to & 7) === 6 ? 'O-O' : 'O-O-O';
      else if (t === 1) { s = (fl & 8) ? FILES[from & 7] + 'x' : ''; s += sqName(to64(to)); if (pr) s += '=' + L[pr]; }
      else {
        s = L[t];
        let amb = false, sf = false, sr = false;
        for (const o of legalAt(SP2)) {
          const of = o & 127;
          if (o === m || ((o >> 7) & 127) !== to || b[of] !== p) continue;
          amb = true; if ((of & 7) === (from & 7)) sf = true; if ((of >> 4) === (from >> 4)) sr = true;
        }
        if (amb) s += !sf ? FILES[from & 7] : !sr ? String((from >> 4) + 1) : FILES[from & 7] + ((from >> 4) + 1);
        if (fl & 8) s += 'x';
        s += sqName(to64(to));
      }
      makeMove(m);
      if (inCheck()) s += legalAt(SP2).length ? '+' : '#';
      unmakeMove(m);
      return s;
    }
    function play(m) { makeMove(m); gamePly++; }
    function loadMoves(moves, fen) {
      loadFen(fen || START);
      for (const m of moves) { if (!isLegal(m)) return false; play(m); }
      return true;
    }
    function status() {
      const moves = legalMoves();
      if (!moves.length) return inCheck() ? { over: true, winner: -side, reason: 'mate' } : { over: true, winner: 0, reason: 'afogamento' };
      if (half >= 100) return { over: true, winner: 0, reason: '50 lances' };
      if (repCount() >= 2) return { over: true, winner: 0, reason: 'repetição' };
      if (insufficient()) return { over: true, winner: 0, reason: 'material insuficiente' };
      return { over: false, check: inCheck(), moves };
    }

    // ---- raiz: aprofundamento iterativo ----
    function think(o) {
      o = o || {};
      const t0 = now(); deadline = o.timeMs ? t0 + o.timeMs : 0; stopFlag = false; nodes = 0; selDepth = 0;
      for (let i = 0; i < MAXPLY; i++) { killer1[i] = 0; killer2[i] = 0; }
      for (let z = 0; z < hist.length; z++) hist[z] >>= 2;
      const root = legalAt(0);
      if (!root.length) return null;
      const idx = h1 & TT_MASK;
      if (ttK1[idx] === h1 && ttK2[idx] === h2) { const k = root.indexOf(ttMv[idx]); if (k > 0) { root.unshift(root.splice(k, 1)[0]); } }
      // ordem inicial: capturas e promoções primeiro
      if (!(ttK1[idx] === h1 && ttK2[idx] === h2)) root.sort((a, c) => ((c >>> 17) & 24) - ((a >>> 17) & 24));
      const maxD = o.maxDepth || 64;
      let info = null, bestS = 0, depthDone = 0;
      const mkInfo = (d, s, m) => {
        const el = Math.max(1, now() - t0);
        const line = pvLine(m, 8, o.letters);
        return { depth: d, selDepth, score: s, nodes, nps: Math.round(nodes * 1000 / el), timeMs: Math.round(el), best: m, nMoves: root.length, pv: line.pv, pvSan: line.san, bestEn: san(m) };
      };
      for (let d = 1; d <= maxD; d++) {
        let alpha = -INF, beta = INF, bi = -1;
        for (let i = 0; i < root.length; i++) {
          const m = root[i];
          makeMove(m);
          let s;
          if (i === 0) s = -search(d - 1, -beta, -alpha, 1, true, true);
          else {
            s = -search(d - 1, -alpha - 1, -alpha, 1, false, true);
            if (s > alpha && !stopFlag) s = -search(d - 1, -beta, -alpha, 1, true, true);
          }
          unmakeMove(m);
          if (stopFlag) break;
          if (s > alpha) { alpha = s; bi = i; }
        }
        if (stopFlag) {
          if (bi > 0 && depthDone > 0) { root.unshift(root.splice(bi, 1)[0]); bestS = alpha; info = mkInfo(depthDone, bestS, root[0]); if (o.onIter) o.onIter(info); }
          break;
        }
        if (bi > 0) root.unshift(root.splice(bi, 1)[0]);
        bestS = alpha; depthDone = d;
        const ri = h1 & TT_MASK;
        ttK1[ri] = h1; ttK2[ri] = h2; ttMv[ri] = root[0]; ttDp[ri] = d; ttFl[ri] = 3;
        ttSc[ri] = bestS;
        info = mkInfo(d, bestS, root[0]);
        if (o.onIter) o.onIter(info);
        if (root.length === 1 && d >= 1) break;
        if (Math.abs(bestS) > MATE_TH && d > (WIN - Math.abs(bestS)) + 2) break;
      }
      return info || mkInfo(0, 0, root[0]);
    }
    function pvLine(first, maxLen, L) {
      const pv = [], sans = [];
      let m = first;
      while (m && pv.length < maxLen && isLegal(m)) {
        sans.push(san(m, L)); pv.push(m); makeMove(m);
        if (isRep()) break;
        const i = h1 & TT_MASK;
        m = (ttK1[i] === h1 && ttK2[i] === h2) ? ttMv[i] : 0;
      }
      for (let k = pv.length - 1; k >= 0; k--) unmakeMove(pv[k]);
      return { pv, san: sans };
    }
    function perft(d, ply) {
      ply = ply || 0;
      const n = genMoves(ply, false); let t = 0;
      for (let i = 0; i < n; i++) { const m = MV[ply * MAXM + i]; if (makeMove(m)) t += d === 1 ? 1 : perft(d - 1, ply + 1); unmakeMove(m); }
      return t;
    }
    function pieceAt(s64) { return b[to88(s64)]; }
    function fen() {
      let s = '';
      for (let r = 7; r >= 0; r--) {
        let e = 0;
        for (let f = 0; f < 8; f++) { const p = b[r * 16 + f]; if (!p) { e++; continue; } if (e) { s += e; e = 0; } const c = ' pnbrqk'[Math.abs(p)]; s += p > 0 ? c.toUpperCase() : c; }
        if (e) s += e; if (r) s += '/';
      }
      let c = (castle & 1 ? 'K' : '') + (castle & 2 ? 'Q' : '') + (castle & 4 ? 'k' : '') + (castle & 8 ? 'q' : '');
      return s + ' ' + (side > 0 ? 'w' : 'b') + ' ' + (c || '-') + ' ' + (ep >= 0 ? sqName(to64(ep)) : '-') + ' ' + half + ' ' + (1 + (gamePly >> 1));
    }

    loadFen(START);
    return {
      loadFen, loadMoves, legalMoves, play, san, status, think, perft, evaluate, pieceAt, fen, isLegal,
      get side() { return side; }, inCheck, kingSq64: c => to64(kingSq[c > 0 ? 0 : 1]),
      stop() { stopFlag = true; },
    };
  }

  const Xadrez = { createEngine, START, WIN, MATE_TH, mFrom, mTo, mPromo, mFlags, sqName, uci };

  // ---- dentro de um Web Worker: atende pedidos de busca ----
  if (typeof WorkerGlobalScope !== 'undefined' && global instanceof WorkerGlobalScope) {
    let eng = null;
    global.onmessage = function (ev) {
      const m = ev.data;
      if (m.cmd !== 'go') return;
      if (!eng) eng = createEngine({ ttBits: 20 });
      eng.loadMoves(m.moves);
      const r = eng.think({ timeMs: m.timeMs, letters: m.letters, onIter: info => global.postMessage({ id: m.id, type: 'info', info }) });
      global.postMessage({ id: m.id, type: 'done', info: r });
    };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = Xadrez;
  else global.Xadrez = Xadrez;
})(typeof self !== 'undefined' ? self : this);
