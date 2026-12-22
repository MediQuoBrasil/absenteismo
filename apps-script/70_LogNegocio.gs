/**
 * @file Logs de negócio numa planilha por ano (D18; especificação 2.3).
 *
 * Origem: nf-mediquo/apps-script/70_LogNegocio.gs. Mudou: três abas (Eventos, com coluna de
 * empresa; Integracoes; Falhas) numa planilha por ano e por modo (D21), no lugar de uma aba por área.
 *
 * `appendRow` é atômico para inclusões concorrentes (dispensa lock). Aba que faltar é criada.
 * Falha ao registrar nunca derruba a operação: vai para o log técnico com o mesmo ID de correlação.
 * CPF em texto claro é decisão tomada (prompt, seção 11). Nunca entram CID, texto do atestado,
 * nascimento, token de sessão, link, `hash`, token ou código de acesso do atestado.
 */

/**
 * @readonly
 */
const ABAS_LOG = Object.freeze({
  EVENTOS: 'Eventos',
  INTEGRACOES: 'Integracoes',
  FALHAS: 'Falhas',
});

/**
 * Cabeçalho, coluna de data e colunas de CPF (texto) de cada aba (1-based).
 * @type {Readonly<Record<string, {cabecalho: string[], colunaData: number, colunasTexto: number[]}>>}
 */
const MODELOS_ABA_LOG = Object.freeze({
  [ABAS_LOG.EVENTOS]: Object.freeze({
    cabecalho: ['Quando', 'ID de correlação', 'Empresa', 'Papel', 'Quem', 'CPF de quem fez', 'Evento', 'Caso',
      'CPF do colaborador', 'Resultado', 'Detalhe'],
    colunaData: 1,
    colunasTexto: [6, 9],
  }),
  [ABAS_LOG.INTEGRACOES]: Object.freeze({
    cabecalho: ['Quando', 'ID de correlação', 'Sistema', 'Rota', 'Status HTTP', 'ms', 'Tentativas', 'Resultado', 'Erro'],
    colunaData: 1,
    colunasTexto: [],
  }),
  [ABAS_LOG.FALHAS]: Object.freeze({
    cabecalho: ['Quando', 'ID de correlação', 'Origem', 'Etapa', 'Código', 'Mensagem segura', 'Tentativas'],
    colunaData: 1,
    colunasTexto: [],
  }),
});

/** Tamanho máximo de um texto livre numa célula de log. */
const LOG_TEXTO_MAX = 300;

/**
 * Escreve cabeçalho, congela a 1ª linha e formata as colunas de data e de CPF.
 * @param {GoogleAppsScript.Spreadsheet.Sheet} aba Vazia.
 * @param {string} nome Um de ABAS_LOG.
 * @returns {GoogleAppsScript.Spreadsheet.Sheet}
 */
const formatarAbaLog = (aba, nome) => {
  const modelo = MODELOS_ABA_LOG[nome];
  aba.getRange(1, 1, 1, modelo.cabecalho.length).setValues([modelo.cabecalho]).setFontWeight('bold');
  aba.setFrozenRows(1);
  const linhas = aba.getMaxRows() - 1;
  aba.getRange(2, modelo.colunaData, linhas, 1).setNumberFormat('dd/mm/yyyy hh:mm:ss');
  modelo.colunasTexto.forEach((coluna) => aba.getRange(2, coluna, linhas, 1).setNumberFormat('@'));
  return aba;
};

/**
 * Aba de log, criada se faltar. Duas execuções criando a mesma aba: a segunda relê a da primeira.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {string} nome Um de ABAS_LOG.
 * @returns {GoogleAppsScript.Spreadsheet.Sheet}
 */
const garantirAbaLog = (ss, nome) => {
  const existente = ss.getSheetByName(nome);
  if (existente) return existente;
  try {
    return formatarAbaLog(ss.insertSheet(nome), nome);
  } catch (erro) {
    const criadaPorOutra = ss.getSheetByName(nome);
    if (criadaPorOutra) return criadaPorOutra;
    throw erro;
  }
};

