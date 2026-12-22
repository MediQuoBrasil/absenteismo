/**
 * @file Versão do backend e conferência com a implantação publicada (prompt 13.1), e as ações
 * "Sistema" da tela do admin.
 *
 * A constante muda a cada entrega. `sistema.ping` a devolve; `verificarSistema` chama a URL
 * publicada do Web App (`webapp.url`) e compara com a versão do editor, para pegar o caso
 * "colei o código e não fiz Implantar → Nova versão". A tela do admin compara a do backend (que
 * responde pela implantação publicada) com a do frontend.
 */

/** Versão do backend (Apps Script). Trocar a cada entrega, junto da do frontend. */
const VERSAO_BACKEND = '0.2.0';

/**
 * @typedef {Object} VersaoPublicada
 * @property {string|null} versao  `null` se não deu para ler.
 * @property {number} status       0 = sem resposta.
 * @property {string} motivo       '' quando leu.
 */

/**
 * Lê a versão do Web App publicado (GET → `sistema.ping`).
 * @param {string} url URL /exec.
 * @returns {VersaoPublicada}
 */
const consultarVersaoPublicada = (url) => {
  try {
    const resposta = UrlFetchApp.fetch(url, { method: 'get', muteHttpExceptions: true, followRedirects: true });
    const status = resposta.getResponseCode();
    if (status !== 200) return { versao: null, status, motivo: `HTTP ${status}` };
    const corpo = JSON.parse(resposta.getContentText());
    const versao = corpo && corpo.dados && typeof corpo.dados.versao === 'string' ? corpo.dados.versao : null;
    return { versao, status, motivo: versao ? '' : 'resposta sem versão (implantação anterior ao Incremento 0?)' };
  } catch (erro) {
    return { versao: null, status: 0, motivo: 'sem resposta ou resposta não é JSON (acesso do Web App?)' };
  }
};

/**
 * Compara a versão do editor com a publicada (pura).
 * @param {string} editor
 * @param {VersaoPublicada|null} publicada `null` quando não há URL configurada.
 * @returns {{simbolo: string, texto: string}}
 */
const compararVersoes = (editor, publicada) => {
  if (publicada === null) {
    return { simbolo: '⚠️', texto: `Versão: editor ${editor}; informe ${CHAVES_CONFIG.webAppUrl} para conferir a publicada` };
  }
  if (publicada.versao === null) return { simbolo: '❌', texto: `Versão publicada ilegível: ${publicada.motivo}` };
  if (publicada.versao !== editor) {
    return { simbolo: '❌', texto: `Versões diferentes: editor ${editor}, publicada ${publicada.versao}. Faça Implantar → Gerenciar implantações → ✏️ → Nova versão` };
  }
  return { simbolo: '✅', texto: `Versão ${editor} no editor e na implantação publicada` };
};

/**
 * `admin.versao`: versão do backend publicado e modo teste, para a tela do admin comparar com a do
 * frontend.
 * @param {Record<string, unknown>} _dados
 * @param {ContextoAutenticado} contexto
 * @returns {{backend: string, teste: boolean, horaServidor: string}}
 */
const acaoAdminVersao = (_dados, contexto) => ({
  backend: VERSAO_BACKEND, teste: contexto.config.teste.ativo, horaServidor: formatarInstante(contexto.instante),
});

/**
 * `admin.testarFalha`: provoca uma falha de sistema de propósito, para conferir o caminho do erro:
 * a tela mostra o código curto e o mesmo ID de correlação aparece no log técnico e na aba Falhas.
 * @returns {never}
 * @throws {Error} Sempre.
 */
const acaoAdminTestarFalha = () => {
  throw new Error('falha provocada pelo admin para testar o registro (sem efeito nos dados)');
};
