/**
 * @file Liga as abas "Colaboradores" e "Cadastro" numa página de gestão (RH em `/{código}`, admin em
 * `/admin/`), com o mesmo código para as duas.
 *
 * RH: a empresa é sempre a da sessão (o servidor ignora qualquer outra). Admin: escolhe a empresa nos
 * seletores `#colabEmpresa` e `#cadEmpresa`, que andam juntos; a empresa vai em cada chamada e o
 * servidor confere que ela existe. A lista é carregada ao abrir a aba e depois de cada gravação.
 */

import { porId } from '../ui/dom.js';
import ligarColaboradores, { preencherSelect } from './colaboradores-view.js';
import ligarCadastro from './cadastro-view.js';

/**
 * @typedef {import('../comum/frente.js').ContextoFrente} ContextoFrente
 * @typedef {import('./lista.js').Colaborador} Colaborador
 * @typedef {{nome: string, ativa: boolean}} Unidade
 * @typedef {{id: string, nome: string, ativa: boolean, unidades: Unidade[]}} EmpresaAdmin
 */

/**
 * @typedef {Object} OpcoesGestaoCadastro
 * @property {ContextoFrente} contexto
 * @property {boolean} ehAdmin
 * @property {import('../ui/abas.js').Abas} abas
 * @property {string} abaColaboradores  ID do painel da aba Colaboradores.
 * @property {string} abaCadastro       ID do painel da aba Cadastro.
 * @property {{resumo: (empresa: string, id: string) => (import('../painel/casos-gestao.js').ResumoColaborador|null|undefined),
 *   agora: () => number, abrirParecer: (caso: import('../saude/painel-saude.js').CasoTela) => void}} [painel]
 *   Resumo dos casos vindo do painel (Incremento 7). RH: empresa ''.
 */

/**
 * @typedef {Object} GestaoCadastro
 * @property {(estado: {unidades?: Unidade[], empresas?: EmpresaAdmin[]}) => void} abrir  A cada login.
 * @property {(idAba: string) => void} aoMostrarAba
 * @property {() => void} resumoMudou  O painel carregou de novo: redesenha as colunas dos casos.
 */

/**
 * Liga as duas abas. Chamar uma vez por página.
 * @param {OpcoesGestaoCadastro} opcoes
 * @returns {GestaoCadastro}
 */
