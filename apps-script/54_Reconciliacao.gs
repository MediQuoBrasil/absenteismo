/**
 * @file Reconciliação com o AgendaZap, a cada 10 min (prompt 7.2; especificação 4). O webhook está
 * ocupado por outro sistema: a fonte é `GET /lista_agendamentos` dos serviços de consulta, com os
 * cancelados, numa janela de 2 h para trás até a janela de agendamento + 1 dia (bem abaixo do limite
 * de 60 dias).
 *
 * Em cada execução:
 *   1. repete os cancelamentos pendentes (remarcação cujo `R` falhou, cancelamento `A` ou `N` recusado);
 *   2. compara a lista com os agendamentos ATIVOS do sistema e decide (função pura `planejarReconciliacao`):
 *      - cancelado por fora → os casos ligados voltam a "falta agendar";
 *      - remarcado por fora (o nosso cancelado e um novo, desconhecido, com o mesmo telefone no mesmo
 *        serviço) → adota o novo; mais de um candidato → aviso ao admin e os casos voltam a pendentes;
 *      - mesmo agendamento com outro horário → adota o horário;
 *      - desconhecido e ativo cujo telefone é de uma única pessoa da empresa com atestado esperando
 *        agendamento → adota (recupera um POST aceito cuja gravação falhou, sem consulta fantasma);
 *      - desconhecido sem essa correspondência → aviso ao admin ("Agendamento feito por fora"), sem caso;
 *      - nosso cancelamento pendente que já aparece cancelado → limpa a pendência.
 *   3. grava tudo sob o lock (com as abas relidas nele) e deixa um resumo no log técnico, mesmo sem
 *      nada a fazer.
 * Pausa (`pausa.reconciliacao`): o gatilho roda, registra que está pausado e sai.
 */

/**
 * @readonly
 */
const RECONCILIACAO = Object.freeze({
  PROP_ULTIMA: 'RECONCILIACAO_ULTIMA',
  ANTES_MS: 2 * HORA_MS,
  ATRASO_AVISO_MS: 30 * 60 * 1000,
});

/**
 * @readonly
 * @enum {string}
 */
const ACOES_RECONCILIACAO = Object.freeze({
  CANCELADO_FORA: 'CANCELADO_FORA',
  HORARIO_MUDOU: 'HORARIO_MUDOU',
  ADOTAR_REMARCACAO: 'ADOTAR_REMARCACAO',
  REMARCACAO_AMBIGUA: 'REMARCACAO_AMBIGUA',
  ADOTAR: 'ADOTAR',
  FORA: 'FORA',
  CANCELAMENTO_CONFIRMADO: 'CANCELAMENTO_CONFIRMADO',
});

/**
 * Agendamento da lista do AgendaZap, normalizado.
 * @typedef {Object} AgendamentoAz
 * @property {string} empresa    Empresa dona do serviço de consulta.
 * @property {string} id
 * @property {string} hash
 * @property {string} dataHora   `aaaa-mm-dd hh:mm`.
 * @property {boolean} cancelado
 * @property {string} telefone   Só dígitos, com DDI.
 * @property {number} servico
 */

/**
 * @typedef {Object} AcaoReconciliacao
 * @property {string} tipo                Um de ACOES_RECONCILIACAO.
 * @property {string} [agendamento]       ID do nosso agendamento.
 * @property {AgendamentoAz} [az]         Agendamento do AgendaZap envolvido.
 * @property {string} [colaborador]       ID (adoção, fora).
 * @property {number} [candidatos]        Remarcação ambígua.
 */

/**
 * @typedef {Object} EntradaReconciliacao
 * @property {Agendamento[]} nossos                 Todas as linhas da aba Agendamentos.
 * @property {AgendamentoAz[]} deles                Listas dos serviços de consulta.
 * @property {Array<{id: string, empresa: string, telefone: string, ativo: boolean}>} colaboradores
 * @property {Set<string>} comPendencia             Colaboradores com caso PENDENTE_AGENDAMENTO.
 * @property {{de: number, ate: number}} janela
 */

/* ───────────────────────── Regras (puras) ───────────────────────── */

/**
 * Item de `/lista_agendamentos` → forma interna (pura).
 * @param {Record<string, any>} item
 * @param {string} empresa
 * @returns {AgendamentoAz}
 */
