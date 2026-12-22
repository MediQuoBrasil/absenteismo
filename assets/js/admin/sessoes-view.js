/**
 * @file Encerrar as sessões de uma empresa inteira (só admin): colaboradores e RH dela, na hora.
 */

import {
  criar, ligarConfirmacao, nota, porId,
} from '../ui/dom.js';

/**
 * Liga o encerramento por empresa.
 * @param {import('../comum/frente.js').ContextoFrente} contexto
 * @returns {{empresas: (lista: Array<{id: string, nome: string}>) => void}}
 */
const ligarSessoes = (contexto) => {
  const seletor = /** @type {HTMLSelectElement} */ (porId('sessoesEmpresa'));
  const status = porId('sessoesStatus');
  ligarConfirmacao(/** @type {HTMLButtonElement} */ (porId('btnEncerrarEmpresa')), 'Confirmar: encerrar todas', async () => {
    status.replaceChildren();
    const nome = seletor.selectedOptions[0]?.textContent ?? '';
    try {
      const resposta = await contexto.chamar('admin.encerrarSessoes', { empresa: seletor.value });
      if (resposta === null) return;
      status.replaceChildren(resposta.ok
        ? nota(`${/** @type {{encerradas: number}} */ (resposta.dados).encerradas} sessão(ões) de ${nome} encerrada(s).`, 'nota-ok', 'ok')
        : nota(contexto.mensagemDaResposta(resposta), 'nota-erro'));
    } catch (erro) {
      status.replaceChildren(nota(contexto.mensagemDaFalha(erro, 'admin.encerrarSessoes'), 'nota-erro'));
    }
  });
  return {
    empresas: (lista) => {
      seletor.replaceChildren(...lista.map((e) => criar('option', { texto: e.nome, atributos: { value: e.id } })));
    },
  };
};

export default ligarSessoes;