const ligarGestaoCadastro = (opcoes) => {
  const { contexto, ehAdmin, abas } = opcoes;
  const seletores = ehAdmin
    ? [/** @type {HTMLSelectElement} */ (porId('colabEmpresa')), /** @type {HTMLSelectElement} */ (porId('cadEmpresa'))]
    : [];
  const estado = {
    empresa: '',
    /** @type {EmpresaAdmin[]} */
    empresas: [],
    /** @type {Unidade[]} */
    unidades: [],
    /** @type {Colaborador[]} */
    lista: [],
    desatualizada: true,
    pedido: 0,
  };

  /**
   * Chamada com a empresa escolhida (admin).
   * @param {string} acao
   * @param {Record<string, unknown>} [dados]
   * @param {{timeoutMs?: number}} [extra]
   * @returns {ReturnType<ContextoFrente['chamar']>}
   */
  const chamar = (acao, dados = {}, extra = {}) => contexto.chamar(acao, ehAdmin ? { ...dados, empresa: estado.empresa } : dados, extra);

  /* eslint-disable no-use-before-define -- as três partes se chamam umas às outras. */
  const lista = ligarColaboradores({
    editar: (c) => {
      abas.mostrar(opcoes.abaCadastro);
      cadastro.editar(c);
    },
    inativar: async (c) => {
      try {
        const resposta = await chamar('gestao.colaboradorInativar', { id: c.id });
        if (resposta === null) return { ok: false, mensagem: '' };
        if (!resposta.ok) return { ok: false, mensagem: contexto.mensagemDaResposta(resposta) };
        const atualizado = /** @type {{colaborador: Colaborador}} */ (resposta.dados).colaborador;
        estado.lista = estado.lista.map((x) => (x.id === atualizado.id ? atualizado : x));
        lista.mostrar(estado.lista, estado.unidades);
        return { ok: true, mensagem: `${atualizado.nome} inativado(a). O acesso e os lembretes dele(a) foram encerrados.` };
      } catch (erro) {
        return { ok: false, mensagem: contexto.mensagemDaFalha(erro, 'cadastro.inativar') };
      }
    },
    resumo: opcoes.painel ? (id) => opcoes.painel.resumo(estado.empresa, id) : undefined,
    agora: opcoes.painel ? opcoes.painel.agora : undefined,
    abrirParecer: opcoes.painel ? opcoes.painel.abrirParecer : undefined,
    nomeArquivo: () => `colaboradores-${new Date().toISOString().slice(0, 10)}.csv`,
  });

  const cadastro = ligarCadastro({
    chamar,
    mensagemDaResposta: contexto.mensagemDaResposta,
    mensagemDaFalha: contexto.mensagemDaFalha,
    aoGravar: () => {
      estado.desatualizada = true;
      carregarLista();
    },
  });
  /* eslint-enable no-use-before-define */

  const carregarLista = async () => {
    estado.pedido += 1;
    const pedido = estado.pedido;
    lista.carregando();
    lista.status('');
    try {
      const resposta = await chamar('gestao.colaboradores');
      if (resposta === null || pedido !== estado.pedido) return;
      if (!resposta.ok) {
        lista.status(contexto.mensagemDaResposta(resposta), 'nota-erro');
        return;
      }
      const dados = /** @type {{colaboradores: Colaborador[], unidades: Unidade[]}} */ (resposta.dados);
      estado.lista = dados.colaboradores;
      estado.unidades = dados.unidades;
      estado.desatualizada = false;
      lista.mostrar(estado.lista, estado.unidades);
      cadastro.unidades(estado.unidades);
    } catch (erro) {
      if (pedido === estado.pedido) lista.status(contexto.mensagemDaFalha(erro, 'cadastro.lista'), 'nota-erro');
    }
  };

  const escolherEmpresa = (id) => {
    estado.empresa = id;
    seletores.forEach((s) => { s.value = id; });
    const empresa = estado.empresas.find((e) => e.id === id);
    estado.unidades = empresa ? empresa.unidades : [];
    estado.lista = [];
    estado.desatualizada = true;
    cadastro.limpar();
    cadastro.unidades(estado.unidades);
  };

  seletores.forEach((s) => s.addEventListener('change', () => {
    escolherEmpresa(s.value);
    carregarLista();
  }));

  porId('btnIncluirColaborador').addEventListener('click', () => {
    abas.mostrar(opcoes.abaCadastro);
    cadastro.incluir();
  });

  return Object.freeze({
    abrir: (sessao) => {
      if (ehAdmin) {
        estado.empresas = Array.isArray(sessao.empresas) ? sessao.empresas : [];
        const opcoesEmpresa = estado.empresas.map((e) => ({ valor: e.id, texto: e.ativa ? e.nome : `${e.nome} (inativa)` }));
        seletores.forEach((s) => preencherSelect(s, opcoesEmpresa));
        const manter = estado.empresas.some((e) => e.id === estado.empresa) ? estado.empresa : '';
        escolherEmpresa(manter || (estado.empresas[0] ? estado.empresas[0].id : ''));
      } else {
        estado.unidades = Array.isArray(sessao.unidades) ? sessao.unidades : [];
        estado.desatualizada = true;
        cadastro.limpar();
        cadastro.unidades(estado.unidades);
      }
    },
    aoMostrarAba: (id) => {
      if (id === opcoes.abaColaboradores && estado.desatualizada) carregarLista();
    },
    resumoMudou: () => lista.redesenhar(),
  });
};

export default ligarGestaoCadastro;
