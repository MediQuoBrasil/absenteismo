/**
 * @file Hash, HMAC e tokens aleatórios com o serviço nativo `Utilities`.
 *
 * Origem: nf-mediquo/apps-script/06_Cripto.gs. Mudou: o Portal NF implementava SHA-256, PBKDF2 e
 * AES em JavaScript puro para o pacote cifrado do navegador, que este produto não usa (prompt,
 * seção 3). Aqui bastam SHA-256 (sessão e arquivos) e HMAC-SHA256 (código de acesso, D4), e o
 * `Utilities` nativo é mais rápido e mais simples.
 */

/**
 * Bytes do Apps Script (com sinal, -128…127) ou comuns → hexadecimal minúsculo.
 * @param {ArrayLike<number>} bytes
 * @returns {string}
 */
const bytesParaHex = (bytes) => Array.from(bytes, (b) => ((b < 0 ? b + 256 : b)).toString(16).padStart(2, '0')).join('');

/**
 * SHA-256 em hexadecimal.
 * @param {string|number[]} entrada Texto (UTF-8) ou bytes.
 * @returns {string} 64 caracteres.
 */
const sha256Hex = (entrada) => {
  const algoritmo = Utilities.DigestAlgorithm.SHA_256;
  const digest = typeof entrada === 'string'
    ? Utilities.computeDigest(algoritmo, entrada, Utilities.Charset.UTF_8)
    : Utilities.computeDigest(algoritmo, entrada);
  return bytesParaHex(digest);
};

/**
 * HMAC-SHA256 em hexadecimal.
 * @param {string} mensagem
 * @param {string} segredo
 * @returns {string} 64 caracteres.
 */
const hmacSha256Hex = (mensagem, segredo) => bytesParaHex(
  Utilities.computeHmacSha256Signature(mensagem, segredo, Utilities.Charset.UTF_8),
);

/**
 * Token aleatório de 256 bits em hexadecimal (dois UUID v4 e o relógio, passados pelo SHA-256).
 * @returns {string} 64 caracteres.
 */
const tokenAleatorioHex = () => sha256Hex(`${Utilities.getUuid()}|${Utilities.getUuid()}|${Date.now()}`);

/**
 * Compara dois textos sem sair no primeiro caractere diferente (evita medir o tempo da comparação).
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
const iguaisEmTempoConstante = (a, b) => {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) return false;
  let diferenca = 0;
  for (let i = 0; i < a.length; i += 1) diferenca |= a.charCodeAt(i) ^ b.charCodeAt(i); // eslint-disable-line no-bitwise
  return diferenca === 0;
};
