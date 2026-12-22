/**
 * @file Acesso ao CacheService (escopo Script) com JSON, leitura e escrita em lote e valores
 * comprimidos em partes.
 *
 * Origem: nf-mediquo/apps-script/01_Cache.gs. Mudou: `cacheLerVarios`/`cacheGravarVarios`
 * (`getAll`/`putAll`, uma chamada para várias chaves) e valor comprimido com gzip e fatiado em
 * partes de até 90 KB, versionado (especificação 2.4).
 *
 * `null` no `get` é caminho esperado (expirou, foi removido ou nunca existiu), nunca erro.
 * Escopo, TTL e invalidação de cada chave estão na especificação (2.4).
 */

/**
 * Limites do CacheService.
 * @readonly
 */
const CACHE_LIMITES = Object.freeze({
  TTL_MAX_S: 21600,
  VALOR_MAX_BYTES: 100 * 1024,
  CHAVE_MAX_CHARS: 250,
  PARTE_MAX_CHARS: 90 * 1024,
  PARTES_MAX: 10,
});

/**
 * @param {string} chave
 * @returns {void}
 * @throws {Error} Chave vazia ou longa demais (erro de programação).
 */
const validarChaveCache = (chave) => {
  if (typeof chave !== 'string' || chave.length === 0 || chave.length > CACHE_LIMITES.CHAVE_MAX_CHARS) {
    throw new Error('Chave de cache inválida');
  }
};

/**
 * @param {number} ttlSegundos
 * @returns {void}
 * @throws {Error} TTL fora de 1–21600 (erro de programação).
 */
const validarTtlCache = (ttlSegundos) => {
  if (!Number.isInteger(ttlSegundos) || ttlSegundos < 1 || ttlSegundos > CACHE_LIMITES.TTL_MAX_S) {
    throw new Error(`TTL de cache inválido: ${ttlSegundos}`);
  }
};

/**
 * Tamanho em bytes UTF-8 de um texto.
 * @param {string} texto
 * @returns {number}
 */
const bytesDeTexto = (texto) => Utilities.newBlob(texto).getBytes().length;

/**
 * Lê um valor JSON do cache de script.
 * @template T
 * @param {string} chave
 * @returns {T|null} `null` quando ausente ou ilegível (a entrada ilegível é removida).
 */
const cacheLerJson = (chave) => {
  validarChaveCache(chave);
  const cache = CacheService.getScriptCache();
  const bruto = cache.get(chave);
  if (bruto === null) return null;
  try {
    return JSON.parse(bruto);
  } catch (erro) {
    logTecnico('warn', 'cache', 'entrada ilegível removida', { chave });
    cache.remove(chave);
    return null;
  }
};

/**
 * Grava um valor JSON no cache de script.
 * @param {string} chave
 * @param {unknown} valor        Serializável em JSON.
 * @param {number} ttlSegundos   1–21600.
 * @returns {boolean} `false` se o valor passar de 100 KB (não grava; quem chamou segue sem cache).
 */
const cacheGravarJson = (chave, valor, ttlSegundos) => {
  validarChaveCache(chave);
  validarTtlCache(ttlSegundos);
  const texto = JSON.stringify(valor);
  const bytes = bytesDeTexto(texto);
  if (bytes > CACHE_LIMITES.VALOR_MAX_BYTES) {
    logTecnico('warn', 'cache', 'valor acima de 100 KB não gravado', { chave, bytes });
    return false;
  }
  CacheService.getScriptCache().put(chave, texto, ttlSegundos);
  return true;
};

/**
 * Lê várias chaves de texto numa única chamada (`getAll`, ~3 ms).
 * @param {string[]} chaves
 * @returns {Record<string, string>} Só as chaves presentes.
 */
const cacheLerVarios = (chaves) => {
  chaves.forEach(validarChaveCache);
  if (chaves.length === 0) return {};
  return CacheService.getScriptCache().getAll(chaves);
};

/**
 * Grava várias chaves de texto numa única chamada (`putAll`).
 * @param {Record<string, string>} valores
 * @param {number} ttlSegundos
 * @returns {void}
 */
const cacheGravarVarios = (valores, ttlSegundos) => {
  const chaves = Object.keys(valores);
  chaves.forEach(validarChaveCache);
  validarTtlCache(ttlSegundos);
  if (chaves.length > 0) CacheService.getScriptCache().putAll(valores, ttlSegundos);
};

/**
 * Remove chaves do cache de script numa única chamada.
 * @param {string[]} chaves
 * @returns {void}
 */
const cacheRemover = (chaves) => {
  chaves.forEach(validarChaveCache);
  if (chaves.length > 0) CacheService.getScriptCache().removeAll(chaves);
};

/**
 * Divide um texto em partes de até `maximo` caracteres (pura).
 * @param {string} texto
 * @param {number} maximo
 * @returns {string[]}
 */
