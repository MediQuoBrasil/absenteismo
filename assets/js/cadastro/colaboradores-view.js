/**
 * @file Lista de colaboradores do RH e do admin (prompt 6.2 e 6.4): busca, filtros, editar e inativar.
 *
 * Incremento 2: nome, CPF, unidade, telefone e situação do cadastro. Atestados, dias, último caso,
 * parecer e exportação CSV chegam com o painel (Incremento 7). Inativar pede dois cliques; o servidor
 * recusa quem tem atestado em andamento e diz o que fazer.
 *
 * Marcação esperada: `#colabBusca`, `#colabUnidade`, `#colabCadastro`, `#colabContagem`,
 * `#colabStatus`, `#tabelaColaboradores` e, só no admin, `#colabEmpresa`.
 */

import {
  criar, etiqueta, ligarConfirmacao, nota, porId,
} from '../ui/dom.js';
import { dataIsoParaBr, formatarCpf, formatarTelefone } from '../core/texto.js';
import { filtrarColaboradores } from './lista.js';

/** Linhas mostradas de uma vez (a busca refina o resto). */
const LINHAS_NA_TELA = 500;

/**
 * @typedef {import('./lista.js').Colaborador} Colaborador
 */

/**
 * @typedef {Object} AcoesLista
 * @property {(colaborador: Colaborador) => void} editar
 * @property {(colaborador: Colaborador) => Promise<{ok: boolean, mensagem: string}>} inativar
 */

/**
 * @typedef {Object} ColaboradoresView
 * @property {(lista: Colaborador[], unidades: Array<{nome: string, ativa: boolean}>) => void} mostrar
 * @property {() => void} carregando
 * @property {(mensagem: string, variante?: ''|'nota-erro'|'nota-ok'|'nota-aviso') => void} status
 */

/**
 * Opções de um `<select>` (a primeira, "Todas", com valor '').
 * @param {HTMLSelectElement} select
 * @param {Array<{valor: string, texto: string}>} opcoes
 * @returns {void}
 */
export const preencherSelect = (select, opcoes) => {
  const atual = select.value;
  select.replaceChildren(...opcoes.map((o) => {
    const opcao = /** @type {HTMLOptionElement} */ (criar('option', { texto: o.texto, atributos: { value: o.valor } }));
    return opcao;
  }));
  if (opcoes.some((o) => o.valor === atual)) select.value = atual;
};

/**
 * Liga a lista.
 * @param {AcoesLista} acoes
 * @returns {ColaboradoresView}
 */
const ligarColaboradores = (acoes) => {
  const campos = {
    busca: /** @type {HTMLInputElement} */ (porId('colabBusca')),
    unidade: /** @type {HTMLSelectElement} */ (porId('colabUnidade')),
    cadastro: /** @type {HTMLSelectElement} */ (porId('colabCadastro')),
  };
  const tabela = porId('tabelaColaboradores');
  const contagem = porId('colabContagem');
  const caixaStatus = porId('colabStatus');
  /** @type {Colaborador[]} */
  let lista = [];

  const status = (mensagem, variante = '') => {
    caixaStatus.replaceChildren(...(mensagem ? [nota(mensagem, variante, variante === 'nota-ok' ? 'ok' : 'alerta')] : []));
  };

  const linhaDe = (c) => {
    const editar = criar('button', { classe: 'botao botao-texto', texto: 'Editar', atributos: { type: 'button', 'aria-label': `Editar ${c.nome}` } });
    editar.addEventListener('click', () => acoes.editar(c));
    const celulaAcoes = criar('td', { filhos: [editar] });
    if (c.ativo) {
      const inativar = /** @type {HTMLButtonElement} */ (criar('button', {
        classe: 'botao botao-texto', texto: 'Inativar', atributos: { type: 'button', 'aria-label': `Inativar ${c.nome}` },
      }));
      ligarConfirmacao(inativar, 'Confirmar inativação', async () => {
        const r = await acoes.inativar(c);
        status(r.mensagem, r.ok ? 'nota-ok' : 'nota-erro');
      });
      celulaAcoes.append(inativar);
    }
    const situacao = c.ativo
      ? criar('span', { texto: 'Ativo' })
      : etiqueta(c.inativoDesde ? `Inativo desde ${dataIsoParaBr(c.inativoDesde)}` : 'Inativo', 'e-neutra');
    return criar('tr', {
      filhos: [
        criar('td', { texto: c.nome }), criar('td', { texto: formatarCpf(c.cpf) }), criar('td', { texto: c.unidade || '–' }),
        criar('td', { texto: formatarTelefone(c.telefone) }), criar('td', { filhos: [situacao] }), celulaAcoes,
      ],
    });
  };

  const desenhar = () => {
    const filtrados = filtrarColaboradores(lista, {
      busca: campos.busca.value,
      unidade: campos.unidade.value,
      cadastro: /** @type {'ativos'|'inativos'|'todos'} */ (campos.cadastro.value),
    });
    const visiveis = filtrados.slice(0, LINHAS_NA_TELA);
    contagem.textContent = filtrados.length > visiveis.length
      ? `Mostrando ${visiveis.length} de ${filtrados.length} colaboradores. Use a busca para achar os outros.`
      : `${filtrados.length} colaborador(es) de ${lista.length} cadastrado(s).`;
    tabela.replaceChildren(...(visiveis.length > 0
      ? visiveis.map(linhaDe)
      : [criar('tr', { filhos: [criar('td', { texto: lista.length === 0 ? 'Nenhum colaborador cadastrado ainda. Use a aba Cadastro.' : 'Ninguém com esses filtros.', atributos: { colspan: '6' } })] })]));
  };

  Object.values(campos).forEach((campo) => campo.addEventListener('input', desenhar));

  return Object.freeze({
    mostrar: (novaLista, unidades) => {
      lista = novaLista;
      preencherSelect(campos.unidade, [{ valor: '', texto: 'Todas' }, ...unidades.map((u) => ({ valor: u.nome, texto: u.ativa ? u.nome : `${u.nome} (inativa)` }))]);
      desenhar();
    },
    carregando: () => {
      contagem.textContent = 'Carregando…';
      tabela.replaceChildren();
    },
    status,
  });
};

export default ligarColaboradores;
