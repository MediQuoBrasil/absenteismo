/**
 * @file Ações da médica e do admin sobre um caso (prompt 9 e 7.4; especificação 4 e 5; D1, D13, D17).
 *
 * - `caso.tipo` (médica, admin): confirma o tipo do documento ou corrige atestado ↔ declaração, com
 *   motivo. Confirmar o mesmo tipo só registra a conferência (tira o caso da fila "Possível
 *   declaração"); corrigir para declaração cancela a consulta marcada (`N`), salvo se outro caso ativo
 *   estiver ligado a ela, e para os lembretes; corrigir para atestado devolve o caso a "falta agendar".
 * - `saude.compareceu` e `saude.faltou` (médica): só depois do início da consulta; valem para todos os
 *   casos ligados ao mesmo agendamento (D13). A falta devolve os casos a "falta agendar" e os lembretes
 *   recomeçam no dia seguinte (D29); o agendamento fica `FALTOU` ou `REALIZADO`.
 * - `admin.encerrarCaso` (admin): saída de emergência (7.4), com motivo; cancela a consulta marcada
 *   pela mesma regra. Nada é apagado.
 *
 * Todas as ações recebem a versão do caso que a tela mostrou e recusam com `CASO_DESATUALIZADO` se
 * outra pessoa (ou o colaborador) mudou o caso no meio. ID de outra empresa ou inexistente → o mesmo
 * `NAO_ENCONTRADO` (D22). A situação só muda por `aplicarEvento` (30_Casos.gs).
 *
 * Cancelar a consulta: o estado é gravado primeiro, com "cancelamento pendente = N"; o `PATCH` ao
 * AgendaZap vem depois, fora do lock, e só então a pendência é limpa. Se o AgendaZap falhar, a
 * reconciliação repete (o horário da médica não fica preso e a tela da médica nunca trava).
 */

/** ID opaco do caso (D22): `k` + 15 hex. */
const PADRAO_ID_CASO = /^k[0-9a-f]{15}$/;

/** Tamanho máximo do motivo de uma ação da médica ou do admin. */
const MOTIVO_MAX = 300;

/**
 * Versão do caso enviada pela tela.
 * @param {unknown} valor
 * @returns {number}
 * @throws {ErroApp} REQUISICAO_INVALIDA.
 */
const lerVersaoDoCaso = (valor) => {
  if (!Number.isInteger(valor) || valor < 0) throw new ErroApp(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'versão do caso ausente');
  return /** @type {number} */ (valor);
};

/**
 * Motivo enviado pela tela (sem quebra de linha, até 300 caracteres).
 * @param {unknown} valor
 * @returns {string} '' quando vazio.
 */
const lerMotivo = (valor) => normalizarEspacos(typeof valor === 'string' ? valor : '').slice(0, MOTIVO_MAX);

/**
 * Caso pelo ID, no escopo da sessão (RH: a própria empresa; médica e admin: todas).
 * @param {ConfigSistema} config
 * @param {Sessao} sessao
 * @param {unknown} id
 * @returns {Caso & {linha: number}}
 * @throws {ErroApp} NAO_ENCONTRADO (inexistente, fora do formato ou de outra empresa: a mesma resposta).
 */
const lerCasoDaSessao = (config, sessao, id) => {
  const achado = typeof id === 'string' && PADRAO_ID_CASO.test(id)
    ? buscarPorChaveComEscopo(config, ABAS_ESTADO.CASOS, { empresa: sessao.empresa }, id) : null;
  if (!achado) throw new ErroApp(CODIGOS_ERRO.NAO_ENCONTRADO, 'caso inexistente ou fora do escopo');
  return casoDaLinha(achado);
};

/**
 * Recusa se o caso mudou desde que a tela o leu.
 * @param {Caso} caso
 * @param {number} versao
 * @returns {void}
 * @throws {ErroApp} CASO_DESATUALIZADO.
 */
const exigirVersaoDoCaso = (caso, versao) => {
  if (caso.versao !== versao) {
    throw new ErroApp(CODIGOS_ERRO.CASO_DESATUALIZADO, `caso ${caso.id}: versão ${caso.versao}, tela com ${versao}`);
  }
};

