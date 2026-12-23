/**
 * @file Escolha do horário da consulta (prompt 5.2 e 5.3): dias e horários livres da agenda da
 * médica, vindos do servidor (o navegador nunca vê URL, token ou IDs do AgendaZap).
 *
 * Abre em dois modos: "agendar" (atestado esperando agendamento; não pode ser dispensado) e
 * "remarcar" (consulta marcada; tem "Manter o horário atual"). As datas podem ser pedidas antes, em
 * segundo plano, logo depois do login (prompt 12). Horário que acabou de ser ocupado: o servidor
 * devolve os que restam e a lista é trocada, sem perder o dia escolhido.
 */

import { criar, nota, porId } from '../ui/dom.js';
import { dataCurta, diaDaSemana, rotuloDoBotao } from '../colaborador/tela-estado.js';

/**
 * @typedef {import('../comum/frente.js').ContextoFrente} ContextoFrente
 * @typedef {import('../api/api-client.js').RespostaApi} RespostaApi
 * @typedef {import('../colaborador/tela-estado.js').EstadoColaborador} EstadoColaborador
 */

/**
 * @typedef {Object} AgendaView
 * @property {(modo: 'agendar'|'remarcar') => void} abrir
 * @property {() => void} fechar
 * @property {() => void} adiantar  Pede as datas em segundo plano.
 * @property {() => void} esquecer  Descarta datas e horários guardados (depois de agendar ou cancelar).
 */

/** Tempo máximo do agendamento (rechecagem e criação no AgendaZap, mais a gravação). */
const AGENDAR_TIMEOUT_MS = 60 * 1000;

/**
 * Cria a tela de escolha de horário.
 * @param {{contexto: ContextoFrente, aoAgendar: (estado: EstadoColaborador, modo: string) => void,
 *   aoDesatualizar: () => void, aoFechar: () => void}} opcoes
 *   `aoDesatualizar`: o servidor disse que não há o que agendar (a tela pede o estado de novo).
 * @returns {AgendaView}
 */
