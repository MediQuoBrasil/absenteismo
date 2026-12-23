/**
 * @file Casos: modelo, transições puras e acesso às abas Casos, Agendamentos e Historico
 * (especificação 2.2 e 4; prompt 10).
 *
 * `aplicarEvento` é o único caminho para mudar a situação de um caso. É pura: recebe o caso, o
 * evento, quem age e o instante, e devolve o caso novo, a linha do histórico e os efeitos (cancelar
 * a consulta no AgendaZap, fila "Possível declaração"…), que quem chama executa. Evento fora da
 * tabela, papel sem permissão ou motivo faltando → TRANSICAO_INVALIDA. A tabela inteira da
 * especificação (4) já está aqui; as ações da API de cada evento chegam nos incrementos delas
 * (Incremento 3: envio, agendar, remarcar, cancelar e as mudanças da reconciliação).
 *
 * Situações: PENDENTE_AGENDAMENTO → AGENDADO → CONCLUIDO; ENCERRADO (admin); DECLARACAO.
 * "Aguardando parecer" e "Faltou" são etiquetas calculadas (D9), não situações.
 *
 * Abas: a leitura das linhas de uma pessoa usa `TextFinder` na coluna do colaborador (sem ler a aba
 * toda); a gravação é sempre dentro do lock, com as linhas relidas nele.
 */

/**
 * @readonly
 * @enum {string}
 */
const SITUACOES_CASO = Object.freeze({
  PENDENTE: 'PENDENTE_AGENDAMENTO',
  AGENDADO: 'AGENDADO',
  CONCLUIDO: 'CONCLUIDO',
  ENCERRADO: 'ENCERRADO',
  DECLARACAO: 'DECLARACAO',
});

/**
 * Eventos do caso (especificação 4). O texto vai para o histórico.
 * @readonly
 * @enum {string}
 */
const EVENTOS_CASO = Object.freeze({
  ENVIAR_PDF: 'Enviar PDF',
  ENVIAR_COM_CONSULTA: 'Enviar com consulta marcada',
  ENVIAR_LINK_ATESTADO: 'Enviar link (atestado)',
  ENVIAR_LINK_DECLARACAO: 'Enviar link (declaração)',
  AGENDAR: 'Agendar',
  REMARCAR: 'Remarcar',
  CANCELAR: 'Cancelar',
  CANCELADO_FORA: 'Cancelado no AgendaZap',
  FALTOU: 'Faltou',
  COMPARECEU: 'Compareceu',
  EMITIR_PARECER: 'Emitir parecer',
  NOVA_VERSAO_PARECER: 'Nova versão do parecer',
  E_DECLARACAO: 'É declaração',
  PARECER_DECLARACAO: 'Parecer de declaração',
  E_ATESTADO: 'É atestado',
  ENCERRAR: 'Encerrar',
});

/** Papel das rotinas do sistema (reconciliação, servidor lendo um link). */
const PAPEL_SISTEMA = 'SISTEMA';

/**
 * Efeitos que quem aplica o evento executa.
 * @readonly
 * @enum {string}
 */
const EFEITOS_CASO = Object.freeze({
  FILA_POSSIVEL_DECLARACAO: 'FILA_POSSIVEL_DECLARACAO',
  CANCELAR_CONSULTA_SE_UNICO: 'CANCELAR_CONSULTA_SE_UNICO',
});

/**
 * Tabela de transições (especificação 4): de onde, para onde e quem pode. `de: null` = caso novo;
 * `para: null` = mantém a situação. Valores de PAPEIS escritos aqui (ordem de carregamento dos arquivos).
 * @type {Readonly<Record<string, {de: Array<string|null>, para: string|null, papeis: string[], motivo?: boolean}>>}
 */
