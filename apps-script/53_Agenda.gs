/**
 * @file Agenda do colaborador e o estado da tela dele (prompt 5.2 a 5.5 e 7.2; especificação 2.4, 4 e 5).
 *
 * Ações (todas com sessão de colaborador; empresa e pessoa vêm sempre da sessão):
 *   - `colab.estado`: histórico, pendência, consulta marcada e textos (nunca CID, dias, arquivo ou parecer).
 *   - `colab.datas`, `colab.horarios`: datas e horários livres do serviço de consulta DA EMPRESA DA
 *     SESSÃO, dentro da janela (padrão: de 1 h a 7 dias à frente). O navegador nunca vê URL, token ou
 *     IDs do AgendaZap.
 *   - `colab.agendar`, `colab.remarcar`, `colab.cancelar`.
 *
 * Agendar: confere de novo `/horarios` logo antes do POST, com `Idempotency-Key` estável por tentativa
 * (dois cliques → uma consulta). O POST fica fora do lock; a gravação, dentro, com a situação relida.
 * Se o POST deu certo e a gravação falhou, cancela o horário com `N` (sem consulta fantasma); se nem
 * isso der, a reconciliação adota o agendamento (54_Reconciliacao.gs). Recusa do AgendaZap por
 * cadastro (CPF ou telefone): o caso segue pendente, marcado com conflito, e RH e admin recebem aviso
 * (7.3). Nunca outro CPF.
 * Remarcar: cria o novo horário primeiro e só depois cancela o antigo com `R`; se o cancelamento
 * falhar, fica pendente e a reconciliação repete.
 * Cancelar: `A`; os casos ligados voltam a "falta agendar".
 *
 * Caches (escopo Script; `null` no get é caminho esperado):
 *   - `col:{colaborador}`: resumo sem dado de saúde (situação e envio dos casos, consultas ativas).
 *     TTL 6 h. Invalidação: toda gravação nos casos da pessoa (`invalidarCachesDoCaso`).
 *   - `dat:{empresa}`: datas disponíveis (60 s). `hor:{empresa}:{dia}`: horários livres (60 s).
 *     Invalidação: agendar, remarcar e cancelar. Quem garante a vaga é a rechecagem antes do POST.
 */

/**
 * @readonly
 */
const AGENDA = Object.freeze({
  TTL_ESTADO_S: 21600,
  TTL_HORARIOS_S: 60,
  PREFIXO_DATAS: 'dat:',
  PREFIXO_HORARIOS: 'hor:',
  DATAS_COM_HORARIO: 3,
  PADRAO_DATA: /^\d{4}-\d{2}-\d{2}$/,
  PADRAO_HORA: /^([01]\d|2[0-3]):[0-5]\d$/,
});

/**
 * @typedef {Object} JanelaAgenda
 * @property {number} de   ms: horário mais próximo aceito.
 * @property {number} ate  ms: horário mais distante aceito.
 */

/**
 * @typedef {Object} ConsultaTela
 * @property {string} dataHora     `aaaa-mm-dd hh:mm`.
 * @property {number} inicio       ms.
 * @property {number} fim          ms (início + duração da configuração).
 * @property {number} destaqueDe   ms: a partir de quando aparece "Sua consulta é agora".
 * @property {boolean} podeAlterar Remarcar e cancelar só antes do início.
 * @property {string} orientacao   Texto da configuração, com data, hora e médica.
 * @property {string} agoraTexto   Texto do destaque.
 */

/**
 * @typedef {Object} LinhaHistoricoColab
 * @property {string} data   `aaaa-mm-dd` do envio.
 * @property {'atestado'|'declaracao'} tipo
 * @property {''|'falta_agendar'|'encerrado'} marca
 */

/**
 * @typedef {Object} EstadoColaborador
 * @property {number} agora
 * @property {boolean} pendente        Há atestado esperando agendamento (painel de agenda primeiro).
 * @property {boolean} conflito        O último agendamento foi recusado pelo AgendaZap por cadastro.
 * @property {ConsultaTela|null} consulta
 * @property {LinhaHistoricoColab[]} historico
 * @property {boolean} primeiroEnvio   Nenhum envio ainda (aviso de privacidade antes do primeiro).
 * @property {{disponivel: boolean, antecedenciaMinutos: number, janelaDias: number}} agenda
 * @property {{privacidade: string, avisoCid: string}} textos
 */

/* ───────────────────────── Regras (puras) ───────────────────────── */

/**
 * Janela de agendamento a partir de agora (7.2).
 * @param {ConfigSistema} config
 * @param {number} agora
 * @returns {JanelaAgenda}
 */
const janelaDeAgenda = (config, agora) => ({
  de: agora + (config.agenda.antecedenciaMinutos * 60 * 1000),
  ate: agora + (config.agenda.janelaDias * 24 * HORA_MS),
});

/**
 * Datas `aaaa-mm-dd` dentro da janela (pura).
 * @param {string[]} datas
 * @param {JanelaAgenda} janela
 * @returns {string[]}
 */
const datasNaJanela = (datas, janela) => {
  const de = dataLocalIso(janela.de);
  const ate = dataLocalIso(janela.ate);
  return [...new Set(datas)].filter((d) => AGENDA.PADRAO_DATA.test(d) && d >= de && d <= ate).sort();
};

