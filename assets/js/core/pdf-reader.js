/**
 * @file Acesso ao pdf.js: carregamento sob demanda, abertura do documento, texto de cada página,
 * metadados, links das anotações e renderização de página para o OCR.
 *
 * Origem: nf-mediquo/assets/js/core/pdf-reader.js. Mudou: o texto da página vem pronto
 * (`textoDaPagina`, quebra de linha onde o pdf.js marca fim de linha, sem a reconstrução de
 * colunas do `text-layout`, que este produto não usa), metadados (`getMetadata`, D27), links das
 * anotações (8.2) e `precarregarPdfJs` (prompt 12: pré-carregar quando a tela de envio aparece).
 * Os bytes passados ao pdf.js são uma cópia: o pdf.js transfere o buffer ao worker.
 *
 * A biblioteca é resolvida pelo import map da página ("pdfjs-dist" → CDN com SRI) e só é baixada
 * quando a tela de envio aparece ou no primeiro PDF.
 */

import { CDN, RETRY_POLICY } from '../config/app.js';
import { AppError, ERROR_CODES } from './errors.js';
import { createLogger } from './logger.js';
import { withRetry } from './retry.js';

const log = createLogger('pdf-reader');

/** @typedef {any} PdfJsLib Módulo pdf.js (tipagem externa). */
/** @typedef {any} PdfDocumentProxy */
/** @typedef {any} PdfPageProxy */

/** @type {Promise<PdfJsLib>|null} Singleton preguiçoso da biblioteca. */
let pdfJsPromise = null;

/**
 * Carrega o pdf.js uma única vez (com retry). Em caso de falha, o cache é limpo para permitir
 * nova tentativa no próximo arquivo.
 * @returns {Promise<PdfJsLib>}
 * @throws {AppError} LIB_LOAD_FAILED
 */
const loadPdfJs = () => {
  if (pdfJsPromise) return pdfJsPromise;
  pdfJsPromise = withRetry(() => import('pdfjs-dist'), { label: 'carregar pdf.js', ...RETRY_POLICY })
    .then((lib) => {
      // eslint-disable-next-line no-param-reassign -- configuração global exigida pela biblioteca.
      lib.GlobalWorkerOptions.workerSrc = CDN.pdfWorker;
      log.info('pdf.js carregado', { version: lib.version });
      return lib;
    })
    .catch((error) => {
      pdfJsPromise = null;
      throw new AppError(ERROR_CODES.LIB_LOAD_FAILED, 'falha ao importar pdf.js', { cause: error });
    });
  return pdfJsPromise;
};

/**
 * Começa a baixar o pdf.js sem esperar (a falha aparece de novo, se houver, no primeiro PDF).
 * @returns {void}
 */
export const precarregarPdfJs = () => {
  loadPdfJs().catch(() => { /* Sem rede agora: o primeiro PDF tenta de novo. */ });
};

/**
 * Abre um PDF a partir dos bytes já validados. Execução de JS embutido e XFA ficam desativados.
 * @param {Uint8Array} bytes Não é alterado (o pdf.js recebe uma cópia).
 * @returns {Promise<PdfDocumentProxy>}
 * @throws {AppError} PDF_PASSWORD | PDF_CORRUPT | LIB_LOAD_FAILED
 */
export const openPdf = async (bytes) => {
  const pdfjs = await loadPdfJs();
  try {
    const task = pdfjs.getDocument({
      data: bytes.slice(),
      isEvalSupported: false,
      enableXfa: false,
      disableFontFace: false,
      useSystemFonts: false,
      cMapUrl: CDN.pdfCMaps,
      cMapPacked: true,
      standardFontDataUrl: CDN.pdfStandardFonts,
      stopAtErrors: false,
    });
    return await task.promise;
  } catch (error) {
    const { name } = /** @type {{name?: string}} */ (error ?? {});
    if (name === 'PasswordException') {
      throw new AppError(ERROR_CODES.PDF_PASSWORD, 'PDF com senha', { cause: error });
    }
    throw new AppError(ERROR_CODES.PDF_CORRUPT, `getDocument falhou: ${name ?? 'desconhecido'}`, { cause: error });
  }
};

/**
 * Texto digital de uma página: os itens na ordem do arquivo, com quebra de linha onde o pdf.js
 * marca fim de linha. A ordem não é a visual (na Mevo o título sai no fim): as regras não dependem dela.
 * @param {PdfPageProxy} page
 * @returns {Promise<string>}
 */
export const textoDaPagina = async (page) => {
  const content = await page.getTextContent({ includeMarkedContent: false });
  return content.items.map((item) => `${String(item.str ?? '')}${item.hasEOL ? '\n' : ''}`).join('');
};

/**
 * Endereços das anotações de link de uma página (8.2: extrair os links). Falha vira lista vazia.
 * @param {PdfPageProxy} page
 * @returns {Promise<string[]>}
 */
export const linksDaPagina = async (page) => {
  try {
    const anotacoes = await page.getAnnotations();
    return anotacoes.map((a) => String(a.url ?? '')).filter((url) => /^https?:\/\//i.test(url)).slice(0, 20);
  } catch (error) {
    log.warn('anotações ilegíveis', { reason: error instanceof Error ? error.name : 'desconhecido' });
    return [];
  }
};

/**
 * Dicionário de informações do PDF (com os metadados personalizados em `Custom`). Falha vira `null`.
 * @param {PdfDocumentProxy} pdf
 * @returns {Promise<Record<string, unknown>|null>}
 */
export const metadadosDoPdf = async (pdf) => {
  try {
    const { info } = await pdf.getMetadata();
    return info && typeof info === 'object' ? info : null;
  } catch (error) {
    log.warn('metadados ilegíveis', { reason: error instanceof Error ? error.name : 'desconhecido' });
    return null;
  }
};

/**
 * Renderiza a página num canvas com largura próxima de `targetWidthPx`.
 * O chamador é responsável por liberar o canvas (`releaseCanvas`).
 * @param {PdfPageProxy} page
 * @param {number} targetWidthPx
 * @returns {Promise<HTMLCanvasElement>}
 */
export const renderPageToCanvas = async (page, targetWidthPx) => {
  const baseViewport = page.getViewport({ scale: 1 });
  const scale = Math.min(4, Math.max(1, targetWidthPx / baseViewport.width));
  const viewport = page.getViewport({ scale });

  const canvas = document.createElement('canvas');
  canvas.width = Math.floor(viewport.width);
  canvas.height = Math.floor(viewport.height);
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new AppError(ERROR_CODES.OCR_FAILED, 'canvas 2d indisponível');

  context.fillStyle = '#ffffff';
  context.fillRect(0, 0, canvas.width, canvas.height);
  await page.render({ canvasContext: context, viewport }).promise;
  return canvas;
};

/**
 * Libera a memória de um canvas grande imediatamente.
 * @param {HTMLCanvasElement} canvas
 * @returns {void}
 */
export const releaseCanvas = (canvas) => {
  // eslint-disable-next-line no-param-reassign -- zerar dimensões libera o buffer de pixels.
  canvas.width = 0;
  // eslint-disable-next-line no-param-reassign
  canvas.height = 0;
};