const agendamentoAzDaLista = (item, empresa) => ({
  empresa,
  id: String(item.id ?? ''),
  hash: String(item.hash ?? ''),
  dataHora: String(item.data_inicio ?? '').slice(0, 16),
  cancelado: String(item.cancelado ?? '').toUpperCase() === 'S',
  telefone: somenteDigitos(item.cliente && item.cliente.telefone),
  servico: Number(item.servico && item.servico.id) || 0,
});

/**
 * No modo teste, só os agendamentos dos telefones de `teste.telefones` entram na reconciliação: os
 * reais da agenda da médica não viram "feito por fora" nem são adotados nas planilhas de teste
 * (Incremento 8). Em produção, todos entram (pura).
 * @param {ConfigSistema} config
 * @param {AgendamentoAz[]} deles
 * @returns {AgendamentoAz[]}
 */
const consultasDoModo = (config, deles) => (config.teste.ativo
  ? deles.filter((d) => telefonePermitidoNoModo(config, d.telefone.replace(/^55(?=\d{11}$)/, '')))
  : deles);

/**
 * Decide o que a reconciliação muda (pura).
 * @param {EntradaReconciliacao} e
 * @returns {AcaoReconciliacao[]}
 */
const planejarReconciliacao = (e) => {
  const A = ACOES_RECONCILIACAO;
  const acoes = [];
  const conhecidos = new Set(e.nossos.map((a) => a.hashAz).filter(Boolean));
  const porHash = new Map(e.deles.map((az) => [az.hash, az]));
  const desconhecidos = e.deles.filter((az) => az.hash && !conhecidos.has(az.hash) && !az.cancelado);
  const usados = new Set();
  const telefoneDe = new Map(e.colaboradores.map((c) => [c.id, `55${c.telefone}`]));
  const naJanela = (dataHora) => {
    const t = instanteDaDataHora(dataHora);
    return t !== null && t >= e.janela.de && t <= e.janela.ate;
  };

  e.nossos.forEach((nosso) => {
    const az = porHash.get(nosso.hashAz);
    if (!az) return;
    if (nosso.cancelamentoPendente && az.cancelado) {
      acoes.push({ tipo: A.CANCELAMENTO_CONFIRMADO, agendamento: nosso.id });
      return;
    }
    if (nosso.situacao !== SITUACOES_AGENDAMENTO.ATIVO || !naJanela(nosso.dataHora)) return;
    if (az.cancelado) {
      const candidatos = desconhecidos.filter((d) => !usados.has(d.hash) && d.empresa === nosso.empresa
        && d.servico === az.servico && d.telefone !== '' && d.telefone === telefoneDe.get(nosso.colaborador));
      if (candidatos.length === 1) {
        usados.add(candidatos[0].hash);
        acoes.push({ tipo: A.ADOTAR_REMARCACAO, agendamento: nosso.id, az: candidatos[0] });
      } else if (candidatos.length > 1) {
        candidatos.forEach((c) => usados.add(c.hash));
        acoes.push({ tipo: A.REMARCACAO_AMBIGUA, agendamento: nosso.id, candidatos: candidatos.length });
      } else {
        acoes.push({ tipo: A.CANCELADO_FORA, agendamento: nosso.id });
      }
      return;
    }
    if (az.dataHora !== '' && az.dataHora !== nosso.dataHora) acoes.push({ tipo: A.HORARIO_MUDOU, agendamento: nosso.id, az });
  });

  desconhecidos.filter((az) => !usados.has(az.hash) && naJanela(az.dataHora)).forEach((az) => {
    const donos = e.colaboradores.filter((c) => c.ativo && c.empresa === az.empresa && `55${c.telefone}` === az.telefone);
    const comPendencia = donos.filter((c) => e.comPendencia.has(c.id));
    if (donos.length === 1 && comPendencia.length === 1) {
      acoes.push({ tipo: A.ADOTAR, colaborador: comPendencia[0].id, az });
    } else {
      acoes.push({ tipo: A.FORA, az, colaborador: donos.length === 1 ? donos[0].id : '' });
    }
  });
  return acoes;
};

/* ───────────────────────── Execução ───────────────────────── */

/** Ator das mudanças da reconciliação. */
const ATOR_RECONCILIACAO = Object.freeze({ papel: PAPEL_SISTEMA, quem: 'Reconciliação' });