/**
 * Ator de uma sessão de equipe, para o histórico.
 * @param {Sessao} sessao
 * @returns {AtorCaso}
 */
const atorDaSessao = (sessao) => ({ papel: sessao.papel, quem: sessao.nome });

/**
 * Caso e situação da pessoa relidos (dentro do lock, é a leitura do momento da gravação).
 * @param {ConfigSistema} config
 * @param {Caso} caso
 * @returns {{situacao: SituacaoDaPessoa, atual: (Caso & {linha: number})}}
 * @throws {ErroApp} NAO_ENCONTRADO.
 */
const relerCasoEPessoa = (config, caso) => {
  const situacao = lerSituacaoDaPessoa(config, caso.empresa, caso.colaborador);
  const atual = situacao.casos.find((c) => c.id === caso.id);
  if (!atual) throw new ErroApp(CODIGOS_ERRO.NAO_ENCONTRADO, 'caso sumiu da aba Casos');
  return { situacao, atual };
};

/**
 * Agendamento atual de um caso (ou o mais recente ligado a ele).
 * @param {Caso} caso
 * @param {Agendamento[]} agendamentos Da pessoa.
 * @returns {Agendamento|null}
 */
const agendamentoDoCaso = (caso, agendamentos) => agendamentos.find((a) => a.id === caso.agendamentoAtual)
  || agendamentos.filter((a) => a.casos.includes(caso.id)).sort((a, b) => (b.criadoEm || 0) - (a.criadoEm || 0))[0]
  || null;

/**
 * Consulta que deve ser cancelada no AgendaZap quando o caso deixa de precisar dela (pura): o
 * agendamento atual, ATIVO, que ainda não começou, sem outro caso ativo ligado (D13).
 * @param {Caso} caso
 * @param {SituacaoDaPessoa} situacao
 * @param {number} agora
 * @returns {Agendamento|null}
 */
const consultaACancelar = (caso, situacao, agora) => {
  const ag = situacao.agendamentos.find((a) => a.id === caso.agendamentoAtual);
  if (!ag || ag.situacao !== SITUACOES_AGENDAMENTO.ATIVO || (inicioDoAgendamento(ag) ?? 0) <= agora) return null;
  const outros = situacao.casos.filter((c) => c.id !== caso.id && ag.casos.includes(c.id) && c.situacao === SITUACOES_CASO.AGENDADO);
  return outros.length === 0 ? ag : null;
};

/**
 * Registra no log de Eventos uma ação de equipe sobre um caso (com o CPF de quem fez e do colaborador).
 * Nunca leva CID, dias, texto do parecer ou dado lido.
 * @param {ContextoAutenticado} contexto
 * @param {Caso} caso
 * @param {{evento: string, resultado: string, detalhe?: string}} e
 * @returns {void}
 */
const registrarEventoEquipe = (contexto, caso, e) => {
  const { config, sessao } = contexto;
  const acesso = acessoDaSessao(config, sessao);
  const achada = buscarPorChaveComEscopo(config, ABAS_ESTADO.COLABORADORES, { empresa: caso.empresa }, caso.colaborador);
  registrarEvento(config, {
    cid: contexto.cid,
    instante: contexto.instante,
    empresa: caso.empresa,
    papel: sessao.papel,
    quem: sessao.nome,
    cpfQuem: acesso ? acesso.cpf : '',
    evento: e.evento,
    caso: caso.id,
    cpfColaborador: achada ? registroColaboradorDaLinha(achada).cpf : '',
    resultado: e.resultado,
    detalhe: e.detalhe,
  });
};

/**
 * Cancela no AgendaZap (`N`) a consulta já marcada como cancelada no sistema, e limpa a pendência
 * se der certo. Nunca lança: falhou, a pendência fica e a reconciliação repete.
 * @param {ContextoAutenticado} contexto
 * @param {Agendamento} ag
 * @param {string} nota Texto da nota no AgendaZap (sem dado de saúde).
 * @returns {boolean} Cancelado no AgendaZap.
 */
