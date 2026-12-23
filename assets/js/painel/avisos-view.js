/**
 * @file Avisos no topo do RH e do admin (prompt 6.7): lista recolhível com a contagem de abertos,
 * data, tipo, colaborador, detalhe e situação; "Marcar como resolvido" guarda quem e quando (nada é
 * apagado). O RH recebe só os da própria empresa; o admin, com a coluna Empresa. Texto só por
 * `textContent`.
 */

import {
  criar, etiqueta, icone, ligarConfirmacao, nota,
} from '../ui/dom.js';
import { dataDoInstante } from '../saude/painel-saude.js';

/**
 * @typedef {Object} AvisoTela
 * @property {string} id
 * @property {string} empresa
 * @property {string} tipo
 * @property {string} colaborador
 * @property {string} detalhe
 * @property {'ABERTO'|'RESOLVIDO'} situacao
 * @property {number|null} criadoEm
 * @property {string} resolvidoPor
 * @property {number|null} resolvidoEm
 */

/**
 * Liga a lista de avisos a um `<details class="avisos">`.
 * @param {HTMLElement} destino
 * @param {{admin: boolean, resolver: (aviso: AvisoTela) => Promise<{ok: boolean, mensagem: string, aviso?: AvisoTela}>}} opcoes
 * @returns {{mostrar: (avisos: AvisoTela[], nomes: Map<string, string>, empresas: Map<string, string>) => void, limpar: () => void}}
 */
const criarAvisos = (destino, opcoes) => {
  const contagem = criar('span');
  const status = criar('div');
  const corpo = criar('tbody');
  destino.replaceChildren(
    criar('summary', { filhos: [icone('sino'), 'Avisos ', contagem] }),
    criar('div', {
      classe: 'rolagem',
      filhos: [status, criar('table', {
        filhos: [
          criar('thead', {
            filhos: [criar('tr', {
              filhos: ['Data', ...(opcoes.admin ? ['Empresa'] : []), 'Tipo', 'Colaborador', 'Detalhe', 'Situação']
                .map((t) => criar('th', { texto: t })).concat([criar('th', { filhos: [criar('span', { classe: 'sr', texto: 'Ação' })] })]),
            })],
          }),
          corpo,
        ],
      })],
    }),
  );
  /** @type {AvisoTela[]} */
  let lista = [];
  let nomes = new Map();
  let empresas = new Map();

  const desenhar = () => {
    const abertos = lista.filter((a) => a.situacao === 'ABERTO').length;
    contagem.replaceChildren(abertos > 0 ? etiqueta(`${abertos} ${abertos === 1 ? 'aberto' : 'abertos'}`, 'e-aviso') : etiqueta('nenhum aberto', 'e-ok'));
    corpo.replaceChildren(...(lista.length === 0
      ? [criar('tr', { filhos: [criar('td', { texto: 'Nenhum aviso nos últimos 30 dias.', atributos: { colspan: opcoes.admin ? '7' : '6' } })] })]
      : lista.map((a) => {
        const situacao = a.situacao === 'ABERTO'
          ? criar('td', { filhos: [etiqueta('Aberto', 'e-aviso', 'alerta')] })
          : criar('td', { filhos: [etiqueta('Resolvido', 'e-ok', 'ok'), criar('small', { texto: `por ${a.resolvidoPor || '–'} em ${dataDoInstante(a.resolvidoEm).slice(0, 5)}` })] });
        const acao = criar('td');
        if (a.situacao === 'ABERTO') {
          const botao = /** @type {HTMLButtonElement} */ (criar('button', { classe: 'botao botao-texto', texto: 'Marcar como resolvido', atributos: { type: 'button' } }));
          ligarConfirmacao(botao, 'Confirmar', async () => {
            const r = await opcoes.resolver(a);
            if (r.ok && r.aviso) {
              lista = lista.map((x) => (x.id === a.id ? /** @type {AvisoTela} */ (r.aviso) : x));
              status.replaceChildren();
              desenhar();
            } else if (r.mensagem) status.replaceChildren(nota(r.mensagem, 'nota-erro'));
          });
          acao.append(botao);
        }
        return criar('tr', {
          filhos: [
            criar('td', { texto: dataDoInstante(a.criadoEm) }),
            ...(opcoes.admin ? [criar('td', { texto: a.empresa ? empresas.get(a.empresa) || a.empresa : 'Todas' })] : []),
            criar('td', { texto: a.tipo }),
            criar('td', { texto: a.colaborador ? nomes.get(`${a.empresa}|${a.colaborador}`) || '–' : '–' }),
            criar('td', { texto: a.detalhe || '–' }),
            situacao,
            acao,
          ],
        });
      })));
  };

  return {
    mostrar: (avisos, novosNomes, novasEmpresas) => {
      lista = avisos;
      nomes = novosNomes;
      empresas = novasEmpresas;
      status.replaceChildren();
      destino.hidden = false;
      desenhar();
    },
    limpar: () => {
      lista = [];
      corpo.replaceChildren();
      contagem.replaceChildren();
      destino.hidden = true;
    },
  };
};

export default criarAvisos;
