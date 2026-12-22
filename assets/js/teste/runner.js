/**
 * @file Executor mínimo das suítes da página /teste/ (prompt 13.2), no padrão do 90_Testes.gs.
 *
 * Cada suíte é uma lista de casos `[nome, função]`; a função pode ser assíncrona. Um caso que
 * falha não para os outros. Usa só dados fictícios e não chama a API.
 */

/**
 * @typedef {[string, () => (void|Promise<void>)]} Caso
 */

/**
 * @typedef {Object} Suite
 * @property {string} nome
 * @property {Caso[]} casos
 */

/**
 * @typedef {Object} ResultadoCaso
 * @property {string} suite
 * @property {string} caso
 * @property {boolean} ok
 * @property {string} [erro]
 */

/**
 * @param {unknown} obtido
 * @param {unknown} esperado
 * @param {string} rotulo
 * @returns {void}
 * @throws {Error} Quando diferentes.
 */
export const afirmarIgual = (obtido, esperado, rotulo) => {
  if (obtido !== esperado) throw new Error(`${rotulo}: esperado "${esperado}", obtido "${obtido}"`);
};

/**
 * @param {() => (unknown|Promise<unknown>)} executar
 * @param {(erro: unknown) => boolean} conferir
 * @param {string} rotulo
 * @returns {Promise<void>}
 * @throws {Error} Quando não lança ou lança outro erro.
 */
export const afirmarLanca = async (executar, conferir, rotulo) => {
  try {
    await executar();
  } catch (erro) {
    if (conferir(erro)) return;
    throw new Error(`${rotulo}: lançou outro erro (${erro instanceof Error ? erro.message : String(erro)})`);
  }
  throw new Error(`${rotulo}: deveria ter lançado erro`);
};

/**
 * Espera as promessas pendentes da fila de microtarefas e um ciclo do relógio.
 * @returns {Promise<void>}
 */
export const esperarCiclo = () => new Promise((resolve) => { setTimeout(resolve, 0); });

/**
 * @param {string} nome
 * @param {Caso[]} casos
 * @returns {Suite}
 */
export const suite = (nome, casos) => ({ nome, casos });

/**
 * Roda as suítes em sequência.
 * @param {Suite[]} suites
 * @returns {Promise<ResultadoCaso[]>}
 */
export const rodarSuites = async (suites) => {
  const resultados = [];
  for (const { nome, casos } of suites) { // eslint-disable-line no-restricted-syntax -- sequência intencional.
    for (const [caso, executar] of casos) { // eslint-disable-line no-restricted-syntax
      try {
        await executar(); // eslint-disable-line no-await-in-loop -- casos isolados, um por vez.
        resultados.push({ suite: nome, caso, ok: true });
      } catch (erro) {
        resultados.push({
          suite: nome, caso, ok: false, erro: erro instanceof Error ? erro.message : String(erro),
        });
      }
    }
  }
  return resultados;
};
