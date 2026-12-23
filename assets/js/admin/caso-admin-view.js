/**
 * @file "Gerenciar" um caso no admin (prompt 7.4 e 9; especificação 4): encerrar (saída de
 * emergência, motivo obrigatório; cancela a consulta marcada se nenhum outro caso estiver ligado a
 * ela) e mudar o tipo do documento (atestado ↔ declaração, com motivo). O servidor confere tudo de
 * novo, inclusive a versão do caso (`CASO_DESATUALIZADO` → a lista é recarregada). Nada é apagado.
 */

import {
  criar, etiqueta, ligarConfirmacao, nota,
} from '../ui/dom.js';
import { dataDoInstante, etiquetaDoCaso, tipoDoCaso } from '../saude/painel-saude.js';

/** Motivos de encerramento (prompt 7.4); "Outro" exige a observação. */
const MOTIVOS = Object.freeze(['Arquivo errado', 'Envio duplicado', 'Desligamento', 'Outro']);

/**
 * @typedef {import('../saude/painel-saude.js').CasoTela} CasoTela
 * @typedef {import('../comum/frente.js').ContextoFrente} ContextoFrente
 */

/**
 * Campo com rótulo e mensagem de erro.
 * @param {string} id
 * @param {string} rotulo
 * @param {HTMLElement} controle
 * @param {string} [ajuda]
 * @returns {HTMLElement}
 */
const campo = (id, rotulo, controle, ajuda = '') => {
  controle.id = id;
  return criar('div', {
    classe: 'campo',
    filhos: [criar('label', { texto: rotulo, atributos: { for: id } }), controle, ajuda ? criar('small', { texto: ajuda }) : null],
  });
};

/**
 * Liga o cartão de gerenciar caso (uma vez por página).
 * @param {HTMLElement} destino
 * @param {ContextoFrente} contexto
 * @returns {{abrir: (caso: CasoTela, recarregar: () => void) => void, fechar: () => void}}
 */
