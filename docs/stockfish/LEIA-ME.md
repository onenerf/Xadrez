# Stockfish 19 (lite) em WebAssembly

Arquivos sem modificação do pacote npm `stockfish` 19.0.2 (Stockfish.js, de Nathan Rugg / Chess.com, LLC),
baseado no Stockfish (T. Romstad, M. Costalba, J. Kiiski, G. Linscott e outros colaboradores).
Licença: GNU GPL v3 (texto em `COPYING.txt`).
Código-fonte: https://github.com/nmrugg/stockfish.js (versão 19.0.2) e https://github.com/official-stockfish/Stockfish

- `stockfish-19-lite.js/.wasm`: vários núcleos (precisa de página isolada; o `sw.js` do app cuida disso).
- `stockfish-19-lite-single.js/.wasm`: um núcleo, funciona em qualquer página.
