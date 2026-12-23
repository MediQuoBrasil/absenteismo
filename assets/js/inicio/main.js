/**
 * @file Entrada de `/` e de `/{código}` (D28): uma única página.
 *
 * `/`: página neutra MediQuo, sem login. `/{código}`: a frente (colaborador ou RH) vem da
 * configuração do código, não da URL; código desconhecido abre o login do colaborador no tema
 * MediQuo, sem dizer que o endereço está errado, e nenhum login funciona nele.
 *
 * Incremento 1: login, tema da empresa, "Sair" e, no RH, a aparência. Incremento 2: no RH, as abas
 * Colaboradores e Cadastro (planilha e manual). Incremento 3: no colaborador, envio do atestado,
 * agenda, meus agendamentos, hora da consulta e histórico. Painéis chegam nos incrementos seguintes.
 */

import codigoDoCaminho from '../api/endereco.js';
import { criarTemaStore, aplicarTema } from '../tema/tema.js';
import iniciarFrente from '../comum/frente.js';
import montarEscolhaAparencia from '../gestao/aparencia-view.js';
import ligarGestaoCadastro from '../cadastro/gestao-cadastro.js';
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
 * Abas do RH e o cadastro, ligados uma vez (o contexto da página é o mesmo a cada login).
 * @type {{abas: import('../ui/abas.js').Abas|null, cadastro: import('../cadastro/gestao-cadastro.js').GestaoCadastro|null}}
 */
const rh = { abas: null, cadastro: null };

/**
 * Tela do RH: nome, colaboradores e cadastro, e aparência.
 * @param {Record<string, any>} estado
 * @param {import('../comum/frente.js').ContextoFrente} contexto
 * @returns {void}
 */
const abrirRh = (estado, contexto) => {
  porId('rhTitulo').textContent = `Gestão de atestados · RH · ${estado.nome}`;
  if (rh.cadastro === null && rh.abas !== null) {
    rh.cadastro = ligarGestaoCadastro({
      contexto, ehAdmin: false, abas: rh.abas, abaColaboradores: 'rh-colaboradores', abaCadastro: 'rh-cadastro',
    });
    rh.abas.aoTrocar(rh.cadastro.aoMostrarAba);
  }
  if (rh.cadastro) rh.cadastro.abrir(estado);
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
    abrirApp: (frente, estado, contexto) => (frente === 'rh' ? abrirRh(estado, contexto) : abrirColaborador(estado, contexto)),
    botoesSair: { colaborador: porId('colabSair'), rh: porId('rhSair') },
  });
};

iniciar();
