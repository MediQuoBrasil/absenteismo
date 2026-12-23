/**
 * @file Pastas e arquivos no Google Drive (prompt 11 e 12; especificação 6.1).
 *
 * Origem: nf-mediquo/apps-script/40_Drive.gs. Mudou: pastas por empresa e ano no lugar das pastas de
 * ciclo; nome do arquivo é o ID opaco do caso (sem nome da pessoa, CPF ou CID); IDs das pastas em
 * cache; base64 do navegador conferido como PDF (`%PDF-`) e com o limite de 5 MB; erro `ErroApp`.
 *
 *   {raiz do modo}/
 *     {empresa}/{aaaa}/Atestados/    um arquivo por caso: `{caso}.pdf`, `.html` ou `.json`
 *     _orfaos/                       arquivo gravado cuja linha na planilha falhou (nada é apagado)
 *
 * Nenhum compartilhamento é criado: o arquivo só sai pela API, depois da checagem de papel e empresa.
 * A gravação no Drive fica FORA do lock (um envio lento não para os outros; prompt 12).
 *
 * Cache `pasta:{empresa}:{aaaa}` (escopo Script, TTL 6 h): ID da pasta de atestados. Invalidação: se a
 * pasta não abrir pelo ID em cache, procura de novo pelo nome. `null` no get: procura e cria.
 */

/**
 * @readonly
 */
const DRIVE = Object.freeze({
  ATESTADOS: 'Atestados',
  ORFAOS: '_orfaos',
  PREFIXO_CACHE: 'pasta:',
  TTL_S: 21600,
  ARQUIVO_MAX_BYTES: 5 * 1024 * 1024,
  JANELA_ASSINATURA: 1024,
});

/** "%PDF-" em ASCII. */
const ASSINATURA_PDF = Object.freeze([0x25, 0x50, 0x44, 0x46, 0x2d]);

/**
 * Subpasta pelo nome; cria se faltar.
 * @param {GoogleAppsScript.Drive.Folder} pai
 * @param {string} nome
 * @returns {GoogleAppsScript.Drive.Folder}
 */
const pastaFilha = (pai, nome) => {
  const existentes = pai.getFoldersByName(nome);
  return existentes.hasNext() ? existentes.next() : pai.createFolder(nome);
};

/**
 * Pasta raiz do modo ativo (produção ou teste, D21).
 * @param {ConfigSistema} config
 * @returns {GoogleAppsScript.Drive.Folder}
 */
const pastaRaizDoModo = (config) => DriveApp.getFolderById(idsDoModo(config).raizId);

/**
 * Pasta de atestados da empresa no ano, com o ID em cache.
 * @param {ConfigSistema} config
 * @param {string} empresa
 * @param {number} instante
 * @returns {GoogleAppsScript.Drive.Folder}
 */
const pastaDeAtestados = (config, empresa, instante) => {
  const ano = partesLocais(instante).ano;
  const chave = `${DRIVE.PREFIXO_CACHE}${config.teste.ativo ? 't' : 'p'}:${empresa}:${ano}`;
  const emCache = cacheLerJson(chave);
  if (emCache !== null) {
    try {
      return DriveApp.getFolderById(String(emCache));
    } catch (erro) {
      logTecnico('warn', 'drive', 'pasta em cache não abriu: procurando de novo', { empresa, ano });
    }
  }
  const pasta = pastaFilha(pastaFilha(pastaFilha(pastaRaizDoModo(config), empresa), String(ano)), DRIVE.ATESTADOS);
  cacheGravarJson(chave, pasta.getId(), DRIVE.TTL_S);
  return pasta;
};

/**
 * Salva o documento de um caso na pasta da empresa. Fora do lock.
 * @param {ConfigSistema} config
 * @param {string} empresa
 * @param {string} caso      ID opaco (é o nome do arquivo).
 * @param {number[]} bytes
 * @param {string} mime
 * @param {string} extensao 'pdf', 'html' ou 'json'.
 * @param {number} instante
 * @returns {GoogleAppsScript.Drive.File}
 */
const salvarDocumentoDoCaso = (config, empresa, caso, bytes, mime, extensao, instante) => {
  const inicio = Date.now();
  const arquivo = pastaDeAtestados(config, empresa, instante).createFile(Utilities.newBlob(bytes, mime, `${caso}.${extensao}`));
  logTecnico('info', 'drive', 'documento gravado', {
    empresa, caso, bytes: bytes.length, ms: Date.now() - inicio,
  });
  return arquivo;
};

/**
 * Move para `_orfaos/` um arquivo gravado cuja linha na planilha não foi gravada. Nunca lança.
 * @param {ConfigSistema} config
 * @param {GoogleAppsScript.Drive.File} arquivo
 * @returns {void}
 */
const moverParaOrfaos = (config, arquivo) => {
  try {
    arquivo.moveTo(pastaFilha(pastaRaizDoModo(config), DRIVE.ORFAOS));
  } catch (erro) {
    logErroTecnico('drive', 'falha ao mover para _orfaos', erro, { arquivo: arquivo.getId() });
  }
};

/**
 * Os primeiros bytes têm `%PDF-`? (A especificação do PDF tolera lixo antes do cabeçalho.)
 * @param {ArrayLike<number>} bytes Com ou sem sinal.
 * @returns {boolean}
 */
const temAssinaturaPdf = (bytes) => {
  const limite = Math.min(bytes.length, DRIVE.JANELA_ASSINATURA) - ASSINATURA_PDF.length;
  for (let i = 0; i <= limite; i += 1) {
    if (ASSINATURA_PDF.every((b, j) => (bytes[i + j] & 255) === b)) return true; // eslint-disable-line no-bitwise
  }
  return false;
};

/**
 * Base64 recebido do navegador → bytes de um PDF, com limite de tamanho e assinatura `%PDF-`.
 * @param {unknown} base64
 * @returns {number[]}
 * @throws {ErroApp} ARQUIVO_INVALIDO.
 */
const bytesDoPdfEnviado = (base64) => {
  const maxChars = (Math.ceil(DRIVE.ARQUIVO_MAX_BYTES / 3) * 4) + 4;
  if (typeof base64 !== 'string' || base64.length === 0 || base64.length > maxChars || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw new ErroApp(CODIGOS_ERRO.ARQUIVO_INVALIDO, 'base64 ausente, grande demais ou fora do alfabeto');
  }
  const bytes = Utilities.base64Decode(base64);
  if (bytes.length === 0 || bytes.length > DRIVE.ARQUIVO_MAX_BYTES) throw new ErroApp(CODIGOS_ERRO.ARQUIVO_INVALIDO, `tamanho ${bytes.length}`);
  if (!temAssinaturaPdf(bytes)) throw new ErroApp(CODIGOS_ERRO.ARQUIVO_INVALIDO, 'sem assinatura %PDF-');
  return bytes;
};
