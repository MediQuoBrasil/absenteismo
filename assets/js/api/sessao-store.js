/**
 * @file Guarda o token da sessão no navegador (prompt, seção 4; decisão tomada).
 *
 * Origem: nf-mediquo/assets/js/portal/sessao-store.js. Mudou: `localStorage` em todas as frentes
 * (o colaborador continua logado ao fechar e reabrir o navegador; RH, médica e admin até o prazo do
 * servidor) e uma chave por endereço ou frente, para o colaborador e o RH da mesma pessoa não se
 * misturarem. Só o token: nenhum dado de saúde. Sem storage (modo privado), fica só em memória.
 */

const PREFIXO = 'absenteismo.sessao.';
const PADRAO_TOKEN = /^[0-9a-f]{64}$/;
const PADRAO_NOME = /^[a-z0-9][a-z0-9_.-]{1,70}$/;

/**
 * @typedef {Object} SessaoStore
 * @property {() => string} ler      Token salvo ('' se nenhum).
 * @property {(token: string) => void} salvar
 * @property {() => void} limpar
 */

/**
 * Cria o armazenamento do token de uma página.
 * @param {string} nome Ex.: 'end.colaborador' (endereço) ou 'saude'.
 * @param {Storage|null} [storage]
 * @returns {SessaoStore}
 * @throws {Error} Nome fora do formato (erro de programação).
 */
const criarSessaoStore = (nome, storage = globalThis.localStorage ?? null) => {
  if (!PADRAO_NOME.test(nome)) throw new Error(`nome de sessão inválido: ${nome}`);
  const chave = `${PREFIXO}${nome}`;
  let memoria = '';

  const ler = () => {
    try {
      const salvo = storage?.getItem(chave) ?? memoria;
      return PADRAO_TOKEN.test(salvo) ? salvo : '';
    } catch (_erro) {
      return PADRAO_TOKEN.test(memoria) ? memoria : '';
    }
  };

  const salvar = (token) => {
    if (!PADRAO_TOKEN.test(token)) return;
    memoria = token;
    try {
      storage?.setItem(chave, token);
    } catch (_erro) {
      // Storage indisponível: fica só em memória.
    }
  };

  const limpar = () => {
    memoria = '';
    try {
      storage?.removeItem(chave);
    } catch (_erro) {
      // Nada a limpar.
    }
  };

  return Object.freeze({ ler, salvar, limpar });
};

export default criarSessaoStore;
