/**
 * @file Cliente da API da OMS (ICD-API v2) para a CID-11 (D6; prompt 8.4).
 *
 * Autenticação OAuth2 client credentials (escopo `icdapi_access`) em
 * https://icdaccessmanagement.who.int/connect/token, com `OMS_CLIENT_ID` e `OMS_CLIENT_SECRET` nas
 * Script Properties. Toda chamada leva `API-Version: v2` e `Accept-Language` (pt para os títulos).
 * Uso: só o diagnóstico (Incremento 0) e a geração única da tabela estática (`gerarTabelaCid11`,
 * no incremento da leitura). Nenhuma chamada à OMS durante o uso do sistema.
 *
 * Cache `oms:token` (Script, até 50 min, menor que a validade do token); `null` → pede outro.
 */

/**
 * @readonly
 */
const OMS = Object.freeze({
  TOKEN_URL: 'https://icdaccessmanagement.who.int/connect/token',
  BASE: 'https://id.who.int',
  ESCOPO: 'icdapi_access',
  CACHE_TOKEN: 'oms:token',
  TTL_TOKEN_MAX_S: 3000,
});

/**
 * Token de acesso da OMS.
 * @returns {string}
 * @throws {ConfigError} Credenciais ausentes ou recusadas.
 */
const obterTokenOms = () => {
  const emCache = cacheLerJson(OMS.CACHE_TOKEN);
  if (emCache !== null) return emCache;
  const props = PropertiesService.getScriptProperties();
  const id = props.getProperty(PROPRIEDADES.OMS_ID);
  const segredo = props.getProperty(PROPRIEDADES.OMS_SEGREDO);
  if (!id || !segredo) throw new ConfigError(`faltam ${PROPRIEDADES.OMS_ID} e ${PROPRIEDADES.OMS_SEGREDO}`);
  const inicio = Date.now();
  const resposta = UrlFetchApp.fetch(OMS.TOKEN_URL, {
    method: 'post',
    payload: {
      client_id: id, client_secret: segredo, scope: OMS.ESCOPO, grant_type: 'client_credentials',
    },
    muteHttpExceptions: true,
  });
  const status = resposta.getResponseCode();
  logTecnico(status === 200 ? 'info' : 'warn', 'oms', 'POST /connect/token', { status, ms: Date.now() - inicio });
  if (status !== 200) throw new ConfigError(`OMS recusou as credenciais (HTTP ${status})`);
  const corpo = JSON.parse(resposta.getContentText());
  const ttl = Math.max(60, Math.min(OMS.TTL_TOKEN_MAX_S, Number(corpo.expires_in || 3600) - 120));
  cacheGravarJson(OMS.CACHE_TOKEN, corpo.access_token, ttl);
  return corpo.access_token;
};

/**
 * GET na ICD-API. Nunca lança por HTTP.
 * @param {string} caminhoOuUrl Caminho a partir de https://id.who.int ou URL completa desse host.
 * @param {string} [idioma] Accept-Language (padrão 'pt').
 * @returns {{status: number, json: Record<string, unknown>|null, ms: number}}
 * @throws {ConfigError} Sem token.
 * @throws {Error} URL fora de https://id.who.int (erro de programação).
 */
const chamarOms = (caminhoOuUrl, idioma = 'pt') => {
  const url = caminhoOuUrl.startsWith('http') ? caminhoOuUrl.replace(/^http:/, 'https:') : `${OMS.BASE}${caminhoOuUrl}`;
  if (!url.startsWith(`${OMS.BASE}/`)) throw new Error('URL da OMS fora de id.who.int');
  const inicio = Date.now();
  let status = 0;
  let json = null;
  try {
    const resposta = UrlFetchApp.fetch(url, {
      method: 'get',
      headers: {
        Authorization: `Bearer ${obterTokenOms()}`, Accept: 'application/json', 'API-Version': 'v2', 'Accept-Language': idioma,
      },
      muteHttpExceptions: true,
    });
    status = resposta.getResponseCode();
    json = status === 200 ? JSON.parse(resposta.getContentText()) : null;
  } catch (erro) {
    if (erro instanceof ConfigError) throw erro;
    logTecnico('warn', 'oms', 'sem resposta', { motivo: erro && erro.message });
  }
  const ms = Date.now() - inicio;
  logTecnico(status === 200 ? 'info' : 'warn', 'oms', `GET ${url.replace(OMS.BASE, '')}`, { status, ms, idioma });
  return { status, json, ms };
};

/**
 * Título de uma entidade da OMS no idioma pedido.
 * @param {Record<string, unknown>|null} json
 * @returns {{texto: string, idioma: string}|null}
 */
const tituloOms = (json) => {
  const titulo = json && json.title;
  if (!titulo || typeof titulo['@value'] !== 'string') return null;
  return { texto: titulo['@value'], idioma: String(titulo['@language'] || '') };
};
