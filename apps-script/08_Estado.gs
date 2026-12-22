/**
 * @file Abas da planilha de Estado e acesso em bloco (especificação 2.2).
 *
 * Origem: nf-mediquo/apps-script/08_Estado.gs. Mudou: abas deste produto; a planilha é a do modo
 * ativo (D21). O acesso das regras de negócio passa sempre por `09_Escopo.gs`, que exige o escopo.
 *
 * Leitura sempre em bloco (`getValues` da aba inteira), processamento em memória e escrita em bloco
 * (`setValues`): nunca leitura e escrita alternadas em laço. A coluna 2 (índice 1) é a empresa em
 * todas as abas que têm empresa; `Bloqueios` é global (sem empresa).
 */

/**
 * @readonly
 */
const ABAS_ESTADO = Object.freeze({
  COLABORADORES: 'Colaboradores',
  CASOS: 'Casos',
  AGENDAMENTOS: 'Agendamentos',
  PARECERES: 'Pareceres',
  FILA: 'Fila',
  SESSOES: 'Sessoes',
  BLOQUEIOS: 'Bloqueios',
  AVISOS: 'Avisos',
  HISTORICO: 'Historico',
});

/**
 * Cabeçalhos (a ordem é o contrato das colunas).
 * @type {Readonly<Record<string, ReadonlyArray<string>>>}
 */
const CABECALHOS_ESTADO = Object.freeze({
  [ABAS_ESTADO.COLABORADORES]: Object.freeze([
    'ID', 'Empresa', 'CPF', 'Nome', 'Nascimento', 'Telefone', 'Unidade', 'Ativo', 'Períodos (JSON)',
    'Criado em', 'Atualizado em', 'Atualizado por',
  ]),
  [ABAS_ESTADO.CASOS]: Object.freeze([
    'ID', 'Empresa', 'Colaborador', 'Situação', 'Origem', 'Plataforma', 'ID do arquivo', 'SHA-256 do arquivo',
    'Hash do código/token', 'Enviado em', 'Indício de tipo', 'Tipo lido pelo servidor', 'Tipo confirmado (JSON)',
    'Situação da leitura', 'Leitura (JSON)', 'Correção da médica (JSON)', 'Autenticidade', 'Motivo',
    'Camadas (JSON)', 'Origem da autenticidade', 'Primeiro agendamento em', 'Agendamento atual',
    'Consulta realizada em', 'Faltas', 'Cancelamentos', 'Conflito de cadastro em', 'Parecer vigente',
    'Encerramento (JSON)', 'Versão', 'Atualizado em',
  ]),
  [ABAS_ESTADO.AGENDAMENTOS]: Object.freeze([
    'ID', 'Empresa', 'Casos (JSON)', 'Colaborador', 'Serviço', 'Atendente', 'Data e hora', 'ID AgendaZap',
    'Hash AgendaZap', 'Situação', 'Chave de idempotência', 'Cancelamento pendente', 'Origem', 'Criado em',
    'Encerrado em',
  ]),
  [ABAS_ESTADO.PARECERES]: Object.freeze([
    'Número', 'Empresa', 'Caso', 'Versão', 'Texto', 'ID do arquivo', 'Médica', 'CRM', 'Emitido em', 'Vigente',
  ]),
  [ABAS_ESTADO.FILA]: Object.freeze([
    'Chave', 'Empresa', 'Caso', 'Alerta', 'Pendente desde', 'Situação', 'Tentativas', 'Próxima tentativa',
    'Último erro', 'Data e hora', 'ID AgendaZap', 'Hash AgendaZap', 'Criado em',
  ]),
  [ABAS_ESTADO.SESSOES]: Object.freeze([
    'Hash do token', 'Empresa', 'Papel', 'Pessoa', 'Criada em', 'Expira em', 'Encerrada em', 'Encerrada por',
    'Motivo',
  ]),
  [ABAS_ESTADO.BLOQUEIOS]: Object.freeze([
    'CPF + escopo', 'Tentativas', 'Bloqueado em', 'Desbloqueado em', 'Desbloqueado por',
  ]),
  [ABAS_ESTADO.AVISOS]: Object.freeze([
    'ID', 'Empresa', 'Destino', 'Tipo', 'Colaborador', 'Caso', 'Detalhe', 'Chave para não duplicar', 'Situação',
    'Criado em', 'Resolvido por', 'Resolvido em',
  ]),
  [ABAS_ESTADO.HISTORICO]: Object.freeze([
    'Caso + momento', 'Empresa', 'Situação anterior', 'Nova situação', 'Evento', 'Papel', 'Quem', 'Motivo',
    'ID de correlação',
  ]),
});

