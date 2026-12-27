# CGL serial reader

Invsto loads the English OCR worker on the first camera or photo scan. These files are distributed with the site so no recognition service receives the image. Keep both the SIMD and non-SIMD cores.

| npm package | Source files |
| --- | --- |
| [tesseract.js@6.0.1](https://github.com/naptha/tesseract.js) | dist/tesseract.min.js, dist/worker.min.js and both license notices. See tesseract-LICENSE.md. |
| [tesseract.js-core@6.0.0](https://github.com/naptha/tesseract.js-core) | tesseract-core-lstm.wasm.js and tesseract-core-simd-lstm.wasm.js. See core-LICENSE. |
| [@tesseract.js-data/eng@1.0.0](https://github.com/naptha/tessdata) | 4.0.0_best_int/eng.traineddata.gz from the English package (MIT). The [Tesseract language data](https://github.com/tesseract-ocr/tessdata_fast) uses Apache 2.0, included in core-LICENSE. |

Copy the files unchanged from the indicated package versions. Bump the reader cache path if the language file changes.
