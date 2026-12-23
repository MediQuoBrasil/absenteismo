/**
 * @file Regras puras da tela do colaborador (prompt 5.1 a 5.5): textos do histórico, rótulos da agenda
 * e a fase da consulta pelo relógio do servidor. Sem DOM: testadas na página /teste/.
 *
 * O estado vem do servidor (`colab.estado`, login e abertura) e nunca traz CID, dias, arquivo, dados
 * lidos nem parecer (seção 15 do prompt).
 */

/**
 * @typedef {Object} ConsultaTela
 * @property {string} dataHora     `aaaa-mm-dd hh:mm`.
 * @property {number} inicio       ms (relógio do servidor).
 * @property {number} fim
 * @property {number} destaqueDe
 * @property {boolean} podeAlterar
 * @property {string} orientacao
 * @property {string} agoraTexto
 */

/**
 * @typedef {Object} LinhaHistorico
 * @property {string} data   `aaaa-mm-dd`.
 * @property {'atestado'|'declaracao'} tipo
 * @property {''|'falta_agendar'|'encerrado'} marca
 */

/**
 * @typedef {Object} EstadoColaborador
 * @property {number} agora
 * @property {boolean} pendente
 * @property {boolean} conflito
 * @property {ConsultaTela|null} consulta
 * @property {LinhaHistorico[]} historico
 * @property {boolean} primeiroEnvio
 * @property {{disponivel: boolean, antecedenciaMinutos: number, janelaDias: number}} agenda
 * @property {{privacidade: string, avisoCid: string}} textos
 */

const DIAS_SEMANA = Object.freeze(['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb']);

/**
 * `aaaa-mm-dd` → `dd/mm/aaaa`.
 * @param {string} iso
 * @returns {string}
 */
export const dataBr = (iso) => (/^\d{4}-\d{2}-\d{2}/.test(String(iso)) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

/**
 * `aaaa-mm-dd` → `dd/mm`.
 * @param {string} iso
 * @returns {string}
 */
export const dataCurta = (iso) => dataBr(iso).slice(0, 5);

/**
 * Dia da semana abreviado de uma data do calendário (sem fuso).
 * @param {string} iso
 * @returns {string}
 */
export const diaDaSemana = (iso) => {
  const [ano, mes, dia] = String(iso).split('-').map(Number);
  return DIAS_SEMANA[new Date(Date.UTC(ano, mes - 1, dia)).getUTCDay()] ?? '';
};

/**
 * Texto de uma linha do histórico (5.5): sem download, sem abrir, sem detalhes.
 * @param {LinhaHistorico} linha
 * @returns {{texto: string, faltaAgendar: boolean}}
 */
export const textoDoHistorico = (linha) => {
  const dia = `Dia ${dataBr(linha.data)}`;
  if (linha.tipo === 'declaracao') return { texto: `${dia} - Declaração de comparecimento (não é atestado)`, faltaAgendar: false };
  if (linha.marca === 'encerrado') return { texto: `${dia} - Envio de atestado (encerrado)`, faltaAgendar: false };
  return { texto: `${dia} - Envio de atestado`, faltaAgendar: linha.marca === 'falta_agendar' };
};

/**
 * Consulta por extenso: `Sex, 19/03/2027, 09:30`.
 * @param {string} dataHora `aaaa-mm-dd hh:mm`.
 * @returns {string}
 */
export const consultaPorExtenso = (dataHora) => {
  const dia = diaDaSemana(dataHora.slice(0, 10));
  return `${dia.charAt(0).toUpperCase()}${dia.slice(1)}, ${dataBr(dataHora.slice(0, 10))}, ${dataHora.slice(11, 16)}`;
};

/**
 * Título e texto do destaque da consulta (5.4), a partir do texto da configuração: a primeira frase
 * vira o título ("Sua consulta é agora"), o resto, o texto. Sem ponto, o título padrão e o texto inteiro.
 * @param {string} texto
 * @returns {{titulo: string, corpo: string}}
 */
export const partesDoDestaque = (texto) => {
  const achado = /^([^.!?]{3,60}[.!?])\s+(\S[\s\S]*)$/.exec(String(texto).trim());
  if (!achado) return { titulo: 'Sua consulta é agora', corpo: String(texto).trim() };
  return { titulo: achado[1].replace(/[.!?]$/, ''), corpo: achado[2] };
};

/**
 * Rótulo do botão da agenda.
 * @param {'agendar'|'remarcar'} modo
 * @param {string} data  `aaaa-mm-dd` ou ''.
 * @param {string} hora  `hh:mm` ou ''.
 * @returns {string}
 */
export const rotuloDoBotao = (modo, data, hora) => {
  const verbo = modo === 'remarcar' ? 'Remarcar' : 'Agendar';
  if (!data || !hora) return `${verbo}: escolha o dia e o horário`;
  return `${verbo} para ${dataCurta(data)} às ${hora}`;
};

/**
 * Relógio do servidor estimado agora (pura).
 * @param {number} agoraServidor  ms do servidor na última resposta.
 * @param {number} localNaResposta ms do navegador quando a resposta chegou.
 * @param {number} localAgora     ms do navegador agora.
 * @returns {number}
 */
export const relogioDoServidor = (agoraServidor, localNaResposta, localAgora) => agoraServidor + (localAgora - localNaResposta);

/**
 * Fase da consulta pelo relógio do servidor (5.4).
 * @param {ConsultaTela|null} consulta
 * @param {number} agora ms do servidor.
 * @returns {'sem'|'antes'|'agora'|'terminou'}
 */
export const faseDaConsulta = (consulta, agora) => {
  if (!consulta) return 'sem';
  if (agora >= consulta.fim) return 'terminou';
  if (agora >= consulta.destaqueDe) return 'agora';
  return 'antes';
};

/**
 * Quanto falta para a próxima mudança de fase (para a tela mudar sozinha), ou `null`.
 * @param {ConsultaTela|null} consulta
 * @param {number} agora
 * @returns {number|null} ms.
 */
export const msAteMudarDeFase = (consulta, agora) => {
  const fase = faseDaConsulta(consulta, agora);
  if (fase === 'antes') return Math.max(0, consulta.destaqueDe - agora);
  if (fase === 'agora') return Math.max(0, consulta.fim - agora);
  return null;
};

/**
 * Blocos da tela, na ordem, conforme o estado (5.1 a 5.5). Com pendência, a agenda é a primeira
 * coisa e não pode ser dispensada; o envio só aparece sem pendência (um caso pendente por vez).
 * @param {EstadoColaborador} estado
 * @param {number} agora ms do servidor.
 * @returns {{destaque: boolean, agenda: boolean, consulta: boolean, envio: boolean, historico: boolean}}
 */
export const blocosDaTela = (estado, agora) => {
  const fase = faseDaConsulta(estado.consulta, agora);
  return {
    destaque: fase === 'agora',
    agenda: estado.pendente,
    consulta: fase === 'antes' || fase === 'agora',
    envio: !estado.pendente,
    historico: estado.historico.length > 0,
  };
};
