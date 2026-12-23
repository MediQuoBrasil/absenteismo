/**
 * @file Tela do colaborador (prompt 5.1 a 5.5): celular primeiro, uma coluna, uma ação por bloco.
 *
 * Ordem, conforme o estado que o servidor manda (login, abertura e cada ação já devolvem o estado):
 *   1. "Sua consulta é agora" (5.4), na janela da consulta, pelo relógio do servidor; a tela muda
 *      sozinha quando a fase muda;
 *   2. com atestado esperando agendamento, a agenda, primeira coisa e sem como dispensar (5.2);
 *   3. "Meus agendamentos", com Remarcar e Cancelar (com confirmação) antes do início (5.3);
 *   4. sem pendência, o envio (5.1): um caso pendente por vez;
 *   5. o histórico, sem abrir nem baixar nada (5.5).
 * Ao voltar para a aba, pede o estado de novo (cancelamento feito por fora, consulta que passou).
 * O tempo até a primeira tela vai ao servidor pelo `log.cliente` (meta de 3 s; prompt 12).
 */

import { criarEnviadorLogCliente } from '../api/log-cliente.js';
import criarAgendaView from '../agenda/agenda-view.js';
import {
  blocosDaTela, consultaPorExtenso, msAteMudarDeFase, partesDoDestaque, relogioDoServidor, textoDoHistorico,
} from './tela-estado.js';
import criarEnvioView from './envio-view.js';
import {
  criar, etiqueta, ligarConfirmacao, nota, porId,
} from '../ui/dom.js';

/**
 * @typedef {import('../comum/frente.js').ContextoFrente} ContextoFrente
 * @typedef {import('./tela-estado.js').EstadoColaborador} EstadoColaborador
 */

/**
 * @typedef {Object} TelaColaborador
 * @property {(estado: EstadoColaborador) => void} abrir  Estado vindo do login ou da abertura.
 */

/** Margem depois da mudança de fase, para o relógio do navegador não chegar antes. */
const MARGEM_FASE_MS = 1000;

/**
 * Liga a tela do colaborador (uma vez por página).
 * @param {{contexto: ContextoFrente, codigoEndereco: string}} opcoes
 * @returns {TelaColaborador}
 */
