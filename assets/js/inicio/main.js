/**
 * @file Entrada de `/` e de `/{código}` (D28): uma única página.
 *
 * `/`: página neutra MediQuo, sem login. `/{código}`: a frente (colaborador ou RH) vem da
 * configuração do código, não da URL; código desconhecido abre o login do colaborador no tema
 * MediQuo, sem dizer que o endereço está errado, e nenhum login funciona nele.
 *
 * Incremento 1: login, tema da empresa, "Sair" e, no RH, a aparência. Incremento 2: no RH, as abas
 * Colaboradores e Cadastro (planilha e manual). Incremento 3: no colaborador, envio do atestado,
 * agenda, meus agendamentos, hora da consulta e histórico. Incremento 7: no RH, avisos, Painel
 * (dashboard), Casos (atestado e parecer na tela) e o resumo dos casos na lista de colaboradores.
 * O código do RH é carregado só depois do login do RH (`import()`): o colaborador não o baixa.
 */

import codigoDoCaminho from '../api/endereco.js';
import { criarTemaStore, aplicarTema } from '../tema/tema.js';
import iniciarFrente from '../comum/frente.js';
import ligarAbas from '../ui/abas.js';
import ligarTelaColaborador from '../colaborador/tela-colaborador.js';
import { porId } from '../ui/dom.js';

/** Textos do login por frente. */
const LOGIN = Object.freeze({
  colaborador: Object.freeze({ titulo: 'Entrar', apoio: 'Use seu CPF e sua data de nascimento.', comCodigo: false }),
  rh: Object.freeze({ titulo: 'Entrar', apoio: 'Acesso do RH da empresa.', comCodigo: true }),
});

/**
 * Tela do colaborador, ligada uma vez (o contexto da página é o mesmo a cada login).
 * @type {{tela: import('../colaborador/tela-colaborador.js').TelaColaborador|null, codigo: string}}
 */
const colaborador = { tela: null, codigo: '' };

/**
 * Tela do colaborador: saudação e o estado que o login ou a abertura já trouxe.
 * @param {Record<string, any>} estado
 * @param {import('../comum/frente.js').ContextoFrente} contexto
 * @returns {void}
 */
const abrirColaborador = (estado, contexto) => {
  porId('colabSaudacao').textContent = estado.nome ? `Olá, ${estado.nome}` : 'Olá';
  if (colaborador.tela === null) colaborador.tela = ligarTelaColaborador({ contexto, codigoEndereco: colaborador.codigo });
  if (estado.colab) colaborador.tela.abrir(estado.colab);
};

/**
 * Abas, painel e cadastro do RH, ligados uma vez (o contexto da página é o mesmo a cada login).
 * @type {{abas: import('../ui/abas.js').Abas|null, cadastro: import('../cadastro/gestao-cadastro.js').GestaoCadastro|null,
 *   painel: ReturnType<typeof import('../painel/gestao-painel.js').default>|null}}
 */
const rh = { abas: null, cadastro: null, painel: null };

/**
 * Liga o painel e o cadastro do RH (módulos baixados só agora).
 * @param {import('../comum/frente.js').ContextoFrente} contexto
 * @returns {Promise<void>}
 */
const ligarRh = async (contexto) => {
  const [{ default: ligarGestaoCadastro }, { default: criarGestaoPainel }, { default: criarVisualizador }] = await Promise.all([
    import('../cadastro/gestao-cadastro.js'), import('../painel/gestao-painel.js'), import('../saude/visualizador.js'),
  ]);
  if (rh.painel !== null || rh.abas === null) return;
  const { abas } = rh;
  /* eslint-disable no-use-before-define -- o painel avisa o cadastro quando carrega. */
  rh.painel = criarGestaoPainel({
    contexto,
    admin: false,
    destinos: {
      avisos: porId('rhAvisos'), status: porId('rhPainelStatus'), dashboard: porId('rh-painel'), casos: porId('rh-casos'),
    },
    visualizador: criarVisualizador(),
    aoCarregar: () => { if (rh.cadastro) rh.cadastro.resumoMudou(); },
  });
  /* eslint-enable no-use-before-define */
  const { painel } = rh;
  rh.cadastro = ligarGestaoCadastro({
    contexto,
    ehAdmin: false,
    abas,
    abaColaboradores: 'rh-colaboradores',
    abaCadastro: 'rh-cadastro',
    painel: { resumo: painel.resumo, agora: painel.agora, abrirParecer: (caso) => { painel.abrirArquivo(caso, 'parecer'); } },
  });
  abas.aoTrocar(rh.cadastro.aoMostrarAba);
  porId('rhSair').addEventListener('click', painel.limpar);
};