const TRANSICOES_CASO = Object.freeze({
  [EVENTOS_CASO.ENVIAR_PDF]: { de: [null], para: SITUACOES_CASO.PENDENTE, papeis: ['COLABORADOR'] },
  [EVENTOS_CASO.ENVIAR_COM_CONSULTA]: { de: [null], para: SITUACOES_CASO.AGENDADO, papeis: ['COLABORADOR'] },
  [EVENTOS_CASO.ENVIAR_LINK_ATESTADO]: { de: [null], para: SITUACOES_CASO.PENDENTE, papeis: ['COLABORADOR', PAPEL_SISTEMA] },
  [EVENTOS_CASO.ENVIAR_LINK_DECLARACAO]: { de: [null], para: SITUACOES_CASO.DECLARACAO, papeis: [PAPEL_SISTEMA] },
  [EVENTOS_CASO.AGENDAR]: { de: [SITUACOES_CASO.PENDENTE], para: SITUACOES_CASO.AGENDADO, papeis: ['COLABORADOR', PAPEL_SISTEMA] },
  [EVENTOS_CASO.REMARCAR]: { de: [SITUACOES_CASO.AGENDADO], para: null, papeis: ['COLABORADOR', PAPEL_SISTEMA] },
  [EVENTOS_CASO.CANCELAR]: { de: [SITUACOES_CASO.AGENDADO], para: SITUACOES_CASO.PENDENTE, papeis: ['COLABORADOR'] },
  [EVENTOS_CASO.CANCELADO_FORA]: { de: [SITUACOES_CASO.AGENDADO], para: SITUACOES_CASO.PENDENTE, papeis: [PAPEL_SISTEMA] },
  [EVENTOS_CASO.FALTOU]: { de: [SITUACOES_CASO.AGENDADO], para: SITUACOES_CASO.PENDENTE, papeis: ['MEDICA'] },
  [EVENTOS_CASO.COMPARECEU]: { de: [SITUACOES_CASO.AGENDADO], para: null, papeis: ['MEDICA'] },
  [EVENTOS_CASO.EMITIR_PARECER]: { de: [SITUACOES_CASO.AGENDADO], para: SITUACOES_CASO.CONCLUIDO, papeis: ['MEDICA'] },
  [EVENTOS_CASO.NOVA_VERSAO_PARECER]: { de: [SITUACOES_CASO.CONCLUIDO], para: null, papeis: ['MEDICA'] },
  [EVENTOS_CASO.E_DECLARACAO]: {
    de: [SITUACOES_CASO.PENDENTE, SITUACOES_CASO.AGENDADO], para: SITUACOES_CASO.DECLARACAO, papeis: ['MEDICA', 'ADMIN'], motivo: true,
  },
  [EVENTOS_CASO.PARECER_DECLARACAO]: { de: [SITUACOES_CASO.DECLARACAO], para: null, papeis: ['MEDICA'] },
  [EVENTOS_CASO.E_ATESTADO]: {
    de: [SITUACOES_CASO.DECLARACAO], para: SITUACOES_CASO.PENDENTE, papeis: ['MEDICA', 'ADMIN'], motivo: true,
  },
  [EVENTOS_CASO.ENCERRAR]: {
    de: [SITUACOES_CASO.PENDENTE, SITUACOES_CASO.AGENDADO], para: SITUACOES_CASO.ENCERRADO, papeis: ['ADMIN'], motivo: true,
  },
});

/**
 * @typedef {Object} Caso
 * @property {string} id
 * @property {string} empresa
 * @property {string} colaborador          ID do colaborador.
 * @property {string} situacao             Um de SITUACOES_CASO.
 * @property {'PDF'|'LINK'} origem
 * @property {string} plataforma           ID da plataforma ('' = PDF sem indício ou papel).
 * @property {string} arquivoId            ID do arquivo no Drive (nunca vai ao colaborador).
 * @property {string} sha256               Do arquivo gravado.
 * @property {string} hashCodigo           SHA-256 de `{plataforma}|{código}` do link ('' no PDF).
 * @property {number} enviadoEm
 * @property {string} indicioTipo          Do navegador do colaborador ('' sem indício): só põe na fila da médica.
 * @property {string} tipoServidor         Lido pelo servidor num link ('' enquanto não leu).
 * @property {Record<string, unknown>|null} tipoConfirmado
 * @property {'PENDENTE'|'OK'|'FALHA'} situacaoLeitura
 * @property {Record<string, unknown>|null} leitura
 * @property {Record<string, unknown>|null} correcao
 * @property {string} autenticidade
 * @property {string} motivoAutenticidade
 * @property {Record<string, unknown>|null} camadas
 * @property {string} origemAutenticidade
 * @property {number|null} primeiroAgendamentoEm
 * @property {string} agendamentoAtual     ID do agendamento ('' sem consulta marcada).
 * @property {number|null} consultaRealizadaEm
 * @property {number} faltas
 * @property {number} cancelamentos
 * @property {number|null} conflitoEm      Conflito de cadastro no AgendaZap (7.3).
 * @property {string} parecerVigente
 * @property {Record<string, unknown>|null} encerramento
 * @property {number} versao
 * @property {number|null} atualizadoEm
 */