/**
 * Repete os cancelamentos pendentes no AgendaZap; o que der certo é limpo sob o lock.
 * @param {ConfigSistema} config
 * @param {{cid: string, instante: number}} ctx
 * @returns {{repetidos: number, confirmados: number}}
 */
const repetirCancelamentosPendentes = (config, ctx) => {
  const pendentes = lerComEscopo(config, ABAS_ESTADO.AGENDAMENTOS, { empresa: ESCOPO_TODAS })
    .map(agendamentoDaLinha).filter((a) => STATUS_CANCELAMENTO_AZ.includes(a.cancelamentoPendente) && a.hashAz);
  const confirmados = pendentes.filter((a) => {
    const r = cancelarAgendamentoAz(a.hashAz, a.cancelamentoPendente, 'Cancelamento repetido pela reconciliação');
    registrarChamadaAz({ config, ...ctx }, `PATCH /editar_agendamento (repetição ${a.cancelamentoPendente})`, r);
    return r.resultado === RESULTADOS_AZ.SUCESSO;
  }).map((a) => a.id);
  if (confirmados.length > 0) {
    comLockDoScript('reconciliacao.cancelamentos', () => {
      const linhas = lerComEscopo(config, ABAS_ESTADO.AGENDAMENTOS, { empresa: ESCOPO_TODAS }).map(agendamentoDaLinha)
        .filter((a) => confirmados.includes(a.id) && a.cancelamentoPendente !== '');
      const porEmpresa = linhas.reduce((acc, a) => ({ ...acc, [a.empresa]: [...(acc[a.empresa] || []), { ...a, cancelamentoPendente: '' }] }), {});
      Object.keys(porEmpresa).forEach((empresa) => gravarCasos(config, empresa, { agendamentosAlterados: porEmpresa[empresa] }, ctx.instante, ctx.cid));
    });
  }
  return { repetidos: pendentes.length, confirmados: confirmados.length };
};

/**
 * Listas do AgendaZap dos serviços de consulta das empresas ativas.
 * @param {ConfigSistema} config
 * @param {{de: number, ate: number}} janela
 * @returns {{deles: AgendamentoAz[], semLista: string[]}}
 */
const listarConsultasAz = (config, janela) => {
  const deles = [];
  const semLista = [];
  Object.values(config.empresas).filter((e) => e.ativa && e.consulta.servico > 0).forEach((empresa) => {
    const lista = listarAgendamentosAz({
      periodo_inicio: dataHoraFiltroAz(janela.de),
      periodo_fim: dataHoraFiltroAz(janela.ate),
      tipo_data: 'agendamento',
      id_servico: empresa.consulta.servico,
      incluir_cancelados: 'S',
    });
    if (lista === null) semLista.push(empresa.id);
    else lista.forEach((item) => deles.push(agendamentoAzDaLista(item, empresa.id)));
  });
  return { deles, semLista };
};

/**
 * Aplica as ações sob o lock, com as abas relidas nele. Devolve as contagens e quem mudou.
 * @param {ConfigSistema} config
 * @param {AgendamentoAz[]} deles
 * @param {{de: number, ate: number}} janela
 * @param {{cid: string, instante: number}} ctx
 * @returns {{acoes: AcaoReconciliacao[], afetados: Array<{empresa: string, colaborador: string}>,
 *   eventos: Array<{empresa: string, tipo: string, detalhe: string}>}}
 */