/**
 * Horários de um dia dentro da janela (pura).
 * @param {string} data
 * @param {string[]} horas `hh:mm`.
 * @param {JanelaAgenda} janela
 * @returns {string[]}
 */
const horariosNaJanela = (data, horas, janela) => [...new Set(horas)].filter((h) => {
  const instante = instanteDaDataHora(`${data} ${h}`);
  return instante !== null && instante >= janela.de && instante <= janela.ate;
}).sort();

/**
 * Meses `aaaa-mm` que a janela atravessa (para `/datas-disponiveis`).
 * @param {JanelaAgenda} janela
 * @returns {string[]}
 */
const mesesDaJanela = (janela) => [...new Set([dataLocalIso(janela.de), dataLocalIso(janela.ate)].map((d) => d.slice(0, 7)))];

/**
 * Horário pedido pelo navegador, validado.
 * @param {Record<string, unknown>} dados
 * @returns {{data: string, hora: string, dataHora: string}}
 * @throws {ErroApp} REQUISICAO_INVALIDA.
 */
const lerHorarioPedido = (dados) => {
  const data = typeof dados.data === 'string' ? dados.data : '';
  const hora = typeof dados.hora === 'string' ? dados.hora : '';
  if (!AGENDA.PADRAO_DATA.test(data) || !dataIsoValida(data) || !AGENDA.PADRAO_HORA.test(hora)) {
    throw new ErroApp(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'horário fora do formato');
  }
  return { data, hora, dataHora: `${data} ${hora}` };
};

/**
 * Idempotency-Key estável por tentativa lógica (pura). Muda depois de um cancelamento ou falta, para
 * o mesmo horário poder ser marcado de novo; dois cliques na mesma tentativa usam a mesma chave.
 * @param {'ag'|'re'} prefixo
 * @param {string} referencia   ID do caso (agendar) ou do agendamento (remarcar).
 * @param {number} rodada       Cancelamentos + faltas do caso (agendar) ou 0.
 * @param {string} dataHora
 * @returns {string}
 */
const chaveIdempotenciaAgenda = (prefixo, referencia, rodada, dataHora) => `${prefixo}-${referencia}-${rodada}-${dataHora.replace(' ', 'T').replace(':', '')}`;

/**
 * Preenche `{chave}` de um texto da configuração (pura).
 * @param {string} texto
 * @param {Record<string, string>} valores
 * @returns {string}
 */
const preencherTexto = (texto, valores) => String(texto).replace(/\{(\w+)\}/g, (inteiro, chave) => (
  Object.prototype.hasOwnProperty.call(valores, chave) ? valores[chave] : inteiro));

/**
 * Nome da médica para a orientação: o primeiro acesso de médica ativo da aba Acessos.
 * @param {ConfigSistema} config
 * @returns {string} '' se não houver (a verificação avisa).
 */
const nomeDaMedica = (config) => {
  const medica = config.acessos.find((a) => a.ativo && a.papel === PAPEIS.MEDICA);
  return medica ? medica.nome : '';
};

/**
 * @typedef {Object} ResumoColaborador
 * @property {Array<{e: number, s: string, f: boolean}>} c  Casos: envio, situação, conflito de cadastro.
 * @property {string[]} a                                   Consultas ATIVAS (`aaaa-mm-dd hh:mm`).
 */

/**
 * Resumo para o cache, sem dado de saúde (pura).
 * @param {SituacaoDaPessoa} situacao
 * @returns {ResumoColaborador}
 */
const resumoDaPessoa = (situacao) => ({
  c: situacao.casos.map((c) => ({ e: c.enviadoEm, s: c.situacao, f: c.conflitoEm !== null }))
    .sort((x, y) => y.e - x.e),
  a: situacao.agendamentos.filter((a) => a.situacao === SITUACOES_AGENDAMENTO.ATIVO).map((a) => a.dataHora).sort(),
});

/**
 * Consulta a mostrar: a ATIVA mais próxima que ainda não terminou (pura).
 * @param {ConfigSistema} config
 * @param {string[]} ativas
 * @param {number} agora
 * @returns {ConsultaTela|null}
 */
const consultaParaTela = (config, ativas, agora) => {
  const duracao = config.consulta.duracaoMinutos * 60 * 1000;
  const proxima = ativas
    .map((dataHora) => ({ dataHora, inicio: instanteDaDataHora(dataHora) }))
    .filter((c) => c.inicio !== null && c.inicio + duracao > agora)
    .sort((a, b) => a.inicio - b.inicio)[0];
  if (!proxima) return null;
  const medica = nomeDaMedica(config) || 'do trabalho';
  const valores = {
    data: dataBr(proxima.dataHora.slice(0, 10)).slice(0, 5), hora: proxima.dataHora.slice(11), medica,
  };
  return {
    dataHora: proxima.dataHora,
    inicio: proxima.inicio,
    fim: proxima.inicio + duracao,
    destaqueDe: proxima.inicio - (config.consulta.destaqueAntesMinutos * 60 * 1000),
    podeAlterar: proxima.inicio > agora,
    orientacao: preencherTexto(config.textos.orientacao_consulta, valores),
    agoraTexto: preencherTexto(config.textos.consulta_agora, valores),
  };
};