/**
 * @typedef {Object} EventoCaso
 * @property {string} tipo           Um de EVENTOS_CASO.
 * @property {string} [agendamento]  Agendar, remarcar, enviar com consulta.
 * @property {Partial<Caso>} [novo]  Campos do caso novo (envio).
 * @property {string} [motivo]
 * @property {number} [inicioConsulta] Emitir parecer: só depois do início (D17).
 * @property {boolean} [diasPreenchidos] Emitir parecer: dias, início e fim preenchidos.
 * @property {string} [parecer]      Número do parecer.
 * @property {number} [em]           Compareceu: quando.
 */

/**
 * @typedef {Object} AtorCaso
 * @property {string} papel  COLABORADOR, MEDICA, ADMIN ou SISTEMA.
 * @property {string} quem   Nome ou rotina (para o histórico).
 */

/**
 * @typedef {Object} LinhaHistorico
 * @property {string} anterior   '' para caso novo.
 * @property {string} nova
 * @property {string} evento
 * @property {string} papel
 * @property {string} quem
 * @property {string} motivo
 */

/**
 * @typedef {Object} ResultadoEvento
 * @property {Caso} caso
 * @property {LinhaHistorico} historico
 * @property {string[]} efeitos  Valores de EFEITOS_CASO.
 */

/* ───────────────────────── Transições (puras) ───────────────────────── */

/**
 * Caso novo, vazio, com os campos do envio.
 * @param {Partial<Caso>} campos
 * @returns {Caso}
 */
const casoVazio = (campos) => ({
  id: '',
  empresa: '',
  colaborador: '',
  situacao: '',
  origem: 'PDF',
  plataforma: '',
  arquivoId: '',
  sha256: '',
  hashCodigo: '',
  enviadoEm: 0,
  indicioTipo: '',
  tipoServidor: '',
  tipoConfirmado: null,
  situacaoLeitura: 'PENDENTE',
  leitura: null,
  correcao: null,
  autenticidade: '',
  motivoAutenticidade: '',
  camadas: null,
  origemAutenticidade: '',
  primeiroAgendamentoEm: null,
  agendamentoAtual: '',
  consultaRealizadaEm: null,
  faltas: 0,
  cancelamentos: 0,
  conflitoEm: null,
  parecerVigente: '',
  encerramento: null,
  versao: 0,
  atualizadoEm: null,
  ...campos,
});

/**
 * Campos que mudam com cada evento (pura). Recebe o caso já com a situação nova.
 * @param {Caso} caso
 * @param {EventoCaso} evento
 * @param {AtorCaso} ator
 * @param {number} instante
 * @returns {{campos: Partial<Caso>, efeitos: string[]}}
 */
