/**
 * @file Ciclo de uma página com login (as quatro frentes): abrir, entrar, prazo da sessão e sair.
 *
 * Abrir: o tema lembrado é aplicado na hora (D16) e uma única chamada (`inicio.abrir`) diz a frente
 * do endereço, revalida o tema e, com o token guardado, devolve a sessão. Sem sessão, o login.
 * Toda chamada depois do login leva o token e o endereço; sessão encerrada ou vencida em qualquer
 * chamada leva de volta ao login, com a mensagem. O "Sair" fica sempre visível.
 */

import { chamarApi } from '../api/api-client.js';
import criarSessaoStore from '../api/sessao-store.js';
import criarLoginView from '../acesso/login-view.js';
import { aplicarTema } from '../tema/tema.js';
import { mostrarSo, porId } from '../ui/dom.js';
import {
  iniciarLogCliente, ligarSair, mensagemDaFalha, mensagemDaResposta, mensagemDoLogin, mostrarFaixaTeste, vigiarPrazo,
} from './pagina.js';

/** Espera antes de mostrar "Carregando…" (evita piscar quando a resposta é rápida). */
const ESPERA_CARREGANDO_MS = 400;

/**
 * @typedef {import('../api/api-client.js').RespostaApi} RespostaApi
 * @typedef {import('../tema/tema.js').TemaStore} TemaStore
 * @typedef {import('../acesso/login-view.js').CredencialDigitada} CredencialDigitada
 */

/**
 * @typedef {Object} ContextoFrente
 * @property {string} frente
 * @property {() => string} temaVersao  Versão do tema que a página tem (para pedir só o que mudou).
 * @property {(acao: string, dados?: Record<string, unknown>, extra?: {timeoutMs?: number}) => Promise<RespostaApi|null>} chamar
 *   Com token e endereço. `null` quando a sessão terminou (a página já foi para o login).
 *   `extra.timeoutMs`: tempo maior para uma ação lenta (gravação de planilha).
 * @property {(dados: Record<string, unknown>) => void} aplicarTemaDaResposta
 * @property {(erro: unknown, etapa: string) => string} mensagemDaFalha
 * @property {(resposta: RespostaApi) => string} mensagemDaResposta
 */

/**
 * @typedef {Object} OpcoesFrente
 * @property {string} endereco                    Código do endereço ('' em /saude/ e /admin/).
 * @property {''|'saude'|'admin'} frentePedida     Frente fixa da página sem endereço.
 * @property {string} nomeSessao                  Chave do token no navegador.
 * @property {TemaStore|null} temas               `null` = sempre MediQuo.
 * @property {string} frenteLembrada              Frente do tema lembrado ('' se nenhum).
 * @property {string} temaVersaoLembrada          Versão do tema lembrado ('' se nenhum).
 * @property {(frente: string) => {titulo: string, apoio: string, comCodigo: boolean}} login
 * @property {(frente: string, credencial: CredencialDigitada) => {acao: string, dados: Record<string, unknown>}} credencial
 * @property {Record<string, HTMLElement>} apps   Tela de cada frente.
 * @property {(frente: string, estado: Record<string, any>, contexto: ContextoFrente) => void} abrirApp
 * @property {Record<string, HTMLButtonElement>} botoesSair  Botão "Sair" de cada frente.
 */

/**
 * Inicia a página.
 * @param {OpcoesFrente} opcoes
 * @returns {void}
 */
