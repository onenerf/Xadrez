# Relatório — Xadrez com motor forte

Ambiente de teste: servidor na nuvem, 4 vCPU, Node 22, Chromium (Playwright). Nada foi medido em celular.

## Regras — medido
Perft (contagem de lances) correto em 5 posições padrão: inicial até profundidade 5 (4 865 609), "Kiwipete" até 4 (4 085 603) e outras três.

## Força — medido contra o Stockfish 17.1 com força limitada (UCI_Elo), 1 núcleo, 0,1 s por lance

| Motor | vs Stockfish 2000 | vs Stockfish 2400 | vs Stockfish 2700 | Nível estimado |
|---|---|---|---|---|
| Original (e0) | 79,4% (80 partidas) | 50,6% (80) | — | ~2400 |
| **Atual (e7)** | — | **77,5%** (100) | **34,5%** (100) | **~2600** |

O UCI_Elo do Stockfish foi calibrado em outro ritmo de jogo; a escala é aproximada. Serve para comparar antes e depois, não é rating oficial.

## Melhorias, cada uma testada contra a versão anterior (autojogo, 40 aberturas, cores alternadas)

| Etapa | Partidas | Resultado | Elo |
|---|---|---|---|
| e1: busca (SEE, aspiração, LMR logarítmico, poda por contagem, contra-lance, histórico com penalidade, IIR, idade na TT) | 160 | 75,6% | +197 |
| e3: avaliação paramétrica ajustada (Texel) com 324 mil posições anotadas pelo Stockfish (prof. 10) | 200 | 62,7% | +91 |
| e6: termos novos + 537 mil posições (segunda rodada, prof. 12) | 200 | 55,0% | +35 |
| e7: extensões singulares (0,1 s e 0,5 s por lance) | 320 | 52,2% | +15 |
| 3 workers com a raiz dividida × 1 worker | 100 | 57,5% | +53 |

## Memória
- Durante a partida: buscas com profundidade ≥ 12 ficam guardadas no aparelho (localStorage).
- Depois da partida: todas as posições são revistas (1,5 s cada) e guardadas.
- Memória de fábrica: 572 posições de abertura analisadas 12 s cada (prof. 15–22). Com ela, no início o motor chega à profundidade 20 em 1 s (13 sem ela).

## Reproduzir
`tests/` tem o juiz de partidas (`match.js`), o gerador de posições (`gen.js`), o rotulador com Stockfish (`label.js`), o ajuste Texel (`tune.js`), a memória de fábrica (`seed.js`) e o benchmark (`bench.js`). O binário do Stockfish (`tests/sf`) e os dados não vão para o repositório.
Exemplo: `node tests/match.js v/e7.js sf:2400 100 100 4` (rodar dentro de `tests/`).