const camposDoEvento = (caso, evento, ator, instante) => {
  const E = EVENTOS_CASO;
  const agendar = () => ({
    agendamentoAtual: evento.agendamento,
    primeiroAgendamentoEm: caso.primeiroAgendamentoEm ?? instante,
    conflitoEm: null,
  });
  const tipo = (valor) => ({ tipoConfirmado: { tipo: valor, por: ator.quem, em: instante, motivo: evento.motivo } });
  switch (evento.tipo) {
    case E.ENVIAR_PDF:
      return { campos: {}, efeitos: caso.indicioTipo === 'declaracao' ? [EFEITOS_CASO.FILA_POSSIVEL_DECLARACAO] : [] };
    case E.ENVIAR_COM_CONSULTA:
      return {
        campos: agendar(),
        efeitos: caso.indicioTipo === 'declaracao' ? [EFEITOS_CASO.FILA_POSSIVEL_DECLARACAO] : [],
      };
    case E.AGENDAR:
    case E.REMARCAR:
      return { campos: agendar(), efeitos: [] };
    case E.CANCELAR:
    case E.CANCELADO_FORA:
      return { campos: { agendamentoAtual: '', cancelamentos: caso.cancelamentos + 1 }, efeitos: [] };
    case E.FALTOU:
      return { campos: { agendamentoAtual: '', faltas: caso.faltas + 1 }, efeitos: [] };
    case E.COMPARECEU:
      return { campos: { consultaRealizadaEm: evento.em ?? instante }, efeitos: [] };
    case E.EMITIR_PARECER:
      return {
        campos: { parecerVigente: evento.parecer, consultaRealizadaEm: caso.consultaRealizadaEm ?? evento.inicioConsulta },
        efeitos: [],
      };
    case E.NOVA_VERSAO_PARECER:
    case E.PARECER_DECLARACAO:
      return { campos: { parecerVigente: evento.parecer }, efeitos: [] };
    case E.E_DECLARACAO:
      return {
        campos: { ...tipo('declaracao'), agendamentoAtual: '' },
        efeitos: caso.agendamentoAtual ? [EFEITOS_CASO.CANCELAR_CONSULTA_SE_UNICO] : [],
      };
    case E.E_ATESTADO:
      return { campos: tipo('atestado'), efeitos: [] };
    case E.ENCERRAR:
      return {
        campos: { encerramento: { motivo: evento.motivo, por: ator.quem, em: instante }, agendamentoAtual: '' },
        efeitos: caso.agendamentoAtual ? [EFEITOS_CASO.CANCELAR_CONSULTA_SE_UNICO] : [],
      };
    default:
      return { campos: {}, efeitos: [] };
  }
};

/**
 * Aplica um evento a um caso (pura). Único caminho para mudar a situação.
 * @param {Caso|null} caso       `null` para os eventos de envio (caso novo; os campos vêm em `evento.novo`).
 * @param {EventoCaso} evento
 * @param {AtorCaso} ator
 * @param {number} instante
 * @returns {ResultadoEvento}
 * @throws {ErroApp} TRANSICAO_INVALIDA (evento desconhecido, situação, papel, motivo ou regra do parecer).
 */
const aplicarEvento = (caso, evento, ator, instante) => {
  const regra = TRANSICOES_CASO[evento.tipo];
  const recusar = (motivo) => new ErroApp(CODIGOS_ERRO.TRANSICAO_INVALIDA, `${evento.tipo}: ${motivo}`);
  if (!regra) throw recusar('evento desconhecido');
  const de = caso === null ? null : caso.situacao;
  if (!regra.de.includes(de)) throw recusar(`não sai de ${de === null ? '(novo)' : de}`);
  if (!regra.papeis.includes(ator.papel)) throw recusar(`papel ${ator.papel} sem permissão`);
  const motivo = normalizarEspacos(evento.motivo);
  if (regra.motivo && motivo === '') throw recusar('motivo obrigatório');
  if (evento.tipo === EVENTOS_CASO.EMITIR_PARECER) {
    if (!(typeof evento.inicioConsulta === 'number' && evento.inicioConsulta <= instante)) throw recusar('consulta ainda não começou (D17)');
    if (evento.diasPreenchidos !== true) throw recusar('dias, início e fim do atestado são obrigatórios');
  }
  if ([EVENTOS_CASO.AGENDAR, EVENTOS_CASO.REMARCAR, EVENTOS_CASO.ENVIAR_COM_CONSULTA].includes(evento.tipo)
    && !evento.agendamento) throw recusar('sem agendamento');
  const base = caso === null ? casoVazio(evento.novo || {}) : caso;
  const nova = regra.para === null ? base.situacao : regra.para;
  const comSituacao = { ...base, situacao: nova };
  const { campos, efeitos } = camposDoEvento(comSituacao, { ...evento, motivo }, ator, instante);
  return {
    caso: {
      ...comSituacao, ...campos, versao: base.versao + 1, atualizadoEm: instante,
    },
    historico: {
      anterior: de === null ? '' : de, nova, evento: evento.tipo, papel: ator.papel, quem: ator.quem, motivo,
    },
    efeitos,
  };
};

