# Stockfish 19 em WebAssembly

Arquivos sem modificação do pacote npm `stockfish` 19.0.2 (Stockfish.js, de Nathan Rugg / Chess.com, LLC),
baseado no Stockfish (T. Romstad, M. Costalba, J. Kiiski, G. Linscott e outros colaboradores).
Licença: GNU GPL v3 (texto em `COPYING.txt`).
Código-fonte: https://github.com/nmrugg/stockfish.js (versão 19.0.2) e https://github.com/official-stockfish/Stockfish

- `stockfish-19-lite.js/.wasm`: vários núcleos (precisa de página isolada; o `sw.js` do app cuida disso).
- `stockfish-19-lite-single.js/.wasm`: um núcleo, funciona em qualquer página.
- `stockfish-19.js` e `completo/parte-00.bin` … `parte-09.bin`: versão completa (rede neural grande). As partes são o `stockfish-19.wasm`
  original cortado em pedaços de 10 MB; `cat completo/*.bin > stockfish-19.wasm` devolve o arquivo idêntico
  (SHA-256 `a599d78d72e0722d8895be84aca8b492d12e8bba3cdfcbcbc4a64017888c6667`). O `sf.js` baixa, confere e junta as partes no aparelho.
