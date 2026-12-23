/**
 * @file Entrada do Web App: valida a requisição e despacha a ação.
 *
 * Origem: nf-mediquo/apps-script/03_Http.gs. Mudou: registro de ações deste produto com o papel
 * exigido de cada uma (Incremento 2: cadastro de colaboradores; Incremento 3: envio e agenda do
 * colaborador; Incremento 5: registro da leitura do atestado; Incremento 6: frente da médica, parecer,
 * abertura de arquivos e encerramento de caso pelo admin; Incremento 7: painel do RH e do admin,
 * avisos e linha de base), versão do backend no ping, endereço da página no envelope (a sessão fica presa
 * a ele), papel e empresa no log técnico de toda ação e falha de sistema também na aba Falhas.
 *
 * POST (corpo JSON, enviado como text/plain pelo navegador para evitar preflight CORS):
 *   `{acao, dados, cid, sessao, endereco}`
 *   - `acao`: nome registrado em `obterAcoes` (ex.: 'sistema.ping').
 *   - `dados`: objeto da ação (opcional).
 *   - `cid`: ID de correlação (UUID) gerado pelo navegador a cada ação, repetido em todos os logs.
 *   - `sessao`: token da sessão (opcional; 64 hex).
 *   - `endereco`: código do endereço da página (`/{código}`, D28), ou ausente em `/saude/` e `/admin/`.
 * GET: o mesmo `sistema.ping` (usado por `verificarSistema` para comparar versões).
 *
 * Sempre responde 200; o resultado vai no corpo `{ok, codigo, dados|mensagem}`. Nada do que chega
 * é confiável: papel, empresa e pessoa vêm sempre da sessão guardada no servidor.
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
 * @property {string} endereco Código do endereço, normalizado ('' quando não enviado).
 */

/**
 * @typedef {Object} ContextoAcao
 * @property {string} cid       ID de correlação.
 * @property {number} instante  Relógio do Apps Script no recebimento (ms).
 * @property {string} token     Token da sessão enviado ('' se nenhum).
 * @property {string} endereco  Código do endereço da página ('' se nenhum).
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
 * @property {string|null} sessao  Um de REQUISITOS (11_Auth.gs), ou `null` (ação pública).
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
  const contexto = {
    cid: 'get', instante: Date.now(), token: '', endereco: '',
  };
  return responderJson({ ok: true, codigo: 'OK', dados: acaoPing({}, contexto) });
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
  'inicio.abrir': { executar: acaoInicioAbrir, sessao: null },
  'colab.login': { executar: acaoColabLogin, sessao: null },
  'equipe.login': { executar: acaoEquipeLogin, sessao: null },
  'auth.sair': { executar: acaoSair, sessao: null },
  'colab.estado': { executar: acaoColabEstado, sessao: REQUISITOS.COLABORADOR },
  'colab.enviarPdf': { executar: acaoColabEnviarPdf, sessao: REQUISITOS.COLABORADOR },
  'colab.enviarLink': { executar: acaoColabEnviarLink, sessao: REQUISITOS.COLABORADOR },
  'colab.registrarLeitura': { executar: acaoColabRegistrarLeitura, sessao: REQUISITOS.COLABORADOR },
  'colab.datas': { executar: acaoColabDatas, sessao: REQUISITOS.COLABORADOR },
  'colab.horarios': { executar: acaoColabHorarios, sessao: REQUISITOS.COLABORADOR },
  'colab.agendar': { executar: acaoColabAgendar, sessao: REQUISITOS.COLABORADOR },
  'colab.remarcar': { executar: acaoColabRemarcar, sessao: REQUISITOS.COLABORADOR },
  'colab.cancelar': { executar: acaoColabCancelar, sessao: REQUISITOS.COLABORADOR },
  'gestao.painel': { executar: acaoGestaoPainel, sessao: REQUISITOS.GESTAO },
  'gestao.avisoResolver': { executar: acaoGestaoAvisoResolver, sessao: REQUISITOS.GESTAO },
  'gestao.aparencia': { executar: acaoGestaoAparencia, sessao: REQUISITOS.GESTAO },
  'gestao.colaboradores': { executar: acaoGestaoColaboradores, sessao: REQUISITOS.GESTAO },
  'gestao.colaboradorSalvar': { executar: acaoGestaoColaboradorSalvar, sessao: REQUISITOS.GESTAO },
  'gestao.colaboradorInativar': { executar: acaoGestaoColaboradorInativar, sessao: REQUISITOS.GESTAO },
  'gestao.cadastroConferir': { executar: acaoGestaoCadastroConferir, sessao: REQUISITOS.GESTAO },
  'gestao.cadastroGravar': { executar: acaoGestaoCadastroGravar, sessao: REQUISITOS.GESTAO },
  'gestao.arquivo': { executar: acaoGestaoArquivo, sessao: REQUISITOS.EQUIPE },
  'saude.painel': { executar: acaoSaudePainel, sessao: REQUISITOS.MEDICA_ADMIN },
  'saude.caso': { executar: acaoSaudeCaso, sessao: REQUISITOS.MEDICA_ADMIN },
  'saude.leitura': { executar: acaoSaudeLeitura, sessao: REQUISITOS.MEDICA },
  'saude.autenticidadeVerificar': { executar: acaoSaudeAutenticidadeVerificar, sessao: REQUISITOS.MEDICA },
  'saude.autenticidadeConfirmar': { executar: acaoSaudeAutenticidadeConfirmar, sessao: REQUISITOS.MEDICA },
  'saude.compareceu': { executar: acaoSaudeCompareceu, sessao: REQUISITOS.MEDICA },
  'saude.faltou': { executar: acaoSaudeFaltou, sessao: REQUISITOS.MEDICA },
  'saude.parecer': { executar: acaoSaudeParecer, sessao: REQUISITOS.MEDICA },
  'caso.tipo': { executar: acaoCasoTipo, sessao: REQUISITOS.MEDICA_ADMIN },
  'admin.acessos': { executar: acaoAdminAcessos, sessao: REQUISITOS.ADMIN },
  'admin.gerarCodigo': { executar: acaoAdminGerarCodigo, sessao: REQUISITOS.ADMIN },
  'admin.bloqueados': { executar: acaoAdminBloqueados, sessao: REQUISITOS.ADMIN },
  'admin.desbloquear': { executar: acaoAdminDesbloquear, sessao: REQUISITOS.ADMIN },
  'admin.encerrarSessoes': { executar: acaoAdminEncerrarSessoes, sessao: REQUISITOS.ADMIN },
  'admin.encerrarCaso': { executar: acaoAdminEncerrarCaso, sessao: REQUISITOS.ADMIN },
  'admin.linhaBase': { executar: acaoAdminLinhaBase, sessao: REQUISITOS.ADMIN },
  'admin.versao': { executar: acaoAdminVersao, sessao: REQUISITOS.ADMIN },
  'admin.testarFalha': { executar: acaoAdminTestarFalha, sessao: REQUISITOS.ADMIN },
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
  const enderecoBruto = bruto && bruto.endereco !== undefined && bruto.endereco !== null ? bruto.endereco : '';
  const endereco = typeof enderecoBruto === 'string' ? normalizarCodigoEndereco(enderecoBruto) : null;
  const valida = bruto !== null && typeof bruto === 'object'
    && typeof bruto.acao === 'string' && PADROES_REQUISICAO.ACAO.test(bruto.acao)
    && typeof bruto.cid === 'string' && PADROES_REQUISICAO.CID.test(bruto.cid)
    && dados !== null && typeof dados === 'object' && !Array.isArray(dados)
    && typeof sessao === 'string' && (sessao === '' || PADROES_REQUISICAO.SESSAO.test(sessao))
    && typeof endereco === 'string' && (endereco === '' || PADROES_CONFIG.CODIGO_ENDERECO.test(endereco));
  if (!valida) throw new ErroApp(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'requisição fora do formato');
  return {
    acao: bruto.acao, dados, cid: bruto.cid, sessao, endereco,
  };
};

/**
 * Falha de sistema (não é recusa de negócio): vai também para a aba Falhas.
 * @param {unknown} erro
 * @returns {boolean}
 */
