/**
 * @file Aba "Sistema" do admin: versão do frontend × backend publicado (avisa se divergirem, prompt
 * 13.1) e o teste do caminho de uma falha (código na tela, mesmo ID no log técnico e na aba Falhas).
 */

import { APP_CONFIG } from '../config/app.js';
import { nota, porId } from '../ui/dom.js';

/**
 * Compara as versões (pura).
 * @param {string} frontend
 * @param {string} backend
 * @returns {{ok: boolean, texto: string}}
 */
export const compararVersoesNaTela = (frontend, backend) => (frontend === backend
  ? { ok: true, texto: `Frontend e backend na versão ${frontend}.` }
  : {
    ok: false,
    texto: `Versões diferentes: frontend ${frontend}, backend ${backend}. Confira o deploy da Vercel e a implantação `
      + 'do Web App (Implantar → Gerenciar implantações → Nova versão).',
  });

/**
 * Liga a aba.
 * @param {import('../comum/frente.js').ContextoFrente} contexto
 * @returns {{carregar: () => Promise<void>}}
 */
const ligarSistema = (contexto) => {
  const status = porId('versaoStatus');
  const falha = porId('falhaStatus');
  porId('versaoFrontend').textContent = APP_CONFIG.versaoFrontend;

  porId('btnTestarFalha').addEventListener('click', async () => {
    falha.replaceChildren();
    try {
      const resposta = await contexto.chamar('admin.testarFalha');
      if (resposta === null) return;
      falha.replaceChildren(resposta.ok
        ? nota('A falha não aconteceu: confira a versão do backend.', 'nota-aviso')
        : nota(`${contexto.mensagemDaResposta(resposta)} Procure esse código na aba Falhas e em Execuções.`, 'nota-erro'));
    } catch (erro) {
      falha.replaceChildren(nota(contexto.mensagemDaFalha(erro, 'admin.testarFalha'), 'nota-erro'));
    }
  });

  const carregar = async () => {
    try {
      const resposta = await contexto.chamar('admin.versao');
      if (resposta === null) return;
      if (!resposta.ok) {
        status.replaceChildren(nota(contexto.mensagemDaResposta(resposta), 'nota-erro'));
        return;
      }
      const d = /** @type {{backend: string, teste: boolean, horaServidor: string}} */ (resposta.dados);
      porId('versaoBackend').textContent = d.backend;
      porId('versaoTeste').textContent = d.teste ? 'Ligado' : 'Desligado';
      porId('versaoHora').textContent = d.horaServidor;
      const r = compararVersoesNaTela(APP_CONFIG.versaoFrontend, d.backend);
      status.replaceChildren(nota(r.texto, r.ok ? 'nota-ok' : 'nota-aviso', r.ok ? 'ok' : 'alerta'));
    } catch (erro) {
      status.replaceChildren(nota(contexto.mensagemDaFalha(erro, 'admin.versao'), 'nota-erro'));
    }
  };

  return { carregar };
};

export default ligarSistema;