/**
 * Estado da tela do colaborador a partir do resumo (pura).
 * @param {ConfigSistema} config
 * @param {string} empresa
 * @param {ResumoColaborador} resumo
 * @param {number} agora
 * @returns {EstadoColaborador}
 */
const montarEstadoColaborador = (config, empresa, resumo, agora) => {
  const S = SITUACOES_CASO;
  const pendentes = resumo.c.filter((c) => c.s === S.PENDENTE);
  const consulta = config.empresas[empresa] ? config.empresas[empresa].consulta : { servico: 0, atendente: 0 };
  return {
    agora,
    pendente: pendentes.length > 0,
    conflito: pendentes.some((c) => c.f),
    consulta: consultaParaTela(config, resumo.a, agora),
    historico: resumo.c.map((c) => ({
      data: dataLocalIso(c.e),
      tipo: c.s === S.DECLARACAO ? 'declaracao' : 'atestado',
      marca: (c.s === S.PENDENTE && 'falta_agendar') || (c.s === S.ENCERRADO && 'encerrado') || '',
    })),
    primeiroEnvio: resumo.c.length === 0,
    agenda: {
      disponivel: consulta.servico > 0 && consulta.atendente > 0,
      antecedenciaMinutos: config.agenda.antecedenciaMinutos,
      janelaDias: config.agenda.janelaDias,
    },
    textos: { privacidade: config.textos.privacidade, avisoCid: config.textos.aviso_cid },
  };
};

/* ───────────────────────── Leitura ───────────────────────── */

/**
 * Estado do colaborador: do cache ou da planilha. Com a situação já lida (depois de gravar), usa
 * ela e atualiza o cache.
 * @param {ConfigSistema} config
 * @param {Sessao} sessao
 * @param {number} agora
 * @param {SituacaoDaPessoa} [situacao]
 * @returns {EstadoColaborador}
 */
const estadoDoColaborador = (config, sessao, agora, situacao) => {
  const chave = chaveEstadoColaborador(sessao.pessoa);
  let resumo = situacao ? null : cacheLerJson(chave);
  if (resumo === null) {
    resumo = resumoDaPessoa(situacao || lerSituacaoDaPessoa(config, sessao.empresa, sessao.pessoa));
    cacheGravarJson(chave, resumo, AGENDA.TTL_ESTADO_S);
  }
  return montarEstadoColaborador(config, sessao.empresa, resumo, agora);
};

/**
 * Colaborador da sessão (nome, CPF e telefone para o AgendaZap e o log).
 * @param {ConfigSistema} config
 * @param {Sessao} sessao
 * @returns {RegistroColaborador}
 * @throws {ErroApp} SESSAO_INVALIDA se a linha não for mais dele ou estiver inativa.
 */
const colaboradorDaSessao = (config, sessao) => {
  const achada = buscarPorChaveComEscopo(config, ABAS_ESTADO.COLABORADORES, { empresa: sessao.empresa }, sessao.pessoa);
  const registro = achada ? registroColaboradorDaLinha(achada) : null;
  if (!registro || !registro.ativo || registro.empresa !== sessao.empresa) {
    throw new ErroApp(CODIGOS_ERRO.SESSAO_INVALIDA, 'colaborador da sessão inexistente ou inativo');
  }
  return registro;
};

/**
 * Serviço e atendente da consulta da empresa da sessão.
 * @param {ConfigSistema} config
 * @param {string} empresa
 * @returns {{servico: number, atendente: number}}
 * @throws {ErroApp} AGENDA_INDISPONIVEL se não configurados.
 */
const consultaDaEmpresa = (config, empresa) => {
  const e = config.empresas[empresa];
  if (!e || e.consulta.servico === 0 || e.consulta.atendente === 0) {
    throw new ErroApp(CODIGOS_ERRO.AGENDA_INDISPONIVEL, `empresa ${empresa} sem serviço ou atendente da consulta`);
  }
  return e.consulta;
};

/**
 * Datas livres na janela (cache de 60 s).
 * @param {ConfigSistema} config
 * @param {string} empresa
 * @param {JanelaAgenda} janela
 * @returns {string[]}
 * @throws {ErroApp} AGENDA_INDISPONIVEL se o AgendaZap não responder.
 */
const datasLivres = (config, empresa, janela) => {
  const chave = `${AGENDA.PREFIXO_DATAS}${empresa}`;
  let datas = cacheLerJson(chave);
  if (datas === null) {
    const { servico, atendente } = consultaDaEmpresa(config, empresa);
    const porMes = mesesDaJanela(janela).map((mes) => datasDisponiveisAz(servico, atendente, mes));
    if (porMes.some((d) => d === null)) throw new ErroApp(CODIGOS_ERRO.AGENDA_INDISPONIVEL, 'AgendaZap sem datas');
    datas = porMes.flat();
    cacheGravarJson(chave, datas, AGENDA.TTL_HORARIOS_S);
  }
  return datasNaJanela(datas, janela);
};

/**
 * Horários livres de um dia na janela. `fresco` ignora o cache (rechecagem antes do POST).
 * @param {ConfigSistema} config
 * @param {string} empresa
 * @param {string} data
 * @param {JanelaAgenda} janela
 * @param {boolean} [fresco]
 * @returns {string[]}
 * @throws {ErroApp} AGENDA_INDISPONIVEL.
 */
