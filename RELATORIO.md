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

## Verificação de 22/12/2026 (motor publicado em `docs/engine.js`)

**Regras:** 694 de 694 contagens de perft corretas em 126 posições de teste (lista do motor Ethereal, 61 milhões de posições geradas).

**Táticas** — bateria "Win At Chess" (300 posições, versão revisada do Arasan), 1 núcleo:

| Tempo por posição | Resolvidas |
|---|---|
| 1 s | 272/300 (90,7%) |
| 5 s | 286/300 (95,3%) |

**Partidas contra o Stockfish 17.1 limitado (UCI_Elo), 1 núcleo, 0,1 s por lance:**

| Nível | Partidas | Resultado | Elo de diferença |
|---|---|---|---|
| 2400 | 100 | 77,5% | +215 |
| 2500 | 120 | 71,3% | +158 |
| 2600 | 120 | 58,8% | +61 |
| 2700 | 100 | 34,5% | −111 |
| 2800 | 120 | 19,6% | −245 |

Estimativa combinada (máxima verossimilhança, 560 partidas): **2620** (intervalo de 95%: 2589–2652).

**Condições parecidas com as do app** (3 workers, 1 s por lance, contra o Stockfish 2800 com 1 s): 40 partidas, 26,3% (−179) → ~2620, coerente com a estimativa acima.

## Melhoria do ataque ao rei (22/12/2026), motivada pela partida perdida em 22/12

**Diagnóstico:** na partida, o motor avaliava a posição antes de 23.Rg4 como igual, mas o Stockfish via +2,2 para as brancas. O motor não enxergava o ataque de longo prazo nas casas escuras em volta do rei (dama na grande diagonal, Bh6, Ng5, f6).

**Mudanças:**
- Termo não linear de perigo para o rei: D = Σ peso × característica, somando D²/1024 no meio-jogo e D/16 no final (só quando D > 0). As características são: peças atacando a zona do rei (por tipo), número de ataques à zona, casas fracas (atacadas e sem defesa de peão), xeques seguros por tipo de peça, falta de dama, peões do escudo, peões avançando contra o roque, cavalos e bispos defendendo e dama participando do ataque.
- 150 mil posições novas de partidas do Stockfish contra ele mesmo (`tests/gensf.js`), anotadas na profundidade 13. O treino passou a ter 688 mil posições, e o ajuste (`tests/tune2.js`) trata o termo não linear.

**Resultados medidos:**

| Teste | Antes (e7) | Depois (e8) |
|---|---|---|
| Erro de previsão da nota do Stockfish (validação) | 0,011262 | 0,011097 (−1,5%) |
| Posição antes de 23.Rg4 (busca de 4 s; Stockfish +2,2) | +0,07 | +1,29 |
| 29...h5? da partida | escolhia h5 até 9 s | encontra Ne5 já na profundidade 10 |
| Partidas e8 × e7, 0,1 s/lance (200) | | 50,2% (+2) |
| Partidas e8 × e7, 0,5 s/lance (160) | | 53,4% (+24) |
| Partidas e8 × e7, 1 s/lance (120) | | 52,9% (+20) |
| Táticas WAC, 1 s | 271/300 | 265/300 |
| Táticas WAC, 5 s | 285/300 | 282/300 |
| Perft (126 posições) | 694/694 | 694/694 |

Com 0,5 e 1 s por lance (280 partidas): +87 =124 −69, cerca de +22 Elo, com ~92% de probabilidade de a nova versão ser mais forte. O ganho cresce com o tempo de reflexão, e no app o motor pensa 10–15 s. A avaliação nova custa ~15% de velocidade, por isso não há ganho com 0,1 s e a bateria tática curta piora um pouco.

## Livro de aberturas e análise na vez do adversário (23/12/2026)

Motivo: a segunda partida (23/12) repetiu a Espanhola fechada da primeira, e o motor de novo entrou numa estrutura ruim para as pretas (12...Bb7, 17...Rc7).

**Livro de aberturas (`docs/livro.js`, gerado por `tests/book.js`):** 5000 posições analisadas pelo Stockfish 17.1 completo (1 s com 4 núcleos cada, profundidade ~20–25). As linhas mais prováveis são expandidas primeiro. Nos lances das pretas entra o melhor lance e, até o 8º lance, também o segundo, se estiver a 0,3 peão do melhor. Nos lances das brancas entram até 4 respostas razoáveis. As linhas das duas partidas jogadas no app entraram com prioridade. Quando a posição está no livro, a sugestão aparece na hora, com a indicação "livro de aberturas (Stockfish)". Fora do livro, quem calcula é o motor do app.
- Nas duas partidas, o livro cobre as posições até o lance 19. Ele trocaria 3...a6 por 3...Nf6 e, se a linha fosse a mesma, 12...Bb7 por 12...exd4 e 17...Rc7 por 17...Qc7.
- O ganho em Elo não foi medido: o livro só joga os lances do Stockfish nas posições que cobre.