const dividirEmPartes = (texto, maximo) => {
  const partes = [];
  for (let i = 0; i < texto.length; i += maximo) partes.push(texto.slice(i, i + maximo));
  return partes.length > 0 ? partes : [''];
};

/**
 * Comprime um valor JSON com gzip e o devolve em base64, já dividido em partes.
 * @param {unknown} valor
 * @returns {{partes: string[], bytesJson: number, charsBase64: number}}
 */
const comprimirEmPartes = (valor) => {
  const json = JSON.stringify(valor);
  const gz = Utilities.gzip(Utilities.newBlob(json, 'application/json'));
  const base64 = Utilities.base64Encode(gz.getBytes());
  return {
    partes: dividirEmPartes(base64, CACHE_LIMITES.PARTE_MAX_CHARS),
    bytesJson: bytesDeTexto(json),
    charsBase64: base64.length,
  };
};

/**
 * Chaves de um valor comprimido: a de metadados (`{base}:m`) e as das partes (`{base}:0…`).
 * @param {string} base
 * @returns {{meta: string, partes: string[]}}
 */
const chavesComprimido = (base) => ({
  meta: `${base}:m`,
  partes: Array.from({ length: CACHE_LIMITES.PARTES_MAX }, (_, i) => `${base}:${i}`),
});

/**
 * Grava um valor comprimido e versionado. Escopo Script.
 * @param {string} base       Ex.: 'lista:empresa-a'.
 * @param {unknown} valor
 * @param {string} versao     A versão lida ANTES de montar o valor (especificação 2.4).
 * @param {number} ttlSegundos
 * @returns {boolean} `false` se passar de PARTES_MAX partes (não grava; segue sem cache).
 */
const cacheGravarComprimido = (base, valor, versao, ttlSegundos) => {
  const { partes, charsBase64 } = comprimirEmPartes(valor);
  if (partes.length > CACHE_LIMITES.PARTES_MAX) {
    logTecnico('warn', 'cache', 'valor comprimido grande demais: sem cache', { base, charsBase64 });
    return false;
  }
  const chaves = chavesComprimido(base);
  const valores = { [chaves.meta]: JSON.stringify({ versao, partes: partes.length }) };
  partes.forEach((parte, i) => { valores[chaves.partes[i]] = parte; });
  cacheGravarVarios(valores, ttlSegundos);
  return true;
};

/**
 * Lê um valor comprimido num único `getAll` (versão atual + metadados + partes).
 * @template T
 * @param {string} base
 * @param {string} chaveVersao  Chave que guarda a versão atual (ex.: 'lista:ver:empresa-a').
 * @returns {T|null} `null` se faltar parte, a versão não bater ou o conteúdo estiver ilegível.
 */
const cacheLerComprimido = (base, chaveVersao) => {
  const chaves = chavesComprimido(base);
  const lidos = cacheLerVarios([chaveVersao, chaves.meta, ...chaves.partes]);
  const versaoAtual = lidos[chaveVersao];
  if (versaoAtual === undefined || lidos[chaves.meta] === undefined) return null;
  try {
    const meta = JSON.parse(lidos[chaves.meta]);
    if (meta.versao !== versaoAtual) return null;
    const partes = chaves.partes.slice(0, meta.partes).map((chave) => lidos[chave]);
    if (partes.some((parte) => parte === undefined)) return null;
    const bytes = Utilities.base64Decode(partes.join(''));
    const json = Utilities.ungzip(Utilities.newBlob(bytes, 'application/x-gzip')).getDataAsString();
    return JSON.parse(json);
  } catch (erro) {
    logTecnico('warn', 'cache', 'valor comprimido ilegível', { base });
    return null;
  }
};

/**
 * Grava uma versão nova (invalida sem apagar os valores que dependem dela).
 * @param {string} chaveVersao
 * @param {number} ttlSegundos
 * @returns {string} A versão gravada.
 */
const cacheNovaVersao = (chaveVersao, ttlSegundos) => {
  const versao = Utilities.getUuid();
  cacheGravarVarios({ [chaveVersao]: versao }, ttlSegundos);
  return versao;
};

/**
 * Contador por janela de tempo (limite de registros). Aproximado: leitura e escrita não são
 * atômicas, o que basta para conter abuso. Escopo Script; TTL = janela; invalidação: expira
 * sozinho. `null` no get = janela nova.
 * @param {string} chave    Sem dado pessoal.
 * @param {number} maximo   Chamadas permitidas na janela.
 * @param {number} janelaS  Segundos (1–21600).
 * @returns {boolean} true se ainda cabe (e conta esta chamada).
 */
const consumirLimite = (chave, maximo, janelaS) => {
  const atual = Number(cacheLerJson(chave)) || 0;
  if (atual >= maximo) return false;
  cacheGravarJson(chave, atual + 1, janelaS);
  return true;
};
