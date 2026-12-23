/**
 * @file Conferência do PDF escolhido pelo colaborador e conversão para base64, antes do envio.
 *
 * Origem: nf-mediquo/assets/js/core/file-guard.js. Mudou: limite de `config/app.js` (o mesmo do
 * servidor), extensão `.pdf` ou tipo `application/pdf` (no celular o nome pode vir sem extensão) e
 * base64 em blocos, para mandar no corpo da requisição. O servidor confere tudo de novo
 * (40_Drive.gs): o navegador só evita mandar 5 MB à toa. Incremento 5: devolve também os bytes,
 * para a leitura do atestado.
 *
 * A decisão usa a assinatura binária `%PDF-` no começo do arquivo (extensão e tipo são do navegador
 * e não são confiáveis).
 */

import { APP_CONFIG } from '../config/app.js';
import { AppError, ERROR_CODES } from './errors.js';

/** Bytes iniciais inspecionados em busca da assinatura (a especificação tolera lixo antes do cabeçalho). */
const JANELA_ASSINATURA = 1024;
/** "%PDF-" em ASCII. */
const ASSINATURA_PDF = Object.freeze([0x25, 0x50, 0x44, 0x46, 0x2d]);
/** Bloco da conversão para base64 (múltiplo de 3: os blocos concatenados formam um base64 válido). */
const BLOCO_BASE64 = 3 * 8192;

/**
 * Pré-filtro síncrono (barato) por nome, tipo e tamanho.
 * @param {{name: string, type: string, size: number}} arquivo
 * @returns {AppError|null}
 */
export const conferirArquivo = (arquivo) => {
  if (!arquivo || typeof arquivo.size !== 'number') return new AppError(ERROR_CODES.INVALID_FILE, 'entrada não é arquivo');
  const parecePdf = /\.pdf$/i.test(String(arquivo.name)) || arquivo.type === 'application/pdf';
  if (!parecePdf) return new AppError(ERROR_CODES.INVALID_FILE, 'nem extensão nem tipo de PDF');
  if (arquivo.size === 0) return new AppError(ERROR_CODES.INVALID_FILE, 'arquivo vazio');
  if (arquivo.size > APP_CONFIG.pdfMaxBytes) return new AppError(ERROR_CODES.FILE_TOO_LARGE, `tamanho ${arquivo.size}`);
  return null;
};

/**
 * Procura a assinatura `%PDF-` na janela inicial.
 * @param {Uint8Array} bytes
 * @returns {boolean}
 */
export const temAssinaturaPdf = (bytes) => {
  const limite = Math.min(bytes.length, JANELA_ASSINATURA) - ASSINATURA_PDF.length;
  for (let i = 0; i <= limite; i += 1) {
    if (ASSINATURA_PDF.every((b, j) => bytes[i + j] === b)) return true;
  }
  return false;
};

/**
 * Bytes → base64, em blocos (evita estourar a pilha com `String.fromCharCode` de 5 MB).
 * @param {Uint8Array} bytes
 * @returns {string}
 */
export const bytesParaBase64 = (bytes) => {
  const partes = [];
  for (let i = 0; i < bytes.length; i += BLOCO_BASE64) {
    partes.push(btoa(String.fromCharCode(...bytes.subarray(i, i + BLOCO_BASE64))));
  }
  return partes.join('');
};

/**
 * Lê o arquivo, confirma que é PDF de verdade e devolve o base64 e os bytes (Incremento 5: a leitura
 * do atestado usa os mesmos bytes, sem ler o arquivo de novo).
 * @param {File} arquivo
 * @returns {Promise<{base64: string, bytes: number, conteudo: Uint8Array}>}
 * @throws {AppError} INVALID_FILE | FILE_TOO_LARGE.
 */
export const lerPdfParaEnvio = async (arquivo) => {
  const erro = conferirArquivo(arquivo);
  if (erro) throw erro;
  const bytes = new Uint8Array(await arquivo.arrayBuffer());
  if (!temAssinaturaPdf(bytes)) throw new AppError(ERROR_CODES.INVALID_FILE, 'assinatura %PDF- ausente');
  return { base64: bytesParaBase64(bytes), bytes: bytes.length, conteudo: bytes };
};
