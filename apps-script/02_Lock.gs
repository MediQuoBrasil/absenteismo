/**
 * @file Exclusão mútua com LockService (lock de script).
 *
 * Origem: nf-mediquo/apps-script/02_Lock.gs. Mudou: erro de domínio `ErroApp`.
 *
 * O lock cobre só a planilha. Gravação no Drive e chamadas externas ficam fora dele, para um
 * envio lento não parar os outros (prompt, seção 12).
 */

const LOCK_ESPERA_PADRAO_MS = 30 * 1000;

/**
 * Executa `operacao` com o lock de script e sempre o libera.
 * @template T
 * @param {string} etapa          Nome da operação (para log).
 * @param {() => T} operacao
 * @param {number} [esperaMs]     Tempo máximo de espera pelo lock.
 * @returns {T}
 * @throws {ErroApp} LOCK_INDISPONIVEL se o lock não vier a tempo.
 */
const comLockDoScript = (etapa, operacao, esperaMs = LOCK_ESPERA_PADRAO_MS) => {
  const lock = LockService.getScriptLock();
  const inicio = Date.now();
  if (!lock.tryLock(esperaMs)) {
    logTecnico('warn', 'lock', 'lock não obtido', { operacao: etapa, esperaMs });
    throw new ErroApp(CODIGOS_ERRO.LOCK_INDISPONIVEL, `lock não obtido: ${etapa}`);
  }
  const esperouMs = Date.now() - inicio;
  try {
    return operacao();
  } finally {
    lock.releaseLock();
    logTecnico('info', 'lock', 'lock liberado', { operacao: etapa, esperouMs, totalMs: Date.now() - inicio });
  }
};
