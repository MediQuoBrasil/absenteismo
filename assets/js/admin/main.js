/**
 * @file Entrada de `/admin/`: sempre MediQuo, todas as empresas.
 *
 * Incremento 1: login com código de acesso, prazo de 12 h, "Sair", CPFs bloqueados e desbloqueio,
 * acessos e códigos, encerrar sessões, aparência por empresa e a aba "Sistema" (versões e teste de
 * falha). Incremento 2: colaboradores e cadastro (planilha e manual), com seletor de empresa.
 * Incremento 7: avisos, Painel (dashboard), Casos (atestado e parecer na tela, encerrar e mudar o
 * tipo) e Linha de base. O painel é carregado uma vez com todas as empresas (`gestao.painel`
 * {empresa: '*'}) e o seletor "Empresa" do topo filtra na memória.
 */

import iniciarFrente from '../comum/frente.js';
import montarEscolhaAparencia from '../gestao/aparencia-view.js';
import ligarGestaoCadastro from '../cadastro/gestao-cadastro.js';
import ligarAbas from '../ui/abas.js';
import { criar, porId } from '../ui/dom.js';
import ligarBloqueados from './bloqueados-view.js';
import ligarAcessos from './acessos-view.js';
import ligarSessoes from './sessoes-view.js';
import ligarSistema from './sistema-view.js';
import criarGestaoPainel from '../painel/gestao-painel.js';
import criarVisualizador from '../saude/visualizador.js';
import criarCasoAdmin from './caso-admin-view.js';
import criarLinhaBase from './linha-base-view.js';
import { preencherSelect } from '../cadastro/colaboradores-view.js';

/**
 * Aparência de cada empresa (o admin escolhe por empresa).
 * @param {import('../comum/frente.js').ContextoFrente} contexto
 * @param {Array<Record<string, any>>} empresas
 * @returns {void}
 */
const montarAparencias = (contexto, empresas) => {
  const destino = porId('aparenciasEmpresas');
  destino.replaceChildren(...empresas.map((empresa) => {
    const bloco = criar('div', { classe: 'campo pilha' });
    montarEscolhaAparencia({
      destino: bloco,
      grupo: `aparencia-${empresa.id}`,
      rotuloEmpresa: `Cores e logo da ${empresa.nome}`,
      legenda: `${empresa.nome}${empresa.ativa ? '' : ' (inativa)'}`,
      legendaVisivel: true,
      atual: empresa.aparencia === 'empresa' ? 'empresa' : 'mediquo',
      temaEmpresa: empresa.temaEmpresa === true,
      aoEscolher: async (aparencia) => {
        try {
          const resposta = await contexto.chamar('gestao.aparencia', { aparencia, empresa: empresa.id });
          if (resposta === null) return { ok: false, mensagem: '' };
          return resposta.ok ? { ok: true, mensagem: '' } : { ok: false, mensagem: contexto.mensagemDaResposta(resposta) };
        } catch (erro) {
          return { ok: false, mensagem: contexto.mensagemDaFalha(erro, 'aparencia') };
        }
      },
    });
    return bloco;
  }));
};

const abas = ligarAbas(porId('telaAdmin').querySelector('[role=tablist]'));

/**
 * Views ligadas uma vez (o contexto da página é o mesmo a cada login).
 * @type {{bloqueados: {carregar: () => Promise<void>}, acessos: {carregar: () => Promise<void>},
 *   sessoes: {empresas: (lista: Array<{id: string, nome: string}>) => void}, sistema: {carregar: () => Promise<void>},
 *   cadastro: import('../cadastro/gestao-cadastro.js').GestaoCadastro, painel: ReturnType<typeof criarGestaoPainel>,
 *   linhaBase: ReturnType<typeof criarLinhaBase>, gerenciar: ReturnType<typeof criarCasoAdmin>}|null}
 */
let views = null;

/**
 * Liga o painel, os casos, o cadastro e a linha de base (uma vez por página).
 * @param {import('../comum/frente.js').ContextoFrente} contexto
 * @returns {NonNullable<typeof views>}
 */
const ligarViews = (contexto) => {
  const seletorEmpresa = /** @type {HTMLSelectElement} */ (porId('aEmpresa'));
  const gerenciar = criarCasoAdmin(porId('adminGerenciar'), contexto);
  /* eslint-disable no-use-before-define -- o painel avisa o cadastro e a linha de base quando carrega. */
  const painel = criarGestaoPainel({
    contexto,
    admin: true,
    destinos: {
      avisos: porId('adminAvisos'), status: porId('adminPainelStatus'), dashboard: porId('admin-painel'), casos: porId('adminCasosLista'),
    },
    visualizador: criarVisualizador(),
    seletorEmpresa,
    gerenciar: (caso, recarregar) => gerenciar.abrir(caso, recarregar),
    aoCarregar: () => {
      const atual = seletorEmpresa.value;
      preencherSelect(seletorEmpresa, [{ valor: '', texto: 'Todas' }, ...painel.empresas().map((e) => ({ valor: e.id, texto: e.nome }))]);
      seletorEmpresa.value = painel.empresas().some((e) => e.id === atual) ? atual : '';
      cadastro.resumoMudou();
      linhaBase.mostrar(painel.empresasDetalhe());
    },
  });
  /* eslint-enable no-use-before-define */
  const cadastro = ligarGestaoCadastro({
    contexto,
    ehAdmin: true,
    abas,
    abaColaboradores: 'admin-colaboradores',
    abaCadastro: 'admin-cadastro',
    painel: { resumo: painel.resumo, agora: painel.agora, abrirParecer: (caso) => { painel.abrirArquivo(caso, 'parecer'); } },
  });
  const linhaBase = criarLinhaBase(porId('admin-linha-base'), contexto, () => { painel.carregar(); });
  porId('adminSair').addEventListener('click', () => {
    painel.limpar();
    gerenciar.fechar();
  });
  return {
    bloqueados: ligarBloqueados(contexto),
    acessos: ligarAcessos(contexto),
    sessoes: ligarSessoes(contexto),
    sistema: ligarSistema(contexto),
    cadastro,
    painel,
    linhaBase,
    gerenciar,
  };
};

iniciarFrente({
  endereco: '',
  frentePedida: 'admin',
  nomeSessao: 'admin',
  temas: null,
  frenteLembrada: '',
  temaVersaoLembrada: '',
  login: () => ({ titulo: 'Entrar', apoio: 'Administração do sistema.', comCodigo: true }),
  credencial: (_frente, c) => ({ acao: 'equipe.login', dados: { frente: 'admin', ...c } }),
  apps: { admin: porId('telaAdmin') },
  abrirApp: (_frente, estado, contexto) => {
    if (views === null) {
      views = ligarViews(contexto);
      const { sistema, cadastro, bloqueados, acessos } = views;
      abas.aoTrocar((id) => {
        if (id === 'admin-sistema') sistema.carregar();
        if (id === 'admin-acessos') {
          bloqueados.carregar();
          acessos.carregar();
        }
        cadastro.aoMostrarAba(id);
      });
    }
    porId('adminNome').textContent = `Administração · ${estado.nome}`;
    const empresas = Array.isArray(estado.empresas) ? estado.empresas : [];
    views.sessoes.empresas(empresas);
    views.cadastro.abrir(estado);
    montarAparencias(contexto, empresas);
    views.gerenciar.fechar();
    abas.mostrar('admin-painel');
    views.painel.limpar();
    views.painel.carregar();
  },
  botoesSair: { admin: porId('adminSair') },
});