const horariosLivres = (config, empresa, data, janela, fresco = false) => {
  const chave = `${AGENDA.PREFIXO_HORARIOS}${empresa}:${data}`;
  let horas = fresco ? null : cacheLerJson(chave);
  if (horas === null) {
    const { servico, atendente } = consultaDaEmpresa(config, empresa);
    horas = horariosAz(servico, atendente, data);
    if (horas === null) throw new ErroApp(CODIGOS_ERRO.AGENDA_INDISPONIVEL, 'AgendaZap sem horários');
    cacheGravarJson(chave, horas, AGENDA.TTL_HORARIOS_S);
  }
  return horariosNaJanela(data, horas, janela);
};

/**
 * Tira do cache as datas e os horários de um dia (depois de agendar, remarcar ou cancelar).
 * @param {string} empresa
 * @param {string[]} datas `aaaa-mm-dd`.
 * @returns {void}
 */
const invalidarHorarios = (empresa, datas) => {
  cacheRemover([`${AGENDA.PREFIXO_DATAS}${empresa}`, ...datas.map((d) => `${AGENDA.PREFIXO_HORARIOS}${empresa}:${d}`)]);
};

/* ───────────────────────── Log ───────────────────────── */

/**
 * Evento de negócio do colaborador.
 * @param {ContextoAutenticado} contexto
 * @param {RegistroColaborador} colaborador
 * @param {{evento: string, caso?: string, resultado: string, detalhe?: string}} e
 * @returns {void}
 */
const registrarEventoColaborador = (contexto, colaborador, e) => registrarEvento(contexto.config, {
  cid: contexto.cid,
  instante: contexto.instante,
  empresa: colaborador.empresa,
  papel: PAPEIS.COLABORADOR,
  quem: colaborador.nome,
  cpfQuem: colaborador.cpf,
  evento: e.evento,
  caso: e.caso,
  cpfColaborador: colaborador.cpf,
  resultado: e.resultado,
  detalhe: e.detalhe,
});

/**
 * Chamada de escrita ao AgendaZap na aba Integracoes (rota sem dado pessoal).
 * @param {ContextoAutenticado|{config: ConfigSistema, cid: string, instante: number}} contexto
 * @param {string} rota
 * @param {ResultadoAgendamento} r
 * @returns {void}
 */
const registrarChamadaAz = (contexto, rota, r) => registrarIntegracao(contexto.config, {
  cid: contexto.cid,
  instante: contexto.instante,
  sistema: 'AgendaZap',
  rota,
  status: r.status,
  ms: r.ms,
  tentativas: r.tentativas,
  resultado: r.resultado,
  erro: r.resultado === RESULTADOS_AZ.SUCESSO ? '' : r.motivo,
});

/* ───────────────────────── Criação no AgendaZap ───────────────────────── */

/**
 * Recusa do AgendaZap ao criar → erro para o colaborador, com o efeito de cada caso (7.3).
 * Conflito de cadastro (CPF ou telefone recusados) marca os casos pendentes e avisa RH e admin.
 * @param {ContextoAutenticado} contexto
 * @param {RegistroColaborador} colaborador
 * @param {ResultadoAgendamento} r
 * @param {{data: string}} alvo
 * @param {JanelaAgenda} janela
 * @returns {ErroApp}
 */
const erroDaCriacao = (contexto, colaborador, r, alvo, janela) => {
  const { config } = contexto;
  if (r.resultado === RESULTADOS_AZ.HORARIO) {
    invalidarHorarios(colaborador.empresa, [alvo.data]);
    let horarios = [];
    try {
      horarios = horariosLivres(config, colaborador.empresa, alvo.data, janela, true);
    } catch (erro) {
      logTecnico('warn', 'agenda', 'sem horários depois da recusa', { cid: contexto.cid });
    }
    return new ErroApp(CODIGOS_ERRO.HORARIO_INDISPONIVEL, r.motivo, { data: alvo.data, horarios });
  }
  if (r.resultado === RESULTADOS_AZ.TRANSITORIO) {
    registrarFalha(config, {
      cid: contexto.cid, instante: contexto.instante, origem: 'servidor', etapa: 'agenda/criar', codigo: CODIGOS_ERRO.AGENDA_INDISPONIVEL, mensagem: r.motivo, tentativas: r.tentativas,
    });
    return new ErroApp(CODIGOS_ERRO.AGENDA_INDISPONIVEL, r.motivo);
  }
  marcarConflitoDeCadastro(contexto, colaborador, r);
  return new ErroApp(CODIGOS_ERRO.CONFLITO_CADASTRO, r.motivo);
};

/**
 * Conflito de cadastro (7.3): marca os casos pendentes (sem mudar a situação), registra a falha com
 * o retorno da API e avisa RH e admin. A saída é corrigir o cadastro, nunca usar outro CPF.
 * @param {ContextoAutenticado} contexto
 * @param {RegistroColaborador} colaborador
 * @param {ResultadoAgendamento} r
 * @returns {void}
 */
