# Xadrez — motor sugere as pretas

App de xadrez para celular: você joga com as duas cores e o motor mostra com uma seta o melhor lance das pretas (ou das brancas, ou dos dois lados). Regras completas, relógio por jogada, desfazer, tela cheia, tema claro/escuro e cópia da partida em PGN.

- **App instalável (PWA, funciona offline):** pasta `docs/` (GitHub Pages) — https://onenerf.github.io/Xadrez/
- Motor principal: **Stockfish 19 completo** em WebAssembly (95 MB, baixado na primeira vez e guardado no aparelho; até lá, e em aparelhos que não o abrem, a versão leve), em `docs/stockfish/` (sem modificações; licença GPL v3, veja `docs/stockfish/LEIA-ME.md`), ligado ao app por `docs/sf.js`
- Regras do jogo e motor reserva (se o Stockfish não carregar): `docs/engine.js`
- Livro de aberturas (5000 posições analisadas pelo Stockfish completo): `docs/livro.js`
- Memória de fábrica (do motor reserva): `docs/memoria.js`
- Ferramentas de teste e ajuste: `tests/` · Relatório: `RELATORIO.md`

## Instalar no celular (Android, Chrome)
1. Abra https://onenerf.github.io/Xadrez/
2. Menu ⋮ → **Instalar app** (ou "Adicionar à tela inicial").
3. O ícone do cavalo aparece na tela inicial; o app abre em tela cheia e funciona sem internet.

No iPhone (Safari): botão Compartilhar → **Adicionar à Tela de Início**.
