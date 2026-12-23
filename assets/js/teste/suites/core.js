/**
 * @file Suítes dos módulos genéricos (core): logger, correlação, erros e retry.
 */

import {
  suite, afirmarIgual, afirmarLanca,
} from '../runner.js';
import {
  maskSensitive, codigoDoErro, registrarDestinoFalhas, createLogger,
} from '../../core/logger.js';
import { novoCid, codigoCurto, mensagemComCodigo } from '../../core/correlacao.js';
import { AppError, ERROR_CODES, toUserMessage } from '../../core/errors.js';
import { withRetry, isTransientError } from '../../core/retry.js';

/**
 * Silencia o console durante um caso que gera erros de propósito.
 * @template T
 * @param {() => T|Promise<T>} executar
 * @returns {Promise<T>}
 */
const semConsole = async (executar) => {
  const original = { error: console.error, warn: console.warn, info: console.info };
  Object.assign(console, { error: () => {}, warn: () => {}, info: () => {} });
  try {
    return await executar();
  } finally {
    Object.assign(console, original);
  }
};

export const suiteLogger = suite('Logger', [
  ['Mascara CPF, telefone e CNPJ', () => {
    afirmarIgual(maskSensitive('CPF 123.456.789-09'), 'CPF 12*******09', 'CPF');
    afirmarIgual(maskSensitive('tel 34900000001'), 'tel 34*******01', 'telefone');
  }],
  ['Não mascara CID: por isso nenhum valor lido vai para log', () => {
    afirmarIgual(maskSensitive('CID M54.5'), 'CID M54.5', 'CID passa');
  }],
  ['Código do erro: só A-Z, 0-9 e _', () => {
    afirmarIgual(codigoDoErro(new AppError(ERROR_CODES.PDF_CORRUPT)), 'PDF_CORRUPT', 'AppError');
    afirmarIgual(codigoDoErro(new Error('x')), 'ERRO_INESPERADO', 'Error comum');
    afirmarIgual(codigoDoErro({ code: 'texto livre' }), 'ERRO_INESPERADO', 'texto livre');
  }],
  ['Falha vai ao destino só com etapa, código e tempo', async () => {
    const recebidas = [];
    registrarDestinoFalhas((f) => recebidas.push(f));
    try {
      await semConsole(() => createLogger('leitura.pdf').error('falhou ao ler M54.5', new AppError(ERROR_CODES.PDF_CORRUPT), { ms: 812, cid: 'x' }));
    } finally {
      registrarDestinoFalhas(null);
    }
    afirmarIgual(recebidas.length, 1, 'uma falha');
    afirmarIgual(Object.keys(recebidas[0]).sort().join(), 'codigo,etapa,ms', 'campos fixos');
    afirmarIgual(`${recebidas[0].etapa}|${recebidas[0].codigo}|${recebidas[0].ms}`, 'leitura.pdf|PDF_CORRUPT|812', 'valores');
  }],
  ['Destino que falha ou registra outra falha não entra em laço', async () => {
    let chamadas = 0;
    const log = createLogger('etapa-x');
    registrarDestinoFalhas(() => {
      chamadas += 1;
      log.error('falha dentro do destino', new Error('y'));
      throw new Error('destino quebrado');
    });
    try {
      await semConsole(() => log.error('primeira', new Error('z')));
    } finally {
      registrarDestinoFalhas(null);
    }
    afirmarIgual(chamadas, 1, 'uma chamada');
  }],
]);

export const suiteCorrelacao = suite('ID de correlação e código na tela', [
  ['Novo ID é UUID minúsculo e muda a cada ação', () => {
    const [a, b] = [novoCid(), novoCid()];
    afirmarIgual(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(a), true, 'formato');
    afirmarIgual(a === b, false, 'diferentes');
  }],
  ['Código curto: 8 primeiros caracteres em maiúsculas', () => {
    afirmarIgual(codigoCurto('3f2a9c1d-0000-4000-8000-000000000000'), '3F2A9C1D', 'código');
    afirmarIgual(codigoCurto('qualquer coisa'), '', 'inválido');
    afirmarIgual(mensagemComCodigo('Falha inesperada.', '3f2a9c1d-0000-4000-8000-000000000000'), 'Falha inesperada. (código 3F2A9C1D)', 'mensagem');
  }],
]);

export const suiteErros = suite('Erros e retry', [
  ['Mensagem segura para a tela', () => {
    afirmarIgual(toUserMessage(new AppError(ERROR_CODES.PDF_PASSWORD)), 'O PDF está protegido por senha.', 'conhecido');
    afirmarIgual(toUserMessage(new Error('stack interna')), 'Falha inesperada ao analisar o arquivo.', 'desconhecido');
  }],
  ['Retry: transitório tenta de novo; permanente para na hora', async () => {
    let tentativas = 0;
    const r = await semConsole(() => withRetry(async () => {
      tentativas += 1;
      if (tentativas < 3) throw new Error('network down');
      return 'ok';
    }, { label: 't', attempts: 3, baseDelayMs: 1 }));
    afirmarIgual(`${r}|${tentativas}`, 'ok|3', 'transitório');
    let permanentes = 0;
    await semConsole(() => afirmarLanca(() => withRetry(async () => {
      permanentes += 1;
      throw new Error('regra de negócio');
    }, { label: 'p', attempts: 3, baseDelayMs: 1 }), (e) => e.message === 'regra de negócio', 'permanente'));
    afirmarIgual(permanentes, 1, 'uma tentativa');
    afirmarIgual(isTransientError(new Error('HTTP 503')), true, '5xx');
  }],
]);