const ehFalhaDeSistema = (erro) => !(erro instanceof ErroApp)
  || erro.codigo === CODIGOS_ERRO.ERRO_INTERNO || erro.codigo === CODIGOS_ERRO.LOCK_INDISPONIVEL;

/**
 * Registra a falha de sistema na aba Falhas do ano, com o mesmo ID de correlação. Nunca lança.
 * @param {{cid: string, acao: string}} contexto
 * @param {unknown} erro
 * @param {number} instante
 * @returns {void}
 */
const registrarFalhaServidor = (contexto, erro, instante) => {
  try {
    const e = erro instanceof Error ? erro : new Error(String(erro));
    registrarFalha(obterConfig(), {
      cid: contexto.cid,
      instante,
      origem: 'servidor',
      etapa: `http/${contexto.acao}`,
      codigo: e instanceof ErroApp ? e.codigo : CODIGOS_ERRO.ERRO_INTERNO,
      mensagem: `${e.name}: ${e.message}`,
      tentativas: 1,
    });
  } catch (falha) {
    logErroTecnico('http', 'falha de sistema sem registro na aba Falhas', falha, { cid: contexto.cid });
  }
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
    const base = {
      cid: requisicao.cid, instante, token: requisicao.sessao, endereco: requisicao.endereco,
    };
    let acao = base;
    if (registro.sessao !== null) {
      const autenticado = exigirSessao(registro.sessao, requisicao.sessao, requisicao.endereco, instante);
      contexto.papel = autenticado.sessao.papel;
      contexto.empresa = autenticado.sessao.empresa;
      acao = { ...base, ...autenticado };
    }
    const dados = registro.executar(requisicao.dados, acao);
    logTecnico('info', 'http', 'ação concluída', { ...contexto, codigo: 'OK', ms: Date.now() - instante });
    return { ok: true, codigo: 'OK', dados };
  } catch (erro) {
    if (ehFalhaDeSistema(erro)) registrarFalhaServidor(contexto, erro, instante);
    return respostaDeErro(erro, { ...contexto, ms: Date.now() - instante });
  }
};
