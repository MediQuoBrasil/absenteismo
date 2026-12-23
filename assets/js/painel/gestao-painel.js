/**
 * @file Painel do RH e do admin (prompt 6.3 a 6.7; especificação 5): carrega o `gestao.painel` uma
 * vez (RH: a própria empresa; admin: todas, filtradas na memória pelo seletor de empresa) e alimenta
 * o dashboard, os casos, os avisos e as colunas dos casos na lista de colaboradores. Abre o atestado e
 * o parecer na tela (`gestao.arquivo`, abertura vai ao log). Dado de saúde só em memória: "Sair"
 * limpa tudo.
 */

import { criar, nota } from '../ui/dom.js';
import { combinarListas, dataDoInstante } from '../saude/painel-saude.js';
import { bytesDeBase64 } from '../saude/visualizador.js';
import criarDashboard from './dashboard-view.js';
import criarCasosGestao from './casos-view.js';
import criarAvisos from './avisos-view.js';
import { resumoPorColaborador } from './casos-gestao.js';

/** Primeira carga (cache frio, todas as abas). */
const PAINEL_TIMEOUT_MS = 60 * 1000;
/** Abertura de arquivo (PDF de até 5 MB). */
const ARQUIVO_TIMEOUT_MS = 60 * 1000;

/**
 * @typedef {import('../comum/frente.js').ContextoFrente} ContextoFrente
 * @typedef {import('../saude/painel-saude.js').CasoTela} CasoTela
 * @typedef {import('./indicadores.js').DadosPainel} DadosPainel
 */

/**
 * @typedef {Object} OpcoesGestaoPainel
 * @property {ContextoFrente} contexto
 * @property {boolean} admin
 * @property {{avisos: HTMLElement, status: HTMLElement, dashboard: HTMLElement, casos: HTMLElement}} destinos
 * @property {ReturnType<typeof import('../saude/visualizador.js').default>} visualizador
 * @property {HTMLSelectElement|null} [seletorEmpresa]  Admin: "Todas" ('') ou uma empresa.
 * @property {(caso: CasoTela, recarregar: () => void) => void} [gerenciar]  Admin: encerrar ou mudar o tipo.
 * @property {() => void} [aoCarregar]   Depois de cada carga (ex.: redesenhar a lista de colaboradores).
 */

/**
 * Liga o painel (uma vez por página).
 * @param {OpcoesGestaoPainel} opcoes
 * @returns {{carregar: () => Promise<void>, limpar: () => void, resumo: (empresa: string, id: string) => any,
 *   agora: () => number, abrirArquivo: (caso: CasoTela, tipo: 'atestado'|'parecer') => Promise<void>, empresas: () => Array<{id: string, nome: string}>,
 *   empresasDetalhe: () => import('./indicadores.js').EmpresaPainel[]}}
 */
