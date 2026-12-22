/**
 * @file Entrada do Web App: valida a requisição e despacha a ação.
 *
 * Origem: nf-mediquo/apps-script/03_Http.gs. Mudou: registro de ações deste produto (no
 * Incremento 0, `sistema.ping` e `log.cliente`), versão do backend no ping, papel e empresa no
 * log técnico de toda ação (vêm da sessão a partir do Incremento 1).
 *
 * POST (corpo JSON, enviado como text/plain pelo navegador para evitar preflight CORS):
 *   `{acao, dados, cid, sessao}`
 *   - `acao`: nome registrado em `obterAcoes` (ex.: 'sistema.ping').
 *   - `dados`: objeto da ação (opcional).
 *   - `cid`: ID de correlação (UUID) gerado pelo navegador a cada ação, repetido em todos os logs.
 *   - `sessao`: token da sessão (opcional; 64 hex).
 * GET: o mesmo `sistema.ping` (usado por `verificarSistema` para comparar versões).
 *
 * Sempre responde 200; o resultado vai no corpo `{ok, codigo, dados|mensagem}`. Nada do que chega
 * é confiável: papel, empresa e pessoa vêm sempre da sessão guardada no servidor (Incremento 1).
 */

/**
 * O corpo do Apps Script aceita ~7 M caracteres (~5 MB de PDF em base64); o navegador usa o mesmo
 * limite (prompt, seção 3).
 * @readonly
 */
const HTTP_LIMITES = Object.freeze({
  CORPO_MAX_CHARS: 7 * 1024 * 1024,
});

/**
 * @readonly
 */
const PADROES_REQUISICAO = Object.freeze({
  ACAO: /^[a-z]+(\.[a-z][A-Za-z]*)+$/,
  CID: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
  SESSAO: /^[0-9a-f]{64}$/,
});

/**
 * @typedef {Object} Requisicao
 * @property {string} acao
 * @property {Record<string, unknown>} dados
 * @property {string} cid
 * @property {string} sessao   Token ('' quando não enviado).
 */

/**
 * @typedef {Object} ContextoAcao
 * @property {string} cid       ID de correlação.
 * @property {number} instante  Relógio do Apps Script no recebimento (ms).
 * @property {string} token     Token da sessão enviado ('' se nenhum).
 */

/**
 * @typedef {Object} Resposta
 * @property {boolean} ok
 * @property {string} codigo
 * @property {unknown} [dados]
 * @property {string} [mensagem] Segura para o usuário final.
 */

/**
 * @typedef {(dados: Record<string, unknown>, contexto: ContextoAcao) => unknown} Acao
 */

/**
 * @typedef {Object} RegistroAcao
 * @property {Acao} executar
 * @property {string|null} sessao  Requisito de sessão (Incremento 1), ou `null` (ação pública).
 */

/**
 * Entrada POST do Web App. Declarada como `function` porque o runtime a procura pelo nome.
 * @param {GoogleAppsScript.Events.DoPost} e
 * @returns {GoogleAppsScript.Content.TextOutput}
 */
function doPost(e) {
  return responderJson(tratarRequisicao(e));
}

/**
 * Entrada GET: o ping, sem dados sensíveis.
 * @returns {GoogleAppsScript.Content.TextOutput}
 */
function doGet() {
  return responderJson({ ok: true, codigo: 'OK', dados: acaoPing({}, { cid: 'get', instante: Date.now(), token: '' }) });
}

/**
 * @param {Resposta} resposta
 * @returns {GoogleAppsScript.Content.TextOutput}
 */
const responderJson = (resposta) => ContentService
  .createTextOutput(JSON.stringify(resposta))
  .setMimeType(ContentService.MimeType.JSON);

/**
 * Registro de ações. Montado na chamada (não no carregamento) para enxergar funções de arquivos
 * avaliados depois deste.
 * @returns {Readonly<Record<string, RegistroAcao>>}
 */
const obterAcoes = () => Object.freeze({
  'sistema.ping': { executar: acaoPing, sessao: null },
  'log.cliente': { executar: acaoLogCliente, sessao: null },
});

/**
 * Diagnóstico: confirma implantação, versão, relógio e fuso.
 * @param {Record<string, unknown>} _dados
 * @param {ContextoAcao} contexto
 * @returns {{pong: true, versao: string, horaServidor: string, instante: number, fuso: string}}
 */