const cancelarConsultaNoAz = (contexto, ag, nota) => {
  const { config } = contexto;
  try {
    const r = cancelarAgendamentoAz(ag.hashAz, 'N', nota);
    registrarChamadaAz(contexto, 'PATCH /editar_agendamento (sistema)', r);
    if (r.resultado !== RESULTADOS_AZ.SUCESSO) {
      registrarFalha(config, {
        cid: contexto.cid, instante: contexto.instante, origem: 'servidor', etapa: 'caso/cancelar-consulta', codigo: 'CANCELAMENTO_PENDENTE', mensagem: r.motivo, tentativas: r.tentativas,
      });
      return false;
    }
    comLockDoScript('caso.cancelar-consulta', () => {
      const atual = lerSituacaoDaPessoa(config, ag.empresa, ag.colaborador).agendamentos
        .find((a) => a.id === ag.id && a.cancelamentoPendente === 'N');
      if (atual) gravarCasos(config, ag.empresa, { agendamentosAlterados: [{ ...atual, cancelamentoPendente: '' }] }, contexto.instante, contexto.cid);
    });
    invalidarHorarios(ag.empresa, [ag.dataHora.slice(0, 10)]);
    return true;
  } catch (erro) {
    logErroTecnico('caso', 'cancelamento da consulta sem confirmação', erro, { cid: contexto.cid });
    return false;
  }
};

/**
 * Aplica um evento que pode cancelar a consulta (é declaração, encerrar). Grava sob o lock, com o caso
 * relido; depois cancela no AgendaZap.
 * @param {ContextoAutenticado} contexto
 * @param {Caso} caso      Como lido antes do lock.
 * @param {number} versao
 * @param {EventoCaso} evento
 * @param {string} nota    Para o AgendaZap.
 * @returns {{caso: Caso, cancelada: Agendamento|null}}
 */
const aplicarEventoComConsulta = (contexto, caso, versao, evento, nota) => {
  const { config, sessao, instante } = contexto;
  const r = comLockDoScript('caso.evento', () => {
    const { situacao, atual } = relerCasoEPessoa(config, caso);
    exigirVersaoDoCaso(atual, versao);
    const ag = consultaACancelar(atual, situacao, instante);
    const { caso: novo, historico } = aplicarEvento(atual, evento, atorDaSessao(sessao), instante);
    const agendamentosAlterados = ag ? [{
      ...ag, situacao: SITUACOES_AGENDAMENTO.CANCELADO_SISTEMA, cancelamentoPendente: 'N', encerradoEm: instante,
    }] : [];
    gravarCasos(config, caso.empresa, {
      casosAlterados: [{ ...novo, linha: atual.linha }], agendamentosAlterados, historico: [{ caso: novo, historico }],
    }, instante, contexto.cid);
    return { caso: novo, cancelada: ag };
  });
  invalidarCachesDoCaso(caso.empresa, [caso.colaborador]);
  if (r.cancelada) cancelarConsultaNoAz(contexto, r.cancelada, nota);
  return r;
};

/* ───────────────────────── caso.tipo ───────────────────────── */

/**
 * O que confirmar ou corrigir o tipo faz (pura). `null` = só registra a conferência.
 * @param {Caso} caso
 * @param {'atestado'|'declaracao'} tipo
 * @returns {string|null} Evento (EVENTOS_CASO) ou `null`.
 * @throws {ErroApp} TRANSICAO_INVALIDA (encerrado; atestado concluído não vira declaração).
 */
const eventoDoTipo = (caso, tipo) => {
  const S = SITUACOES_CASO;
  if (caso.situacao === S.ENCERRADO) throw new ErroApp(CODIGOS_ERRO.TRANSICAO_INVALIDA, 'caso encerrado');
  const atual = caso.situacao === S.DECLARACAO ? 'declaracao' : 'atestado';
  if (tipo === atual) return null;
  if (caso.situacao === S.CONCLUIDO) throw new ErroApp(CODIGOS_ERRO.TRANSICAO_INVALIDA, 'caso concluído: o tipo não muda depois do parecer');
  return tipo === 'declaracao' ? EVENTOS_CASO.E_DECLARACAO : EVENTOS_CASO.E_ATESTADO;
};

