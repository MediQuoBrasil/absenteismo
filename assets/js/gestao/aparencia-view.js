/**
 * @file Escolha da aparência de uma empresa (prompt 6.6): "Cores e logo da empresa" ou "MediQuo".
 * Usada pelo RH (a própria empresa) e pelo admin (uma por empresa). Vale na hora para o RH e os
 * colaboradores da empresa; o servidor recusa qualquer outra opção.
 */

import {
  criar, icone,
} from '../ui/dom.js';

/**
 * @typedef {Object} ResultadoEscolha
 * @property {boolean} ok
 * @property {string} mensagem  Erro com o código curto, quando `ok` é falso.
 */

/**
 * @typedef {Object} OpcoesAparencia
 * @property {HTMLElement} destino            Onde montar.
 * @property {string} grupo                   Nome do grupo de rádios (único na página).
 * @property {string} rotuloEmpresa           Ex.: 'Cores e logo da empresa'.
 * @property {string} legenda                 Texto do `<legend>` (pode ficar só para leitor de tela).
 * @property {boolean} legendaVisivel
 * @property {'empresa'|'mediquo'} atual
 * @property {boolean} temaEmpresa            O tema da empresa está configurado.
 * @property {(aparencia: 'empresa'|'mediquo') => Promise<ResultadoEscolha>} aoEscolher
 */

/**
 * Texto do estado atual (pura).
 * @param {'empresa'|'mediquo'} aparencia
 * @returns {string}
 */
export const descreverAparencia = (aparencia) => (aparencia === 'empresa'
  ? 'Aparência atual: cores e logo da empresa.'
  : 'Aparência atual: MediQuo.');

/**
 * Monta a escolha e devolve uma função para marcar a opção de fora (outra tela mudou).
 * @param {OpcoesAparencia} opcoes
 * @returns {{marcar: (aparencia: 'empresa'|'mediquo') => void}}
 */
const montarEscolhaAparencia = (opcoes) => {
  let { atual } = opcoes;
  const status = criar('span', { texto: descreverAparencia(atual) });
  const nota = criar('div', { classe: 'nota nota-ok', atributos: { role: 'status' }, filhos: [icone('ok'), status] });
  const opcao = (valor, titulo, apoio, desabilitada) => {
    const input = /** @type {HTMLInputElement} */ (criar('input', { atributos: { type: 'radio', name: opcoes.grupo, value: valor } }));
    input.checked = valor === atual;
    input.disabled = desabilitada;
    const texto = criar('span', { filhos: [criar('b', { texto: titulo }), criar('small', { texto: apoio })] });
    return { input, rotulo: criar('label', { classe: 'opcao', filhos: [input, texto] }) };
  };
  const apoioEmpresa = opcoes.temaEmpresa ? 'Marca da empresa' : 'Ainda não configuradas: fale com a MediQuo';
  const empresa = opcao('empresa', opcoes.rotuloEmpresa, apoioEmpresa, !opcoes.temaEmpresa);
  const mediquo = opcao('mediquo', 'MediQuo', 'Padrão até alguém escolher', false);
  const legenda = criar('legend', { classe: opcoes.legendaVisivel ? '' : 'sr', texto: opcoes.legenda });
  const grupo = criar('fieldset', { classe: 'aparencias', filhos: [legenda, empresa.rotulo, mediquo.rotulo] });

  const marcar = (valor) => {
    atual = valor;
    empresa.input.checked = valor === 'empresa';
    mediquo.input.checked = valor === 'mediquo';
    status.textContent = descreverAparencia(valor);
    nota.className = 'nota nota-ok';
  };

  [empresa.input, mediquo.input].forEach((input) => input.addEventListener('change', async () => {
    const escolhida = /** @type {'empresa'|'mediquo'} */ (input.value);
    const anterior = atual;
    [empresa.input, mediquo.input].forEach((i) => i.toggleAttribute('disabled', true));
    status.textContent = 'Salvando…';
    const resultado = await opcoes.aoEscolher(escolhida);
    empresa.input.disabled = !opcoes.temaEmpresa;
    mediquo.input.disabled = false;
    if (resultado.ok) {
      marcar(escolhida);
      return;
    }
    marcar(anterior);
    status.textContent = resultado.mensagem;
    nota.className = 'nota nota-erro';
  }));

  opcoes.destino.replaceChildren(grupo, nota);
  return { marcar };
};

export default montarEscolhaAparencia;
