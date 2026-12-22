/**
 * @file Modo teste (parâmetros `teste.ativo` e `teste.telefones`; D21).
 *
 * Origem: nf-mediquo/apps-script/07_ModoTeste.gs. Mudou: no Portal NF o teste separava os dados
 * por prefixo de chave; aqui ligar o modo troca os IDs das planilhas de Estado e de Logs e da pasta
 * raiz (sem filtro por prefixo). WhatsApp e consultas só para os telefones de `teste.telefones`.
 * Atenção: agendar num serviço de consulta ocupa a agenda real da médica; o teste cancela o que criou.
 */

/**
 * @typedef {Object} IdsDoModo
 * @property {string} estadoId
 * @property {string} raizId
 * @property {Record<string, string>} logsPorAno
 */

/**
 * IDs de planilhas e pasta do modo ativo.
 * @param {ConfigSistema} config
 * @returns {IdsDoModo}
 */
const idsDoModo = (config) => (config.teste.ativo
  ? {
    estadoId: config.planilhas.estadoTesteId,
    raizId: config.drive.raizTesteId,
    logsPorAno: config.planilhas.logsTestePorAno,
  }
  : {
    estadoId: config.planilhas.estadoId,
    raizId: config.drive.raizId,
    logsPorAno: config.planilhas.logsPorAno,
  });

/**
 * ID da planilha de logs de um ano, no modo ativo.
 * @param {ConfigSistema} config
 * @param {number} ano
 * @returns {string|null} `null` se ainda não foi criada (o instalador e o gatilho diário criam).
 */
const idLogsDoAno = (config, ano) => idsDoModo(config).logsPorAno[String(ano)] || null;

/**
 * O telefone pode receber WhatsApp e consulta no modo atual?
 * @param {ConfigSistema} config
 * @param {string} telefone 11 dígitos.
 * @returns {boolean}
 */
const telefonePermitidoNoModo = (config, telefone) => !config.teste.ativo || config.teste.telefones.includes(telefone);