const ligarTelaColaborador = (opcoes) => {
  const { contexto } = opcoes;
  const el = {
    status: porId('colabStatus'),
    destaque: porId('colabDestaque'),
    destaqueTitulo: porId('colabDestaqueTitulo'),
    destaqueTexto: porId('colabDestaqueTexto'),
    conflito: porId('agendaConflito'),
    consulta: porId('colabConsulta'),
    quando: porId('consultaQuando'),
    orientacao: porId('consultaOrientacao'),
    acoes: porId('consultaAcoes'),
    remarcar: /** @type {HTMLButtonElement} */ (porId('btnRemarcar')),
    cancelar: /** @type {HTMLButtonElement} */ (porId('btnCancelar')),
    consultaStatus: porId('consultaStatus'),
    historico: porId('colabHistorico'),
    lista: porId('listaHistorico'),
  };
  const enviador = criarEnviadorLogCliente({ frente: 'colaborador', codigoEndereco: opcoes.codigoEndereco });
  const estado = {
    atual: /** @type {EstadoColaborador|null} */ (null),
    servidor: 0,
    local: 0,
    remarcando: false,
    modoAgenda: '',
    timer: 0,
    primeiraTela: true,
  };

  const agora = () => relogioDoServidor(estado.servidor, estado.local, Date.now());
  const mostrarStatus = (texto, variante = 'nota-ok', icone = 'ok') => {
    el.status.replaceChildren(texto ? nota(texto, variante, icone) : '');
  };

  /* eslint-disable no-use-before-define -- as peças se chamam umas às outras depois de ligadas. */
  const agenda = criarAgendaView({
    contexto,
    aoAgendar: (novo, modo) => {
      estado.remarcando = false;
      desenhar(novo);
      mostrarStatus(modo === 'remarcar' ? 'Consulta remarcada.' : 'Consulta marcada. O envio do atestado está concluído.');
      porId('colabConsulta').scrollIntoView({ block: 'nearest' });
    },
    aoDesatualizar: () => atualizar(),
    aoFechar: () => {
      estado.remarcando = false;
      desenhar(estado.atual);
    },
  });
  const envio = criarEnvioView({
    contexto,
    aoEnviar: (r) => {
      agenda.esquecer();
      desenhar(r.estado);
      if (r.situacao === 'DECLARACAO') mostrarStatus(r.mensagem, 'nota-aviso', 'alerta');
      else mostrarStatus(r.mensagem ? `Atestado recebido. ${r.mensagem}` : '');
    },
    aoDesatualizar: () => atualizar(),
    tempo: (etapa, ms, metodo) => enviador.tempo(etapa, Math.round(ms), metodo),
  });
  /* eslint-enable no-use-before-define */

  const desenharHistorico = (linhas) => {
    el.lista.replaceChildren(...linhas.map((linha) => {
      const { texto, faltaAgendar } = textoDoHistorico(linha);
      return criar('li', { filhos: [texto, faltaAgendar ? etiqueta('Falta agendar', 'e-aviso', 'relogio') : null] });
    }));
  };

  const agendarMudancaDeFase = () => {
    clearTimeout(estado.timer);
    const falta = msAteMudarDeFase(estado.atual ? estado.atual.consulta : null, agora());
    if (falta !== null) estado.timer = setTimeout(() => desenhar(estado.atual, false), falta + MARGEM_FASE_MS);
  };

  /**
   * Desenha a tela a partir do estado.
   * @param {EstadoColaborador|null} novo
   * @param {boolean} [novoRelogio] O estado veio agora do servidor (ressincroniza o relógio).
   * @returns {void}
   */
  function desenhar(novo, novoRelogio = true) {
    if (!novo) return;
    estado.atual = novo;
    if (novoRelogio) {
      estado.servidor = novo.agora;
      estado.local = Date.now();
    }
    const blocos = blocosDaTela(novo, agora());
    const c = novo.consulta;
    el.destaque.hidden = !blocos.destaque;
    if (blocos.destaque) {
      const { titulo, corpo } = partesDoDestaque(c.agoraTexto);
      el.destaqueTitulo.textContent = titulo;
      el.destaqueTexto.textContent = corpo;
    }
    el.conflito.hidden = !(novo.pendente && novo.conflito);
    if (!novo.pendente && !(estado.remarcando && c && c.podeAlterar)) estado.remarcando = false;
    let modo = '';
    if (blocos.agenda) modo = 'agendar';
    else if (estado.remarcando) modo = 'remarcar';
    if (modo !== estado.modoAgenda) {
      if (modo === '') agenda.fechar();
      else agenda.abrir(/** @type {'agendar'|'remarcar'} */ (modo));
      estado.modoAgenda = modo;
    }
    el.consulta.hidden = !blocos.consulta;
    if (blocos.consulta) {
      el.quando.textContent = consultaPorExtenso(c.dataHora);
      el.orientacao.textContent = c.orientacao;
      el.acoes.hidden = !c.podeAlterar || estado.remarcando;
    }
    el.consultaStatus.replaceChildren('');
    if (blocos.envio && !estado.remarcando) envio.mostrar(novo);
    else envio.esconder();
    el.historico.hidden = !blocos.historico;
    desenharHistorico(novo.historico);
    agendarMudancaDeFase();
    if (estado.primeiraTela) {
      estado.primeiraTela = false;
      enviador.tempo('tela.inicial', performance.now());
    }
  }

  /**
   * Pede o estado de novo ao servidor (volta à aba, pendência resolvida em outro lugar).
   * @returns {Promise<void>}
   */
  async function atualizar() {
    try {
      const resposta = await contexto.chamar('colab.estado', {}, {});
      if (resposta && resposta.ok) desenhar(/** @type {EstadoColaborador} */ (resposta.dados));
    } catch (erro) {
      contexto.mensagemDaFalha(erro, 'colaborador.estado');
    }
  }

  el.remarcar.addEventListener('click', () => {
    estado.remarcando = true;
    mostrarStatus('');
    desenhar(estado.atual, false);
    porId('colabAgenda').scrollIntoView({ block: 'nearest' });
  });

  ligarConfirmacao(el.cancelar, 'Confirmar cancelamento', async () => {
    try {
      const resposta = await contexto.chamar('colab.cancelar', {}, { timeoutMs: 60 * 1000 });
      if (resposta === null) return;
      if (!resposta.ok) {
        if (resposta.codigo === 'SEM_CONSULTA') {
          await atualizar();
          return;
        }
        el.consultaStatus.replaceChildren(nota(contexto.mensagemDaResposta(resposta), 'nota-erro'));
        return;
      }
      agenda.esquecer();
      desenhar(/** @type {{estado: EstadoColaborador}} */ (resposta.dados).estado);
      mostrarStatus('Consulta cancelada. Escolha um novo horário para concluir o envio do atestado.', 'nota-aviso', 'relogio');
    } catch (erro) {
      el.consultaStatus.replaceChildren(nota(contexto.mensagemDaFalha(erro, 'colaborador.cancelar'), 'nota-erro'));
    }
  });

  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && estado.atual && !porId('telaColaborador').hidden) atualizar();
  });

  return {
    abrir: (estadoColab) => {
      estado.remarcando = false;
      estado.modoAgenda = '';
      agenda.esquecer();
      mostrarStatus('');
      desenhar(estadoColab);
      if (estadoColab.pendente) agenda.adiantar();
    },
  };
};

export default ligarTelaColaborador;