/**
 * Tela do RH: nome, avisos, painel, casos, colaboradores, cadastro e aparência.
 * @param {Record<string, any>} estado
 * @param {import('../comum/frente.js').ContextoFrente} contexto
 * @returns {Promise<void>}
 */
const abrirRh = async (estado, contexto) => {
  porId('rhTitulo').textContent = `Gestão de atestados · RH · ${estado.nome}`;
  await ligarRh(contexto);
  if (rh.cadastro) rh.cadastro.abrir(estado);
  if (rh.abas) rh.abas.mostrar('rh-painel');
  if (rh.painel) {
    rh.painel.limpar();
    rh.painel.carregar();
  }
  const { default: montarEscolhaAparencia } = await import('../gestao/aparencia-view.js');
  montarEscolhaAparencia({
    destino: porId('rhAparencia'),
    grupo: 'aparencia-rh',
    rotuloEmpresa: 'Cores e logo da empresa',
    legenda: 'Aparência',
    legendaVisivel: false,
    atual: estado.aparencia === 'empresa' ? 'empresa' : 'mediquo',
    temaEmpresa: estado.temaEmpresa === true,
    aoEscolher: async (aparencia) => {
      try {
        const resposta = await contexto.chamar('gestao.aparencia', { aparencia, temaVersao: contexto.temaVersao() });
        if (resposta === null) return { ok: false, mensagem: '' };
        if (!resposta.ok) return { ok: false, mensagem: contexto.mensagemDaResposta(resposta) };
        contexto.aplicarTemaDaResposta(/** @type {Record<string, unknown>} */ (resposta.dados));
        return { ok: true, mensagem: '' };
      } catch (erro) {
        return { ok: false, mensagem: contexto.mensagemDaFalha(erro, 'aparencia') };
      }
    },
  });
};

/**
 * @returns {void}
 */
const iniciar = () => {
  const codigo = codigoDoCaminho(globalThis.location.pathname);
  if (codigo === '') {
    porId('telaInicio').hidden = false;
    return;
  }
  colaborador.codigo = codigo;
  const temas = criarTemaStore(codigo);
  const lembrado = temas.ler();
  aplicarTema(lembrado ? lembrado.tema : null);
  rh.abas = ligarAbas(porId('telaRh').querySelector('[role=tablist]'));
  iniciarFrente({
    endereco: codigo,
    frentePedida: '',
    nomeSessao: `end.${codigo}`,
    temas,
    frenteLembrada: lembrado ? lembrado.frente : '',
    temaVersaoLembrada: lembrado ? lembrado.temaVersao : '',
    login: (frente) => LOGIN[frente] ?? LOGIN.colaborador,
    credencial: (frente, c) => (frente === 'rh'
      ? { acao: 'equipe.login', dados: { frente: 'rh', ...c } }
      : { acao: 'colab.login', dados: { cpf: c.cpf, nascimento: c.nascimento } }),
    apps: { colaborador: porId('telaColaborador'), rh: porId('telaRh') },
    abrirApp: (frente, estado, contexto) => {
      if (frente === 'rh') abrirRh(estado, contexto).catch(() => { porId('rhPainelStatus').textContent = 'Não foi possível abrir o painel. Recarregue a página.'; });
      else abrirColaborador(estado, contexto);
    },
    botoesSair: { colaborador: porId('colabSair'), rh: porId('rhSair') },
  });
};

iniciar();