/* ───────────────────────── Linhas das abas (puras) ───────────────────────── */

/**
 * Número de uma célula (vazio → 0).
 * @param {unknown} celula
 * @returns {number}
 */
const numeroDaCelula = (celula) => (Number.isFinite(Number(celula)) ? Number(celula) : 0);

/**
 * JSON para célula (`null` → vazio).
 * @param {unknown} valor
 * @returns {string}
 */
const celulaJson = (valor) => (valor === null || valor === undefined ? '' : JSON.stringify(valor));

/**
 * Linha da aba Casos → caso (pura).
 * @param {LinhaTabela} linha
 * @returns {Caso & {linha: number}}
 */
const casoDaLinha = (linha) => {
  const v = linha.valores;
  const texto = (i) => String(v[i] ?? '');
  return {
    linha: linha.linha,
    id: texto(0),
    empresa: texto(1),
    colaborador: texto(2),
    situacao: texto(3),
    origem: texto(4) === 'LINK' ? 'LINK' : 'PDF',
    plataforma: texto(5),
    arquivoId: texto(6),
    sha256: texto(7),
    hashCodigo: texto(8),
    enviadoEm: instanteDaCelula(v[9]) ?? 0,
    indicioTipo: texto(10),
    tipoServidor: texto(11),
    tipoConfirmado: jsonDaCelula(v[12], null),
    situacaoLeitura: /** @type {'PENDENTE'|'OK'|'FALHA'} */ (texto(13) || 'PENDENTE'),
    leitura: jsonDaCelula(v[14], null),
    correcao: jsonDaCelula(v[15], null),
    autenticidade: texto(16),
    motivoAutenticidade: texto(17),
    camadas: jsonDaCelula(v[18], null),
    origemAutenticidade: texto(19),
    primeiroAgendamentoEm: instanteDaCelula(v[20]),
    agendamentoAtual: texto(21),
    consultaRealizadaEm: instanteDaCelula(v[22]),
    faltas: numeroDaCelula(v[23]),
    cancelamentos: numeroDaCelula(v[24]),
    conflitoEm: instanteDaCelula(v[25]),
    parecerVigente: texto(26),
    encerramento: jsonDaCelula(v[27], null),
    versao: numeroDaCelula(v[28]),
    atualizadoEm: instanteDaCelula(v[29]),
  };
};

/**
 * Caso → valores da linha da aba Casos (pura).
 * @param {Caso} c
 * @returns {unknown[]}
 */
const valoresDoCaso = (c) => [
  c.id, c.empresa, c.colaborador, c.situacao, c.origem, c.plataforma, c.arquivoId, c.sha256, c.hashCodigo,
  celulaData(c.enviadoEm || null), c.indicioTipo, c.tipoServidor, celulaJson(c.tipoConfirmado), c.situacaoLeitura,
  celulaJson(c.leitura), celulaJson(c.correcao), c.autenticidade, celulaSegura(c.motivoAutenticidade), celulaJson(c.camadas),
  c.origemAutenticidade, celulaData(c.primeiroAgendamentoEm), c.agendamentoAtual, celulaData(c.consultaRealizadaEm),
  c.faltas, c.cancelamentos, celulaData(c.conflitoEm), c.parecerVigente, celulaJson(c.encerramento), c.versao,
  celulaData(c.atualizadoEm),
];

/**
 * Situações de um agendamento (especificação 2.2).
 * @readonly
 * @enum {string}
 */
const SITUACOES_AGENDAMENTO = Object.freeze({
  ATIVO: 'ATIVO',
  CANCELADO_COLAB: 'CANCELADO_COLAB',
  REAGENDADO: 'REAGENDADO',
  CANCELADO_SISTEMA: 'CANCELADO_SISTEMA',
  CANCELADO_FORA: 'CANCELADO_FORA',
  REALIZADO: 'REALIZADO',
  FALTOU: 'FALTOU',
});

