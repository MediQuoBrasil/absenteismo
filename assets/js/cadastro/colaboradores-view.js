/**
 * @file Lista de colaboradores do RH e do admin (prompt 6.2 e 6.4): busca, filtros, editar e inativar.
 *
 * Incremento 2: nome, CPF, unidade, telefone e situação do cadastro. Incremento 7: atestados, dias
 * somados, situação do último caso e atalho para o parecer (do resumo da lista do painel, sem nova
 * chamada) e exportação CSV protegida contra injeção de fórmula. Inativar pede dois cliques; o
 * servidor recusa quem tem atestado em andamento e diz o que fazer.
 *
 * Marcação esperada: `#colabBusca`, `#colabUnidade`, `#colabCadastro`, `#colabContagem`,
 * `#colabStatus`, `#tabelaColaboradores`, `#btnExportarColaboradores` e, só no admin, `#colabEmpresa`.
 */

import {
  criar, etiqueta, icone, ligarConfirmacao, nota, porId,
} from '../ui/dom.js';
import { dataIsoParaBr, formatarCpf, formatarTelefone } from '../core/texto.js';
import { filtrarColaboradores } from './lista.js';
import { baixarCsv, montarCsv } from '../export/csv.js';
import { etiquetaDoCaso } from '../saude/painel-saude.js';

/** Linhas mostradas de uma vez (a busca refina o resto). */
const LINHAS_NA_TELA = 500;

/**
 * @typedef {import('./lista.js').Colaborador} Colaborador
 */

/**
 * @typedef {Object} AcoesLista
 * @property {(colaborador: Colaborador) => void} editar
 * @property {(colaborador: Colaborador) => Promise<{ok: boolean, mensagem: string}>} inativar
 * @property {(id: string) => (import('../painel/casos-gestao.js').ResumoColaborador|null|undefined)} [resumo]
 *   Resumo dos casos (`undefined` = painel ainda não carregado; `null` = nunca enviou).
 * @property {() => number} [agora]                 Relógio do servidor (para as etiquetas).
 * @property {(caso: import('../saude/painel-saude.js').CasoTela) => void} [abrirParecer]
 * @property {() => string} [nomeArquivo]           Nome do CSV (sem dado pessoal).
 */

/**
 * @typedef {Object} ColaboradoresView
 * @property {(lista: Colaborador[], unidades: Array<{nome: string, ativa: boolean}>) => void} mostrar
 * @property {() => void} carregando
 * @property {(mensagem: string, variante?: ''|'nota-erro'|'nota-ok'|'nota-aviso') => void} status
 * @property {() => void} redesenhar  Depois que o resumo dos casos chega ou muda.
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

  const resumoDe = (c) => (acoes.resumo ? acoes.resumo(c.id) : undefined);

  /**
   * Colunas do resumo dos casos (atestados, dias, último caso, parecer).
   * @param {Colaborador} c
   * @returns {HTMLElement[]}
   */
  const colunasResumo = (c) => {
    const r = resumoDe(c);
    if (r === undefined) return [criar('td', { classe: 'num', texto: '…' }), criar('td', { classe: 'num', texto: '…' }), criar('td', { texto: '…' }), criar('td', { texto: '…' })];
    if (r === null) return [criar('td', { classe: 'num', texto: '0' }), criar('td', { classe: 'num', texto: '–' }), criar('td', { texto: 'Nunca enviou' }), criar('td', { texto: '–' })];
    const e = etiquetaDoCaso(r.ultimo, acoes.agora ? acoes.agora() : Date.now());
    const parecer = criar('td', { texto: '–' });
    if (r.comParecer && acoes.abrirParecer) {
      const b = criar('button', { classe: 'botao botao-icone', atributos: { type: 'button', 'aria-label': `Abrir parecer de ${c.nome}`, title: `Abrir parecer de ${c.nome}` }, filhos: [icone('pdf')] });
      b.addEventListener('click', () => acoes.abrirParecer(r.comParecer));
      parecer.replaceChildren(b);
    }
    return [criar('td', { classe: 'num', texto: String(r.atestados) }), criar('td', { classe: 'num', texto: r.dias === null ? '–' : String(r.dias) }),
      criar('td', { filhos: [etiqueta(e.texto, e.variante, e.icone)] }), parecer];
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
        criar('td', { texto: formatarTelefone(c.telefone) }), criar('td', { filhos: [situacao] }), ...colunasResumo(c), celulaAcoes,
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
      : [criar('tr', { filhos: [criar('td', { texto: lista.length === 0 ? 'Nenhum colaborador cadastrado ainda. Use a aba Cadastro.' : 'Ninguém com esses filtros.', atributos: { colspan: '10' } })] })]));
  };

  /**
   * CSV da lista filtrada (CPF e telefone são do próprio RH; protegido contra fórmula).
   * @returns {void}
   */
  const exportar = () => {
    const filtrados = filtrarColaboradores(lista, {
      busca: campos.busca.value,
      unidade: campos.unidade.value,
      cadastro: /** @type {'ativos'|'inativos'|'todos'} */ (campos.cadastro.value),
    });
    const linhas = filtrados.map((c) => {
      const r = resumoDe(c);
      const ultimo = r && r.ultimo ? etiquetaDoCaso(r.ultimo, acoes.agora ? acoes.agora() : Date.now()).texto : 'Nunca enviou';
      return [c.nome, formatarCpf(c.cpf), c.unidade, formatarTelefone(c.telefone), c.ativo ? 'Ativo' : `Inativo${c.inativoDesde ? ` desde ${dataIsoParaBr(c.inativoDesde)}` : ''}`,
        r ? r.atestados : 0, r && r.dias !== null ? r.dias : '', r === undefined ? '' : ultimo, r && r.comParecer ? 'Sim' : 'Não'];
    });
    baixarCsv(acoes.nomeArquivo ? acoes.nomeArquivo() : 'colaboradores.csv',
      montarCsv(['Nome', 'CPF', 'Unidade', 'Telefone', 'Cadastro', 'Atestados', 'Dias', 'Último caso', 'Parecer'], linhas));
  };
  const botaoExportar = document.getElementById('btnExportarColaboradores');
  if (botaoExportar) botaoExportar.addEventListener('click', exportar);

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
    redesenhar: () => { if (lista.length > 0) desenhar(); },
  });
};

export default ligarColaboradores;