const acaoPing = (_dados, contexto) => ({
  pong: true,
  versao: VERSAO_BACKEND,
  horaServidor: formatarInstante(contexto.instante),
  instante: contexto.instante,
  fuso: FUSO,
});

/**
 * Lê e valida a forma da requisição.
 * @param {GoogleAppsScript.Events.DoPost} e
 * @returns {Requisicao}
 * @throws {ErroApp} REQUISICAO_INVALIDA.
 */
const lerRequisicao = (e) => {
  const corpo = e && e.postData && typeof e.postData.contents === 'string' ? e.postData.contents : '';
  if (corpo.length === 0 || corpo.length > HTTP_LIMITES.CORPO_MAX_CHARS) {
    throw new ErroApp(CODIGOS_ERRO.REQUISICAO_INVALIDA, `corpo vazio ou grande demais (${corpo.length})`);
  }
  let bruto;
  try {
    bruto = JSON.parse(corpo);
  } catch (erro) {
    throw new ErroApp(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'corpo não é JSON');
  }
  const dados = bruto && bruto.dados !== undefined ? bruto.dados : {};
  const sessao = bruto && bruto.sessao !== undefined && bruto.sessao !== null ? bruto.sessao : '';
  const valida = bruto !== null && typeof bruto === 'object'
    && typeof bruto.acao === 'string' && PADROES_REQUISICAO.ACAO.test(bruto.acao)
    && typeof bruto.cid === 'string' && PADROES_REQUISICAO.CID.test(bruto.cid)
    && dados !== null && typeof dados === 'object' && !Array.isArray(dados)
    && typeof sessao === 'string' && (sessao === '' || PADROES_REQUISICAO.SESSAO.test(sessao));
  if (!valida) throw new ErroApp(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'requisição fora do formato');
  return {
    acao: bruto.acao, dados, cid: bruto.cid, sessao,
  };
};

/**
 * Converte qualquer falha em resposta segura e registra no log técnico (pilha só lá).
 * @param {unknown} erro
 * @param {Record<string, unknown>} contexto
 * @returns {Resposta}
 */
const respostaDeErro = (erro, contexto) => {
  if (erro instanceof ErroApp) {
    const nivel = erro instanceof ConfigError ? 'error' : 'warn';
    logTecnico(nivel, 'http', 'ação recusada', { ...contexto, codigo: erro.codigo, motivo: erro.message });
    const resposta = { ok: false, codigo: erro.codigo, mensagem: erro.mensagemUsuario };
    return erro.detalhes === undefined ? resposta : { ...resposta, dados: erro.detalhes };
  }
  logErroTecnico('http', 'falha inesperada', erro, contexto);
  return {
    ok: false,
    codigo: CODIGOS_ERRO.ERRO_INTERNO,
    mensagem: MENSAGENS_USUARIO[CODIGOS_ERRO.ERRO_INTERNO],
  };
};

/**
 * Fluxo completo de uma requisição: forma → ação registrada → sessão (se exigida) → execução.
 * Início e fim de toda ação vão para o log técnico (ação, papel, empresa, código, ms).
 * @param {GoogleAppsScript.Events.DoPost} e
 * @returns {Resposta}
 */
const tratarRequisicao = (e) => {
  const instante = Date.now();
  const contexto = {
    cid: 'sem-cid', acao: 'desconhecida', papel: 'publico', empresa: '',
  };
  try {
    const requisicao = lerRequisicao(e);
    contexto.cid = requisicao.cid;
    contexto.acao = requisicao.acao;
    const acoes = obterAcoes();
    if (!Object.prototype.hasOwnProperty.call(acoes, requisicao.acao)) {
      throw new ErroApp(CODIGOS_ERRO.ACAO_DESCONHECIDA, `ação não registrada: ${requisicao.acao}`);
    }
    logTecnico('info', 'http', 'ação iniciada', contexto);
    const registro = acoes[requisicao.acao];
    if (registro.sessao !== null) {
      throw new ErroApp(CODIGOS_ERRO.SESSAO_INVALIDA, 'sessões chegam no Incremento 1');
    }
    const dados = registro.executar(requisicao.dados, { cid: requisicao.cid, instante, token: requisicao.sessao });
    logTecnico('info', 'http', 'ação concluída', { ...contexto, codigo: 'OK', ms: Date.now() - instante });
    return { ok: true, codigo: 'OK', dados };
  } catch (erro) {
    return respostaDeErro(erro, { ...contexto, ms: Date.now() - instante });
  }
};