const marcarConflitoDeCadastro = (contexto, colaborador, r) => {
  const { config, instante, cid } = contexto;
  registrarFalha(config, {
    cid, instante, origem: 'servidor', etapa: 'agenda/criar', codigo: CODIGOS_ERRO.CONFLITO_CADASTRO, mensagem: r.motivo, tentativas: r.tentativas,
  });
  comLockDoScript('agenda.conflito', () => {
    const situacao = lerSituacaoDaPessoa(config, colaborador.empresa, colaborador.id);
    const alterados = situacao.casos.filter((c) => c.situacao === SITUACOES_CASO.PENDENTE)
      .map((c) => ({ ...c, conflitoEm: instante, atualizadoEm: instante }));
    gravarCasos(config, colaborador.empresa, { casosAlterados: alterados }, instante, cid);
    const detalhe = 'O agendamento não foi possível com os dados do cadastro (CPF ou telefone). Confira o cadastro';
    gravarAvisos(config, [AVISO.DESTINO_RH, AVISO.DESTINO_ADMIN].map((destino) => ({
      empresa: colaborador.empresa,
      destino,
      tipo: TIPOS_AVISO.CONFLITO_CADASTRO,
      colaborador: colaborador.id,
      caso: alterados.map((c) => c.id).join(','),
      detalhe,
      chave: `conflito|${destino}|${colaborador.id}|${dataLocalIso(instante)}`,
    })), instante);
  });
  invalidarCachesDoCaso(colaborador.empresa, [colaborador.id]);
  registrarEventoColaborador(contexto, colaborador, { evento: 'Conflito de cadastro', resultado: 'AgendaZap recusou', detalhe: r.motivo });
};

/**
 * Confere o horário pedido (janela e `/horarios` sem cache) antes do POST.
 * @param {ContextoAutenticado} contexto
 * @param {{data: string, hora: string, dataHora: string}} alvo
 * @param {JanelaAgenda} janela
 * @returns {void}
 * @throws {ErroApp} HORARIO_INDISPONIVEL (com os horários que restam).
 */
const conferirHorarioLivre = (contexto, alvo, janela) => {
  const inicio = instanteDaDataHora(alvo.dataHora);
  const empresa = contexto.sessao.empresa;
  if (inicio === null || inicio < janela.de || inicio > janela.ate) {
    throw new ErroApp(CODIGOS_ERRO.HORARIO_INDISPONIVEL, 'fora da janela', { data: alvo.data, horarios: [] });
  }
  const livres = horariosLivres(contexto.config, empresa, alvo.data, janela, true);
  if (!livres.includes(alvo.hora)) throw new ErroApp(CODIGOS_ERRO.HORARIO_INDISPONIVEL, 'horário ocupado', { data: alvo.data, horarios: livres });
};

/**
 * Cria a consulta no AgendaZap com os dados do próprio colaborador.
 * @param {ContextoAutenticado} contexto
 * @param {RegistroColaborador} colaborador
 * @param {string} dataHora
 * @param {string} chave
 * @param {string} rota  Para a aba Integracoes ('POST /agendamentos (agendar|remarcar)').
 * @returns {ResultadoAgendamento}
 * @throws {ErroApp} AGENDA_INDISPONIVEL no modo teste com telefone fora da lista.
 */
const criarConsultaAz = (contexto, colaborador, dataHora, chave, rota) => {
  const { config } = contexto;
  if (!telefonePermitidoNoModo(config, colaborador.telefone)) {
    throw new ErroApp(CODIGOS_ERRO.AGENDA_INDISPONIVEL, 'modo teste: telefone fora de teste.telefones');
  }
  const { servico, atendente } = consultaDaEmpresa(config, colaborador.empresa);
  const r = criarAgendamentoAz({
    servico, atendente, dataHora, nome: colaborador.nome, telefone: colaborador.telefone, cpf: colaborador.cpf, chave,
  });
  registrarChamadaAz(contexto, rota, r);
  return r;
};

/**
 * Cancela no AgendaZap um horário que o sistema criou e não conseguiu gravar (ou que sobrou de uma
 * corrida). Nunca lança: falhou, a reconciliação adota ou avisa o admin.
 * @param {ContextoAutenticado} contexto
 * @param {string} hash
 * @param {string} motivo
 * @returns {void}
 */
const desfazerConsultaAz = (contexto, hash, motivo) => {
  try {
    const r = cancelarAgendamentoAz(hash, 'N', motivo);
    registrarChamadaAz(contexto, 'PATCH /editar_agendamento (desfazer)', r);
  } catch (erro) {
    logErroTecnico('agenda', 'falha ao desfazer consulta criada', erro, { cid: contexto.cid });
  }
};

/* ───────────────────────── Ações ───────────────────────── */

/**
 * `colab.estado`.
 * @param {Record<string, unknown>} _dados
 * @param {ContextoAutenticado} contexto
 * @returns {EstadoColaborador}
 */
const acaoColabEstado = (_dados, contexto) => estadoDoColaborador(contexto.config, contexto.sessao, contexto.instante);

/**
 * Exige um caso esperando agendamento ou uma consulta que ainda pode ser remarcada.
 * @param {ContextoAutenticado} contexto
 * @returns {void}
 * @throws {ErroApp} SEM_PENDENCIA.
 */
const exigirAgendaAberta = (contexto) => {
  const estado = estadoDoColaborador(contexto.config, contexto.sessao, contexto.instante);
  if (!estado.pendente && !(estado.consulta && estado.consulta.podeAlterar)) {
    throw new ErroApp(CODIGOS_ERRO.SEM_PENDENCIA, 'agenda pedida sem pendência nem consulta a remarcar');
  }
};