const criarAgendaView = (opcoes) => {
  const el = {
    cartao: porId('colabAgenda'),
    titulo: porId('agendaTitulo'),
    aviso: porId('agendaAviso'),
    carregando: porId('agendaCarregando'),
    dias: porId('agendaDias'),
    horas: porId('agendaHoras'),
    status: porId('agendaStatus'),
    botao: /** @type {HTMLButtonElement} */ (porId('btnAgendar')),
    voltar: /** @type {HTMLButtonElement} */ (porId('btnVoltarAgenda')),
  };
  const estado = {
    modo: /** @type {'agendar'|'remarcar'} */ ('agendar'),
    datas: /** @type {string[]} */ ([]),
    horarios: /** @type {Map<string, string[]>} */ (new Map()),
    data: '',
    hora: '',
    pedido: /** @type {Promise<RespostaApi|null>|null} */ (null),
    ocupado: false,
  };

  const mostrarStatus = (texto, variante = 'nota-erro') => {
    el.status.replaceChildren(texto ? nota(texto, variante, variante === 'nota-ok' ? 'ok' : 'alerta') : '');
  };
  const atualizarBotao = () => {
    el.botao.textContent = rotuloDoBotao(estado.modo, estado.data, estado.hora);
    el.botao.disabled = estado.ocupado || !estado.data || !estado.hora;
  };

  const opcao = (nome, valor, conteudo, marcado) => {
    const input = criar('input', { atributos: { type: 'radio', name: nome, value: valor } });
    /** @type {HTMLInputElement} */ (input).checked = marcado;
    return criar('label', { classe: 'opcao', filhos: [input, criar('span', { filhos: conteudo })] });
  };

  const desenharHoras = () => {
    const lista = estado.horarios.get(estado.data) ?? [];
    if (!lista.includes(estado.hora)) estado.hora = '';
    el.horas.replaceChildren(
      criar('legend', { classe: 'sr', texto: 'Horário' }),
      ...lista.map((h) => opcao('horaAgenda', h, [h], h === estado.hora)),
    );
    el.horas.hidden = estado.data === '';
    if (estado.data && lista.length === 0) mostrarStatus('Não há mais horários livres neste dia. Escolha outro.', 'nota-aviso');
    atualizarBotao();
  };

  const desenharDias = () => {
    el.dias.replaceChildren(
      criar('legend', { classe: 'sr', texto: 'Dia' }),
      ...estado.datas.map((d) => opcao('diaAgenda', d, [diaDaSemana(d), criar('br'), dataCurta(d)], d === estado.data)),
    );
    el.dias.hidden = estado.datas.length === 0;
  };

  const mensagemDe = (resposta) => opcoes.contexto.mensagemDaResposta(resposta);

  const carregarHoras = async (data) => {
    if (estado.horarios.has(data)) {
      desenharHoras();
      return;
    }
    el.horas.hidden = true;
    el.carregando.hidden = false;
    try {
      const resposta = await opcoes.contexto.chamar('colab.horarios', { data });
      if (resposta === null || estado.data !== data) return;
      if (!resposta.ok) {
        mostrarStatus(mensagemDe(resposta));
        return;
      }
      estado.horarios.set(data, /** @type {{horarios: string[]}} */ (resposta.dados).horarios);
      desenharHoras();
    } catch (erro) {
      mostrarStatus(opcoes.contexto.mensagemDaFalha(erro, 'agenda.horarios'));
    } finally {
      el.carregando.hidden = true;
    }
  };

  const pedirDatas = () => {
    if (estado.pedido === null) {
      estado.pedido = opcoes.contexto.chamar('colab.datas', {}).catch((erro) => {
        estado.pedido = null;
        throw erro;
      });
    }
    return estado.pedido;
  };

  const carregarDatas = async () => {
    el.carregando.hidden = false;
    el.dias.hidden = true;
    el.horas.hidden = true;
    try {
      const resposta = await pedirDatas();
      if (resposta === null) return;
      if (!resposta.ok) {
        estado.pedido = null;
        if (resposta.codigo === 'SEM_PENDENCIA') opcoes.aoDesatualizar();
        else mostrarStatus(mensagemDe(resposta));
        return;
      }
      const d = /** @type {{datas: string[], primeira: {data: string, horarios: string[]}|null}} */ (resposta.dados);
      estado.datas = d.datas;
      if (d.primeira) estado.horarios.set(d.primeira.data, d.primeira.horarios);
      if (!estado.datas.includes(estado.data)) estado.data = d.primeira ? d.primeira.data : (estado.datas[0] ?? '');
      desenharDias();
      if (estado.datas.length === 0) {
        mostrarStatus('Não há horários livres nos próximos dias. Tente de novo mais tarde: o seu atestado está guardado.', 'nota-aviso');
        return;
      }
      await carregarHoras(estado.data);
    } catch (erro) {
      estado.pedido = null;
      mostrarStatus(opcoes.contexto.mensagemDaFalha(erro, 'agenda.datas'));
    } finally {
      el.carregando.hidden = true;
    }
  };

  const recusado = (resposta) => {
    if (resposta.codigo === 'HORARIO_INDISPONIVEL') {
      const d = /** @type {{data?: string, horarios?: string[]}} */ (resposta.dados ?? {});
      if (d.data && Array.isArray(d.horarios)) estado.horarios.set(d.data, d.horarios);
      estado.hora = '';
      desenharHoras();
      mostrarStatus(mensagemDe(resposta), 'nota-aviso');
      return;
    }
    if (['SEM_PENDENCIA', 'SEM_CONSULTA', 'TRANSICAO_INVALIDA'].includes(resposta.codigo)) {
      opcoes.aoDesatualizar();
      return;
    }
    mostrarStatus(mensagemDe(resposta));
  };

  el.dias.addEventListener('change', (evento) => {
    const alvo = /** @type {HTMLInputElement} */ (evento.target);
    estado.data = alvo.value;
    estado.hora = '';
    mostrarStatus('');
    carregarHoras(estado.data);
  });
  el.horas.addEventListener('change', (evento) => {
    estado.hora = /** @type {HTMLInputElement} */ (evento.target).value;
    mostrarStatus('');
    atualizarBotao();
  });
  el.botao.addEventListener('click', async () => {
    if (estado.ocupado || !estado.data || !estado.hora) return;
    estado.ocupado = true;
    atualizarBotao();
    mostrarStatus('');
    const acao = estado.modo === 'remarcar' ? 'colab.remarcar' : 'colab.agendar';
    try {
      const resposta = await opcoes.contexto.chamar(acao, { data: estado.data, hora: estado.hora }, { timeoutMs: AGENDAR_TIMEOUT_MS });
      if (resposta === null) return;
      if (!resposta.ok) {
        recusado(resposta);
        return;
      }
      const modo = estado.modo;
      estado.horarios.clear();
      estado.pedido = null;
      opcoes.aoAgendar(/** @type {{estado: EstadoColaborador}} */ (resposta.dados).estado, modo);
    } catch (erro) {
      mostrarStatus(opcoes.contexto.mensagemDaFalha(erro, `agenda.${estado.modo}`));
    } finally {
      estado.ocupado = false;
      atualizarBotao();
    }
  });
  el.voltar.addEventListener('click', () => opcoes.aoFechar());

  return {
    abrir: (modo) => {
      estado.modo = modo;
      el.titulo.textContent = modo === 'remarcar' ? 'Escolha o novo horário' : 'Escolha o horário';
      el.aviso.hidden = modo === 'remarcar';
      el.voltar.hidden = modo !== 'remarcar';
      el.cartao.hidden = false;
      mostrarStatus('');
      atualizarBotao();
      carregarDatas();
    },
    fechar: () => {
      el.cartao.hidden = true;
    },
    adiantar: () => {
      pedirDatas().catch(() => {});
    },
    esquecer: () => {
      estado.pedido = null;
      estado.horarios.clear();
      estado.hora = '';
    },
  };
};

export default criarAgendaView;
