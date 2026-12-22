/**
 * @file Código do endereço da página (D28): o próprio caminho da URL, `/{código}`.
 *
 * As mesmas regras do servidor (`normalizarCodigoEndereco` e PADROES_CONFIG.CODIGO_ENDERECO):
 * minúsculas, sem barras nas pontas, 2 a 64 caracteres `a-z 0-9 - _`, começando por letra ou número.
 */

const PADRAO = /^[a-z0-9][a-z0-9_-]{1,63}$/;

/**
 * Código do endereço a partir do caminho da URL (pura).
 * @param {string} caminho Ex.: `location.pathname`.
 * @returns {string} '' na página inicial ou fora do formato.
 */
const codigoDoCaminho = (caminho) => {
  const codigo = String(caminho ?? '').trim().toLowerCase().replace(/^\/+|\/+$/g, '');
  return PADRAO.test(codigo) ? codigo : '';
};

export default codigoDoCaminho;
