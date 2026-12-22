/**
 * @file CPFs bloqueados e desbloqueio (só admin; o servidor confere a cada chamada).
 *
 * Origem: nf-mediquo/assets/js/gestao/desbloqueio-view.js. Mudou: tabela do frontend de referência,
 * ID opaco no lugar do CPF (D22: o CPF só trafega no login; a tela mostra só o meio dele) e papel e
 * empresa de cada bloqueio. Desbloquear pede dois cliques no mesmo botão.
 */

import {
  criar, icone, ligarConfirmacao, nota, porId,
} from '../ui/dom.js';

/**
 * @typedef {Object} Bloqueado
 * @property {string} id
 * @property {string} nome
 * @property {string} papel
 * @property {string} empresa
 * @property {string} cpf          Mascarado pelo servidor.
 * @property {string} bloqueadoEm
 */

/**
 * Liga a lista de bloqueados.
 * @param {import('../comum/frente.js').ContextoFrente} contexto
 * @returns {{carregar: () => Promise<void>}}
 */
const ligarBloqueados = (contexto) => {
  const tabela = porId('tabelaBloqueados');
  const status = porId('bloqueadosStatus');

  const mostrar = (bloqueados) => {
    if (bloqueados.length === 0) {
      tabela.replaceChildren(criar('tr', { filhos: [criar('td', { texto: 'Nenhum CPF bloqueado.', atributos: { colspan: '6' } })] }));
      return;
    }
    tabela.replaceChildren(...bloqueados.map((b) => {
      const botao = /** @type {HTMLButtonElement} */ (criar('button', {
        classe: 'botao botao-2', atributos: { type: 'button' }, filhos: [icone('cadeado'), 'Desbloquear'],
      }));
      // eslint-disable-next-line no-use-before-define -- recarrega a própria lista depois do desbloqueio.
      ligarConfirmacao(botao, 'Confirmar desbloqueio', () => desbloquear(b));
      return criar('tr', {
        filhos: [
          criar('td', { texto: b.nome || 'Sem cadastro' }), criar('td', { texto: b.empresa || '–' }),
          criar('td', { texto: b.papel }), criar('td', { texto: b.cpf }), criar('td', { texto: b.bloqueadoEm }),
          criar('td', { filhos: [botao] }),
        ],
      });
    }));
  };

  const carregar = async () => {
    status.replaceChildren();
    try {
      const resposta = await contexto.chamar('admin.bloqueados');
      if (resposta === null) return;
      if (!resposta.ok) {
        status.replaceChildren(nota(contexto.mensagemDaResposta(resposta), 'nota-erro'));
        return;
      }
      mostrar(/** @type {{bloqueados: Bloqueado[]}} */ (resposta.dados).bloqueados);
    } catch (erro) {
      status.replaceChildren(nota(contexto.mensagemDaFalha(erro, 'admin.bloqueados'), 'nota-erro'));
    }
  };

  const desbloquear = async (bloqueado) => {
    try {
      const resposta = await contexto.chamar('admin.desbloquear', { id: bloqueado.id });
      if (resposta === null) return;
      if (!resposta.ok) {
        status.replaceChildren(nota(contexto.mensagemDaResposta(resposta), 'nota-erro'));
        return;
      }
      await carregar();
      status.replaceChildren(nota(`${bloqueado.nome || 'CPF'} desbloqueado. Já pode entrar de novo.`, 'nota-ok', 'ok'));
    } catch (erro) {
      status.replaceChildren(nota(contexto.mensagemDaFalha(erro, 'admin.desbloquear'), 'nota-erro'));
    }
  };

  porId('btnAtualizarBloqueados').addEventListener('click', () => { carregar(); });
  return { carregar };
};

export default ligarBloqueados;