/**
 * `caso.tipo` {caso, versao, tipo: 'atestado'|'declaracao', motivo}: confirma ou corrige o tipo.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {{situacao: string, tipoConfirmado: string, consultaCancelada: boolean}}
 */
const acaoCasoTipo = (dados, contexto) => {
  const { config, sessao, instante } = contexto;
  const tipo = dados.tipo === 'atestado' || dados.tipo === 'declaracao' ? dados.tipo : '';
  if (tipo === '') throw new ErroApp(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'tipo fora do formato');
  const versao = lerVersaoDoCaso(dados.versao);
  const motivo = lerMotivo(dados.motivo);
  const caso = lerCasoDaSessao(config, sessao, dados.caso);
  exigirVersaoDoCaso(caso, versao);
  const evento = eventoDoTipo(caso, tipo);
  if (evento === null) {
    const novo = comLockDoScript('caso.tipo', () => {
      const { atual } = relerCasoEPessoa(config, caso);
      exigirVersaoDoCaso(atual, versao);
      const alterado = {
        ...atual,
        tipoConfirmado: {
          tipo, por: sessao.nome, em: instante, motivo,
        },
        versao: atual.versao + 1,
        atualizadoEm: instante,
      };
      gravarCasos(config, caso.empresa, { casosAlterados: [alterado] }, instante, contexto.cid);
      return alterado;
    });
    invalidarCachesDoCaso(caso.empresa, [caso.colaborador]);
    registrarEventoEquipe(contexto, caso, { evento: 'Tipo do documento', resultado: `Confirmado: ${tipo}`, detalhe: motivo });
    return { situacao: novo.situacao, tipoConfirmado: tipo, consultaCancelada: false };
  }
  if (motivo === '') throw new ErroApp(CODIGOS_ERRO.DADOS_INVALIDOS, 'motivo obrigatório para mudar o tipo', { campos: { motivo: 'Informe o motivo da mudança.' } });
  const r = aplicarEventoComConsulta(contexto, caso, versao, { tipo: evento, motivo }, 'Cancelado pelo sistema: o documento é uma declaração de comparecimento');
  registrarEventoEquipe(contexto, caso, {
    evento: 'Tipo do documento', resultado: `Corrigido: ${tipo}`, detalhe: `${motivo}${r.cancelada ? ` · consulta de ${r.cancelada.dataHora} cancelada` : ''}`,
  });
  return { situacao: r.caso.situacao, tipoConfirmado: tipo, consultaCancelada: r.cancelada !== null };
};

/* ───────────────────────── Compareceu e faltou ───────────────────────── */

/**
 * Consulta do caso que já começou (pura): o agendamento atual, ATIVO, com início até agora.
 * @param {Caso} caso
 * @param {Agendamento[]} agendamentos
 * @param {number} agora
 * @returns {Agendamento}
 * @throws {ErroApp} TRANSICAO_INVALIDA (sem consulta ativa) ou CONSULTA_NAO_COMECOU.
 */
const consultaQueJaComecou = (caso, agendamentos, agora) => {
  const ag = agendamentos.find((a) => a.id === caso.agendamentoAtual);
  if (caso.situacao !== SITUACOES_CASO.AGENDADO || !ag || ag.situacao !== SITUACOES_AGENDAMENTO.ATIVO) {
    throw new ErroApp(CODIGOS_ERRO.TRANSICAO_INVALIDA, 'caso sem consulta marcada');
  }
  if ((inicioDoAgendamento(ag) ?? Infinity) > agora) throw new ErroApp(CODIGOS_ERRO.CONSULTA_NAO_COMECOU, `consulta em ${ag.dataHora}`);
  return ag;
};

/**
 * Registra o desfecho da consulta (compareceu ou faltou) em todos os casos ligados ao agendamento.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @param {'compareceu'|'faltou'} desfecho
 * @returns {{situacao: string, casos: number}}
 */