const criarCasoAdmin = (destino, contexto) => {
  const fechar = () => {
    destino.replaceChildren();
    destino.hidden = true;
  };

  /**
   * Chama a ação e mostra o resultado.
   * @param {HTMLElement} status
   * @param {string} acao
   * @param {Record<string, unknown>} dados
   * @param {string} sucesso
   * @param {() => void} recarregar
   * @returns {Promise<void>}
   */
  const executar = async (status, acao, dados, sucesso, recarregar) => {
    try {
      const r = await contexto.chamar(acao, dados);
      if (r === null) return;
      if (!r.ok) {
        const campos = r.dados && r.dados.campos ? Object.values(r.dados.campos).join(' ') : '';
        status.replaceChildren(nota(campos || contexto.mensagemDaResposta(r), 'nota-erro'));
        if (r.codigo === 'CASO_DESATUALIZADO' || r.codigo === 'TRANSICAO_INVALIDA') recarregar();
        return;
      }
      fechar();
      recarregar();
      destino.hidden = false;
      destino.replaceChildren(criar('section', { classe: 'cartao', filhos: [nota(sucesso, 'nota-ok', 'ok')] }));
    } catch (erro) {
      status.replaceChildren(nota(contexto.mensagemDaFalha(erro, acao), 'nota-erro'));
    }
  };

  return {
    abrir: (caso, recarregar) => {
      const nome = caso.pessoa ? caso.pessoa.nome : 'Colaborador não encontrado';
      const e = etiquetaDoCaso(caso, Date.now());
      const tipoAtual = caso.situacao === 'DECLARACAO' ? 'declaracao' : 'atestado';
      const blocos = [];

      const statusTipo = criar('div');
      const motivoTipo = /** @type {HTMLInputElement} */ (criar('input', { atributos: { autocomplete: 'off', maxlength: '300' } }));
      const radios = criar('fieldset', { classe: 'segmentado', filhos: [criar('legend', { classe: 'sr', texto: 'Tipo' })] });
      [['atestado', 'Atestado'], ['declaracao', 'Declaração de comparecimento']].forEach(([valor, texto]) => {
        const r = /** @type {HTMLInputElement} */ (criar('input', { atributos: { type: 'radio', name: 'adminTipo', value: valor } }));
        r.checked = valor === tipoAtual;
        radios.append(criar('label', { classe: 'opcao', filhos: [r, criar('span', { texto })] }));
      });
      const botaoTipo = criar('button', { classe: 'botao botao-2', texto: 'Confirmar tipo', atributos: { type: 'button' } });
      botaoTipo.addEventListener('click', () => {
        const escolhido = /** @type {HTMLInputElement|null} */ (radios.querySelector('input:checked'));
        executar(statusTipo, 'caso.tipo', {
          caso: caso.id, versao: caso.versao, tipo: escolhido ? escolhido.value : tipoAtual, motivo: motivoTipo.value,
        }, 'Tipo do documento registrado.', recarregar);
      });
      blocos.push(criar('section', {
        classe: 'cartao',
        filhos: [criar('h3', { texto: 'Tipo do documento' }), radios,
          campo('adminTipoMotivo', 'Motivo da mudança', motivoTipo, 'Obrigatório para mudar. Declaração cancela a consulta marcada e os lembretes; atestado devolve o caso a "falta agendar".'),
          statusTipo, criar('div', { classe: 'acoes', filhos: [botaoTipo] })],
      }));

      if (caso.situacao === 'PENDENTE_AGENDAMENTO' || caso.situacao === 'AGENDADO') {
        const statusEncerrar = criar('div');
        const motivo = /** @type {HTMLSelectElement} */ (criar('select', {
          filhos: [criar('option', { texto: 'Escolha', atributos: { value: '' } }), ...MOTIVOS.map((m) => criar('option', { texto: m, atributos: { value: m } }))],
        }));
        const obs = /** @type {HTMLInputElement} */ (criar('input', { atributos: { autocomplete: 'off', maxlength: '250' } }));
        const botao = /** @type {HTMLButtonElement} */ (criar('button', { classe: 'botao', texto: 'Encerrar caso', atributos: { type: 'button' } }));
        ligarConfirmacao(botao, 'Confirmar encerramento', async () => {
          if (motivo.value === '' || (motivo.value === 'Outro' && obs.value.trim() === '')) {
            statusEncerrar.replaceChildren(nota('Escolha o motivo (em "Outro", escreva a observação).', 'nota-erro'));
            return;
          }
          await executar(statusEncerrar, 'admin.encerrarCaso', {
            caso: caso.id, versao: caso.versao, motivo: `${motivo.value}${obs.value.trim() ? ` · ${obs.value.trim()}` : ''}`,
          }, 'Caso encerrado. Os lembretes pararam e a consulta marcada (se houver e não for de outro caso) foi cancelada.', recarregar);
        });
        blocos.push(criar('section', {
          classe: 'cartao',
          filhos: [criar('h3', { texto: 'Encerrar caso' }),
            criar('p', { classe: 'apoio', texto: 'Saída de emergência: arquivo errado, envio duplicado, desligamento. Encerrar cancela a consulta marcada e para os lembretes. Nada é apagado.' }),
            criar('div', { classe: 'formulario', filhos: [campo('adminEncerrarMotivo', 'Motivo', motivo, 'Obrigatório.'), campo('adminEncerrarObs', 'Observação', obs)] }),
            statusEncerrar, criar('div', { classe: 'acoes', filhos: [botao] })],
        }));
      }

      const fecharBotao = criar('button', { classe: 'botao botao-texto', texto: 'Fechar', atributos: { type: 'button' } });
      fecharBotao.addEventListener('click', fechar);
      destino.hidden = false;
      destino.replaceChildren(criar('section', {
        classe: 'cartao',
        filhos: [
          criar('div', {
            classe: 'linha',
            filhos: [criar('div', {
              filhos: [criar('h2', { texto: `Gerenciar caso · ${nome}` }),
                criar('p', { classe: 'apoio', texto: [caso.empresaNome, caso.pessoa ? caso.pessoa.unidade : '', `enviado em ${dataDoInstante(caso.enviadoEm)}`, tipoDoCaso(caso).toLowerCase()].filter(Boolean).join(' · ') })],
            }), criar('span', { classe: 'acoes', filhos: [etiqueta(e.texto, e.variante, e.icone), fecharBotao] })],
          }),
          criar('div', { classe: 'painel', filhos: blocos }),
        ],
      }));
      destino.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    fechar,
  };
};

export default criarCasoAdmin;