/**
 * Texto livre curto e seguro para célula.
 * @param {unknown} valor
 * @returns {string}
 */
const textoLog = (valor) => normalizarEspacos(valor).slice(0, LOG_TEXTO_MAX);

/**
 * Inclui uma linha na aba de log do ano do instante. Nunca lança.
 * @param {ConfigSistema} config
 * @param {string} nomeAba
 * @param {unknown[]} valores
 * @param {string} cid
 * @param {number} instante
 * @returns {void}
 */
const anexarLog = (config, nomeAba, valores, cid, instante) => {
  try {
    const ano = partesLocais(instante).ano;
    const id = idLogsDoAno(config, ano);
    if (id === null) throw new ConfigError(`planilha de logs de ${ano} não criada (rode instalarSistema)`);
    if (!PLANILHAS_ABERTAS.has(id)) PLANILHAS_ABERTAS.set(id, abrirPlanilhaConfigurada(id, `logs ${ano}`));
    garantirAbaLog(PLANILHAS_ABERTAS.get(id), nomeAba).appendRow(valores.map(celulaSegura));
  } catch (erro) {
    logErroTecnico('log-negocio', 'falha ao registrar log de negócio', erro, { cid, aba: nomeAba });
  }
};

/**
 * @typedef {Object} EventoNegocio
 * @property {string} cid
 * @property {number} instante
 * @property {string} empresa         ID ou '' (sistema).
 * @property {string} papel           COLABORADOR, RH, MEDICA, ADMIN, SISTEMA ou EDITOR.
 * @property {string} quem            Nome ou e-mail (editor/menu).
 * @property {string} cpfQuem         Só dígitos, ou ''.
 * @property {string} evento
 * @property {string} [caso]
 * @property {string} [cpfColaborador]
 * @property {string} resultado
 * @property {string} [detalhe]       Sem dado de saúde.
 */

/**
 * @param {ConfigSistema} config
 * @param {EventoNegocio} e
 * @returns {void}
 */
const registrarEvento = (config, e) => anexarLog(config, ABAS_LOG.EVENTOS, [
  new Date(e.instante), e.cid, e.empresa, e.papel, textoLog(e.quem), celulaTextoDigitos(e.cpfQuem),
  e.evento, e.caso || '', celulaTextoDigitos(e.cpfColaborador || ''), textoLog(e.resultado), textoLog(e.detalhe),
], e.cid, e.instante);

/**
 * @typedef {Object} EventoIntegracao
 * @property {string} cid
 * @property {number} instante
 * @property {string} sistema     'AgendaZap', 'Mevo', 'Memed', 'OMS', 'ITI'.
 * @property {string} rota        Sem código, token, `hash` ou dado pessoal.
 * @property {number} status
 * @property {number} ms
 * @property {number} tentativas
 * @property {string} resultado
 * @property {string} [erro]
 */

/**
 * @param {ConfigSistema} config
 * @param {EventoIntegracao} e
 * @returns {void}
 */
const registrarIntegracao = (config, e) => anexarLog(config, ABAS_LOG.INTEGRACOES, [
  new Date(e.instante), e.cid, e.sistema, textoLog(e.rota), e.status, e.ms, e.tentativas, textoLog(e.resultado),
  textoLog(e.erro),
], e.cid, e.instante);

/**
 * @typedef {Object} EventoFalha
 * @property {string} cid
 * @property {number} instante
 * @property {'servidor'|'navegador'} origem
 * @property {string} etapa
 * @property {string} codigo
 * @property {string} mensagem    Segura (sem pilha, sem dado de saúde).
 * @property {number} tentativas
 */

/**
 * @param {ConfigSistema} config
 * @param {EventoFalha} e
 * @returns {void}
 */
const registrarFalha = (config, e) => anexarLog(config, ABAS_LOG.FALHAS, [
  new Date(e.instante), e.cid, e.origem, textoLog(e.etapa), e.codigo, textoLog(e.mensagem), e.tentativas,
], e.cid, e.instante);