/**
 * @typedef {Object} Agendamento
 * @property {number} linha              0 enquanto não gravado.
 * @property {string} id
 * @property {string} empresa
 * @property {string[]} casos            Um ou mais (D13).
 * @property {string} colaborador
 * @property {number} servico
 * @property {number} atendente
 * @property {string} dataHora           `aaaa-mm-dd hh:mm` local.
 * @property {string} idAz
 * @property {string} hashAz
 * @property {string} situacao           Um de SITUACOES_AGENDAMENTO.
 * @property {string} chave              Idempotency-Key usada na criação.
 * @property {string} cancelamentoPendente 'A', 'R' ou 'N' enquanto o AgendaZap não confirmou o cancelamento.
 * @property {'SISTEMA'|'RECONCILIACAO'} origem
 * @property {number|null} criadoEm
 * @property {number|null} encerradoEm
 */

/**
 * Linha da aba Agendamentos → agendamento (pura).
 * @param {LinhaTabela} linha
 * @returns {Agendamento}
 */
const agendamentoDaLinha = (linha) => {
  const v = linha.valores;
  const texto = (i) => String(v[i] ?? '');
  const casos = jsonDaCelula(v[2], []);
  return {
    linha: linha.linha,
    id: texto(0),
    empresa: texto(1),
    casos: Array.isArray(casos) ? casos.map(String) : [],
    colaborador: texto(3),
    servico: numeroDaCelula(v[4]),
    atendente: numeroDaCelula(v[5]),
    dataHora: texto(6),
    idAz: texto(7),
    hashAz: texto(8),
    situacao: texto(9),
    chave: texto(10),
    cancelamentoPendente: texto(11),
    origem: texto(12) === 'RECONCILIACAO' ? 'RECONCILIACAO' : 'SISTEMA',
    criadoEm: instanteDaCelula(v[13]),
    encerradoEm: instanteDaCelula(v[14]),
  };
};

/**
 * Agendamento → valores da linha (pura). Data e hora ficam texto (a planilha não converte).
 * @param {Agendamento} a
 * @returns {unknown[]}
 */
const valoresDoAgendamento = (a) => [
  a.id, a.empresa, JSON.stringify(a.casos), a.colaborador, a.servico, a.atendente, celulaTextoFixo(a.dataHora),
  celulaTextoFixo(a.idAz), celulaTextoFixo(a.hashAz), a.situacao, celulaTextoFixo(a.chave), a.cancelamentoPendente, a.origem,
  celulaData(a.criadoEm), celulaData(a.encerradoEm),
];

/**
 * Linha da aba Historico (pura). A chave junta caso, instante e sequência (vários eventos no mesmo ms).
 * @param {Caso} caso
 * @param {LinhaHistorico} h
 * @param {number} instante
 * @param {number} sequencia
 * @param {string} cid
 * @returns {unknown[]}
 */
const valoresDoHistorico = (caso, h, instante, sequencia, cid) => [
  `${caso.id}|${instante}|${sequencia}`, caso.empresa, h.anterior, h.nova, h.evento, h.papel, celulaSegura(textoLog(h.quem)),
  celulaSegura(textoLog(h.motivo)), cid,
];

/**
 * ID opaco novo (D22): prefixo + 15 hex.
 * @param {string} prefixo 'k' (caso) ou 'g' (agendamento).
 * @returns {string}
 */
const novoIdOpaco = (prefixo) => `${prefixo}${tokenAleatorioHex().slice(0, 15)}`;

/**
 * Início da consulta (ms) de um agendamento.
 * @param {Agendamento} a
 * @returns {number|null}
 */
const inicioDoAgendamento = (a) => instanteDaDataHora(a.dataHora);

/**
 * Consulta marcada que ainda não começou (D13): agendamento ATIVO com início depois de agora.
 * @param {Agendamento[]} agendamentos Da pessoa.
 * @param {number} agora
 * @returns {Agendamento|null}
 */
