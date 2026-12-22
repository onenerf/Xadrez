/* Motor de xadrez: tabuleiro 0x88, busca alfa-beta com aprofundamento iterativo, janelas de aspiração,
 * tabela de transposição, lance nulo, reduções logarítmicas de lances tardios, podas por contagem e futilidade,
 * extensões singulares, troca estática (SEE) e quiescência.
 * Avaliação com ~530 pesos (tabelas por casa, mobilidade, estrutura de peões, peões passados, ataque e abrigo do rei,
 * postos avançados, ameaças), ajustados pelo método Texel com 537 mil posições anotadas pelo Stockfish.
 * Memória de aprendizado: posições analisadas a fundo, consultadas em toda a busca.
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
  // pesos ajustados com posições anotadas pelo Stockfish (método Texel)
  const TUNED = {"m":[100,100,100,100,100,100,100,100,67,85,75,55,64,92,102,75,71,77,80,61,76,76,97,75,75,80,98,102,108,105,88,79,97,96,103,114,126,118,105,85,114,106,102,153,131,134,105,116,252,146,147,186,129,125,63,99,100,100,100,100,100,100,100,100,274,330,347,346,342,353,335,287,325,332,350,367,372,357,373,343,319,358,357,369,372,366,378,330,346,349,369,375,385,383,377,362,362,355,363,387,383,395,370,398,285,382,359,400,425,448,398,330,304,261,345,354,397,375,316,293,143,403,239,253,217,140,189,226,379,397,377,378,399,367,417,380,424,402,387,392,399,379,410,403,383,411,398,392,387,401,408,382,387,390,396,406,417,392,390,389,359,396,394,415,397,407,404,393,357,358,377,417,424,450,431,390,331,315,367,389,310,352,296,316,364,360,299,358,296,223,306,363,508,511,514,531,542,536,502,511,491,519,525,512,519,529,515,459,493,509,494,488,515,512,515,507,481,501,508,500,512,526,511,502,496,501,495,530,552,543,536,507,506,554,520,552,593,552,549,562,489,490,507,598,525,590,502,481,561,536,639,554,569,561,541,580,985,1019,1044,1035,1044,1012,1043,1051,1002,1025,1044,1036,1051,1043,1062,1021,1010,1024,1024,1023,1020,1024,1026,1013,1016,1012,1012,1013,1019,1016,1015,1024,1008,995,1015,1001,981,992,1012,1033,996,1018,988,1053,1018,1006,1041,998,989,981,1024,1107,950,1006,1012,1071,977,1019,1014,992,914,953,962,1014,70,54,42,-21,22,-5,49,63,6,18,-14,-34,-23,-12,23,48,126,1,-34,-33,-25,-2,46,33,-55,-24,-15,-48,-31,-4,5,-120,210,169,99,-20,44,-97,-133,-292,111,-49,77,160,106,-51,58,299,78,220,-104,-157,314,64,-143,15,-80,-273,-205,-325,125,137,169,827,47,62,76,82,94,102,108,116,119,31,47,58,70,77,80,83,85,91,94,95,96,95,95,-12,4,10,21,24,30,30,35,37,42,46,52,57,58,57,81,88,92,99,103,108,113,118,122,126,130,135,140,142,144,147,148,148,149,149,148,148,147,146,145,145,145,145,-7,-7,-10,-9,-10,-8,-8,-8,-2,-2,-3,-1,0,7,10,10,-11,-4,-10,14,11,63,26,16,38,29,20,12,-15,-15,-16,-21,-18,-20,-17,-13,-8,-11,-12,-8,-5,0,-1,-3,4,8,11,11,11,17,21,26,30,34,40,46,51,56,60,63,67,70,73,75,77,78,79,79,78,65,42,-5,35,42,-25,110],"e":[110,110,110,110,110,110,110,110,106,88,105,109,104,100,84,84,97,83,86,105,101,95,82,85,100,97,78,85,76,81,87,90,108,103,92,83,83,94,94,106,144,147,132,107,124,99,128,121,195,257,196,188,201,213,260,255,110,110,110,110,110,110,110,110,277,301,296,360,343,324,309,326,274,315,334,345,338,334,354,331,318,338,348,354,369,344,330,322,327,350,360,373,371,356,337,331,338,351,368,377,383,349,353,309,342,339,376,337,347,352,303,315,309,353,334,358,334,330,337,345,297,226,298,357,270,366,296,233,331,353,347,355,339,358,332,385,316,341,355,345,337,362,344,361,367,350,370,372,384,359,338,358,314,360,360,373,366,369,360,310,346,343,371,358,383,369,351,330,354,378,366,366,352,339,337,385,341,373,355,357,390,357,385,372,371,323,383,303,388,381,367,332,551,559,556,548,538,541,558,535,546,544,541,552,536,527,547,555,559,554,563,580,555,566,573,552,586,572,574,585,579,576,576,571,595,592,598,568,556,575,577,569,584,572,583,571,554,573,574,572,556,561,559,533,528,518,540,546,573,574,567,563,574,567,585,585,1061,1006,948,968,936,956,1016,980,1010,1028,967,1001,972,989,953,1033,1039,1026,1046,1057,1086,1091,1061,1060,975,1069,1104,1119,1114,1086,1096,1021,1054,1065,1115,1160,1172,1160,1124,1067,1044,1076,1104,1059,1150,1141,1088,1108,1041,1092,1081,978,1172,1092,1172,1006,1101,1086,1030,1114,1179,1131,1115,1078,-62,-26,-20,-18,-29,-11,-33,-35,26,-5,17,26,14,18,-6,-1,37,99,119,123,126,110,81,63,84,95,113,130,124,112,111,91,68,66,109,132,114,140,146,123,40,144,106,103,129,156,134,54,-7,114,113,80,87,109,137,35,41,19,72,106,-59,-118,61,-51,-11,-7,3,12,18,22,22,20,15,-22,-14,-2,8,18,26,33,38,40,42,43,47,46,45,48,55,66,77,85,93,99,106,113,118,122,124,125,123,120,182,182,182,183,185,188,192,197,204,210,216,220,223,224,225,225,224,221,219,215,212,209,206,204,202,201,201,201,12,12,18,35,61,78,78,78,11,11,15,28,49,70,76,76,24,-15,-8,11,11,-10,11,42,60,14,21,32,-5,-5,-5,-7,-2,-4,-5,-4,-6,-6,-5,-5,-3,-2,-3,-5,-2,0,2,4,6,9,11,15,19,22,25,28,30,32,33,34,35,36,37,37,38,38,39,39,38,24,13,-3,11,-1,-6,28]};
  // ---- parâmetros da avaliação: cada um tem peso de meio-jogo (WM) e de final (WE) ----
  const PI = {}; let NP = 0;
  const par = (name, n) => { PI[name] = NP; NP += n; };
  par('pst', 384); par('mobN', 9); par('mobB', 14); par('mobR', 15); par('mobQ', 28);
  par('passed', 8); par('passFree', 8); par('passKing', 1); par('doubled', 1); par('isolated', 1); par('supported', 1); par('phalanx', 1);
  par('rookOpen', 1); par('rookSemi', 1); par('rook7', 1); par('bpair', 1);
  par('shield1', 1); par('shield2', 1); par('shieldMiss', 1); par('safety', 40); par('pawnThreat', 1); par('minorThreat', 1); par('tempo', 1);
  par('backward', 1); par('outpostN', 1); par('outpostB', 1); par('kingFiles', 1); par('rookThreat', 1);
  const DEF_M = new Float64Array(NP), DEF_E = new Float64Array(NP);
  for (let t = 1; t <= 6; t++) for (let s = 0; s < 64; s++) { const sq = (s >> 3) * 16 + (s & 7); DEF_M[PI.pst + (t - 1) * 64 + s] = MG[(t + 6) * 128 + sq]; DEF_E[PI.pst + (t - 1) * 64 + s] = EG[(t + 6) * 128 + sq]; }
  for (let c = 0; c < 9; c++) { DEF_M[PI.mobN + c] = 4 * c; DEF_E[PI.mobN + c] = 4 * c; }
  for (let c = 0; c < 14; c++) { DEF_M[PI.mobB + c] = 5 * c; DEF_E[PI.mobB + c] = 5 * c; }
  for (let c = 0; c < 15; c++) { DEF_M[PI.mobR + c] = 2 * c; DEF_E[PI.mobR + c] = 4 * c; }
  for (let c = 0; c < 28; c++) { DEF_M[PI.mobQ + c] = c; DEF_E[PI.mobQ + c] = 2 * c; }
  for (let r = 0; r < 8; r++) { DEF_M[PI.passed + r] = PASS_MG[r]; DEF_E[PI.passed + r] = PASS_EG[r]; }
  const setD = (n, m, e) => { DEF_M[PI[n]] = m; DEF_E[PI[n]] = e; };
  setD('doubled', -10, -20); setD('isolated', -12, -15); setD('rookOpen', 20, 10); setD('rookSemi', 10, 5); setD('bpair', 30, 50);
  setD('shield1', 12, 0); setD('shield2', 6, 0); setD('shieldMiss', -10, 0); setD('tempo', 10, 10);
  const WM = new Int16Array(NP), WE = new Int16Array(NP);
  const PSM = new Int32Array(13 * 128), PSE = new Int32Array(13 * 128);
  function setParams(m, e) {
    for (let i = 0; i < NP; i++) { WM[i] = Math.round(m[i]); WE[i] = Math.round(e[i]); }
    for (let t = 1; t <= 6; t++) for (let r = 0; r < 8; r++) for (let f = 0; f < 8; f++) {
      const sq = r * 16 + f, iw = PI.pst + (t - 1) * 64 + r * 8 + f, ib = PI.pst + (t - 1) * 64 + (7 - r) * 8 + f;
      PSM[(t + 6) * 128 + sq] = WM[iw]; PSE[(t + 6) * 128 + sq] = WE[iw];
      PSM[(6 - t) * 128 + sq] = -WM[ib]; PSE[(6 - t) * 128 + sq] = -WE[ib];
    }
  }
  setParams(DEF_M, DEF_E);
  if (typeof TUNED !== 'undefined') setParams(TUNED.m, TUNED.e);
  // zona do rei: casas vizinhas e as três casas duas fileiras à frente
  const KZ = new Uint8Array(2 * 128 * 128);
  for (let k = 0; k < 120; k++) { if (k & 0x88) continue; for (let s = 0; s < 120; s++) { if (s & 0x88) continue;
    const dr = (s >> 4) - (k >> 4), df = Math.abs((s & 7) - (k & 7));
    if (df > 1) continue;
    if (Math.abs(dr) <= 1 || dr === 2) KZ[k * 128 + s] = 1;
    if (Math.abs(dr) <= 1 || dr === -2) KZ[16384 + k * 128 + s] = 1; } }
  const UNITS = [0, 0, 2, 2, 3, 5, 0];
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
    const uPM = new Int32Array(HMAX), uPE = new Int32Array(HMAX), uCap = new Int8Array(HMAX), uCastle = new Uint8Array(HMAX), uEp = new Int16Array(HMAX), uHalf = new Int16Array(HMAX), uH1 = new Int32Array(HMAX), uH2 = new Int32Array(HMAX); let up = 0;
    const MV = new Int32Array(MAXPLY * MAXM), MSC = new Int32Array(MAXPLY * MAXM);
    const ttK1 = new Int32Array(TT_MASK + 1), ttK2 = new Int32Array(TT_MASK + 1), ttMv = new Int32Array(TT_MASK + 1), ttSc = new Int16Array(TT_MASK + 1), ttDp = new Int8Array(TT_MASK + 1), ttFl = new Uint8Array(TT_MASK + 1);
    const killer1 = new Int32Array(MAXPLY), killer2 = new Int32Array(MAXPLY), hist = new Int32Array(128 * 128);

    let psM = 0, psE = 0;
    function xorP(p, sq, sg) { const i = (p + 6) * 128 + sq; h1 ^= Z1[i]; h2 ^= Z2[i]; psM += sg * PSM[i]; psE += sg * PSE[i]; }
    function computeHash() {
      h1 = 0; h2 = 0; psM = 0; psE = 0;
      for (let sq = 0; sq < 128; sq++) if (!(sq & 0x88) && b[sq]) xorP(b[sq], sq, 1);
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
    function mvRook(a, c) { const r = b[a]; b[c] = r; b[a] = 0; xorP(r, a, -1); xorP(r, c, 1); }
    function makeMove(m) {
      const from = m & 127, to = (m >> 7) & 127, pr = (m >> 14) & 7, fl = m >>> 17;
      const p = b[from], us = side, cap = b[to];
      uCap[up] = cap; uCastle[up] = castle; uEp[up] = ep; uHalf[up] = half; uH1[up] = h1; uH2[up] = h2; uPM[up] = psM; uPE[up] = psE; up++;
      if (ep >= 0) { h1 ^= ZE1[ep & 7]; h2 ^= ZE2[ep & 7]; }
      h1 ^= ZC1[castle]; h2 ^= ZC2[castle];
      if (cap) { xorP(cap, to, -1); cnt[cap + 6]--; }
      xorP(p, from, -1); b[from] = 0;
      let np = p;
      if (pr) { np = pr * us; cnt[p + 6]--; cnt[np + 6]++; }
      b[to] = np; xorP(np, to, 1);
      if (fl & 1) { const cs = to - 16 * us; uCap[up - 1] = b[cs]; xorP(b[cs], cs, -1); cnt[b[cs] + 6]--; b[cs] = 0; }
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
      castle = uCastle[up]; ep = uEp[up]; half = uHalf[up]; h1 = uH1[up]; h2 = uH2[up]; psM = uPM[up]; psE = uPE[up];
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

    // ---- avaliação (soma de termos com pesos de meio-jogo e de final, interpolados pela fase) ----
    const wMin = new Int8Array(10), bMax = new Int8Array(10), wC = new Int8Array(10), bC = new Int8Array(10);
    const PA = new Uint8Array(256), plist = new Int16Array(32);
    let TR = null, emg = 0, eeg = 0, lastPh = 0, lastScale = 1, lastFixed = 0;
    function F(i, c) { emg += c * WM[i]; eeg += c * WE[i]; if (TR) { TR.i.push(i); TR.c.push(c); } }
    const cheb = (a, c) => Math.max(Math.abs((a >> 4) - (c >> 4)), Math.abs((a & 7) - (c & 7)));
    const EC_MASK = (1 << 16) - 1, ecK1 = new Int32Array(EC_MASK + 1), ecK2 = new Int32Array(EC_MASK + 1), ecV = new Int16Array(EC_MASK + 1);
    function evaluate() {
      if (!TR) { const i = h1 & EC_MASK; if (ecK1[i] === h1 && ecK2[i] === h2) return ecV[i]; const v = evalFull(); ecK1[i] = h1; ecK2[i] = h2; ecV[i] = v; return v; }
      return evalFull();
    }
    function mop(win, lose) {
      const lk = kingSq[lose], wk2 = kingSq[win], r = lk >> 4, f = lk & 7;
      const cmd = (r < 4 ? 3 - r : r - 4) + (f < 4 ? 3 - f : f - 4);
      return 10 * cmd + 4 * (14 - (Math.abs((lk >> 4) - (wk2 >> 4)) + Math.abs((lk & 7) - (wk2 & 7))));
    }
    function evalFull() {
      let m = TR ? 0 : psM, e = TR ? 0 : psE;
      wMin.fill(8); bMax.fill(-1); wC.fill(0); bC.fill(0); PA.fill(0);
      let np = 0, wb = 0, bb = 0;
      const PST = PI.pst;
      for (let sq = 0; sq < 120; sq++) {
        if (sq & 0x88) { sq += 7; continue; }
        const p = b[sq]; if (!p) continue;
        const r = sq >> 4, f = sq & 7;
        if (p > 0) {
          if (TR) { const _i = PST + (p - 1) * 64 + r * 8 + f, _c = 1; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } }
          if (p === 1) { wC[f + 1]++; if (r < wMin[f + 1]) wMin[f + 1] = r; let s = sq + 15; if (!(s & 0x88)) PA[s] = 1; s = sq + 17; if (!(s & 0x88)) PA[s] = 1; }
        } else {
          if (TR) { const _i = PST + (-p - 1) * 64 + (7 - r) * 8 + f, _c = -1; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } }
          if (p === -1) { bC[f + 1]++; if (r > bMax[f + 1]) bMax[f + 1] = r; let s = sq - 15; if (!(s & 0x88)) PA[128 + s] = 1; s = sq - 17; if (!(s & 0x88)) PA[128 + s] = 1; }
        }
        if (p !== 6 && p !== -6) plist[np++] = sq;
      }
      const wk = kingSq[0], bk = kingSq[1];
      let wU = 0, bU = 0;
      for (let k = 0; k < np; k++) {
        const sq = plist[k], p = b[sq], us = p > 0 ? 1 : -1, t = p * us, r = sq >> 4, f = sq & 7;
        if (t === 1) {
          const rr = us > 0 ? r : 7 - r, F1 = f + 1;
          let passed;
          if (us > 0) passed = bMax[F1 - 1] <= r && bMax[F1] <= r && bMax[F1 + 1] <= r;
          else passed = wMin[F1 - 1] >= r && wMin[F1] >= r && wMin[F1 + 1] >= r;
          if (passed) {
            { const _i = PI.passed + rr, _c = us; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } }
            const front = sq + 16 * us;
            if (b[front] === 0) { const _i = PI.passFree + rr, _c = us; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } }
            if (rr >= 3) { const _i = PI.passKing, _c = us * (cheb(us > 0 ? bk : wk, front) - cheb(us > 0 ? wk : bk, front)); m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } }
          }
          if (us > 0 ? (!wC[F1 - 1] && !wC[F1 + 1]) : (!bC[F1 - 1] && !bC[F1 + 1])) { const _i = PI.isolated, _c = us; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } }
          if (!PA[(us > 0 ? 0 : 128) + sq] && (us > 0 ? (wMin[F1 - 1] > r && wMin[F1 + 1] > r) : (bMax[F1 - 1] < r && bMax[F1 + 1] < r)) && PA[(us > 0 ? 128 : 0) + sq + 16 * us]) { const _i = PI.backward, _c = us; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } }
          if (PA[(us > 0 ? 0 : 128) + sq]) { const _i = PI.supported, _c = us; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } }
          if (f > 0 && b[sq - 1] === p) { const _i = PI.phalanx, _c = us; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } }
          for (let d = 15; d <= 17; d += 2) { const s = sq + d * us; if (!(s & 0x88)) { const q = b[s] * us; if (q <= -2 && q >= -5) { const _i = PI.pawnThreat, _c = us; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } } } }
          continue;
        }
        const epa = us > 0 ? 128 : 0, zb = (us > 0 ? 16384 : 0) + (us > 0 ? bk : wk) * 128;
        let c = 0, z = 0;
        if (t === 2) {
          for (let i = 0; i < 8; i++) {
            const s = sq + NDIR[i]; if (s & 0x88) continue;
            const q = b[s] * us; if (q > 0) continue;
            if (!PA[epa + s]) c++;
            if (KZ[zb + s]) z++;
            if (q <= -4 && q >= -5) { const _i = PI.minorThreat, _c = us; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } }
          }
          if (PA[(us > 0 ? 0 : 128) + sq] && (us > 0 ? (r >= 3 && r <= 5 && bMax[f] <= r && bMax[f + 2] <= r) : (r >= 2 && r <= 4 && wMin[f] >= r && wMin[f + 2] >= r))) { const _i = PI.outpostN, _c = us; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } }
          { const _i = PI.mobN + c, _c = us; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } }
        } else {
          const D = t === 3 ? BDIR : t === 4 ? RDIR : KDIR;
          for (let i = 0; i < D.length; i++) {
            const d = D[i]; let s = sq + d;
            while (!(s & 0x88)) {
              const q = b[s] * us;
              if (q > 0) break;
              if (!PA[epa + s]) c++;
              if (KZ[zb + s]) z++;
              if (q === -5 && t === 4) { const _i = PI.rookThreat, _c = us; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } }
              if (q < 0) { if (t === 3 && q <= -4 && q >= -5) { const _i = PI.minorThreat, _c = us; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } } break; }
              s += d;
            }
          }
          if (t === 3 && PA[(us > 0 ? 0 : 128) + sq] && (us > 0 ? (r >= 3 && r <= 5 && bMax[f] <= r && bMax[f + 2] <= r) : (r >= 2 && r <= 4 && wMin[f] >= r && wMin[f + 2] >= r))) { const _i = PI.outpostB, _c = us; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } }
          if (t === 3) { { const _i = PI.mobB + (c > 13 ? 13 : c), _c = us; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } } if (us > 0) wb++; else bb++; }
          else if (t === 4) {
            { const _i = PI.mobR + (c > 14 ? 14 : c), _c = us; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } }
            const own = us > 0 ? wC[f + 1] : bC[f + 1], opp = us > 0 ? bC[f + 1] : wC[f + 1];
            if (!own) { const _i = opp ? PI.rookSemi : PI.rookOpen, _c = us; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } }
            if ((us > 0 ? r : 7 - r) === 6) { const _i = PI.rook7, _c = us; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } }
          } else { const _i = PI.mobQ + (c > 27 ? 27 : c), _c = us; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } }
        }
        if (us > 0) wU += z * UNITS[t]; else bU += z * UNITS[t];
      }
      if (wb >= 2) { const _i = PI.bpair, _c = 1; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } }
      if (bb >= 2) { const _i = PI.bpair, _c = -1; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } }
      { const _i = PI.safety + (wU > 39 ? 39 : wU), _c = 1; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } }
      { const _i = PI.safety + (bU > 39 ? 39 : bU), _c = -1; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } }
      for (let f = 1; f <= 8; f++) { if (wC[f] > 1) { const _i = PI.doubled, _c = wC[f] - 1; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } } if (bC[f] > 1) { const _i = PI.doubled, _c = -(bC[f] - 1); m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } } }
      // abrigo do rei
      for (let c = 0; c < 2; c++) {
        const ks = kingSq[c], kr = ks >> 4, kf = ks & 7, sg = c === 0 ? 1 : -1, rel = c === 0 ? kr : 7 - kr;
        { let c2 = 0; for (let x = kf - 1; x <= kf + 1; x++) if (x >= 0 && x <= 7 && !(c === 0 ? wC[x + 1] : bC[x + 1])) c2++; if (c2) { const _i = PI.kingFiles, _c = sg * c2; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } } }
        if (rel > 1) continue;
        for (let x = kf - 1; x <= kf + 1; x++) {
          if (x < 0 || x > 7) continue;
          const r1 = kr + sg, r2 = kr + 2 * sg;
          if (b[r1 * 16 + x] === sg) { const _i = PI.shield1, _c = sg; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } } else if (b[r2 * 16 + x] === sg) { const _i = PI.shield2, _c = sg; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } } else { const _i = PI.shieldMiss, _c = sg; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } }
        }
      }
      { const _i = PI.tempo, _c = side; m += _c * WM[_i]; e += _c * WE[_i]; if (TR) { TR.i.push(_i); TR.c.push(_c); } }
      let ph = (cnt[8] + cnt[9] + cnt[4] + cnt[3]) + 2 * (cnt[10] + cnt[2]) + 4 * (cnt[11] + cnt[1]);
      if (ph > 24) ph = 24;
      let sc = ((m * ph + e * (24 - ph)) / 24) | 0;
      const wNP = cnt[8] * 320 + cnt[9] * 330 + cnt[10] * 500 + cnt[11] * 900, bNP = cnt[4] * 320 + cnt[3] * 330 + cnt[2] * 500 + cnt[1] * 900;
      let scale = 1;
      if (sc > 0 && cnt[7] === 0 && wNP - bNP < 400) scale = 0.25;
      if (sc < 0 && cnt[5] === 0 && bNP - wNP < 400) scale = 0.25;
      if (scale !== 1) sc = (sc * scale) | 0;
      let fixed = 0;
      if (cnt[5] === 0 && wNP - bNP >= 400) fixed += mop(0, 1);
      if (cnt[7] === 0 && bNP - wNP >= 400) fixed -= mop(1, 0);
      sc += fixed;
      lastPh = ph; lastScale = scale; lastFixed = fixed;
      return sc * side;
    }
    function trace(fen) {
      loadFen(fen); TR = { i: [], c: [] };
      const ev = evaluate() * side;
      const t = TR; TR = null;
      return { i: t.i, c: t.c, ph: lastPh, scale: lastScale, fixed: lastFixed, ev, side };
    }


    // ---- memória de aprendizado: posições analisadas a fundo, guardadas entre partidas ----
    const L_BITS = 17, L_SIZE = 1 << L_BITS, L_MASK = L_SIZE - 1;
    const lK1 = new Int32Array(L_SIZE), lK2 = new Int32Array(L_SIZE), lSc = new Int16Array(L_SIZE), lDp = new Int8Array(L_SIZE), lMv = new Int32Array(L_SIZE);
    let lCount = 0;
    function learnAdd(k1, k2, sc, dp, mv) {
      if (dp <= 0) return false;
      let free = -1, worst = -1, wd = 999;
      for (let j = 0; j < 4; j++) {
        const i = (k1 + j) & L_MASK;
        if (lDp[i] > 0 && lK1[i] === k1 && lK2[i] === k2) { if (dp >= lDp[i]) { lSc[i] = sc; lDp[i] = dp; lMv[i] = mv; return true; } return false; }
        if (lDp[i] === 0) { if (free < 0) free = i; } else if (lDp[i] < wd) { wd = lDp[i]; worst = i; }
      }
      let i = free;
      if (i < 0) { if (dp < wd) return false; i = worst; } else lCount++;
      lK1[i] = k1; lK2[i] = k2; lSc[i] = sc; lDp[i] = dp; lMv[i] = mv;
      return true;
    }
    function learnProbe(k1, k2) {
      for (let j = 0; j < 4; j++) { const i = (k1 + j) & L_MASK; if (lDp[i] === 0) return -1; if (lK1[i] === k1 && lK2[i] === k2) return i; }
      return -1;
    }
    function learnClear() { lDp.fill(0); lCount = 0; }
    function learnDump() { const out = []; for (let i = 0; i < L_SIZE; i++) if (lDp[i] > 0) out.push(lK1[i], lK2[i], lSc[i], lDp[i], lMv[i]); return out; }
    function learnLoad(a) { for (let i = 0; i + 4 < a.length; i += 5) learnAdd(a[i] | 0, a[i + 1] | 0, a[i + 2] | 0, a[i + 3] | 0, a[i + 4] | 0); }
    // ---- busca ----
    // ---- busca ----
    let nodes = 0, stopFlag = false, deadline = 0, selDepth = 0, ttAge = 0;
    const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());
    function checkTime() { if (deadline && now() >= deadline) stopFlag = true; }
    const SEEV = [0, 100, 320, 330, 500, 900, 20000];
    const counter = new Int32Array(128 * 128), evalStack = new Int32Array(MAXPLY + 2), moveStack = new Int32Array(MAXPLY + 2);
    const LMR = []; for (let d = 0; d < 64; d++) { LMR.push(new Int8Array(64)); for (let i = 1; i < 64; i++) LMR[d][i] = d && i ? Math.floor(0.75 + Math.log(d) * Math.log(i) / 2.25) : 0; }
    const quietsTried = new Int32Array(MAXPLY * 64);

    function leastAttacker(sq, by) {
      let s;
      if (by > 0) { s = sq - 15; if (!(s & 0x88) && b[s] === 1) return s; s = sq - 17; if (!(s & 0x88) && b[s] === 1) return s; }
      else { s = sq + 15; if (!(s & 0x88) && b[s] === -1) return s; s = sq + 17; if (!(s & 0x88) && b[s] === -1) return s; }
      const n = 2 * by; for (let i = 0; i < 8; i++) { s = sq + NDIR[i]; if (!(s & 0x88) && b[s] === n) return s; }
      let rq = -1, bq = -1, rr = -1, q = -1;
      for (let i = 0; i < 4; i++) {
        let d = BDIR[i]; s = sq + d;
        while (!(s & 0x88)) { const p = b[s]; if (p) { if (p === 3 * by) return s; if (p === 5 * by && bq < 0) bq = s; break; } s += d; }
        d = RDIR[i]; s = sq + d;
        while (!(s & 0x88)) { const p = b[s]; if (p) { if (p === 4 * by && rr < 0) rr = s; if (p === 5 * by && rq < 0) rq = s; break; } s += d; }
      }
      if (rr >= 0) return rr;
      q = bq >= 0 ? bq : rq; if (q >= 0) return q;
      const k = 6 * by; for (let i = 0; i < 8; i++) { s = sq + KDIR[i]; if (!(s & 0x88) && b[s] === k) return s; }
      return -1;
    }
    const seeGain = new Int32Array(40), seeSq = new Int16Array(40), seeP = new Int8Array(40);
    function see(m) {
      const from = m & 127, to = (m >> 7) & 127, fl = m >>> 17;
      let nr = 0;
      const victim = (fl & 1) ? 1 : Math.abs(b[to]);
      let s = b[from] > 0 ? 1 : -1;
      seeGain[0] = SEEV[victim];
      let att = SEEV[Math.abs(b[from])];
      seeSq[nr] = from; seeP[nr] = b[from]; nr++; b[from] = 0;
      if (fl & 1) { const cs = to - 16 * s; seeSq[nr] = cs; seeP[nr] = b[cs]; nr++; b[cs] = 0; }
      let d = 0; s = -s;
      for (;;) {
        d++; seeGain[d] = att - seeGain[d - 1];
        if (Math.max(-seeGain[d - 1], seeGain[d]) < 0) break;
        const a = leastAttacker(to, s); if (a < 0) break;
        att = SEEV[Math.abs(b[a])]; seeSq[nr] = a; seeP[nr] = b[a]; nr++; b[a] = 0; s = -s;
      }
      while (--d) seeGain[d - 1] = -Math.max(-seeGain[d - 1], seeGain[d]);
      for (let i = nr - 1; i >= 0; i--) b[seeSq[i]] = seeP[i];
      return seeGain[0];
    }

    function scoreMoves(ply, n, ttm, qs) {
      const base = ply * MAXM, k1 = killer1[ply], k2 = killer2[ply];
      const pm = ply > 0 ? moveStack[ply - 1] : 0, cm = pm ? counter[(pm & 127) * 128 + ((pm >> 7) & 127)] : 0;
      for (let i = 0; i < n; i++) {
        const m = MV[base + i], fl = m >>> 17;
        let s;
        if (m === ttm) s = 1 << 30;
        else if (fl & 8) {
          const vt = (fl & 1) ? 1 : Math.abs(b[(m >> 7) & 127]), at = Math.abs(b[m & 127]);
          s = (vt >= at || qs) ? (1 << 26) + vt * 100 - at : (see(m) >= 0 ? (1 << 26) + vt * 100 - at : -(1 << 20) + vt * 100 - at);
          if ((m >> 14) & 7) s += 1000;
        } else if ((m >> 14) & 7) s = ((m >> 14) & 7) === 5 ? (1 << 25) : -(1 << 21);
        else if (m === k1) s = (1 << 24);
        else if (m === k2) s = (1 << 24) - 1;
        else if (m === cm) s = (1 << 24) - 2;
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
    function ttStore(idx, depth, s, ply, flag, m) {
      if (ttK1[idx] === h1 && ttK2[idx] === h2 ? (depth >= ttDp[idx] - 2 || flag === 3) : (ttDp[idx] <= depth || (ttFl[idx] >> 2) !== ttAge)) {
        if (s > MATE_TH) s += ply; else if (s < -MATE_TH) s -= ply;
        if (!m && ttK1[idx] === h1 && ttK2[idx] === h2) m = ttMv[idx];
        ttK1[idx] = h1; ttK2[idx] = h2; ttMv[idx] = m; ttSc[idx] = s; ttDp[idx] = depth; ttFl[idx] = flag | (ttAge << 2);
      }
    }
    function updHist(i, bonus) { let v = hist[i] + bonus - (hist[i] * Math.abs(bonus) / 16384 | 0); hist[i] = v; }

    function qsearch(alpha, beta, ply) {
      if ((++nodes & 2047) === 0) checkTime();
      if (stopFlag) return 0;
      if (ply > selDepth) selDepth = ply;
      const idx = h1 & TT_MASK;
      if (ttK1[idx] === h1 && ttK2[idx] === h2) {
        let s = ttSc[idx]; if (s > MATE_TH) s -= ply; else if (s < -MATE_TH) s += ply;
        const f = ttFl[idx] & 3;
        if (f === 3 || (f === 2 && s >= beta) || (f === 1 && s <= alpha)) return s;
      }
      const sp = evaluate();
      if (sp >= beta || ply >= MAXPLY - 2) return sp;
      if (sp > alpha) alpha = sp;
      const n = genMoves(ply, true), base = ply * MAXM;
      scoreMoves(ply, n, 0, true);
      let best = sp;
      for (let i = 0; i < n; i++) {
        const m = pick(base, i, n), fl = m >>> 17;
        if (!(fl & 16)) {
          const vt = (fl & 1) ? 1 : Math.abs(b[(m >> 7) & 127]);
          if (sp + SEEV[vt] + 200 < alpha) continue;
          if (SEEV[Math.abs(b[m & 127])] > SEEV[vt] && see(m) < 0) continue;
        }
        if (!makeMove(m)) { unmakeMove(m); continue; }
        const s = -qsearch(-beta, -alpha, ply + 1);
        unmakeMove(m);
        if (stopFlag) return 0;
        if (s > best) { best = s; if (s > alpha) { alpha = s; if (s >= beta) break; } }
      }
      return best;
    }

    function search(depth, alpha, beta, ply, pv, nullOk, excl) {
      if ((++nodes & 2047) === 0) checkTime();
      if (stopFlag) return 0;
      if (ply > selDepth) selDepth = ply;
      if (half >= 100 || isRep() || insufficient()) return 0;
      const ma = -WIN + ply; if (alpha < ma) { alpha = ma; if (alpha >= beta) return alpha; }
      const mb = WIN - ply - 1; if (beta > mb) { beta = mb; if (alpha >= beta) return alpha; }
      if (ply >= MAXPLY - 2) return evaluate();
      if (lCount > 0) {
        const li = learnProbe(h1, h2);
        if (li >= 0 && lDp[li] >= depth) { let s = lSc[li]; if (s > MATE_TH) s -= ply; else if (s < -MATE_TH) s += ply; return s; }
      }
      const us = side, check = attacked(kingSq[us > 0 ? 0 : 1], -us);
      if (check) depth++;
      if (depth <= 0) return qsearch(alpha, beta, ply);
      const idx = h1 & TT_MASK;
      let ttm = 0, ttHit = false, ttS = 0, ttD = -1, ttF = 0;
      if (ttK1[idx] === h1 && ttK2[idx] === h2) {
        ttHit = true; ttm = ttMv[idx]; ttD = ttDp[idx]; ttF = ttFl[idx] & 3;
        ttS = ttSc[idx]; if (ttS > MATE_TH) ttS -= ply; else if (ttS < -MATE_TH) ttS += ply;
        if (!pv && !excl && ttD >= depth && (ttF === 3 || (ttF === 2 && ttS >= beta) || (ttF === 1 && ttS <= alpha))) return ttS;
      }
      let ev = check ? -INF : evaluate();
      evalStack[ply] = ev;
      const improving = !check && ply >= 2 && ev > evalStack[ply - 2];
      if (!pv && !check && !excl) {
        if (depth <= 6 && ev - (80 * depth - (improving ? 60 : 0)) >= beta && Math.abs(beta) < MATE_TH) return ev;
        if (nullOk && depth >= 3 && ev >= beta && hasPieces(us)) {
          const R = 3 + (depth >> 2) + Math.min(2, ((ev - beta) / 200) | 0);
          moveStack[ply] = 0;
          makeNull();
          const s = -search(depth - 1 - R, -beta, -beta + 1, ply + 1, false, false);
          unmakeNull();
          if (stopFlag) return 0;
          if (s >= beta) return s >= MATE_TH ? beta : s;
        }
      }
      if (depth >= 4 && !ttm) depth--; // sem lance da TT: reduz (IIR)
      // extensão singular: o lance da TT é muito melhor que todos os outros?
      let sing = 0;
      if (!excl && depth >= 8 && ttm && ttD >= depth - 3 && (ttF & 2) && Math.abs(ttS) < MATE_TH) {
        const sb = ttS - 2 * depth;
        const s = search((depth - 1) >> 1, sb - 1, sb, ply, false, false, ttm);
        if (stopFlag) return 0;
        if (s < sb) sing = 1;
        else if (sb >= beta) return sb; // vários lances passam do limite: corta
      }
      const n = genMoves(ply, false), base = ply * MAXM;
      scoreMoves(ply, n, ttm, false);
      let legal = 0, best = -INF, bestM = 0, nq = 0;
      const oldAlpha = alpha;
      const lmpLimit = (3 + depth * depth) >> (improving ? 0 : 1);
      for (let i = 0; i < n; i++) {
        const m = pick(base, i, n), fl = m >>> 17, quiet = !(fl & 24);
        if (m === excl) continue;
        // podas antes de jogar o lance
        if (!pv && !check && legal > 0 && best > -MATE_TH) {
          if (quiet && depth <= 3 && nq >= lmpLimit) continue;
          if (quiet && depth <= 3 && ev + 100 + 120 * depth <= alpha) {
            // só pula se o lance não dá xeque (verificado após fazer)
            if (!makeMove(m)) { unmakeMove(m); continue; }
            const g = attacked(kingSq[side > 0 ? 0 : 1], -side); unmakeMove(m);
            if (!g) { nq++; continue; }
          }
          if (!quiet && depth <= 4 && MSC[base + i] < 0 && see(m) < -100 * depth) continue;
        }
        if (!makeMove(m)) { unmakeMove(m); continue; }
        legal++;
        moveStack[ply] = m;
        const gives = attacked(kingSq[side > 0 ? 0 : 1], -side);
        if (quiet && nq < 64) quietsTried[ply * 64 + nq++] = m;
        let s;
        const ext = (m === ttm && sing) ? 1 : 0;
        if (legal === 1) s = -search(depth - 1 + ext, -beta, -alpha, ply + 1, pv, true);
        else {
          let r = 0;
          if (depth >= 3 && legal > 2 && quiet && !check) {
            r = LMR[Math.min(depth, 63)][Math.min(legal, 63)];
            if (pv) r--;
            if (!improving) r++;
            if (gives) r--;
            if (MSC[base + i] >= (1 << 24) - 2) r--;
            else r -= (hist[(m & 127) * 128 + ((m >> 7) & 127)] / 6000) | 0;
            if (r < 0) r = 0; if (r > depth - 2) r = depth - 2;
          }
          s = -search(depth - 1 - r, -alpha - 1, -alpha, ply + 1, false, true);
          if (r && s > alpha && !stopFlag) s = -search(depth - 1, -alpha - 1, -alpha, ply + 1, false, true);
          if (pv && s > alpha && s < beta && !stopFlag) s = -search(depth - 1, -beta, -alpha, ply + 1, true, true);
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
                const bonus = Math.min(depth * depth * 16, 1600);
                updHist((m & 127) * 128 + ((m >> 7) & 127), bonus);
                for (let k = 0; k < nq - 1 && k < 64; k++) { const q = quietsTried[ply * 64 + k]; if (q !== m) updHist((q & 127) * 128 + ((q >> 7) & 127), -bonus); }
                const pm = ply > 0 ? moveStack[ply - 1] : 0;
                if (pm) counter[(pm & 127) * 128 + ((pm >> 7) & 127)] = m;
              }
              break;
            }
          }
        }
      }
      if (legal === 0) return excl ? alpha : check ? -WIN + ply : 0;
      if (best === -INF) best = alpha;
      if (!excl) ttStore(idx, depth, best, ply, best >= beta ? 2 : best > oldAlpha ? 3 : 1, bestM);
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
      let root = legalAt(0);
      if (!root.length) return null;
      const nAll = root.length;
      if (o.split && o.split.n > 1) { root = root.filter((_, i) => i % o.split.n === o.split.k); if (!root.length) return null; }
      // memória: o lance guardado vai primeiro
      if (lCount > 0) { const li = learnProbe(h1, h2); if (li >= 0) { const k = root.indexOf(lMv[li]); if (k > 0) root.unshift(root.splice(k, 1)[0]); } }
      const idx = h1 & TT_MASK;
      if (ttK1[idx] === h1 && ttK2[idx] === h2) { const k = root.indexOf(ttMv[idx]); if (k > 0) { root.unshift(root.splice(k, 1)[0]); } }
      // ordem inicial: capturas e promoções primeiro
      if (!(ttK1[idx] === h1 && ttK2[idx] === h2)) root.sort((a, c) => ((c >>> 17) & 24) - ((a >>> 17) & 24));
      const maxD = o.maxDepth || 64;
      let info = null, bestS = 0, depthDone = 0;
      const mkInfo = (d, s, m) => {
        const el = Math.max(1, now() - t0);
        const line = pvLine(m, 8, o.letters);
        return { depth: d, selDepth, score: s, nodes, nps: Math.round(nodes * 1000 / el), timeMs: Math.round(el), best: m, nMoves: nAll, lk: [h1, h2], pv: line.pv, pvSan: line.san, bestEn: san(m) };
      };
      ttAge = (ttAge + 1) & 63;
      let d = 1, win = 0;
      while (d <= maxD) {
        let alpha = -INF, beta = INF, bi = -1;
        if (d >= 5 && Math.abs(bestS) < MATE_TH && win) { alpha = bestS - win; beta = bestS + win; }
        const a0 = alpha;
        for (let i = 0; i < root.length; i++) {
          const m = root[i];
          moveStack[0] = m;
          makeMove(m);
          let s;
          if (i === 0) s = -search(d - 1, -beta, -alpha, 1, true, true);
          else {
            s = -search(d - 1, -alpha - 1, -alpha, 1, false, true);
            if (s > alpha && s < beta && !stopFlag) s = -search(d - 1, -beta, -alpha, 1, true, true);
          }
          unmakeMove(m);
          if (stopFlag) break;
          if (s > alpha) { alpha = s; bi = i; if (s >= beta) break; }
        }
        if (stopFlag) {
          if (bi > 0 && depthDone > 0 && alpha > a0 && alpha < beta) { root.unshift(root.splice(bi, 1)[0]); bestS = alpha; info = mkInfo(depthDone, bestS, root[0]); if (o.onIter) o.onIter(info); }
          break;
        }
        if (bi < 0 || alpha >= beta) { // falhou fora da janela: alarga e repete
          if (bi > 0) root.unshift(root.splice(bi, 1)[0]);
          win = win * 3; if (win > 600) win = 0;
          continue;
        }
        if (bi > 0) root.unshift(root.splice(bi, 1)[0]);
        bestS = alpha; depthDone = d;
        const ri = h1 & TT_MASK;
        ttK1[ri] = h1; ttK2[ri] = h2; ttMv[ri] = root[0]; ttDp[ri] = d; ttFl[ri] = 3 | (ttAge << 2);
        ttSc[ri] = bestS;
        info = mkInfo(d, bestS, root[0]);
        if (o.onIter) o.onIter(info);
        if (nAll === 1) break;
        if (Math.abs(bestS) > MATE_TH && d > (WIN - Math.abs(bestS)) + 2) break;
        d++; win = 25;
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
        if (!m && lCount > 0) { const li = learnProbe(h1, h2); if (li >= 0) m = lMv[li]; }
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
      learnAdd, learnClear, learnDump, learnLoad, get learnCount() { return lCount; },
      trace, qs: () => qsearch(-INF, INF, 0), loadFen, loadMoves, legalMoves, play, san, status, think, perft, evaluate, pieceAt, fen, isLegal,
      get side() { return side; }, inCheck, kingSq64: c => to64(kingSq[c > 0 ? 0 : 1]),
      stop() { stopFlag = true; },
    };
  }

  const Xadrez = { setParams, PI, NP, DEF_M, DEF_E, createEngine, START, WIN, MATE_TH, mFrom, mTo, mPromo, mFlags, sqName, uci };

  // ---- dentro de um Web Worker: busca, memória e análise pós-partida ----
  if (typeof WorkerGlobalScope !== 'undefined' && global instanceof WorkerGlobalScope) {
    let eng = null;
    const get = () => eng || (eng = createEngine({ ttBits: 20 }));
    global.onmessage = function (ev) {
      const m = ev.data, e = get();
      if (m.cmd === 'learnLoad') { e.learnLoad(m.arr); return; }
      if (m.cmd === 'learnAdd') { e.learnAdd(m.e[0], m.e[1], m.e[2], m.e[3], m.e[4]); return; }
      if (m.cmd === 'go') {
        e.loadMoves(m.moves);
        const r = e.think({ timeMs: m.timeMs, letters: m.letters, split: m.split, onIter: info => global.postMessage({ id: m.id, type: 'info', info }) });
        global.postMessage({ id: m.id, type: 'done', info: r });
      }
      if (m.cmd === 'analyze') { // posições da partida (listas de lances), do fim para o começo
        for (const moves of m.positions) {
          e.loadMoves(moves);
          const s = e.status();
          let entry = null;
          if (!s.over && s.moves.length > 1) {
            const r = e.think({ timeMs: m.timeMs });
            const mate = Math.abs(r.score) > MATE_TH;
            if (r.best && (r.depth >= 10 || mate)) { entry = [r.lk[0], r.lk[1], r.score, mate ? Math.max(r.depth, 40) : r.depth, r.best]; e.learnAdd(entry[0], entry[1], entry[2], entry[3], entry[4]); }
          }
          global.postMessage({ id: m.id, type: 'analyzed', entry });
        }
        global.postMessage({ id: m.id, type: 'analyzeDone' });
      }
    };
  }

  if (typeof module !== 'undefined' && module.exports) module.exports = Xadrez;
  else global.Xadrez = Xadrez;
})(typeof self !== 'undefined' ? self : this);
