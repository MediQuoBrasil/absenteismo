/**
 * @file Cliente do navegador para o Web App do Apps Script.
 *
 * Origem: nf-mediquo/assets/js/portal/api-client.js. Mudou: configuração de `config/app.js`,
 * ID de correlação devolvido junto da resposta e do erro (para o código curto na tela), limite do
 * corpo igual ao do servidor, modo `silencioso` (sem novas tentativas e sem log de erro), usado
 * pelo `log.cliente` para uma falha de envio não gerar outra, e o endereço da página no envelope
 * (Incremento 1: a sessão do colaborador e do RH fica presa a ele). Incremento 2: tempo máximo por
 * chamada (`timeoutMs`), para a gravação de uma planilha grande.
 *
 * Envia `{acao, dados, cid, sessao, endereco}` como `text/plain` (requisição simples: sem preflight
 * CORS, que o Apps Script não atende). O Web App responde 200 com `{ok, codigo, dados|mensagem}`;
 * `ok:false` é resposta de negócio (devolvida). Exceção = falha de rede ou de infraestrutura.
 */

import { APP_CONFIG } from '../config/app.js';
import { createLogger } from '../core/logger.js';
import { withRetry } from '../core/retry.js';
import { novoCid } from '../core/correlacao.js';

const log = createLogger('api-client');

const PADRAO_ACAO = /^[a-z]+(\.[a-z][A-Za-z]*)+$/;
const MENSAGEM_INDISPONIVEL = 'Sistema temporariamente indisponível. Tente novamente.';

/**
 * @typedef {Object} RespostaApi
 * @property {boolean} ok
 * @property {string} codigo
 * @property {unknown} [dados]
 * @property {string} [mensagem] Segura para exibir.
 * @property {string} cid        ID de correlação desta chamada.
 */

/**
 * Falha de comunicação com o Apps Script. `message` é interno; `mensagemUsuario` é exibível.
 */
export class ErroApi extends Error {
  /**
   * @param {string} mensagemInterna
   * @param {{transitorio?: boolean, cid?: string, cause?: unknown}} [opcoes]
   */
  constructor(mensagemInterna, opcoes = {}) {
    super(mensagemInterna, { cause: opcoes.cause });
    this.name = 'ErroApi';
    /** @type {string} */
    this.code = 'API_INDISPONIVEL';
    /** @type {boolean} */
    this.transitorio = opcoes.transitorio === true;
    /** @type {string} */
    this.cid = opcoes.cid ?? '';
    /** @type {string} */
    this.mensagemUsuario = MENSAGEM_INDISPONIVEL;
  }
}

/**
 * Lê e valida o corpo da resposta.
 * @param {string} texto
 * @param {string} cid
 * @returns {RespostaApi}
 * @throws {ErroApi}
 */
export const lerResposta = (texto, cid) => {
  let corpo;
  try {
    corpo = JSON.parse(texto);
  } catch (erro) {
    throw new ErroApi('resposta não é JSON (implantação ou acesso do Web App)', { cid, cause: erro });
  }
  if (corpo === null || typeof corpo !== 'object' || typeof corpo.ok !== 'boolean' || typeof corpo.codigo !== 'string') {
    throw new ErroApi('resposta fora do formato', { cid });
  }
  return {
    ok: corpo.ok,
    codigo: corpo.codigo,
    dados: corpo.dados,
    mensagem: typeof corpo.mensagem === 'string' ? corpo.mensagem : undefined,
    cid,
  };
};

/**
 * Corpo da requisição: só os campos preenchidos (pura).
 * @param {{acao: string, dados: Record<string, unknown>, cid: string, sessao: string, endereco: string}} partes
 * @returns {string}
 */
export const montarCorpo = ({
  acao, dados, cid, sessao, endereco,
}) => JSON.stringify({
  acao, dados, cid, ...(sessao ? { sessao } : {}), ...(endereco ? { endereco } : {}),
});

/**
 * Uma tentativa de chamada.
 * @param {string} acao
 * @param {Record<string, unknown>} dados
 * @param {string} cid
 * @param {string} sessao   Token ('' quando não há).
 * @param {string} endereco Código do endereço da página ('' em /saude/ e /admin/).
 * @param {number} [timeoutMs] Tempo máximo desta chamada (padrão: o da configuração).
 * @returns {Promise<RespostaApi>}
 */
const tentar = async (acao, dados, cid, sessao, endereco, timeoutMs = APP_CONFIG.timeoutMs) => {
  const corpo = montarCorpo({
    acao, dados, cid, sessao, endereco,
  });
  if (corpo.length > APP_CONFIG.corpoMaxChars) throw new ErroApi('corpo acima do limite do servidor', { cid });
  let resposta;
  try {
    resposta = await fetch(APP_CONFIG.gasUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: corpo,
      redirect: 'follow',
      credentials: 'omit',
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (erro) {
    throw new ErroApi('falha de rede ou timeout', { transitorio: true, cid, cause: erro });
  }
  if (!resposta.ok) {
    throw new ErroApi(`HTTP ${resposta.status}`, { transitorio: resposta.status >= 500 || resposta.status === 429, cid });
  }
  return lerResposta(await resposta.text(), cid);
};

/**
 * Chama uma ação do Apps Script.
 * @param {string} acao             Ex.: 'sistema.ping'.
 * @param {Record<string, unknown>} [dados]
 * @param {{idempotente?: boolean, sessao?: string, silencioso?: boolean, endereco?: string, timeoutMs?: number}} [opcoes]
 *   Só ações idempotentes ganham novas tentativas. `sessao`: token, para ações autenticadas.
 *   `silencioso`: uma tentativa, sem log de erro (para o próprio `log.cliente`). `endereco`: código
 *   do endereço da página. `timeoutMs`: tempo máximo maior que o padrão, para uma ação lenta.
 * @returns {Promise<RespostaApi>} Inclusive `ok:false` (recusa de negócio).
 * @throws {ErroApi} Rede, HTTP, resposta inválida ou URL não configurada.
 */
export const chamarApi = async (acao, dados = {}, {
  idempotente = false, sessao = '', silencioso = false, endereco = '', timeoutMs = APP_CONFIG.timeoutMs,
} = {}) => {
  const cid = novoCid();
  if (!PADRAO_ACAO.test(acao)) throw new ErroApi(`ação inválida: ${acao}`, { cid });
  if (!APP_CONFIG.gasUrl) throw new ErroApi('URL do Web App não configurada (config/app.js)', { cid });
  if (silencioso) return tentar(acao, dados, cid, sessao, endereco, timeoutMs);
  const terminar = log.time(`api ${acao}`);
  const resultado = await withRetry(() => tentar(acao, dados, cid, sessao, endereco, timeoutMs), {
    label: `api ${acao}`,
    attempts: idempotente ? 3 : 1,
    baseDelayMs: 400,
    isRetryable: (erro) => erro instanceof ErroApi && erro.transitorio,
  });
  log.info('ação concluída', {
    acao, cid, ok: resultado.ok, codigo: resultado.codigo, ms: terminar(),
  });
  return resultado;
};