const consultaFuturaAtiva = (agendamentos, agora) => agendamentos
  .filter((a) => a.situacao === SITUACOES_AGENDAMENTO.ATIVO && (inicioDoAgendamento(a) ?? 0) > agora)
  .sort((a, b) => a.dataHora.localeCompare(b.dataHora))[0] || null;

/* ───────────────────────── Leitura e gravação ───────────────────────── */

/**
 * @typedef {Object} SituacaoDaPessoa
 * @property {Array<Caso & {linha: number}>} casos
 * @property {Agendamento[]} agendamentos
 */

/**
 * Casos e agendamentos de um colaborador, achados com `TextFinder` na coluna dele (sem ler as abas
 * inteiras). Dentro do lock, é a leitura do momento da gravação.
 * @param {ConfigSistema} config
 * @param {string} empresa
 * @param {string} colaborador ID.
 * @returns {SituacaoDaPessoa}
 */
const lerSituacaoDaPessoa = (config, empresa, colaborador) => ({
  casos: buscarLinhasPorColunaComEscopo(config, ABAS_ESTADO.CASOS, { empresa }, 2, colaborador)
    .map(casoDaLinha).filter((c) => c.colaborador === colaborador),
  agendamentos: buscarLinhasPorColunaComEscopo(config, ABAS_ESTADO.AGENDAMENTOS, { empresa }, 3, colaborador)
    .map(agendamentoDaLinha).filter((a) => a.colaborador === colaborador),
});

/**
 * @typedef {Object} GravacaoCasos
 * @property {Caso[]} [casosNovos]
 * @property {Array<Caso & {linha: number}>} [casosAlterados]
 * @property {Agendamento[]} [agendamentosNovos]
 * @property {Agendamento[]} [agendamentosAlterados]
 * @property {Array<{caso: Caso, historico: LinhaHistorico}>} [historico]
 */

/**
 * Grava casos, agendamentos e histórico de uma empresa, em bloco. Chamar dentro do lock.
 * @param {ConfigSistema} config
 * @param {string} empresa
 * @param {GravacaoCasos} g
 * @param {number} instante
 * @param {string} cid
 * @returns {void}
 */
const gravarCasos = (config, empresa, g, instante, cid) => {
  const escopo = { empresa };
  if ((g.casosNovos || []).length > 0) anexarComEscopo(config, ABAS_ESTADO.CASOS, escopo, g.casosNovos.map(valoresDoCaso));
  if ((g.casosAlterados || []).length > 0) {
    regravarComEscopo(config, ABAS_ESTADO.CASOS, escopo, g.casosAlterados.map((c) => ({ linha: c.linha, valores: valoresDoCaso(c) })));
  }
  if ((g.agendamentosNovos || []).length > 0) {
    anexarComEscopo(config, ABAS_ESTADO.AGENDAMENTOS, escopo, g.agendamentosNovos.map(valoresDoAgendamento));
  }
  if ((g.agendamentosAlterados || []).length > 0) {
    regravarComEscopo(config, ABAS_ESTADO.AGENDAMENTOS, escopo, g.agendamentosAlterados
      .map((a) => ({ linha: a.linha, valores: valoresDoAgendamento(a) })));
  }
  if ((g.historico || []).length > 0) {
    anexarComEscopo(config, ABAS_ESTADO.HISTORICO, escopo, g.historico
      .map((h, i) => valoresDoHistorico(h.caso, h.historico, instante, i, cid)));
  }
};

/**
 * Chave de cache do estado do colaborador (escopo Script, sem dado de saúde; especificação 2.4).
 * @param {string} colaborador
 * @returns {string}
 */
const chaveEstadoColaborador = (colaborador) => `col:${colaborador}`;

/**
 * Tira do cache o que depende dos casos de uma pessoa: o estado dela e a versão da lista da empresa.
 * @param {string} empresa
 * @param {string[]} colaboradores
 * @returns {void}
 */
const invalidarCachesDoCaso = (empresa, colaboradores) => {
  cacheRemover([...new Set(colaboradores)].map(chaveEstadoColaborador));
  cacheNovaVersao(`lista:ver:${empresa}`, CACHE_LIMITES.TTL_MAX_S);
};
