/**
 * @file Configuração pública do frontend (vai para o GitHub; nada aqui é segredo).
 *
 * Origem: nf-mediquo/assets/js/config/portal.js. Mudou: versão do frontend e limite do corpo.
 * Incremento 3: tamanho máximo do PDF do atestado (o mesmo do servidor) e tempo do envio.
 * Incremento 5: limites da leitura do atestado e endereços (versões fixas) do pdf.js e do Tesseract.
 *
 * `gasUrl`: URL /exec da implantação do Web App do Apps Script. Para trocar: Implantar →
 * Gerenciar implantações → copiar a URL do app da Web. Atualizar a implantação existente
 * (✏️ → Nova versão) mantém a mesma URL. Vazia até a primeira implantação.
 */

/**
 * @typedef {Object} AppConfig
 * @property {string} versaoFrontend  Trocar a cada entrega, junto da do backend.
 * @property {string} gasUrl          URL do Web App (termina em /exec) ou '' antes da implantação.
 * @property {number} timeoutMs       Tempo máximo de uma chamada ao Apps Script.
 * @property {number} corpoMaxChars   Mesmo limite do servidor (HTTP_LIMITES.CORPO_MAX_CHARS).
 * @property {number} pdfMaxBytes     Mesmo limite do servidor (DRIVE.ARQUIVO_MAX_BYTES).
 * @property {number} envioTimeoutMs  Tempo máximo do envio do atestado (PDF de 5 MB no 4G + gravação).
 */

/** @type {Readonly<AppConfig>} */
export const APP_CONFIG = Object.freeze({
  versaoFrontend: '0.6.0',
  gasUrl: 'https://script.google.com/macros/s/AKfycbwte7Jhi3rgxdGZ4IrrObJmZJLLdv7xt3XFT6kTY5yaQAduOmwSk-_XJfggaYKkVErMIg/exec',
  timeoutMs: 25 * 1000,
  corpoMaxChars: 7 * 1024 * 1024,
  pdfMaxBytes: 5 * 1024 * 1024,
  envioTimeoutMs: 120 * 1000,
});

/**
 * @typedef {Object} LimitesLeitura
 * @property {number} maxPaginas        Páginas lidas por PDF (texto digital).
 * @property {number} maxPaginasOcr     Páginas que podem passar por OCR por PDF.
 * @property {number} larguraOcrPx      Largura do render para o OCR (~300 dpi em A4).
 * @property {number} rapidaTimeoutMs   Leitura rápida antes do envio (prompt 5.1: ~2 s); depois, o PDF segue sem indício.
 * @property {number} rapidaMaxPaginas  Páginas olhadas na leitura rápida.
 * @property {number} registroTimeoutMs Tempo máximo do `colab.registrarLeitura` (inclui a consulta à plataforma).
 */

/** @type {Readonly<LimitesLeitura>} */
export const LEITURA = Object.freeze({
  maxPaginas: 5,
  maxPaginasOcr: 2,
  larguraOcrPx: 2000,
  rapidaTimeoutMs: 2000,
  rapidaMaxPaginas: 3,
  registroTimeoutMs: 60 * 1000,
});

/**
 * Bibliotecas de leitura: o pdf.js e o Tesseract.js vêm do import map das páginas (URL e SRI fixos);
 * aqui ficam só os recursos que elas baixam sozinhas. Ao trocar uma versão, troque aqui, no import
 * map de `index.html` e de `teste/index.html` e o hash do import map no `vercel.json`
 * (`node tools/import-map-hash.mjs`).
 * Origem: nf-mediquo/assets/js/config/app.js (CDN). Mudou: nada nas versões.
 * @type {Readonly<Record<string, string>>}
 */
export const CDN = Object.freeze({
  pdfWorker: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/build/pdf.worker.min.mjs',
  pdfCMaps: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/cmaps/',
  pdfStandardFonts: 'https://cdn.jsdelivr.net/npm/pdfjs-dist@4.10.38/standard_fonts/',
  tesseractWorker: 'https://cdn.jsdelivr.net/npm/tesseract.js@6.0.1/dist/worker.min.js',
  tesseractCore: 'https://cdn.jsdelivr.net/npm/tesseract.js-core@6.1.2',
  tesseractLang: 'https://cdn.jsdelivr.net/npm/@tesseract.js-data/por@1.0.0/4.0.0_best_int',
});

/**
 * Novas tentativas ao carregar biblioteca ou modelo pela rede.
 * @type {Readonly<{attempts: number, baseDelayMs: number}>}
 */
export const RETRY_POLICY = Object.freeze({ attempts: 3, baseDelayMs: 800 });