const iniciarFrente = (opcoes) => {
  const sessao = criarSessaoStore(opcoes.nomeSessao);
  const telas = {
    carregando: porId('telaCarregando'), falha: porId('telaFalha'), login: porId('telaLogin'),
  };
  const todas = [telas.carregando, telas.falha, telas.login, ...Object.values(opcoes.apps)];
  const login = criarLoginView();
  const estado = {
    frente: opcoes.frentePedida || opcoes.frenteLembrada || 'colaborador',
    temaVersao: opcoes.temaVersaoLembrada,
    pararPrazo: () => {},
    aberta: false,
  };

  iniciarLogCliente({ frente: estado.frente, codigoEndereco: opcoes.endereco, sessao: sessao.ler });

  const mostrarLogin = (mensagem = '') => {
    estado.pararPrazo();
    estado.aberta = false;
    login.configurar(opcoes.login(estado.frente));
    login.erro(mensagem);
    mostrarSo(todas, telas.login);
    login.focar();
  };

  const mostrarFalha = (mensagem) => {
    porId('falhaTexto').textContent = mensagem;
    mostrarSo(todas, telas.falha);
  };

  const encerrarLocal = (mensagem = '') => {
    sessao.limpar();
    mostrarLogin(mensagem);
  };

  const aplicarTemaDaResposta = (dados) => {
    if (typeof dados.temaVersao === 'string') estado.temaVersao = dados.temaVersao;
    if (!Object.prototype.hasOwnProperty.call(dados, 'tema') || opcoes.temas === null) return;
    aplicarTema(dados.tema);
    opcoes.temas.salvar({ frente: estado.frente, temaVersao: estado.temaVersao, tema: dados.tema });
  };

  /** @type {ContextoFrente} */
  const contexto = {
    get frente() { return estado.frente; },
    temaVersao: () => estado.temaVersao,
    chamar: async (acao, dados = {}, extra = {}) => {
      const resposta = await chamarApi(acao, dados, {
        sessao: sessao.ler(), endereco: opcoes.endereco, timeoutMs: extra.timeoutMs,
      });
      if (!resposta.ok && resposta.codigo === 'SESSAO_INVALIDA') {
        encerrarLocal(mensagemDaResposta(resposta));
        return null;
      }
      return resposta;
    },
    aplicarTemaDaResposta,
    mensagemDaFalha,
    mensagemDaResposta,
  };

  const abrirApp = (estadoSessao, agoraServidor) => {
    estado.aberta = true;
    mostrarSo(todas, opcoes.apps[estado.frente]);
    opcoes.abrirApp(estado.frente, estadoSessao, contexto);
    estado.pararPrazo = vigiarPrazo({
      expiraEm: estadoSessao.expiraEm ?? null,
      agoraServidor,
      aoVencer: () => encerrarLocal('Sua sessão terminou. Entre novamente.'),
    });
  };

  const abrir = async () => {
    const espera = setTimeout(() => { if (!estado.aberta) mostrarSo(todas, telas.carregando); }, ESPERA_CARREGANDO_MS);
    try {
      const dados = opcoes.frentePedida ? { frente: opcoes.frentePedida } : {};
      const resposta = await chamarApi('inicio.abrir', { ...dados, temaVersao: estado.temaVersao }, {
        sessao: sessao.ler(), endereco: opcoes.endereco, idempotente: true,
      });
      if (!resposta.ok) {
        mostrarFalha(mensagemDaResposta(resposta));
        return;
      }
      const d = /** @type {Record<string, any>} */ (resposta.dados);
      const mudouDeFrente = d.frente !== estado.frente;
      estado.frente = d.frente;
      if (mudouDeFrente) iniciarLogCliente({ frente: estado.frente, codigoEndereco: opcoes.endereco, sessao: sessao.ler });
      aplicarTemaDaResposta(d);
      const lembrado = opcoes.temas ? opcoes.temas.ler() : null;
      if (lembrado && lembrado.frente !== estado.frente) opcoes.temas.salvar({ ...lembrado, frente: estado.frente });
      mostrarFaixaTeste(d.teste === true);
      if (d.sessao) abrirApp(d.sessao, d.agora);
      else if (sessao.ler()) encerrarLocal('Sua sessão terminou. Entre novamente.');
      else if (mudouDeFrente || telas.login.hidden) mostrarLogin();
    } catch (erro) {
      mostrarFalha(mensagemDaFalha(erro, 'inicio'));
    } finally {
      clearTimeout(espera);
    }
  };

  login.aoEnviar(async (credencial) => {
    login.ocupado(true);
    try {
      const { acao, dados } = opcoes.credencial(estado.frente, credencial);
      const resposta = await chamarApi(acao, dados, { endereco: opcoes.endereco });
      if (!resposta.ok) {
        login.erro(mensagemDoLogin(resposta, estado.frente));
        return;
      }
      const d = /** @type {Record<string, any>} */ (resposta.dados);
      sessao.salvar(d.token);
      mostrarFaixaTeste(d.teste === true);
      login.limpar();
      abrirApp(d.sessao, d.agora);
    } catch (erro) {
      login.erro(mensagemDaFalha(erro, 'login'));
    } finally {
      login.ocupado(false);
    }
  });

  Object.values(opcoes.botoesSair).forEach((botao) => ligarSair(botao, {
    token: sessao.ler, endereco: opcoes.endereco, aoSair: () => encerrarLocal(),
  }));
  porId('btnTentarDeNovo').addEventListener('click', () => { abrir(); });

  if (opcoes.frenteLembrada && !sessao.ler()) mostrarLogin();
  abrir();
};

export default iniciarFrente;