const criarGestaoPainel = (opcoes) => {
  const { contexto, admin, destinos } = opcoes;
  /** @type {{agora: number, desde: number|null, empresas: any[], casos: CasoTela[], colaboradores: any[], avisos: any[]}|null} */
  let dados = null;
  let recebidoEm = 0;
  let todos = false;
  let carregando = false;
  /** @type {Map<string, any>} */
  let resumo = new Map();

  const agora = () => (dados ? dados.agora + (Date.now() - recebidoEm) : Date.now());

  /* eslint-disable no-use-before-define -- as peças se chamam umas às outras. */
  const dashboard = criarDashboard(destinos.dashboard);
  const casos = criarCasosGestao(destinos.casos, {
    admin,
    abrirArquivo: (c, tipo) => { abrirArquivo(c, tipo); },
    gerenciar: opcoes.gerenciar ? (c) => opcoes.gerenciar(c, () => { carregar(); }) : undefined,
  });
  const avisos = criarAvisos(destinos.avisos, {
    admin,
    resolver: async (a) => {
      try {
        const r = await contexto.chamar('gestao.avisoResolver', { aviso: a.id });
        if (r === null) return { ok: false, mensagem: '' };
        if (!r.ok) return { ok: false, mensagem: contexto.mensagemDaResposta(r) };
        return { ok: true, mensagem: '', aviso: r.dados.aviso };
      } catch (erro) {
        return { ok: false, mensagem: contexto.mensagemDaFalha(erro, 'avisos.resolver') };
      }
    },
  });
  /* eslint-enable no-use-before-define */

  const botaoAtualizar = criar('button', { classe: 'botao botao-2', texto: 'Atualizar', atributos: { type: 'button' } });
  const botaoAnteriores = criar('button', { classe: 'botao botao-texto', texto: 'Ver anteriores', atributos: { type: 'button' } });
  const textoStatus = criar('p', { classe: 'subtitulo', atributos: { role: 'status' } });
  const caixaErro = criar('div');
  destinos.status.replaceChildren(criar('div', { classe: 'linha', filhos: [textoStatus, criar('span', { classe: 'acoes', filhos: [botaoAnteriores, botaoAtualizar] })] }), caixaErro);

  /**
   * Dados de uma empresa (ou de todas, '').
   * @param {string} empresa
   * @returns {DadosPainel & {avisos: any[]}}
   */
  const recorte = (empresa) => {
    const d = /** @type {NonNullable<typeof dados>} */ (dados);
    const naEmpresa = (id) => !empresa || id === empresa;
    return {
      agora: agora(),
      empresas: d.empresas.filter((e) => naEmpresa(e.id)),
      casos: d.casos.filter((c) => naEmpresa(c.empresa)),
      colaboradores: d.colaboradores.filter((c) => naEmpresa(c.empresa)),
      avisos: d.avisos.filter((a) => !empresa || a.empresa === empresa || a.empresa === ''),
    };
  };

  const desenhar = () => {
    if (!dados) return;
    const empresa = opcoes.seletorEmpresa ? opcoes.seletorEmpresa.value : '';
    const r = recorte(empresa);
    dashboard.desenhar(r);
    casos.desenhar(r);
    const nomes = new Map(dados.colaboradores.map((c) => [`${c.empresa}|${c.id}`, c.nome]));
    avisos.mostrar(r.avisos, nomes, new Map(dados.empresas.map((e) => [e.id, e.nome])));
    textoStatus.textContent = `Atualizado às ${new Date(recebidoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
      + ` · documentos enviados desde ${todos || !dados.desde ? 'o início' : dataDoInstante(dados.desde)}, mais todos em andamento`;
    botaoAnteriores.hidden = todos;
  };

  const carregar = async () => {
    if (carregando) return;
    carregando = true;
    botaoAtualizar.toggleAttribute('disabled', true);
    caixaErro.replaceChildren();
    if (!dados) {
      textoStatus.textContent = 'Carregando o painel…';
      dashboard.limpar();
    }
    try {
      const pedido = { ...(admin ? { empresa: '*' } : {}), ...(todos ? { todos: true } : {}) };
      const r = await contexto.chamar('gestao.painel', pedido, { timeoutMs: PAINEL_TIMEOUT_MS });
      if (r === null) return;
      if (!r.ok) {
        caixaErro.replaceChildren(nota(contexto.mensagemDaResposta(r), 'nota-erro'));
        if (!dados) textoStatus.textContent = '';
        return;
      }
      const c = combinarListas(r.dados.listas);
      dados = {
        agora: r.dados.agora, desde: r.dados.desde, empresas: r.dados.empresas, casos: c.casos, colaboradores: c.colaboradores, avisos: r.dados.avisos,
      };
      recebidoEm = Date.now();
      resumo = resumoPorColaborador(dados.casos);
      desenhar();
      if (opcoes.aoCarregar) opcoes.aoCarregar();
    } catch (erro) {
      caixaErro.replaceChildren(nota(contexto.mensagemDaFalha(erro, 'gestao.painel'), 'nota-erro'));
    } finally {
      carregando = false;
      botaoAtualizar.toggleAttribute('disabled', false);
    }
  };

  /**
   * Abre o atestado ou o parecer vigente na tela.
   * @param {CasoTela} caso
   * @param {'atestado'|'parecer'} tipo
   * @returns {Promise<void>}
   */
  const abrirArquivo = async (caso, tipo) => {
    const nome = caso.pessoa ? caso.pessoa.nome : 'colaborador';
    let documento = tipo === 'parecer' ? 'Parecer' : 'Atestado';
    if (tipo === 'atestado' && caso.situacao === 'DECLARACAO') documento = 'Declaração';
    const rotulo = `${documento} de ${nome} · enviado em ${dataDoInstante(caso.enviadoEm)}`;
    opcoes.visualizador.carregando(rotulo);
    try {
      const r = await contexto.chamar('gestao.arquivo', { caso: caso.id, tipo }, { timeoutMs: ARQUIVO_TIMEOUT_MS });
      if (r === null) return;
      if (!r.ok) {
        opcoes.visualizador.erro(contexto.mensagemDaResposta(r));
        return;
      }
      const d = r.dados;
      await opcoes.visualizador.mostrar(d.formato === 'pdf'
        ? { formato: 'pdf', nome: d.nome, bytes: bytesDeBase64(d.base64) }
        : { formato: 'texto', nome: d.nome, texto: d.texto }, rotulo);
    } catch (erro) {
      opcoes.visualizador.erro(contexto.mensagemDaFalha(erro, 'gestao.arquivo'));
    }
  };

  botaoAtualizar.addEventListener('click', () => { carregar(); });
  botaoAnteriores.addEventListener('click', () => {
    todos = true;
    carregar();
  });
  if (opcoes.seletorEmpresa) opcoes.seletorEmpresa.addEventListener('change', desenhar);
  // Etiquetas de hora ("Aguardando parecer", afastados hoje) sem chamar a API.
  setInterval(() => { if (dados && !document.hidden) desenhar(); }, 5 * 60 * 1000);

  return {
    carregar,
    limpar: () => {
      dados = null;
      todos = false;
      resumo = new Map();
      dashboard.limpar();
      casos.limpar();
      avisos.limpar();
      opcoes.visualizador.fechar();
      textoStatus.textContent = '';
      caixaErro.replaceChildren();
    },
    resumo: (empresa, id) => {
      if (!dados) return undefined;
      const alvo = empresa || (dados.empresas[0] ? dados.empresas[0].id : '');
      if (!dados.empresas.some((e) => e.id === alvo)) return undefined;
      return resumo.get(`${alvo}|${id}`) || null;
    },
    agora,
    abrirArquivo,
    empresas: () => (dados ? dados.empresas.map((e) => ({ id: e.id, nome: e.nome })) : []),
    empresasDetalhe: () => (dados ? dados.empresas : []),
  };
};

export default criarGestaoPainel;