/**
 * `colab.datas`: datas livres na janela e os horários da primeira que tiver algum.
 * @param {Record<string, unknown>} _dados
 * @param {ContextoAutenticado} contexto
 * @returns {{datas: string[], primeira: {data: string, horarios: string[]}|null}}
 */
const acaoColabDatas = (_dados, contexto) => {
  exigirAgendaAberta(contexto);
  const janela = janelaDeAgenda(contexto.config, contexto.instante);
  const empresa = contexto.sessao.empresa;
  const datas = datasLivres(contexto.config, empresa, janela);
  const vazias = new Set();
  let primeira = null;
  datas.slice(0, AGENDA.DATAS_COM_HORARIO).some((data) => {
    const horarios = horariosLivres(contexto.config, empresa, data, janela);
    if (horarios.length === 0) {
      vazias.add(data);
      return false;
    }
    primeira = { data, horarios };
    return true;
  });
  return { datas: datas.filter((d) => !vazias.has(d)), primeira };
};

/**
 * `colab.horarios` {data}.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {{data: string, horarios: string[]}}
 */
const acaoColabHorarios = (dados, contexto) => {
  const data = typeof dados.data === 'string' && AGENDA.PADRAO_DATA.test(dados.data) && dataIsoValida(dados.data) ? dados.data : '';
  if (data === '') throw new ErroApp(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'data fora do formato');
  exigirAgendaAberta(contexto);
  const janela = janelaDeAgenda(contexto.config, contexto.instante);
  if (!datasNaJanela([data], janela).length) return { data, horarios: [] };
  return { data, horarios: horariosLivres(contexto.config, contexto.sessao.empresa, data, janela) };
};

/**
 * `colab.agendar` {data, hora}: liga todos os casos pendentes da pessoa à consulta nova.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {{estado: EstadoColaborador}}
 */
const acaoColabAgendar = (dados, contexto) => {
  const { config, sessao, instante } = contexto;
  const alvo = lerHorarioPedido(dados);
  const colaborador = colaboradorDaSessao(config, sessao);
  const antes = lerSituacaoDaPessoa(config, sessao.empresa, sessao.pessoa);
  const pendentes = antes.casos.filter((c) => c.situacao === SITUACOES_CASO.PENDENTE);
  if (pendentes.length === 0) {
    const mesma = antes.agendamentos.find((a) => a.situacao === SITUACOES_AGENDAMENTO.ATIVO && a.dataHora === alvo.dataHora);
    if (mesma) return { estado: estadoDoColaborador(config, sessao, instante, antes) };
    throw new ErroApp(CODIGOS_ERRO.SEM_PENDENCIA, 'agendar sem caso pendente');
  }
  const janela = janelaDeAgenda(config, instante);
  conferirHorarioLivre(contexto, alvo, janela);
  const base = pendentes[0];
  const chave = chaveIdempotenciaAgenda('ag', base.id, base.cancelamentos + base.faltas, alvo.dataHora);
  const r = criarConsultaAz(contexto, colaborador, alvo.dataHora, chave, 'POST /agendamentos (agendar)');
  if (r.resultado !== RESULTADOS_AZ.SUCESSO) throw erroDaCriacao(contexto, colaborador, r, alvo, janela);

  let sobrou = false;
  let situacaoFinal;
  try {
    situacaoFinal = comLockDoScript('agenda.agendar', () => {
      const agora = lerSituacaoDaPessoa(config, sessao.empresa, sessao.pessoa);
      if (agora.agendamentos.some((a) => a.idAz === r.id && a.situacao === SITUACOES_AGENDAMENTO.ATIVO)) return agora;
      const ainda = agora.casos.filter((c) => c.situacao === SITUACOES_CASO.PENDENTE);
      if (ainda.length === 0) {
        sobrou = true;
        return agora;
      }
      const agendamento = {
        linha: 0,
        id: novoIdOpaco('g'),
        empresa: sessao.empresa,
        casos: ainda.map((c) => c.id),
        colaborador: sessao.pessoa,
        ...consultaDaEmpresa(config, sessao.empresa),
        dataHora: alvo.dataHora,
        idAz: r.id,
        hashAz: r.hash,
        situacao: SITUACOES_AGENDAMENTO.ATIVO,
        chave,
        cancelamentoPendente: '',
        origem: 'SISTEMA',
        criadoEm: instante,
        encerradoEm: null,
      };
      const ator = { papel: PAPEIS.COLABORADOR, quem: colaborador.nome };
      const resultados = ainda.map((c) => ({ ...aplicarEvento(c, { tipo: EVENTOS_CASO.AGENDAR, agendamento: agendamento.id }, ator, instante), linha: c.linha }));
      const casosAlterados = resultados.map((x) => ({ ...x.caso, linha: x.linha }));
      gravarCasos(config, sessao.empresa, {
        casosAlterados, agendamentosNovos: [agendamento], historico: resultados.map((x) => ({ caso: x.caso, historico: x.historico })),
      }, instante, contexto.cid);
      return {
        casos: agora.casos.map((c) => casosAlterados.find((x) => x.id === c.id) || c),
        agendamentos: [...agora.agendamentos, agendamento],
      };
    });
  } catch (erro) {
    desfazerConsultaAz(contexto, r.hash, 'Gravação no sistema falhou');
    throw erro;
  }
  if (sobrou) desfazerConsultaAz(contexto, r.hash, 'Agendamento repetido');
  invalidarHorarios(sessao.empresa, [alvo.data]);
  invalidarCachesDoCaso(sessao.empresa, [sessao.pessoa]);
  pendentes.forEach((c) => registrarEventoColaborador(contexto, colaborador, {
    evento: 'Agendamento', caso: c.id, resultado: sobrou ? 'Já agendado (repetido desfeito)' : 'Agendado', detalhe: alvo.dataHora,
  }));
  return { estado: estadoDoColaborador(config, sessao, instante, situacaoFinal) };
};