const aplicarReconciliacao = (config, deles, janela, ctx) => comLockDoScript('reconciliacao.aplicar', () => {
  const todas = { empresa: ESCOPO_TODAS };
  const nossos = lerComEscopo(config, ABAS_ESTADO.AGENDAMENTOS, todas).map(agendamentoDaLinha);
  const casos = lerComEscopo(config, ABAS_ESTADO.CASOS, todas).map(casoDaLinha);
  const colaboradores = lerComEscopo(config, ABAS_ESTADO.COLABORADORES, todas).map(registroColaboradorDaLinha);
  const acoes = planejarReconciliacao({
    nossos,
    deles,
    colaboradores,
    comPendencia: new Set(casos.filter((c) => c.situacao === SITUACOES_CASO.PENDENTE).map((c) => c.colaborador)),
    janela,
  });
  if (acoes.length === 0) return { acoes, afetados: [], eventos: [] };

  const A = ACOES_RECONCILIACAO;
  const g = {
    casos: new Map(), agendamentosAlterados: new Map(), agendamentosNovos: [], historico: [], avisos: [], afetados: [],
  };
  const casoAtual = (id) => g.casos.get(id) || casos.find((c) => c.id === id);
  const mudarCasos = (ids, evento) => ids.map(casoAtual).filter((c) => c && TRANSICOES_CASO[evento.tipo].de.includes(c.situacao))
    .forEach((c) => {
      const r = aplicarEvento(c, evento, ATOR_RECONCILIACAO, ctx.instante);
      g.casos.set(c.id, { ...r.caso, linha: c.linha });
      g.historico.push({ caso: r.caso, historico: r.historico });
    });
  const novoAgendamento = (base, az, casosIds) => {
    const a = {
      linha: 0,
      id: novoIdOpaco('g'),
      empresa: base.empresa,
      casos: casosIds,
      colaborador: base.colaborador,
      servico: az.servico || base.servico,
      atendente: base.atendente,
      dataHora: az.dataHora,
      idAz: az.id,
      hashAz: az.hash,
      situacao: SITUACOES_AGENDAMENTO.ATIVO,
      chave: '',
      cancelamentoPendente: '',
      origem: 'RECONCILIACAO',
      criadoEm: ctx.instante,
      encerradoEm: null,
    };
    g.agendamentosNovos.push(a);
    return a;
  };
  const aviso = (empresa, tipo, colaborador, detalhe, chave) => g.avisos.push({
    empresa, destino: AVISO.DESTINO_ADMIN, tipo, colaborador, caso: '', detalhe, chave,
  });

  const eventos = [];
  acoes.forEach((acao) => {
    const nosso = nossos.find((a) => a.id === acao.agendamento);
    if (nosso) g.afetados.push({ empresa: nosso.empresa, colaborador: nosso.colaborador });
    if (acao.tipo !== A.CANCELAMENTO_CONFIRMADO) {
      eventos.push({
        empresa: nosso ? nosso.empresa : acao.az.empresa,
        tipo: acao.tipo,
        detalhe: [nosso ? `agendamento ${nosso.id} (${nosso.dataHora})` : '', acao.az ? `AgendaZap ${acao.az.id} (${acao.az.dataHora})` : '']
          .filter(Boolean).join(' → '),
      });
    }
    if (acao.tipo === A.CANCELAMENTO_CONFIRMADO) {
      g.agendamentosAlterados.set(nosso.id, { ...nosso, cancelamentoPendente: '' });
    } else if (acao.tipo === A.CANCELADO_FORA || acao.tipo === A.REMARCACAO_AMBIGUA) {
      g.agendamentosAlterados.set(nosso.id, { ...nosso, situacao: SITUACOES_AGENDAMENTO.CANCELADO_FORA, encerradoEm: ctx.instante });
      mudarCasos(nosso.casos, { tipo: EVENTOS_CASO.CANCELADO_FORA });
      if (acao.tipo === A.REMARCACAO_AMBIGUA) {
        aviso(nosso.empresa, TIPOS_AVISO.REMARCACAO_AMBIGUA, nosso.colaborador, `${acao.candidatos} agendamentos novos com o mesmo telefone depois do cancelamento de ${nosso.dataHora}`, `ambigua|${nosso.id}`);
      }
    } else if (acao.tipo === A.HORARIO_MUDOU) {
      g.agendamentosAlterados.set(nosso.id, { ...nosso, dataHora: acao.az.dataHora });
    } else if (acao.tipo === A.ADOTAR_REMARCACAO) {
      g.agendamentosAlterados.set(nosso.id, { ...nosso, situacao: SITUACOES_AGENDAMENTO.REAGENDADO, encerradoEm: ctx.instante });
      const ligados = nosso.casos.filter((id) => (casoAtual(id) || {}).situacao === SITUACOES_CASO.AGENDADO);
      const novo = novoAgendamento(nosso, acao.az, ligados);
      mudarCasos(ligados, { tipo: EVENTOS_CASO.REMARCAR, agendamento: novo.id });
    } else if (acao.tipo === A.ADOTAR) {
      const pendentes = casos.filter((c) => c.colaborador === acao.colaborador && c.situacao === SITUACOES_CASO.PENDENTE).map((c) => c.id);
      const consulta = config.empresas[acao.az.empresa].consulta;
      const novo = novoAgendamento({
        empresa: acao.az.empresa, colaborador: acao.colaborador, servico: consulta.servico, atendente: consulta.atendente,
      }, acao.az, pendentes);
      mudarCasos(pendentes, { tipo: EVENTOS_CASO.AGENDAR, agendamento: novo.id });
      g.afetados.push({ empresa: acao.az.empresa, colaborador: acao.colaborador });
    } else if (acao.tipo === A.FORA) {
      aviso(acao.az.empresa, TIPOS_AVISO.AGENDAMENTO_FORA, acao.colaborador, `Consulta em ${acao.az.dataHora} marcada fora do sistema`, `fora|${acao.az.hash}`);
    }
  });

  const empresas = new Set([
    ...[...g.casos.values()].map((c) => c.empresa), ...[...g.agendamentosAlterados.values()].map((a) => a.empresa),
    ...g.agendamentosNovos.map((a) => a.empresa),
  ]);
  empresas.forEach((empresa) => gravarCasos(config, empresa, {
    casosAlterados: [...g.casos.values()].filter((c) => c.empresa === empresa),
    agendamentosAlterados: [...g.agendamentosAlterados.values()].filter((a) => a.empresa === empresa),
    agendamentosNovos: g.agendamentosNovos.filter((a) => a.empresa === empresa),
    historico: g.historico.filter((h) => h.caso.empresa === empresa),
  }, ctx.instante, ctx.cid));
  gravarAvisos(config, g.avisos, ctx.instante);
  return { acoes, afetados: g.afetados, eventos };
});

