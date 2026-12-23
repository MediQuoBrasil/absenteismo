/**
 * @file Gatilhos instaláveis: lista única no código e sincronização idempotente.
 *
 * Origem: nf-mediquo/apps-script/80_Gatilhos.gs. Mudou: a lista esperada fica em
 * `GATILHOS_ESPERADOS`; a instalação cria o que falta e remove gatilhos cujo handler não está mais
 * na lista (ou repetidos). Todo gatilho deixa um resumo por execução no log técnico, mesmo sem nada
 * a fazer (prompt, seção 11). Incremento 3: reconciliação com o AgendaZap a cada 10 min
 * (`gatilhoReconciliacao`, em 54_Reconciliacao.gs). Incremento 4: lembretes de minuto em minuto
 * (`gatilhoLembretes`, em 52_Lembretes.gs). Incremento 5: novas tentativas da validação na plataforma
 * a cada 10 min (`gatilhoAutenticidade`, em 33_Autenticidade.gs).
 *
 * Os handlers são `function` porque o runtime os procura pelo nome.
 */

/**
 * @typedef {Object} GatilhoEsperado
 * @property {string} handler
 * @property {'onChange'|'diario'|'minutos'} tipo
 * @property {number} [hora]     Para 'diario' (0–23).
 * @property {number} [minutos]  Para 'minutos' (1, 5, 10, 15 ou 30).
 */

/** @type {ReadonlyArray<GatilhoEsperado>} */
const GATILHOS_ESPERADOS = Object.freeze([
  Object.freeze({ handler: 'aoMudarConfiguracao', tipo: 'onChange' }),
  Object.freeze({ handler: 'gatilhoDiario', tipo: 'diario', hora: 0 }),
  Object.freeze({ handler: 'gatilhoReconciliacao', tipo: 'minutos', minutos: 10 }),
  Object.freeze({ handler: 'gatilhoLembretes', tipo: 'minutos', minutos: 1 }),
  Object.freeze({ handler: 'gatilhoAutenticidade', tipo: 'minutos', minutos: 10 }),
]);

/**
 * @typedef {Object} GatilhoExistente
 * @property {string} id
 * @property {string} handler
 * @property {string} tipo       'onChange', 'tempo' ou outro.
 * @property {string} origemId   ID da planilha (onChange) ou ''.
 */

/**
 * Plano de sincronização (puro): o que criar e o que remover.
 * @param {GatilhoExistente[]} existentes
 * @param {ReadonlyArray<GatilhoEsperado>} esperados
 * @param {string} configId Planilha de configuração (origem do onChange).
 * @returns {{criar: GatilhoEsperado[], remover: string[]}}
 */
const planejarGatilhos = (existentes, esperados, configId) => {
  const remover = [];
  const criar = [];
  const confere = (g, esperado) => (esperado.tipo === 'onChange'
    ? g.tipo === 'onChange' && g.origemId === configId
    : g.tipo === 'tempo');
  esperados.forEach((esperado) => {
    const doHandler = existentes.filter((g) => g.handler === esperado.handler);
    const validos = doHandler.filter((g) => confere(g, esperado));
    doHandler.filter((g) => !validos.includes(g)).forEach((g) => remover.push(g.id));
    validos.slice(1).forEach((g) => remover.push(g.id));
    if (validos.length === 0) criar.push(esperado);
  });
  const handlersEsperados = new Set(esperados.map((e) => e.handler));
  existentes.filter((g) => !handlersEsperados.has(g.handler)).forEach((g) => remover.push(g.id));
  return { criar, remover };
};

/**
 * Gatilhos do projeto como objetos simples.
 * @returns {Array<GatilhoExistente & {gatilho: GoogleAppsScript.Script.Trigger}>}
 */
const lerGatilhosExistentes = () => ScriptApp.getProjectTriggers().map((gatilho) => {
  const evento = gatilho.getEventType();
  let tipo = String(evento);
  if (evento === ScriptApp.EventType.ON_CHANGE) tipo = 'onChange';
  if (evento === ScriptApp.EventType.CLOCK) tipo = 'tempo';
  return {
    id: gatilho.getUniqueId(),
    handler: gatilho.getHandlerFunction(),
    tipo,
    origemId: tipo === 'onChange' ? String(gatilho.getTriggerSourceId()) : '',
    gatilho,
  };
});

/**
 * Cria um gatilho esperado.
 * @param {GatilhoEsperado} esperado
 * @param {string} configId
 * @returns {void}
 */
const criarGatilho = (esperado, configId) => {
  const construtor = ScriptApp.newTrigger(esperado.handler);
  if (esperado.tipo === 'onChange') {
    construtor.forSpreadsheet(configId).onChange().create();
  } else if (esperado.tipo === 'diario') {
    construtor.timeBased().everyDays(1).atHour(esperado.hora).create();
  } else {
    construtor.timeBased().everyMinutes(esperado.minutos).create();
  }
};

/**
 * Deixa os gatilhos do projeto iguais à lista esperada.
 * @param {string} configId
 * @returns {string[]} Resumo.
 */
const sincronizarGatilhos = (configId) => {
  const existentes = lerGatilhosExistentes();
  const plano = planejarGatilhos(existentes, GATILHOS_ESPERADOS, configId);
  existentes.filter((g) => plano.remover.includes(g.id)).forEach((g) => ScriptApp.deleteTrigger(g.gatilho));
  plano.criar.forEach((esperado) => criarGatilho(esperado, configId));
  return [
    ...plano.criar.map((g) => `gatilho ${g.handler} criado`),
    ...(plano.remover.length > 0 ? [`${plano.remover.length} gatilho(s) antigo(s) ou repetido(s) removido(s)`] : []),
  ];
};

/**
 * Executa uma tarefa de gatilho sem derrubar as outras e deixa um resumo no log técnico.
 * @param {string} nome
 * @param {() => Record<string, unknown>} tarefa Devolve o resumo (contagens, motivo).
 * @returns {void}
 */
const rodarTarefa = (nome, tarefa) => {
  const inicio = Date.now();
  try {
    const resumo = tarefa() || {};
    logTecnico('info', 'gatilho', `${nome}: resumo`, { ...resumo, ms: Date.now() - inicio });
  } catch (erro) {
    logErroTecnico('gatilho', `${nome}: falhou`, erro, { ms: Date.now() - inicio });
  }
};

/**
 * Mudança na planilha de configuração: limpa os caches derivados dela e encerra na hora as sessões
 * de equipe que deixaram de bater com a aba Acessos (inativado, papel ou empresa mudou). Com a
 * configuração inválida, só limpa os caches (ninguém entra até corrigir).
 * @returns {void}
 */
function aoMudarConfiguracao() {
  rodarTarefa('aoMudarConfiguracao', () => {
    const chavesRemovidas = limparCachesDoSistema();
    let sessoesEncerradas = 'configuração inválida';
    try {
      sessoesEncerradas = revogarSessoesForaDaConfig(obterConfig(), Date.now());
    } catch (erro) {
      if (!(erro instanceof ConfigError)) throw erro;
    }
    return { chavesRemovidas, sessoesEncerradas };
  });
}

/**
 * Uma vez por dia (00h): garante a planilha de logs do ano corrente e, em dezembro, a do seguinte.
 * @returns {void}
 */
function gatilhoDiario() {
  rodarTarefa('gatilhoDiario', () => ({ planilhasDeLogs: garantirPlanilhasDeLogs(Date.now()).join(' | ') || 'nada a fazer' }));
}