/**
 * Consulta que o colaborador ainda pode alterar (ATIVA, antes do início).
 * @param {SituacaoDaPessoa} situacao
 * @param {number} agora
 * @returns {Agendamento}
 * @throws {ErroApp} SEM_CONSULTA.
 */
const consultaAlteravel = (situacao, agora) => {
  const ag = consultaFuturaAtiva(situacao.agendamentos, agora);
  if (!ag) throw new ErroApp(CODIGOS_ERRO.SEM_CONSULTA, 'sem consulta futura ativa');
  return ag;
};

/**
 * `colab.cancelar`: cancela no AgendaZap (`A`) e devolve os casos ligados a "falta agendar".
 * @param {Record<string, unknown>} _dados
 * @param {ContextoAutenticado} contexto
 * @returns {{estado: EstadoColaborador}}
 */
const acaoColabCancelar = (_dados, contexto) => {
  const { config, sessao, instante } = contexto;
  const colaborador = colaboradorDaSessao(config, sessao);
  const ag = consultaAlteravel(lerSituacaoDaPessoa(config, sessao.empresa, sessao.pessoa), instante);
  const r = cancelarAgendamentoAz(ag.hashAz, 'A', 'Cancelado pelo colaborador no sistema');
  registrarChamadaAz(contexto, 'PATCH /editar_agendamento (cancelar)', r);
  if (r.resultado === RESULTADOS_AZ.TRANSITORIO) throw new ErroApp(CODIGOS_ERRO.AGENDA_INDISPONIVEL, r.motivo);
  const pendente = r.resultado === RESULTADOS_AZ.SUCESSO ? '' : 'A';
  if (pendente) {
    registrarFalha(config, {
      cid: contexto.cid, instante, origem: 'servidor', etapa: 'agenda/cancelar', codigo: 'CANCELAMENTO_PENDENTE', mensagem: r.motivo, tentativas: r.tentativas,
    });
  }
  const situacaoFinal = comLockDoScript('agenda.cancelar', () => {
    const agora = lerSituacaoDaPessoa(config, sessao.empresa, sessao.pessoa);
    const atual = agora.agendamentos.find((a) => a.id === ag.id);
    if (!atual || atual.situacao !== SITUACOES_AGENDAMENTO.ATIVO) return agora;
    const alterado = {
      ...atual, situacao: SITUACOES_AGENDAMENTO.CANCELADO_COLAB, cancelamentoPendente: pendente, encerradoEm: instante,
    };
    const ator = { papel: PAPEIS.COLABORADOR, quem: colaborador.nome };
    const resultados = agora.casos.filter((c) => atual.casos.includes(c.id) && c.situacao === SITUACOES_CASO.AGENDADO)
      .map((c) => ({ ...aplicarEvento(c, { tipo: EVENTOS_CASO.CANCELAR }, ator, instante), linha: c.linha }));
    const casosAlterados = resultados.map((x) => ({ ...x.caso, linha: x.linha }));
    gravarCasos(config, sessao.empresa, {
      casosAlterados, agendamentosAlterados: [alterado], historico: resultados.map((x) => ({ caso: x.caso, historico: x.historico })),
    }, instante, contexto.cid);
    return {
      casos: agora.casos.map((c) => casosAlterados.find((x) => x.id === c.id) || c),
      agendamentos: agora.agendamentos.map((a) => (a.id === alterado.id ? alterado : a)),
    };
  });
  invalidarHorarios(sessao.empresa, [ag.dataHora.slice(0, 10)]);
  invalidarCachesDoCaso(sessao.empresa, [sessao.pessoa]);
  ag.casos.forEach((caso) => registrarEventoColaborador(contexto, colaborador, {
    evento: 'Cancelamento', caso, resultado: pendente ? 'Cancelado (AgendaZap pendente)' : 'Cancelado', detalhe: ag.dataHora,
  }));
  return { estado: estadoDoColaborador(config, sessao, instante, situacaoFinal) };
};

/**
 * `colab.remarcar` {data, hora}: cria o novo horário e só depois cancela o antigo com `R`.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {{estado: EstadoColaborador}}
 */
