/**
 * @file OCR com Tesseract.js (idioma "por"), carregado sob demanda.
 *
 * Origem: nf-mediquo/assets/js/core/ocr.js. Mudou: `recognizeCanvas` devolve o texto e a
 * confiança (0 a 100), que a leitura do atestado guarda por campo (prompt 8.0: método e
 * confiança); sem o lote do NF, o worker é encerrado ao fim de cada leitura (`terminateOcr`).
 *
 * Um único worker é criado na primeira página digitalizada (criar custa ~1–3 s e baixa o modelo,
 * que o próprio Tesseract guarda em IndexedDB para as próximas visitas). Só roda quando uma página
 * não tem texto digital: no envio, o colaborador já pode estar escolhendo o horário.
 */

import { CDN, RETRY_POLICY } from '../config/app.js';
import { AppError, ERROR_CODES } from './errors.js';
import { createLogger } from './logger.js';
import { withRetry } from './retry.js';

const log = createLogger('ocr');

/** @typedef {any} TesseractWorker Worker do Tesseract.js (tipagem externa). */

/**
 * @typedef {Object} ResultadoOcr
 * @property {string} texto
 * @property {number} confianca 0 a 100 (média do Tesseract).
 */

/** @type {Promise<TesseractWorker>|null} */
let workerPromise = null;

/**
 * Cria (uma vez) o worker de OCR, com retry para falhas de rede.
 * @returns {Promise<TesseractWorker>}
 * @throws {AppError} LIB_LOAD_FAILED
 */
const getWorker = () => {
  if (workerPromise) return workerPromise;
  const stopTimer = log.time('inicialização do OCR');
  workerPromise = withRetry(async () => {
    const tesseract = await import('tesseract.js');
    // O build ESM expõe a API no export default; o de Node, como export nomeado.
    const createWorker = tesseract.createWorker ?? tesseract.default?.createWorker;
    if (typeof createWorker !== 'function') throw new Error('API do Tesseract.js indisponível');
    return createWorker('por', 1, {
      workerPath: CDN.tesseractWorker,
      corePath: CDN.tesseractCore,
      langPath: CDN.tesseractLang,
      errorHandler: (error) => log.warn('erro interno do worker de OCR', { reason: error instanceof Error ? error.name : 'desconhecido' }),
    });
  }, { label: 'inicializar OCR', ...RETRY_POLICY })
    .then(async (worker) => {
      await worker.setParameters({ preserve_interword_spaces: '1' });
      log.info('OCR pronto', { elapsedMs: stopTimer() });
      return worker;
    })
    .catch((error) => {
      workerPromise = null;
      throw new AppError(ERROR_CODES.LIB_LOAD_FAILED, 'falha ao iniciar Tesseract', { cause: error });
    });
  return workerPromise;
};

/**
 * Reconhece o texto de um canvas. Chamadas em sequência (o worker é único).
 * @param {HTMLCanvasElement} canvas
 * @returns {Promise<ResultadoOcr>}
 * @throws {AppError} LIB_LOAD_FAILED | OCR_FAILED
 */
export const recognizeCanvas = async (canvas) => {
  const worker = await getWorker();
  const stopTimer = log.time('OCR de página');
  try {
    const { data } = await worker.recognize(canvas);
    const confianca = Math.max(0, Math.min(100, Math.round(Number(data?.confidence) || 0)));
    log.info('OCR concluído', { elapsedMs: stopTimer(), confianca });
    return { texto: typeof data?.text === 'string' ? data.text : '', confianca };
  } catch (error) {
    throw new AppError(ERROR_CODES.OCR_FAILED, 'recognize falhou', { cause: error });
  }
};

/**
 * Encerra o worker (se existir) e libera memória (~100 MB de WASM).
 * @returns {Promise<void>}
 */
export const terminateOcr = async () => {
  if (!workerPromise) return;
  const pending = workerPromise;
  workerPromise = null;
  try {
    const worker = await pending;
    await worker.terminate();
    log.info('worker de OCR encerrado');
  } catch (error) {
    // Falha ao encerrar não afeta resultados; registrada para diagnóstico.
    log.warn('não foi possível encerrar o OCR', { reason: error instanceof Error ? error.message : String(error) });
  }
};
