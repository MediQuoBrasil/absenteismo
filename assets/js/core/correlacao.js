/**
 * @file ID de correlação de cada ação e o código curto mostrado na tela (prompt, seção 11).
 *
 * O navegador gera um UUID por ação; ele vai na requisição e se repete em todas as camadas de log.
 * Toda mensagem de erro mostra os 8 primeiros caracteres (em maiúsculas) para a pessoa repassar.
 */

const PADRAO_CID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/**
 * Novo ID de correlação (UUID v4, minúsculo).
 * @returns {string}
 */
export const novoCid = () => crypto.randomUUID().toLowerCase();

/**
 * Código curto para a tela: 8 primeiros caracteres do ID, em maiúsculas.
 * @param {string} cid
 * @returns {string} '' se o ID não estiver no formato.
 */
export const codigoCurto = (cid) => (PADRAO_CID.test(String(cid)) ? String(cid).slice(0, 8).toUpperCase() : '');

/**
 * Mensagem de erro com o código curto, pronta para a tela.
 * @param {string} mensagem Segura para o usuário.
 * @param {string} cid
 * @returns {string}
 */
export const mensagemComCodigo = (mensagem, cid) => {
  const codigo = codigoCurto(cid);
  return codigo ? `${mensagem} (código ${codigo})` : mensagem;
};