const acaoColabRemarcar = (dados, contexto) => {
  const { config, sessao, instante } = contexto;
  const alvo = lerHorarioPedido(dados);
  const colaborador = colaboradorDaSessao(config, sessao);
  const antes = lerSituacaoDaPessoa(config, sessao.empresa, sessao.pessoa);
  const ag = consultaAlteravel(antes, instante);
  if (ag.dataHora === alvo.dataHora) return { estado: estadoDoColaborador(config, sessao, instante, antes) };
  const janela = janelaDeAgenda(config, instante);
  conferirHorarioLivre(contexto, alvo, janela);
  const chave = chaveIdempotenciaAgenda('re', ag.id, 0, alvo.dataHora);
  const r = criarConsultaAz(contexto, colaborador, alvo.dataHora, chave, 'POST /agendamentos (remarcar)');
  if (r.resultado !== RESULTADOS_AZ.SUCESSO) throw erroDaCriacao(contexto, colaborador, r, alvo, janela);

  let sobrou = false;
  let novo = null;
  let situacaoFinal;
  try {
    situacaoFinal = comLockDoScript('agenda.remarcar', () => {
      const agora = lerSituacaoDaPessoa(config, sessao.empresa, sessao.pessoa);
      if (agora.agendamentos.some((a) => a.idAz === r.id && a.situacao === SITUACOES_AGENDAMENTO.ATIVO)) return agora;
      const atual = agora.agendamentos.find((a) => a.id === ag.id);
      if (!atual || atual.situacao !== SITUACOES_AGENDAMENTO.ATIVO) {
        sobrou = true;
        return agora;
      }
      const ligados = agora.casos.filter((c) => atual.casos.includes(c.id) && c.situacao === SITUACOES_CASO.AGENDADO);
      novo = {
        ...atual,
        linha: 0,
        id: novoIdOpaco('g'),
        casos: ligados.map((c) => c.id),
        dataHora: alvo.dataHora,
        idAz: r.id,
        hashAz: r.hash,
        chave,
        cancelamentoPendente: '',
        origem: 'SISTEMA',
        criadoEm: instante,
        encerradoEm: null,
      };
      const antigo = {
        ...atual, situacao: SITUACOES_AGENDAMENTO.REAGENDADO, cancelamentoPendente: 'R', encerradoEm: instante,
      };
      const ator = { papel: PAPEIS.COLABORADOR, quem: colaborador.nome };
      const resultados = ligados.map((c) => ({ ...aplicarEvento(c, { tipo: EVENTOS_CASO.REMARCAR, agendamento: novo.id }, ator, instante), linha: c.linha }));
      const casosAlterados = resultados.map((x) => ({ ...x.caso, linha: x.linha }));
      gravarCasos(config, sessao.empresa, {
        casosAlterados,
        agendamentosNovos: [novo],
        agendamentosAlterados: [antigo],
        historico: resultados.map((x) => ({ caso: x.caso, historico: x.historico })),
      }, instante, contexto.cid);
      return {
        casos: agora.casos.map((c) => casosAlterados.find((x) => x.id === c.id) || c),
        agendamentos: [...agora.agendamentos.map((a) => (a.id === antigo.id ? antigo : a)), novo],
      };
    });
  } catch (erro) {
    desfazerConsultaAz(contexto, r.hash, 'Gravação no sistema falhou');
    throw erro;
  }
  if (sobrou) desfazerConsultaAz(contexto, r.hash, 'Remarcação repetida');
  if (novo) situacaoFinal = confirmarCancelamentoDoAntigo(contexto, ag, situacaoFinal);
  invalidarHorarios(sessao.empresa, [...new Set([alvo.data, ag.dataHora.slice(0, 10)])]);
  invalidarCachesDoCaso(sessao.empresa, [sessao.pessoa]);
  ag.casos.forEach((caso) => registrarEventoColaborador(contexto, colaborador, {
    evento: 'Remarcação', caso, resultado: sobrou ? 'Já remarcada (repetida desfeita)' : 'Remarcada', detalhe: `${ag.dataHora} → ${alvo.dataHora}`,
  }));
  return { estado: estadoDoColaborador(config, sessao, instante, situacaoFinal) };
};

/**
 * Cancela no AgendaZap, com `R`, o horário antigo de uma remarcação. Se falhar, o cancelamento fica
 * pendente na linha e a reconciliação repete (o horário da médica não fica preso).
 * @param {ContextoAutenticado} contexto
 * @param {Agendamento} antigo
 * @param {SituacaoDaPessoa} situacao
 * @returns {SituacaoDaPessoa}
 */
const confirmarCancelamentoDoAntigo = (contexto, antigo, situacao) => {
  const r = cancelarAgendamentoAz(antigo.hashAz, 'R', 'Remarcado pelo colaborador no sistema');
  registrarChamadaAz(contexto, 'PATCH /editar_agendamento (remarcar)', r);
  if (r.resultado !== RESULTADOS_AZ.SUCESSO) {
    registrarFalha(contexto.config, {
      cid: contexto.cid, instante: contexto.instante, origem: 'servidor', etapa: 'agenda/remarcar', codigo: 'CANCELAMENTO_PENDENTE', mensagem: r.motivo, tentativas: r.tentativas,
    });
    return situacao;
  }
  return comLockDoScript('agenda.remarcar.confirmar', () => {
    const atual = lerSituacaoDaPessoa(contexto.config, antigo.empresa, antigo.colaborador);
    const linha = atual.agendamentos.find((a) => a.id === antigo.id && a.cancelamentoPendente === 'R');
    if (linha) gravarCasos(contexto.config, antigo.empresa, { agendamentosAlterados: [{ ...linha, cancelamentoPendente: '' }] }, contexto.instante, contexto.cid);
    return lerSituacaoDaPessoa(contexto.config, antigo.empresa, antigo.colaborador);
  });
};
