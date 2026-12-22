/**
 * @file Log técnico estruturado (console → Execuções / Cloud Logging).
 *
 * Origem: nf-mediquo/apps-script/71_LogTecnico.gs. Mudou: nada na forma; os chamadores deste
 * produto registram aqui início e fim de toda ação, toda chamada externa e o resumo de cada gatilho.
 *
 * Nunca recebe CID, texto do atestado, nascimento, token de sessão, link, `hash`, token ou código
 * de acesso do atestado: só etapa, códigos, tempos e IDs de correlação. A pilha de erro só aparece aqui.
 */

/**
 * @typedef {'info'|'warn'|'error'} NivelLog
 */

/**
 * Emite uma linha estruturada. O objeto vira `jsonPayload` no Cloud Logging.
 * @param {NivelLog} nivel
 * @param {string} etapa    Módulo/etapa de origem (ex.: 'http', 'lock').
 * @param {string} mensagem
 * @param {Record<string, unknown>} [contexto] Sem dados sensíveis.
 * @returns {void}
 */
const logTecnico = (nivel, etapa, mensagem, contexto) => {
  const linha = {
    nivel,
    etapa,
    mensagem,
    ...(contexto || {}),
    em: new Date().toISOString(),
  };
  if (nivel === 'error') {
    console.error(linha);
  } else if (nivel === 'warn') {
    console.warn(linha);
  } else {
    console.log(linha);
  }
};

/**
 * Registra uma falha com nome, código, mensagem e pilha (pilha só no log técnico).
 * @param {string} etapa
 * @param {string} mensagem
 * @param {unknown} erro
 * @param {Record<string, unknown>} [contexto]
 * @returns {void}
 */
const logErroTecnico = (etapa, mensagem, erro, contexto) => {
  const e = erro instanceof Error ? erro : null;
  logTecnico('error', etapa, mensagem, {
    ...(contexto || {}),
    erroNome: e ? e.name : typeof erro,
    erroMensagem: e ? e.message : String(erro),
    erroCodigo: e && 'codigo' in e ? e.codigo : undefined,
    pilha: e ? e.stack : undefined,
  });
};
