/**
 * @file Regras de tela do cadastro (puras, sem DOM): filtro da lista de colaboradores, leitura do
 * formulário manual e textos da conferência. O navegador confere só para dar a mensagem certa na
 * hora; quem decide é o servidor.
 */

import {
  cpfValido, dataBrParaIso, formatarData, somenteDigitos,
} from '../core/texto.js';

/**
 * @typedef {Object} Colaborador
 * @property {string} id
 * @property {string} nome
 * @property {string} cpf
 * @property {string} nascimento   `aaaa-mm-dd`.
 * @property {string} telefone
 * @property {string} unidade
 * @property {boolean} ativo
 * @property {string} inativoDesde `aaaa-mm-dd` ou ''.
 */

/**
 * @typedef {Object} FiltroColaboradores
 * @property {string} busca      Nome (sem diferença de acento e maiúsculas) ou dígitos do CPF.
 * @property {string} unidade    '' = todas.
 * @property {'ativos'|'inativos'|'todos'} cadastro
 */

/**
 * @typedef {Object} FormularioColaborador
 * @property {string} nome
 * @property {string} cpf
 * @property {string} nascimento  `dd/mm/aaaa` como digitado.
 * @property {string} telefone
 * @property {string} unidade
 */

/** Campos do formulário, na ordem da tela. */
export const CAMPOS_FORMULARIO = Object.freeze(['nome', 'cpf', 'nascimento', 'telefone', 'unidade']);

/**
 * Texto na forma de busca: minúsculas, sem acento, espaços simples (pura).
 * @param {string} texto
 * @returns {string}
 */
export const formaDeBusca = (texto) => String(texto ?? '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/\s+/g, ' ')
  .trim();

/**
 * Filtra a lista (pura). Busca com só dígitos (3 ou mais) procura também no CPF.
 * @param {Colaborador[]} colaboradores
 * @param {FiltroColaboradores} filtro
 * @returns {Colaborador[]}
 */
export const filtrarColaboradores = (colaboradores, filtro) => {
  const busca = formaDeBusca(filtro.busca);
  const digitos = /^[\d.\-\s]+$/.test(busca) ? somenteDigitos(busca) : '';
  return colaboradores.filter((c) => {
    if (filtro.cadastro === 'ativos' && !c.ativo) return false;
    if (filtro.cadastro === 'inativos' && c.ativo) return false;
    if (filtro.unidade !== '' && c.unidade !== filtro.unidade) return false;
    if (busca === '') return true;
    if (digitos.length >= 3 && c.cpf.includes(digitos)) return true;
    return formaDeBusca(c.nome).includes(busca);
  });
};

/**
 * Confere o formulário antes de enviar (pura). Devolve os dados para a API ou os erros por campo.
 * @param {FormularioColaborador} form
 * @returns {{ok: true, dados: Record<string, string>} | {ok: false, erros: Record<string, string>}}
 */
export const lerFormularioColaborador = (form) => {
  const nome = String(form.nome ?? '').replace(/\s+/g, ' ').trim();
  const cpf = somenteDigitos(form.cpf);
  const nascimento = dataBrParaIso(formatarData(form.nascimento));
  const telefone = somenteDigitos(form.telefone);
  const erros = {};
  if (nome === '') erros.nome = 'Digite o nome completo.';
  if (cpf.length !== 11) erros.cpf = 'Digite os 11 números do CPF.';
  else if (!cpfValido(cpf)) erros.cpf = 'CPF inválido. Confira os números.';
  if (nascimento === '') erros.nascimento = 'Digite a data no formato dd/mm/aaaa.';
  if (telefone.length === 10) erros.telefone = 'Parece telefone fixo: use o celular com WhatsApp (DDD + 9 + número).';
  else if (telefone.length !== 11) erros.telefone = 'Digite DDD + celular, 11 números.';
  if (String(form.unidade ?? '') === '') erros.unidade = 'Escolha a unidade.';
  if (Object.keys(erros).length > 0) return { ok: false, erros };
  return {
    ok: true,
    dados: {
      nome, cpf, nascimento, telefone, unidade: String(form.unidade),
    },
  };
};

/**
 * Quantas linhas a gravação vai mudar (pura).
 * @param {{novos: number, alterados: number, reativados: number}} resumo
 * @returns {number}
 */
export const linhasAGravar = (resumo) => resumo.novos + resumo.alterados + resumo.reativados;

/**
 * Rótulo do botão de gravar (pura).
 * @param {number} n
 * @returns {string}
 */
export const rotuloGravar = (n) => (n === 1 ? 'Gravar 1 linha válida' : `Gravar ${n} linhas válidas`);

/**
 * Texto do resultado de uma linha conferida (pura).
 * @param {{situacao: string, motivo: string, campos: string[]}} linha
 * @returns {{texto: string, variante: ''|'e-ok'|'e-erro'|'e-aviso'|'e-neutra', icone: string}}
 */
export const resultadoDaLinha = (linha) => {
  if (linha.situacao === 'erro') return { texto: linha.motivo, variante: 'e-erro', icone: 'alerta' };
  if (linha.situacao === 'novo') return { texto: 'Novo', variante: 'e-ok', icone: 'ok' };
  if (linha.situacao === 'reativado') {
    return { texto: linha.campos.length > 0 ? `Reativado · muda ${linha.campos.join(', ')}` : 'Reativado', variante: 'e-aviso', icone: 'relogio' };
  }
  return { texto: `Alterado · ${linha.campos.join(', ')}`, variante: '', icone: 'ok' };
};

/**
 * Ordem da conferência: erros primeiro, depois na ordem da planilha (pura).
 * @template {{situacao: string, linha: number}} T
 * @param {T[]} linhas
 * @returns {T[]}
 */
export const ordenarConferencia = (linhas) => [...linhas].sort((a, b) => {
  const peso = (l) => (l.situacao === 'erro' ? 0 : 1);
  return peso(a) - peso(b) || a.linha - b.linha;
});

/**
 * Resumo do que foi gravado, para a nota da tela (pura).
 * @param {{novos: number, alterados: number, reativados: number, erros: number}} r
 * @returns {string}
 */
export const descreverGravacao = (r) => {
  const partes = [`${r.novos} novo(s)`, `${r.alterados} alterado(s)`, `${r.reativados} reativado(s)`];
  const erros = r.erros > 0 ? ` ${r.erros} linha(s) com erro ficaram de fora: corrija e envie de novo.` : '';
  return `Gravado: ${partes.join(', ')}.${erros}`;
};