/**
 * Coluna (índice 0-based) da empresa em cada aba; `null` = aba global (só com escopo "todas").
 * @type {Readonly<Record<string, number|null>>}
 */
const COLUNA_EMPRESA = Object.freeze(Object.keys(CABECALHOS_ESTADO).reduce((acc, aba) => ({
  ...acc, [aba]: aba === ABAS_ESTADO.BLOQUEIOS ? null : 1,
}), {}));

/** @type {Map<string, GoogleAppsScript.Spreadsheet.Spreadsheet>} */
const PLANILHAS_ABERTAS = new Map();

/**
 * Planilha de Estado do modo ativo, aberta uma vez por execução.
 * @param {ConfigSistema} config
 * @returns {GoogleAppsScript.Spreadsheet.Spreadsheet}
 */
const planilhaEstado = (config) => {
  const id = idsDoModo(config).estadoId;
  if (!PLANILHAS_ABERTAS.has(id)) PLANILHAS_ABERTAS.set(id, abrirPlanilhaConfigurada(id, 'planilha de Estado'));
  return PLANILHAS_ABERTAS.get(id);
};

/**
 * @param {ConfigSistema} config
 * @param {string} nome Um de ABAS_ESTADO.
 * @returns {GoogleAppsScript.Spreadsheet.Sheet}
 * @throws {ConfigError} Aba ausente (rodar instalarSistema).
 */
const abaEstado = (config, nome) => {
  const aba = planilhaEstado(config).getSheetByName(nome);
  if (!aba) throw new ConfigError(`Estado: aba ${nome} não encontrada (rode instalarSistema)`);
  return aba;
};

/**
 * @typedef {Object} LinhaTabela
 * @property {number} linha     Linha na planilha (1-based).
 * @property {unknown[]} valores
 */

/**
 * Corpo inteiro de uma aba (sem cabeçalho), num único `getValues()`. Linhas sem chave são ignoradas.
 * @param {GoogleAppsScript.Spreadsheet.Sheet} aba
 * @param {string} nome
 * @returns {LinhaTabela[]}
 */
const lerTabela = (aba, nome) => {
  const colunas = CABECALHOS_ESTADO[nome].length;
  const ultima = aba.getLastRow();
  if (ultima < 2) return [];
  return aba.getRange(2, 1, ultima - 1, colunas).getValues()
    .map((valores, i) => ({ linha: i + 2, valores }))
    .filter((l) => String(l.valores[0] ?? '') !== '');
};

/**
 * Inclui linhas no fim, num único `setValues`. Chamar dentro do lock.
 * @param {GoogleAppsScript.Spreadsheet.Sheet} aba
 * @param {unknown[][]} linhas
 * @returns {void}
 */
const anexarLinhas = (aba, linhas) => {
  if (linhas.length === 0) return;
  aba.getRange(aba.getLastRow() + 1, 1, linhas.length, linhas[0].length).setValues(linhas);
};

/**
 * Regrava linhas existentes. Linhas contíguas viram um só `setValues`. Chamar dentro do lock.
 * @param {GoogleAppsScript.Spreadsheet.Sheet} aba
 * @param {LinhaTabela[]} linhas
 * @returns {void}
 */
const regravarLinhas = (aba, linhas) => {
  const ordenadas = [...linhas].sort((a, b) => a.linha - b.linha);
  let i = 0;
  while (i < ordenadas.length) {
    let j = i;
    while (j + 1 < ordenadas.length && ordenadas[j + 1].linha === ordenadas[j].linha + 1) j += 1;
    const bloco = ordenadas.slice(i, j + 1).map((l) => l.valores);
    aba.getRange(ordenadas[i].linha, 1, bloco.length, bloco[0].length).setValues(bloco);
    i = j + 1;
  }
};

/**
 * Lê JSON de uma célula; inválido ou vazio vira o padrão.
 * @template T
 * @param {unknown} celula
 * @param {T} padrao
 * @returns {T}
 */
const jsonDaCelula = (celula, padrao) => {
  const texto = String(celula ?? '').trim();
  if (texto === '') return padrao;
  try {
    return JSON.parse(texto);
  } catch (erro) {
    return padrao;
  }
};

/**
 * Instante (ms) de uma célula de data; vazio → null.
 * @param {unknown} celula
 * @returns {number|null}
 */
const instanteDaCelula = (celula) => {
  if (Object.prototype.toString.call(celula) === '[object Date]') {
    const ms = celula.getTime();
    return Number.isNaN(ms) ? null : ms;
  }
  return typeof celula === 'number' && Number.isFinite(celula) ? celula : null;
};

/**
 * Data para gravar (null → célula vazia).
 * @param {number|null} instante
 * @returns {Date|string}
 */
const celulaData = (instante) => (instante === null ? '' : new Date(instante));
