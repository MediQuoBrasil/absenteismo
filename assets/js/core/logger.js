/**
 * @file Logger estruturado com mascaramento de dados sensíveis.
 *
 * Origem: nf-mediquo/assets/js/core/logger.js. Mudou: as falhas (`error`) também vão a um destino
 * registrado pela página (`registrarDestinoFalhas`), que as manda ao servidor pelo `log.cliente`.
 * O destino recebe só campos fixos (etapa = escopo do logger, código do erro, tempo e, se o contexto
 * trouxer, o ID de correlação da ação que falhou), nunca a mensagem nem o contexto: o mascaramento
 * abaixo pega sequências de dígitos, não um CID como `M54.5`.
 *
 * Nível "debug" é ativado com `?debug=1` na URL.
 */

/** @typedef {'debug'|'info'|'warn'|'error'} LogLevel */

/**
 * @typedef {Object} FalhaRelatada
 * @property {string} etapa   Escopo do logger (ex.: 'api-client').
 * @property {string} codigo  Código do erro (A-Z, 0-9, _).
 * @property {number} ms      Tempo até a falha, quando informado no contexto (`ms`), senão 0.
 * @property {string} [cid]   ID de correlação da ação que falhou, quando informado no contexto (`cid`).
 */

/** @type {Readonly<Record<LogLevel, number>>} */
const LEVEL_WEIGHT = Object.freeze({
  debug: 10, info: 20, warn: 30, error: 40,
});

const PADRAO_CODIGO = /^[A-Z][A-Z0-9_]{1,40}$/;
const PADRAO_CID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** @type {((falha: FalhaRelatada) => void)|null} */
let destinoFalhas = null;
let enviandoFalha = false;

/**
 * Lê o nível mínimo uma única vez, sob demanda.
 * @returns {LogLevel}
 */
const resolveMinLevel = (() => {
  /** @type {LogLevel|null} */
  let cached = null;
  return () => {
    if (cached !== null) return cached;
    try {
      const isDebug = new URLSearchParams(globalThis.location?.search ?? '').get('debug') === '1';
      cached = isDebug ? 'debug' : 'info';
    } catch (_error) {
      // Ambiente sem `location` (ex.: testes em Node): mantém o padrão.
      cached = 'info';
    }
    return cached;
  };
})();

/**
 * Mascara sequências numéricas longas (≥ 6 dígitos, com ou sem pontuação).
 * @param {string} text
 * @returns {string}
 */
export const maskSensitive = (text) => String(text)
  .replace(/\d[\d.\-/\s]{4,}\d/g, (match) => {
    const digits = match.replace(/\D/g, '');
    if (digits.length < 6) return match;
    return `${digits.slice(0, 2)}${'*'.repeat(digits.length - 4)}${digits.slice(-2)}`;
  });

/**
 * Serializa e mascara o contexto de log.
 * @param {Record<string, unknown>} [context]
 * @returns {string}
 */
const formatContext = (context) => {
  if (!context) return '';
  try {
    return maskSensitive(JSON.stringify(context));
  } catch (_error) {
    return '[contexto não serializável]';
  }
};

/**
 * Emite uma linha de log se o nível estiver habilitado.
 * @param {LogLevel} level
 * @param {string} scope   Módulo/etapa de origem.
 * @param {string} message
 * @param {Record<string, unknown>} [context]
 * @returns {void}
 */
const emit = (level, scope, message, context) => {
  if (LEVEL_WEIGHT[level] < LEVEL_WEIGHT[resolveMinLevel()]) return;
  const line = `[${new Date().toISOString()}] [${level.toUpperCase()}] [${scope}] ${maskSensitive(message)} ${formatContext(context)}`;
  // eslint-disable-next-line no-console
  (console[level] ?? console.log)(line.trim());
};

/**
 * Código seguro de um erro qualquer (para o servidor).
 * @param {unknown} error
 * @returns {string}
 */
export const codigoDoErro = (error) => {
  const bruto = /** @type {{code?: unknown, codigo?: unknown}} */ (error ?? {});
  const candidato = String(bruto.code ?? bruto.codigo ?? '');
  return PADRAO_CODIGO.test(candidato) ? candidato : 'ERRO_INESPERADO';
};

/**
 * Registra para onde as falhas vão (o `log.cliente` da página). `null` desliga.
 * @param {((falha: FalhaRelatada) => void)|null} destino
 * @returns {void}
 */
export const registrarDestinoFalhas = (destino) => {
  destinoFalhas = typeof destino === 'function' ? destino : null;
};

/**
 * Entrega a falha ao destino, sem deixar uma falha do destino virar outra falha (sem recursão).
 * @param {string} scope
 * @param {unknown} error
 * @param {Record<string, unknown>} [context]
 * @returns {void}
 */
const relatarFalha = (scope, error, context) => {
  if (destinoFalhas === null || enviandoFalha) return;
  enviandoFalha = true;
  try {
    const ms = Number.isInteger(context?.ms) && context.ms >= 0 ? context.ms : 0;
    const cid = PADRAO_CID.test(String(context?.cid ?? '')) ? String(context.cid) : undefined;
    destinoFalhas({
      etapa: scope, codigo: codigoDoErro(error), ms, ...(cid ? { cid } : {}),
    });
  } catch (_error) {
    // O destino nunca derruba quem registrou a falha.
  } finally {
    enviandoFalha = false;
  }
};

/**
 * @typedef {Object} Logger
 * @property {(message: string, context?: Record<string, unknown>) => void} debug
 * @property {(message: string, context?: Record<string, unknown>) => void} info
 * @property {(message: string, context?: Record<string, unknown>) => void} warn
 * @property {(message: string, error?: unknown, context?: Record<string, unknown>) => void} error
 * @property {(label: string) => () => number} time
 *   Inicia um cronômetro; a função retornada encerra e devolve os ms decorridos.
 */

/**
 * Cria um logger com escopo fixo.
 * @param {string} scope
 * @returns {Logger}
 */
export const createLogger = (scope) => ({
  debug: (message, context) => emit('debug', scope, message, context),
  info: (message, context) => emit('info', scope, message, context),
  warn: (message, context) => emit('warn', scope, message, context),
  error: (message, error, context) => {
    const err = error instanceof Error ? error : null;
    emit('error', scope, message, {
      ...context,
      errorName: err?.name ?? typeof error,
      errorMessage: err?.message ?? String(error),
      errorCode: /** @type {{code?: string}} */ (error ?? {}).code,
    });
    if (err?.stack) emit('debug', scope, 'stack', { stack: err.stack });
    relatarFalha(scope, error, context);
  },
  time: (label) => {
    const start = performance.now();
    return () => {
      const elapsedMs = Math.round(performance.now() - start);
      emit('debug', scope, `${label} concluído`, { elapsedMs });
      return elapsedMs;
    };
  },
});
