# Xadrez — motor sugere as pretas

App de xadrez para celular: você joga com as duas cores e o motor mostra com uma seta o melhor lance das pretas (ou das brancas, ou dos dois lados). Regras completas, relógio por jogada, desfazer, tela cheia, tema claro/escuro e cópia da partida em PGN.

- **App instalável (PWA, funciona offline):** pasta `docs/` (GitHub Pages) — https://onenerf.github.io/Xadrez/
- Motor: `docs/engine.js` (o mesmo arquivo roda no navegador, em Web Workers e no Node)
- Livro de aberturas (5000 posições analisadas pelo Stockfish completo): `docs/livro.js`
- Memória de fábrica (aberturas analisadas a fundo pelo próprio motor): `docs/memoria.js`
- Ferramentas de teste e ajuste: `tests/` · Relatório: `RELATORIO.md`

## Instalar no celular (Android, Chrome)
1. Abra https://onenerf.github.io/Xadrez/
2. Menu ⋮ → **Instalar app** (ou "Adicionar à tela inicial").
3. O ícone do cavalo aparece na tela inicial; o app abre em tela cheia e funciona sem internet.

No iPhone (Safari): botão Compartilhar → **Adicionar à Tela de Início**.
