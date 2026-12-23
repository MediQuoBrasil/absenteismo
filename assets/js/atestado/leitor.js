/**
 * @file Leitura do PDF do atestado no navegador (prompt 8.0): texto digital com o pdf.js e OCR
 * (Tesseract, `por`) só nas páginas sem texto; depois, as regras de `regras.js`.
 *
 * A escolha entre texto e OCR é pela quantidade de texto extraído da página, não pela presença de
 * imagem: o modelo da Mevo tem uma imagem do tamanho da página por trás do texto digital (3.3).
 * Nada aqui decide o caso: o resultado vai ao servidor como "informado pelo navegador" (8.0) e a
 * médica confere. Nenhum valor lido vai para log, console ou armazenamento do navegador: só
 * contagens, método e tempo.
 */

import { LEITURA } from '../config/app.js';
import { createLogger } from '../core/logger.js';
import { recognizeCanvas, terminateOcr } from '../core/ocr.js';
import {
  linksDaPagina, metadadosDoPdf, openPdf, releaseCanvas, renderPageToCanvas, textoDaPagina,
} from '../core/pdf-reader.js';
import {
  contarCaracteres, lerAtestado, lerMetadadosIcp, MIN_CARACTERES_TEXTO,
} from './regras.js';

const log = createLogger('leitura');

/**
 * @typedef {import('./regras.js').LeituraAtestado} LeituraAtestado
 * @typedef {import('./regras.js').PaginaLida} PaginaLida
 * @typedef {import('../core/ocr.js').ResultadoOcr} ResultadoOcr
 */

/**
 * @typedef {Object} OpcoesLeitura
 * @property {boolean} [somenteTexto]  Sem OCR (leitura rápida antes do envio).
 * @property {number} [maxPaginas]
 * @property {(canvas: HTMLCanvasElement) => Promise<ResultadoOcr>} [ocr]  Troca o Tesseract (testes).
 */

/**
 * @typedef {Object} ResultadoLeitura
 * @property {LeituraAtestado} leitura
 * @property {number} totalPaginas
 * @property {number} paginasComTexto  Páginas com texto digital suficiente.
 * @property {number} paginasOcr
 */

/**
 * Lê uma página: texto digital e, se faltar texto e ainda houver cota, OCR.
 * @param {any} page
 * @param {{usarOcr: boolean, ocr: (canvas: HTMLCanvasElement) => Promise<ResultadoOcr>}} modo
 * @returns {Promise<PaginaLida & {comTexto: boolean}>}
 */
const lerPagina = async (page, modo) => {
  const texto = await textoDaPagina(page);
  const comTexto = contarCaracteres(texto) >= MIN_CARACTERES_TEXTO;
  if (comTexto || !modo.usarOcr) {
    return {
      texto, metodo: 'texto', confianca: comTexto ? 100 : 0, comTexto,
    };
  }
  const canvas = await renderPageToCanvas(page, LEITURA.larguraOcrPx);
  try {
    const r = await modo.ocr(canvas);
    return {
      texto: r.texto, metodo: 'ocr', confianca: r.confianca, comTexto: false,
    };
  } finally {
    releaseCanvas(canvas);
  }
};

/**
 * Lê o PDF do atestado.
 * @param {Uint8Array} bytes Já conferidos (`%PDF-`, tamanho). Não são alterados.
 * @param {OpcoesLeitura} [opcoes]
 * @returns {Promise<ResultadoLeitura>}
 * @throws {import('../core/errors.js').AppError} PDF_PASSWORD | PDF_CORRUPT | LIB_LOAD_FAILED | OCR_FAILED
 */
export const lerPdfDoAtestado = async (bytes, opcoes = {}) => {
  const inicio = performance.now();
  const somenteTexto = opcoes.somenteTexto === true;
  const ocr = opcoes.ocr ?? recognizeCanvas;
  const pdf = await openPdf(bytes);
  let paginasOcr = 0;
  try {
    const info = await metadadosDoPdf(pdf);
    const totalPaginas = Number(pdf.numPages) || 0;
    const ler = Math.min(totalPaginas, opcoes.maxPaginas ?? LEITURA.maxPaginas);
    /** @type {Array<PaginaLida & {comTexto: boolean}>} */
    const paginas = [];
    /** @type {string[]} */
    const links = [];
    // Páginas em sequência: o OCR é pesado e o worker é único.
    for (let numero = 1; numero <= ler; numero += 1) {
      // eslint-disable-next-line no-await-in-loop -- processamento sequencial intencional.
      const page = await pdf.getPage(numero);
      try {
        const usarOcr = !somenteTexto && paginasOcr < LEITURA.maxPaginasOcr;
        // eslint-disable-next-line no-await-in-loop
        const lida = await lerPagina(page, { usarOcr, ocr });
        if (lida.metodo === 'ocr') paginasOcr += 1;
        paginas.push(lida);
        // eslint-disable-next-line no-await-in-loop
        links.push(...await linksDaPagina(page));
      } finally {
        page.cleanup();
      }
    }
    const leitura = lerAtestado(paginas, { metadados: lerMetadadosIcp(info), links });
    const resultado = {
      leitura, totalPaginas, paginasComTexto: paginas.filter((p) => p.comTexto).length, paginasOcr,
    };
    log.info('atestado lido', {
      metodo: leitura.metodo, paginas: ler, totalPaginas, paginasOcr, ms: Math.round(performance.now() - inicio),
    });
    return resultado;
  } finally {
    await pdf.destroy();
    if (paginasOcr > 0 && !opcoes.ocr) await terminateOcr();
  }
};

export default lerPdfDoAtestado;