const registrarDesfechoDaConsulta = (dados, contexto, desfecho) => {
  const { config, sessao, instante } = contexto;
  const versao = lerVersaoDoCaso(dados.versao);
  const caso = lerCasoDaSessao(config, sessao, dados.caso);
  exigirVersaoDoCaso(caso, versao);
  const faltou = desfecho === 'faltou';
  const r = comLockDoScript('caso.consulta', () => {
    const { situacao, atual } = relerCasoEPessoa(config, caso);
    exigirVersaoDoCaso(atual, versao);
    const ag = consultaQueJaComecou(atual, situacao.agendamentos, instante);
    const evento = faltou ? { tipo: EVENTOS_CASO.FALTOU } : { tipo: EVENTOS_CASO.COMPARECEU, em: instante };
    const resultados = situacao.casos.filter((c) => ag.casos.includes(c.id) && c.situacao === SITUACOES_CASO.AGENDADO)
      .map((c) => ({ ...aplicarEvento(c, evento, atorDaSessao(sessao), instante), linha: c.linha }));
    const alterado = {
      ...ag, situacao: faltou ? SITUACOES_AGENDAMENTO.FALTOU : SITUACOES_AGENDAMENTO.REALIZADO, encerradoEm: instante,
    };
    gravarCasos(config, caso.empresa, {
      casosAlterados: resultados.map((x) => ({ ...x.caso, linha: x.linha })),
      agendamentosAlterados: [alterado],
      historico: resultados.map((x) => ({ caso: x.caso, historico: x.historico })),
    }, instante, contexto.cid);
    return { ag, casos: resultados.map((x) => x.caso) };
  });
  invalidarCachesDoCaso(caso.empresa, [caso.colaborador]);
  r.casos.forEach((c) => registrarEventoEquipe(contexto, c, {
    evento: faltou ? 'Faltou à consulta' : 'Compareceu à consulta', resultado: c.situacao, detalhe: r.ag.dataHora,
  }));
  const principal = r.casos.find((c) => c.id === caso.id);
  return { situacao: principal ? principal.situacao : caso.situacao, casos: r.casos.length };
};

/**
 * `saude.compareceu` {caso, versao}.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {{situacao: string, casos: number}}
 */
const acaoSaudeCompareceu = (dados, contexto) => registrarDesfechoDaConsulta(dados, contexto, 'compareceu');

/**
 * `saude.faltou` {caso, versao}.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {{situacao: string, casos: number}}
 */
const acaoSaudeFaltou = (dados, contexto) => registrarDesfechoDaConsulta(dados, contexto, 'faltou');

/* ───────────────────────── admin.encerrarCaso ───────────────────────── */

/**
 * `admin.encerrarCaso` {caso, versao, motivo}: saída de emergência (7.4). Motivo obrigatório.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {{situacao: string, consultaCancelada: boolean}}
 */
const acaoAdminEncerrarCaso = (dados, contexto) => {
  const { config, sessao } = contexto;
  const versao = lerVersaoDoCaso(dados.versao);
  const motivo = lerMotivo(dados.motivo);
  if (motivo === '') throw new ErroApp(CODIGOS_ERRO.DADOS_INVALIDOS, 'motivo obrigatório', { campos: { motivo: 'Informe o motivo.' } });
  const caso = lerCasoDaSessao(config, sessao, dados.caso);
  exigirVersaoDoCaso(caso, versao);
  const r = aplicarEventoComConsulta(contexto, caso, versao, { tipo: EVENTOS_CASO.ENCERRAR, motivo }, 'Cancelado pelo sistema: caso encerrado');
  registrarEventoEquipe(contexto, caso, {
    evento: 'Caso encerrado', resultado: SITUACOES_CASO.ENCERRADO, detalhe: `${motivo}${r.cancelada ? ` · consulta de ${r.cancelada.dataHora} cancelada` : ''}`,
  });
  return { situacao: r.caso.situacao, consultaCancelada: r.cancelada !== null };
};