/**
 * Uma execução completa. Devolve o resumo (para o log técnico e para quem rodar no editor).
 * @param {number} agora
 * @returns {Record<string, unknown>}
 */
const reconciliar = (agora) => {
  const config = obterConfig();
  if (config.pausas.reconciliacao) return { pausada: true };
  const ctx = { cid: Utilities.getUuid().toLowerCase(), instante: agora };
  const cancelamentos = repetirCancelamentosPendentes(config, ctx);
  const janela = { de: agora - RECONCILIACAO.ANTES_MS, ate: agora + ((config.agenda.janelaDias + 1) * 24 * HORA_MS) };
  const listadas = listarConsultasAz(config, janela);
  const deles = consultasDoModo(config, listadas.deles);
  const { semLista } = listadas;
  const { acoes, afetados, eventos } = aplicarReconciliacao(config, deles, janela, ctx);
  afetados.forEach(({ empresa, colaborador }) => invalidarCachesDoCaso(empresa, [colaborador]));
  if (afetados.length > 0) {
    [...new Set(afetados.map((x) => x.empresa))].forEach((empresa) => cacheRemover([`${AGENDA.PREFIXO_DATAS}${empresa}`]));
  }
  eventos.forEach((e) => registrarEvento(config, {
    cid: ctx.cid,
    instante: agora,
    empresa: e.empresa,
    papel: PAPEL_SISTEMA,
    quem: 'Reconciliação',
    cpfQuem: '',
    evento: `Reconciliação: ${e.tipo}`,
    resultado: 'Aplicada',
    detalhe: e.detalhe,
  }));
  PropertiesService.getScriptProperties().setProperty(RECONCILIACAO.PROP_ULTIMA, String(agora));
  const contar = (tipo) => acoes.filter((a) => a.tipo === tipo).length;
  const A = ACOES_RECONCILIACAO;
  return {
    conferidos: deles.length,
    semLista: semLista.join(',') || 'nenhuma',
    canceladosPorFora: contar(A.CANCELADO_FORA),
    remarcados: contar(A.ADOTAR_REMARCACAO) + contar(A.HORARIO_MUDOU),
    ambiguos: contar(A.REMARCACAO_AMBIGUA),
    adotados: contar(A.ADOTAR),
    fora: contar(A.FORA),
    cancelamentosRepetidos: cancelamentos.repetidos,
    cancelamentosConfirmados: cancelamentos.confirmados + contar(A.CANCELAMENTO_CONFIRMADO),
  };
};

/**
 * Gatilho de 10 em 10 minutos. Resumo no log técnico a cada execução, mesmo sem nada a fazer.
 * @returns {void}
 */
function gatilhoReconciliacao() {
  rodarTarefa('gatilhoReconciliacao', () => reconciliar(Date.now()));
}
