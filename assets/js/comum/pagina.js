/**
 * @file Peças comuns às páginas (colaborador e RH em `/{código}`, médica em `/saude/`, admin em
 * `/admin/`): mensagens com o código curto, log das falhas no servidor, "Sair", faixa do modo teste
 * e o prazo da sessão no relógio do servidor.
 */

import { chamarApi, ErroApi } from '../api/api-client.js';
import { criarEnviadorLogCliente } from '../api/log-cliente.js';
import { mensagemComCodigo } from '../core/correlacao.js';
import { createLogger, registrarDestinoFalhas } from '../core/logger.js';

const log = createLogger('pagina');

const MENSAGEM_PADRAO = 'Não foi possível concluir. Tente novamente.';

/** O que fazer quando o login está bloqueado, por frente. */
const DICAS_BLOQUEIO = Object.freeze({
  colaborador: 'Fale com o RH da sua empresa para pedir o desbloqueio.',
  rh: 'Peça o desbloqueio à MediQuo.',
  saude: 'Peça o desbloqueio ao administrador do sistema.',
  admin: 'Desbloqueie pela planilha de configuração: menu Absenteísmo → Desbloquear CPF…',
});

/**
 * @typedef {import('../api/api-client.js').RespostaApi} RespostaApi
 */

/**
 * Mensagem de uma recusa do servidor, com o código curto (pura).
 * @param {RespostaApi} resposta
 * @returns {string}
 */
export const mensagemDaResposta = (resposta) => mensagemComCodigo(resposta.mensagem || MENSAGEM_PADRAO, resposta.cid);

/**
 * Mensagem de uma recusa do login, com o que fazer quando está bloqueado (pura).
 * @param {RespostaApi} resposta
 * @param {string} frente
 * @returns {string}
 */
export const mensagemDoLogin = (resposta, frente) => {
  const base = mensagemDaResposta(resposta);
  return resposta.codigo === 'BLOQUEADO' && DICAS_BLOQUEIO[frente] ? `${base} ${DICAS_BLOQUEIO[frente]}` : base;
};

/**
 * Mensagem de uma exceção (rede, infraestrutura ou erro de programação), com o código curto, e
 * registro da falha (vai ao servidor pelo `log.cliente`, com o mesmo ID).
 * @param {unknown} erro
 * @param {string} etapa
 * @returns {string}
 */
export const mensagemDaFalha = (erro, etapa) => {
  if (erro instanceof ErroApi) {
    log.error(`${etapa}: falha de comunicação`, erro, { cid: erro.cid });
    return mensagemComCodigo(erro.mensagemUsuario, erro.cid);
  }
  log.error(`${etapa}: falha inesperada`, erro);
  return MENSAGEM_PADRAO;
};

/**
 * Manda as falhas do navegador ao servidor (`log.cliente`), com a sessão quando houver.
 * @param {{frente: string, codigoEndereco?: string, sessao: () => string}} opcoes
 * @returns {void}
 */
export const iniciarLogCliente = (opcoes) => {
  registrarDestinoFalhas(criarEnviadorLogCliente(opcoes).falha);
};

/**
 * Mostra ou esconde a faixa do modo teste.
 * @param {boolean} ativo
 * @returns {void}
 */
export const mostrarFaixaTeste = (ativo) => {
  const faixa = document.getElementById('faixaTeste');
  if (faixa) faixa.hidden = !ativo;
};

/**
 * Liga o botão "Sair": encerra a sessão no servidor (sem esperar a resposta para limpar a tela) e
 * esquece o token.
 * @param {HTMLButtonElement} botao
 * @param {{token: () => string, endereco: string, aoSair: () => void}} opcoes
 * @returns {void}
 */
export const ligarSair = (botao, opcoes) => {
  botao.addEventListener('click', () => {
    const token = opcoes.token();
    if (token) {
      chamarApi('auth.sair', {}, { sessao: token, endereco: opcoes.endereco })
        .catch((erro) => log.warn('saída sem resposta do servidor', { erro: String(erro) }));
    }
    opcoes.aoSair();
  });
};

/**
 * Quantos ms faltam para a sessão vencer, pelo relógio do servidor (pura).
 * @param {number|null} expiraEm   ms do servidor; `null` = não expira.
 * @param {number} agoraServidor   ms do servidor na última resposta.
 * @param {number} agoraLocal      ms do navegador quando a resposta chegou.
 * @param {number} agoraAgora      ms do navegador agora.
 * @returns {number|null} `null` = não expira.
 */
export const msAteVencer = (expiraEm, agoraServidor, agoraLocal, agoraAgora) => (expiraEm === null
  ? null
  : Math.max(0, expiraEm - (agoraServidor + (agoraAgora - agoraLocal))));

/**
 * Leva a página ao login quando a sessão vence (RH 48 h, médica e admin 12 h), mesmo com a tela
 * parada: confere a cada minuto e quando a aba volta ao primeiro plano.
 * @param {{expiraEm: number|null, agoraServidor: number, aoVencer: () => void}} opcoes
 * @returns {() => void} Para de vigiar.
 */
export const vigiarPrazo = (opcoes) => {
  if (opcoes.expiraEm === null) return () => {};
  const local = Date.now();
  const estado = { intervalo: 0 };
  const parar = () => {
    clearInterval(estado.intervalo);
    document.removeEventListener('visibilitychange', conferir); // eslint-disable-line no-use-before-define
  };
  const conferir = () => {
    if (msAteVencer(opcoes.expiraEm, opcoes.agoraServidor, local, Date.now()) !== 0) return;
    parar();
    opcoes.aoVencer();
  };
  estado.intervalo = setInterval(conferir, 60 * 1000);
  document.addEventListener('visibilitychange', conferir);
  return parar;
};