**Análise na vez do adversário:** enquanto o lado sem sugestão pensa, cada worker analisa a posição em pedaços de 0,8 s. A tabela de transposição fica carregada para a busca seguinte. Medido em 8 posições da partida de 23/12 (6 s antes + 6 s depois, 1 núcleo): profundidade média de 15,1 para 15,8, e em 2 das 8 posições +2. A busca das pretas começa até ~0,8 s depois do lance das brancas, quando o pedaço em andamento termina. Isso gasta mais bateria.

## Verificação de 24/12/2026 (versão atual do app: motor e8 + livro)

**Contra o Stockfish limitado, 1 núcleo, 0,1 s por lance, 40 aberturas (480 partidas):**

| Nível | e8 (atual) | e7 (anterior, 22/12) |
|---|---|---|
| 2500 | 62,5% | 71,3% |
| 2600 | 54,6% | 58,8% |
| 2700 | 36,7% | 34,5% |
| 2800 | 15,4% | 19,6% |
| Estimativa | **2591** [2557–2624] | 2621 [2587–2655] |

Com 0,1 s, a avaliação nova (mais lenta) não compensa. Os intervalos se sobrepõem.

**Condições parecidas com as do app (3 workers, 1 s por lance, contra o Stockfish 2800 com 1 s, 40 partidas):**
- e8: +13 =7 −20, **41,3%** (−61) → ~2740
- e7 (22/12): +7 =7 −26, 26,3% (−179) → ~2620

Com 40 partidas cada, o intervalo é grande (±100), mas o resultado vai na mesma direção dos confrontos diretos com 0,5–1 s (+22 Elo).

**Livro de aberturas (posição inicial, 0,1 s, contra o Stockfish 2700, 120 partidas cada):**
- com livro: +58 =12 −50, **53,3%**
- sem livro: +40 =18 −62, 40,8%
- diferença ≈ **+85 Elo**

## Stockfish 19 como motor principal (28/12/2026)

O motor próprio foi trocado pelo Stockfish 19 lite em WebAssembly (pacote npm `stockfish` 19.0.2, sem modificações, GPL v3). O motor próprio continua no app para as regras do jogo e como reserva, se o Stockfish não carregar.

- **Contra o motor anterior (e8), 1 núcleo, 0,1 s por lance, 100 partidas:** +98 =2 −0 (99,0%). Com um placar assim a diferença em Elo só tem limite inferior: mais de ~650.
- **Contra o Stockfish 17.1 limitado em 3000, 1 núcleo, 0,1 s por lance, 100 partidas:** +78 =19 −3 (87,5%), +338 [271, 433]. Na mesma escala, o motor anterior ficava em ~2590.
- **No navegador (servidor de teste, 3 núcleos, posição de abertura):** profundidade 27–31 em 10 s.
- **Vários núcleos:** o `sw.js` acrescenta os cabeçalhos COOP/COEP, que o GitHub Pages não envia. Sem eles, o app usa a versão de um núcleo.
- **Vez do adversário:** o Stockfish analisa sem parar e aproveita a tabela no lance seguinte.
- **Memória:** guarda só análises do Stockfish (lance, nota e profundidade por posição), durante e depois da partida. A memória do motor antigo não é usada por ele.
- **Testado (Chromium):** com e sem vários núcleos, sem internet, desfazer, memória, aprendizado depois do mate, PGN, reserva sem Stockfish e atualização a partir da versão antiga instalada. Não foi testado num celular real.

## Stockfish 19 completo (28/12/2026)

O app passou a usar a versão completa do Stockfish 19 (rede neural grande, 95 MB), a mais forte que existe para navegador.

- **Completa × leve, 1 núcleo, 0,1 s por lance, 100 partidas:** +26 =63 −11 (57,5%), +53 [12, 95]. Ela calcula cerca de metade das posições por segundo, mas avalia muito melhor.
- **Download:** em 10 partes, com progresso e retomada, conferido por SHA-256 e guardado no aparelho. Em dados móveis o app pergunta antes. Enquanto isso joga com a versão leve, e a troca acontece no meio da partida, sem esperar.
- **Segurança:** se a versão completa não abrir (falta de memória), o app volta sozinho para a leve.
- **Núcleos:** até 6 em aparelhos com 8 (antes, até 4). Tabela de 256 MB em aparelhos com 8 GB de memória ou mais.
- **Livro e memória:** com a versão completa, o livro e as análises da versão leve aparecem na hora, mas o motor continua pensando e corrige a sugestão se achar coisa melhor.
- **Testado (Chromium):** download interrompido e retomado, troca durante a partida, reabertura sem internet (2 s), volta para a leve, livro, memória e mate. Não foi testado num celular real.
