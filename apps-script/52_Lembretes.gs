/**
 * @file Lembretes de quem enviou atestado e não agendou (prompt 7.4 e 7.5; especificação 2.2 e 4; D10).
 *
 * Origem: nf-mediquo/apps-script/52_Rodadas.gs. Mudou: quem recebe é quem tem caso
 * `PENDENTE_AGENDAMENTO` desde antes de hoje (sem ciclo nem rodadas); o serviço e o atendente vêm da
 * aba Alertas, por empresa (7.5); a pessoa reservada é sempre o próprio colaborador, com o CPF dele
 * (sem `cpfFicticio`, 7.3); fechamento do dia com resumo por empresa.
 *
 * Regras (7.4):
 *   - Um lembrete por pessoa por dia (chave `{dia}|{colaborador}|COLABORADOR`), mesmo com
 *     reprocessamento. Começa no dia seguinte ao envio, ao cancelamento ou à falta e se repete sem
 *     limite, inclusive em fim de semana e feriado, até a pessoa agendar.
 *   - Fila de `lembrete.inicio` (09:00) a `lembrete.fim` (12:00), `lembrete.por_minuto` (2) com 30 s
 *     entre envios; quem espera há mais tempo sai antes. Depois do fim nada sai; o que sobrou vira
 *     `NAO_ENVIADO` e não é compensado.
 *   - Cada lembrete reserva o primeiro horário livre a partir de agora no serviço de lembrete da
 *     empresa (`GET /horarios` do dia, guardado em memória na execução); horário recusado → o seguinte.
 *   - Antes de cada envio, reconfere: pausa, ainda pendente, colaborador ativo, alerta ativo, telefone.
 *   - Recusa do AgendaZap: falha no log com o retorno da API, aviso ao RH e ao admin, nova tentativa
 *     só no dia seguinte. Nunca outro CPF.
 *   - Pausa (`pausa.lembretes`): vale na hora, inclusive entre dois envios da mesma execução.
 *   - Fila que não cabe até o fim: aviso ao admin (uma vez por dia).
 *   - Depois do fim: resumo do dia por empresa (aviso ao RH e ao admin, só se houve lembrete).
 *
 * "Faltou" (prompt 10) não tira o lembrete: 7.4 manda recomeçar no dia seguinte à falta. O que não
 * gera lembrete é "aguardando parecer" (a consulta passou e o caso segue `AGENDADO`).
 *
 * Gatilho `gatilhoLembretes`, a cada minuto. Fora da janela só fecha os dias e sai. Dentro dela:
 * monta a fila do dia (idempotente, refeita no máximo a cada 30 min) e envia até `por_minuto` itens.
 *
 * Caches (escopo Script; `null` no get é caminho esperado):
 *   - `lem:montada:{dia}` (30 min): a fila do dia já foi montada há pouco. Invalidação: expira;
 *     instalar e "Recarregar configuração" removem (uma mudança na aba Alertas vale na hora).
 *   - `lem:vazia:{dia}` (6 h): nada mais a enviar hoje. Invalidação: montar com itens novos remove.
 * Script Properties: `LEMBRETES_ULTIMO_ENVIO` (escala global de envios), `LEMBRETES_ULTIMA_EXECUCAO`
 * (verificação) e `LEMBRETES_DIA_FECHADO` (último dia com fechamento feito).
 */

/**
 * Tipos de alerta da aba Alertas (7.5). Hoje só o lembrete do colaborador.
 * @readonly
 * @enum {string}
 */
const TIPOS_ALERTA = Object.freeze({ LEMBRETE: 'LEMBRETE' });

/**
 * Tipos de destinatário (7.5). O coordenador de RH/DP entra aqui no futuro, sem mudar a fila.
 * @readonly
 * @enum {string}
 */
const DESTINATARIOS_ALERTA = Object.freeze({ COLABORADOR: 'COLABORADOR' });

/**
 * @readonly
 */
const LEMBRETES = Object.freeze({
  PREFIXO_MONTADA: 'lem:montada:',
  PREFIXO_VAZIA: 'lem:vazia:',
  TTL_MONTADA_S: 1800,
  TTL_VAZIA_S: 21600,
  PROP_ULTIMA_EXECUCAO: 'LEMBRETES_ULTIMA_EXECUCAO',
  PROP_DIA_FECHADO: 'LEMBRETES_DIA_FECHADO',
  TENTATIVAS_HORARIO: 3,
  DIAS_FECHAMENTO_MAX: 7,
  PARADO_MS: 5 * 60 * 1000,
  SEM_HORARIO: 'SEM_HORARIO',
  QUEM: 'Lembretes',
});

/**
 * Situações de agendamento que devolvem o caso a "falta agendar" (o lembrete recomeça no dia seguinte).
 * @type {ReadonlyArray<string>}
 */
const AGENDAMENTO_VOLTA_A_PENDENTE = Object.freeze(['CANCELADO_COLAB', 'CANCELADO_FORA', 'CANCELADO_SISTEMA', 'FALTOU']);

/**
 * @typedef {Object} AlertaConfig
 * @property {string} tipo           Um de TIPOS_ALERTA.
 * @property {string} empresa
 * @property {string} destinatario   Um de DESTINATARIOS_ALERTA.
 * @property {number} servico        ID do serviço no AgendaZap.
 * @property {number} atendente      ID do profissional no AgendaZap.
 * @property {HoraMinuto|null} inicio Início da fila deste alerta (`null` = `lembrete.inicio`).
 * @property {boolean} ativo
 * @property {number} linha
 */

/**
 * @typedef {Object} JanelaLembretes
 * @property {string} dia     `aaaa-mm-dd`.
 * @property {number} inicio  ms de `lembrete.inicio` no dia.
 * @property {number} fim     ms de `lembrete.fim` no dia.
 */

/**
 * @typedef {Object} PessoaDoPlano
 * @property {string} empresa
 * @property {string} colaborador
 * @property {string} nome
 * @property {string} cpf
 * @property {string} caso          Caso pendente mais antigo.
 * @property {number} pendenteDesde ms.
 * @property {AlertaConfig|null} alerta
 * @property {string} motivo        '' = recebe; senão, por que fica de fora.
 */

/**
 * @typedef {Object} PlanoLembretes
 * @property {string} dia
 * @property {PessoaDoPlano[]} recebem  Em ordem de saída.
 * @property {PessoaDoPlano[]} deFora
 */

/* ───────────────────────── Configuração (puras) ───────────────────────── */

/**
 * `HH:MM` → minutos do dia.
 * @param {HoraMinuto} h
 * @returns {number}
 */
const minutosDoDia = (h) => (h.hora * 60) + h.minuto;

/**
 * `HH:MM` de uma HoraMinuto.
 * @param {HoraMinuto} h
 * @returns {string}
 */
const textoDaHora = (h) => `${doisDigitos(h.hora)}:${doisDigitos(h.minuto)}`;

/**
 * Uma linha da aba Alertas → alerta ou motivo da recusa (pura).
 * @param {string[]} linha
 * @param {Record<string, EmpresaConfig>} empresas
 * @param {HoraMinuto} fim `lembrete.fim`.
 * @param {number} numero  Linha na planilha.
 * @returns {{alerta: AlertaConfig|null, motivo: string}}
 */
const alertaDaLinha = (linha, empresas, fim, numero) => {
  const v = Array.from({ length: CABECALHOS_CONFIG[ABAS_CONFIG.ALERTAS].length }, (_, i) => normalizarEspacos(linha[i]));
  const recusa = (motivo) => ({ alerta: null, motivo });
  const tipo = v[0].toUpperCase();
  const empresa = v[1].toLowerCase();
  const destinatario = v[2].toUpperCase();
  if (!Object.values(TIPOS_ALERTA).includes(tipo)) return recusa(`tipo "${v[0]}" desconhecido (use ${Object.values(TIPOS_ALERTA).join(', ')})`);
  if (!Object.prototype.hasOwnProperty.call(empresas, empresa)) return recusa('empresa fora da aba Empresas');
  if (!Object.values(DESTINATARIOS_ALERTA).includes(destinatario)) {
    return recusa(`tipo de destinatário "${v[2]}" desconhecido (use ${Object.values(DESTINATARIOS_ALERTA).join(', ')})`);
  }
  const servico = idAgendaZap(v[3]);
  const atendente = idAgendaZap(v[4]);
  if (servico === 0 || atendente === 0) return recusa('serviço e atendente precisam do número do AgendaZap');
  let inicio = null;
  if (v[5] !== '') {
    const achado = PADROES_CONFIG.HORA.exec(v[5]);
    if (!achado) return recusa('horário fora de HH:MM');
    inicio = { hora: Number(achado[1]), minuto: Number(achado[2]) };
    if (minutosDoDia(inicio) >= minutosDoDia(fim)) return recusa(`horário precisa ser antes de ${textoDaHora(fim)}`);
  }
  const ativo = v[6].toLowerCase();
  if (ativo !== 'sim' && ativo !== 'nao') return recusa('ativo deve ser sim ou nao');
  return {
    alerta: {
      tipo, empresa, destinatario, servico, atendente, inicio, ativo: ativo === 'sim', linha: numero,
    },
    motivo: '',
  };
};

/**
 * Aba Alertas (7.5) validada. Linha inválida fica de fora, com aviso; dois alertas ativos do mesmo
 * tipo, empresa e destinatário: só o primeiro vale. Linha vazia é ignorada.
 * @param {Array<Array<string>>|undefined} linhas
 * @param {Record<string, EmpresaConfig>} empresas
 * @param {HoraMinuto} fim
 * @returns {{alertas: AlertaConfig[], avisos: string[]}}
 */
const lerAlertasConfig = (linhas, empresas, fim) => (linhas || []).reduce((acc, linha, i) => {
  if (linha.every((celula) => normalizarEspacos(celula) === '')) return acc;
  const rotulo = `${ABAS_CONFIG.ALERTAS} linha ${i + 2}`;
  const { alerta, motivo } = alertaDaLinha(linha, empresas, fim, i + 2);
  if (alerta === null) return { ...acc, avisos: [...acc.avisos, `${rotulo}: ${motivo} (linha ignorada)`] };
  const repetido = alerta.ativo && acc.alertas.some((a) => a.ativo && a.tipo === alerta.tipo
    && a.empresa === alerta.empresa && a.destinatario === alerta.destinatario);
  if (repetido) return { ...acc, avisos: [...acc.avisos, `${rotulo}: alerta ativo repetido para a mesma empresa (vale a primeira linha)`] };
  return { ...acc, alertas: [...acc.alertas, alerta] };
}, { alertas: [], avisos: [] });

/**
 * Empresas ativas com endereço de colaborador e sem lembrete ativo (pura): quem não agendar não
 * recebe lembrete até corrigir (aviso na verificação).
 * @param {Record<string, EmpresaConfig>} empresas
 * @param {Record<string, EnderecoEmpresa>} enderecos
 * @param {AlertaConfig[]} alertas
 * @returns {string[]}
 */
const avisosDosLembretes = (empresas, enderecos, alertas) => {
  const comColaborador = new Set(Object.values(enderecos).filter((e) => e.frente === 'colaborador').map((e) => e.empresa));
  return Object.values(empresas)
    .filter((e) => e.ativa && comColaborador.has(e.id) && !alertas.some((a) => a.ativo && a.empresa === e.id
      && a.tipo === TIPOS_ALERTA.LEMBRETE && a.destinatario === DESTINATARIOS_ALERTA.COLABORADOR))
    .map((e) => `${ABAS_CONFIG.ALERTAS}: empresa ${e.id} sem lembrete ativo (tipo ${TIPOS_ALERTA.LEMBRETE}, destinatário ${DESTINATARIOS_ALERTA.COLABORADOR}): quem não agendar não recebe lembrete`);
};

/**
 * Alerta ativo do lembrete do colaborador de uma empresa.
 * @param {ConfigSistema} config
 * @param {string} empresa
 * @returns {AlertaConfig|null}
 */
const alertaDoLembrete = (config, empresa) => (config.alertas || []).find((a) => a.ativo && a.empresa === empresa
  && a.tipo === TIPOS_ALERTA.LEMBRETE && a.destinatario === DESTINATARIOS_ALERTA.COLABORADOR) || null;

/* ───────────────────────── Janela e plano (puras) ───────────────────────── */

/**
 * Janela de envio do dia de um instante.
 * @param {ConfigSistema} config
 * @param {number} agora
 * @returns {JanelaLembretes}
 */
const janelaDoDia = (config, agora) => {
  const dia = dataLocalIso(agora);
  return {
    dia,
    inicio: instanteDaDataHora(`${dia} ${textoDaHora(config.lembrete.inicio)}`),
    fim: instanteDaDataHora(`${dia} ${textoDaHora(config.lembrete.fim)}`),
  };
};

/**
 * A partir de quando os lembretes de um alerta saem no dia.
 * @param {ConfigSistema} config
 * @param {AlertaConfig} alerta
 * @param {string} dia
 * @returns {number}
 */
const inicioDoAlerta = (config, alerta, dia) => instanteDaDataHora(`${dia} ${textoDaHora(alerta.inicio || config.lembrete.inicio)}`);

/**
 * Desde quando o caso espera agendamento (pura): o envio, a última volta a "falta agendar"
 * (cancelamento, cancelado no AgendaZap, falta) ou a reclassificação como atestado.
 * @param {Caso} caso
 * @param {Agendamento[]} agendamentos
 * @returns {number}
 */
const pendenteDesdeDoCaso = (caso, agendamentos) => {
  const voltas = agendamentos
    .filter((a) => a.casos.includes(caso.id) && AGENDAMENTO_VOLTA_A_PENDENTE.includes(a.situacao) && a.encerradoEm)
    .map((a) => a.encerradoEm);
  const tipo = caso.tipoConfirmado;
  const comoAtestado = tipo && tipo.tipo === 'atestado' && Number.isFinite(Number(tipo.em)) ? Number(tipo.em) : 0;
  return Math.max(caso.enviadoEm || 0, comoAtestado, ...voltas);
};

/**
 * Por que uma pessoa com caso pendente fica de fora hoje ('' = recebe) (pura).
 * @param {ConfigSistema} config
 * @param {RegistroColaborador|undefined} colaborador
 * @param {string} empresa
 * @param {number} pendenteDesde
 * @param {string} dia
 * @returns {string}
 */
const motivoForaDoLembrete = (config, colaborador, empresa, pendenteDesde, dia) => {
  const empresaConfig = config.empresas[empresa];
  if (!empresaConfig || !empresaConfig.ativa) return 'empresa inativa';
  if (!colaborador || !colaborador.ativo || colaborador.empresa !== empresa) return 'colaborador inativo ou fora do cadastro';
  if (dataLocalIso(pendenteDesde) >= dia) return 'ficou pendente hoje: o lembrete começa amanhã';
  if (!alertaDoLembrete(config, empresa)) return 'empresa sem lembrete ativo na aba Alertas';
  if (!celularValido(colaborador.telefone)) return 'telefone do cadastro inválido';
  if (!telefonePermitidoNoModo(config, colaborador.telefone)) return 'modo teste: telefone fora de teste.telefones';
  return '';
};

/**
 * @typedef {Object} EntradaLembretes
 * @property {ConfigSistema} config
 * @property {Caso[]} pendentes                     Casos `PENDENTE_AGENDAMENTO` (todas as empresas).
 * @property {Agendamento[]} agendamentos           Agendamentos (para "pendente desde").
 * @property {RegistroColaborador[]} colaboradores
 * @property {number} agora
 */

/**
 * Quem recebe lembrete hoje, em que ordem, e quem fica de fora e por quê (pura). É a mesma função
 * da montagem da fila e de `simularLembretesDeHoje`: a simulação bate com o que sai.
 * @param {EntradaLembretes} e
 * @returns {PlanoLembretes}
 */
const planejarLembretes = (e) => {
  const dia = dataLocalIso(e.agora);
  const colaboradores = new Map(e.colaboradores.map((c) => [c.id, c]));
  const porPessoa = e.pendentes.filter((c) => c.situacao === SITUACOES_CASO.PENDENTE).reduce((mapa, caso) => {
    const chave = `${caso.empresa}|${caso.colaborador}`;
    mapa.set(chave, [...(mapa.get(chave) || []), { caso, desde: pendenteDesdeDoCaso(caso, e.agendamentos) }]);
    return mapa;
  }, new Map());
  const pessoas = [...porPessoa.values()].map((casos) => {
    const [maisAntigo] = [...casos].sort((a, b) => (a.desde - b.desde) || a.caso.id.localeCompare(b.caso.id));
    const { empresa, colaborador: id } = maisAntigo.caso;
    const colaborador = colaboradores.get(id);
    return {
      empresa,
      colaborador: id,
      nome: colaborador ? colaborador.nome : '',
      cpf: colaborador ? colaborador.cpf : '',
      caso: maisAntigo.caso.id,
      pendenteDesde: maisAntigo.desde,
      alerta: alertaDoLembrete(e.config, empresa),
      motivo: motivoForaDoLembrete(e.config, colaborador, empresa, maisAntigo.desde, dia),
    };
  });
  const ordem = (a, b) => (a.pendenteDesde - b.pendenteDesde) || a.colaborador.localeCompare(b.colaborador);
  return {
    dia,
    recebem: pessoas.filter((p) => p.motivo === '').sort(ordem),
    deFora: pessoas.filter((p) => p.motivo !== '').sort(ordem),
  };
};

/**
 * Envios que ainda cabem até o fim do dia (pura).
 * @param {number} agora
 * @param {JanelaLembretes} janela
 * @param {number} porMinuto
 * @returns {number}
 */
const capacidadeRestante = (agora, janela, porMinuto) => {
  const de = Math.max(agora, janela.inicio);
  return de >= janela.fim ? 0 : Math.floor((janela.fim - de) / (60 * 1000)) * porMinuto;
};

/**
 * Item novo da fila para uma pessoa do plano (puro).
 * @param {ConfigSistema} config
 * @param {PessoaDoPlano} p
 * @param {string} dia
 * @param {number} agora
 * @returns {ItemFila}
 */
const novoItemDeLembrete = (config, p, dia, agora) => ({
  linha: 0,
  chave: chaveDoItemFila(dia, p.colaborador, p.alerta.destinatario),
  dia,
  colaborador: p.colaborador,
  destinatario: p.alerta.destinatario,
  empresa: p.empresa,
  caso: p.caso,
  alerta: p.alerta.tipo,
  pendenteDesde: p.pendenteDesde,
  situacao: SITUACOES_FILA.PENDENTE,
  tentativas: 0,
  proximaTentativa: Math.max(agora, inicioDoAlerta(config, p.alerta, dia)),
  ultimoErro: '',
  dataHora: '',
  idAz: '',
  hashAz: '',
  criadoEm: agora,
});

/* ───────────────────────── Envio (puras) ───────────────────────── */

/**
 * Primeiro horário livre a partir do minuto atual, fora os já recusados (puro).
 * @param {string[]} horas   `hh:mm` livres no dia.
 * @param {string} dia
 * @param {number} agora
 * @param {Set<string>} recusados
 * @returns {string|null}
 */
const escolherHorarioLembrete = (horas, dia, agora, recusados) => {
  const minuto = agora - (agora % (60 * 1000));
  return [...horas].sort().find((h) => !recusados.has(h) && (instanteDaDataHora(`${dia} ${h}`) ?? -1) >= minuto) || null;
};

/**
 * Por que o lembrete não sai mais, pela situação atual do caso do item (puro).
 * @param {Caso|undefined} caso
 * @returns {string}
 */
const motivoSemPendencia = (caso) => {
  const S = SITUACOES_CASO;
  if (!caso) return 'sem caso pendente';
  if (caso.situacao === S.AGENDADO) return 'agendou';
  if (caso.situacao === S.ENCERRADO) return 'caso encerrado';
  if (caso.situacao === S.DECLARACAO) return 'reclassificado como declaração';
  if (caso.situacao === S.CONCLUIDO) return 'caso concluído';
  return 'sem caso pendente';
};

/**
 * Item depois de uma tentativa de envio (puro). Sucesso → ENVIADO. Falha transitória ou sem horário
 * → nova tentativa (espera 1, 2 e 4 min) até 3; depois, RECUSADO. Recusa permanente, CPF repetido →
 * RECUSADO na hora (nova tentativa só amanhã, com outro item).
 * @param {ItemFila} item
 * @param {{resultado: string, motivo: string, id?: string, hash?: string}} r
 * @param {number} momento
 * @param {string} dataHora
 * @returns {ItemFila}
 */
const itemDepoisDoEnvio = (item, r, momento, dataHora) => {
  const tentativas = item.tentativas + 1;
  if (r.resultado === RESULTADOS_AZ.SUCESSO) {
    return {
      ...item, situacao: SITUACOES_FILA.ENVIADO, tentativas, dataHora, idAz: r.id || '', hashAz: r.hash || '', ultimoErro: '',
    };
  }
  const transitorio = [RESULTADOS_AZ.TRANSITORIO, RESULTADOS_AZ.HORARIO, LEMBRETES.SEM_HORARIO].includes(r.resultado);
  if (transitorio && tentativas < FILA.MAX_TENTATIVAS) {
    return {
      ...item, situacao: SITUACOES_FILA.PENDENTE, tentativas, ultimoErro: r.motivo, proximaTentativa: momento + (FILA.ESPERAS_MIN[tentativas - 1] * 60 * 1000),
    };
  }
  return { ...item, situacao: SITUACOES_FILA.RECUSADO, tentativas, ultimoErro: r.motivo };
};

/**
 * Contagem do dia por empresa (pura).
 * @param {ItemFila[]} itens
 * @returns {Record<string, {enviados: number, recusados: number, naoEnviados: number, descartados: number, abertos: number}>}
 */
const resumoDoDia = (itens) => itens.reduce((acc, i) => {
  const atual = acc[i.empresa] || {
    enviados: 0, recusados: 0, naoEnviados: 0, descartados: 0, abertos: 0,
  };
  const campo = {
    [SITUACOES_FILA.ENVIADO]: 'enviados',
    [SITUACOES_FILA.RECUSADO]: 'recusados',
    [SITUACOES_FILA.NAO_ENVIADO]: 'naoEnviados',
    [SITUACOES_FILA.DESCARTADO]: 'descartados',
  }[i.situacao] || 'abertos';
  return { ...acc, [i.empresa]: { ...atual, [campo]: atual[campo] + 1 } };
}, {});

/**
 * Texto do resumo de uma empresa (puro).
 * @param {string} dia
 * @param {{enviados: number, recusados: number, naoEnviados: number, descartados: number}} c
 * @returns {string}
 */
const textoDoResumo = (dia, c) => `Lembretes de ${dataBr(dia)}: ${c.enviados} enviado(s), ${c.recusados} recusado(s) pelo AgendaZap, `
  + `${c.naoEnviados} não enviado(s) até o horário-limite, ${c.descartados} dispensado(s) (agendou, inativado ou caso encerrado)`;

/* ───────────────────────── Leitura ───────────────────────── */

/**
 * Entrada do plano lida do Estado: só as linhas de casos pendentes (`TextFinder` na coluna da
 * situação), os agendamentos e o cadastro.
 * @param {ConfigSistema} config
 * @param {number} agora
 * @returns {EntradaLembretes}
 */
const lerEntradaDosLembretes = (config, agora) => {
  const todas = { empresa: ESCOPO_TODAS };
  return {
    config,
    pendentes: buscarLinhasPorColunaComEscopo(config, ABAS_ESTADO.CASOS, todas, 3, SITUACOES_CASO.PENDENTE).map(casoDaLinha),
    agendamentos: lerComEscopo(config, ABAS_ESTADO.AGENDAMENTOS, todas).map(agendamentoDaLinha),
    colaboradores: lerComEscopo(config, ABAS_ESTADO.COLABORADORES, todas).map(registroColaboradorDaLinha),
    agora,
  };
};

/* ───────────────────────── Montagem e fechamento ───────────────────────── */

/**
 * Monta a fila do dia (idempotente: só inclui chaves que faltam). Refeita no máximo a cada 30 min,
 * para pegar uma correção feita de manhã (alerta, cadastro). Fila maior que as vagas até o fim:
 * aviso ao admin, uma vez por dia.
 * @param {ConfigSistema} config
 * @param {number} agora
 * @param {JanelaLembretes} janela
 * @returns {{novos: number, abertos: number, vagas: number, deFora: number}|null} `null` se montada há pouco.
 */
const montarFilaDoDia = (config, agora, janela) => {
  const flag = `${LEMBRETES.PREFIXO_MONTADA}${janela.dia}`;
  if (cacheLerJson(flag) !== null) return null;
  const plano = planejarLembretes(lerEntradaDosLembretes(config, agora));
  const r = comLockDoScript('lembretes.montar', () => {
    const existentes = lerFilaDoDia(config, janela.dia);
    const chaves = new Set(existentes.map((i) => i.chave));
    const novos = plano.recebem.map((p) => novoItemDeLembrete(config, p, janela.dia, agora)).filter((i) => !chaves.has(i.chave));
    incluirItensFila(config, novos);
    const abertos = [...existentes, ...novos].filter((i) => SITUACOES_FILA_ABERTAS.includes(i.situacao)).length;
    const vagas = capacidadeRestante(agora, janela, config.lembrete.porMinuto);
    if (abertos > vagas) {
      gravarAvisos(config, [{
        empresa: '',
        destino: AVISO.DESTINO_ADMIN,
        tipo: TIPOS_AVISO.FILA_NAO_COUBE,
        colaborador: '',
        detalhe: `${abertos} lembrete(s) na fila de ${dataBr(janela.dia)} e vagas para ${vagas} até ${textoDaHora(config.lembrete.fim)}: saem primeiro os que esperam há mais tempo`,
        chave: `fila-nao-coube|${janela.dia}`,
      }], agora);
    }
    return { novos: novos.length, abertos, vagas };
  });
  if (r.novos > 0) cacheRemover([`${LEMBRETES.PREFIXO_VAZIA}${janela.dia}`]);
  cacheGravarJson(flag, true, LEMBRETES.TTL_MONTADA_S);
  logTecnico('info', 'lembretes', 'fila do dia montada', {
    dia: janela.dia, ...r, deFora: plano.deFora.length, motivos: [...new Set(plano.deFora.map((p) => p.motivo))],
  });
  return { ...r, deFora: plano.deFora.length };
};

/**
 * Fecha um dia: o que não saiu vira `NAO_ENVIADO` (sem compensação) e cada empresa com lembrete no
 * dia ganha o resumo (aviso ao RH e ao admin, e evento no log).
 * @param {ConfigSistema} config
 * @param {string} dia
 * @param {number} agora
 * @returns {{dia: string, naoEnviados: number, empresas: number}}
 */
const fecharDiaDeLembretes = (config, dia, agora) => {
  const motivo = config.pausas.lembretes ? 'lembretes pausados até o horário-limite' : `não saiu até ${textoDaHora(config.lembrete.fim)}`;
  const { resumo, sobras } = comLockDoScript('lembretes.fechar', () => {
    const itens = lerFilaDoDia(config, dia);
    const fechados = itens.filter((i) => SITUACOES_FILA_ABERTAS.includes(i.situacao))
      .map((i) => ({ ...i, situacao: SITUACOES_FILA.NAO_ENVIADO, ultimoErro: motivo }));
    regravarItensFila(config, fechados);
    const finais = itens.map((i) => fechados.find((f) => f.chave === i.chave) || i);
    const contagem = resumoDoDia(finais);
    gravarAvisos(config, Object.keys(contagem).flatMap((empresa) => [AVISO.DESTINO_RH, AVISO.DESTINO_ADMIN].map((destino) => ({
      empresa,
      destino,
      tipo: TIPOS_AVISO.RESUMO_LEMBRETES,
      colaborador: '',
      detalhe: textoDoResumo(dia, contagem[empresa]),
      chave: `resumo-lembretes|${destino}|${empresa}|${dia}`,
    }))), agora);
    return { resumo: contagem, sobras: fechados.length };
  });
  const cid = Utilities.getUuid().toLowerCase();
  // Incremento 6: as listas do painel (médica, RH) contam os lembretes enviados; a do dia vale ao fechar.
  Object.keys(resumo).forEach((empresa) => cacheNovaVersao(`lista:ver:${empresa}`, CACHE_LIMITES.TTL_MAX_S));
  Object.keys(resumo).forEach((empresa) => registrarEvento(config, {
    cid,
    instante: agora,
    empresa,
    papel: PAPEL_SISTEMA,
    quem: LEMBRETES.QUEM,
    cpfQuem: '',
    evento: 'Resumo dos lembretes',
    resultado: `${resumo[empresa].enviados} enviado(s), ${resumo[empresa].recusados} recusado(s)`,
    detalhe: textoDoResumo(dia, resumo[empresa]),
  }));
  return { dia, naoEnviados: sobras, empresas: Object.keys(resumo).length };
};

/**
 * Dias a fechar agora (pura): os anteriores a hoje ainda sem fechamento (no máximo 7) e hoje, se já
 * passou do fim. Sem fechamento registrado, só ontem.
 * @param {string} ultimoFechado `aaaa-mm-dd` ou ''.
 * @param {JanelaLembretes} janela
 * @param {number} agora
 * @returns {string[]}
 */
const diasParaFechar = (ultimoFechado, janela, agora) => {
  const ontem = somarDiasIso(janela.dia, -1);
  const primeiro = ultimoFechado === '' ? ontem : somarDiasIso(ultimoFechado, 1);
  const limite = somarDiasIso(janela.dia, -LEMBRETES.DIAS_FECHAMENTO_MAX);
  const dias = [];
  for (let d = primeiro < limite ? limite : primeiro; d <= ontem; d = somarDiasIso(d, 1)) dias.push(d);
  if (agora >= janela.fim && (ultimoFechado === '' || ultimoFechado < janela.dia)) dias.push(janela.dia);
  return dias;
};

/**
 * O lembrete já não pode sair (pura): é de outro dia (fila de ontem que sobrou, gatilho atrasado na
 * virada do dia) ou o momento chegou ao fim da janela (12:00 em ponto já não sai).
 * @param {ConfigSistema} config
 * @param {ItemFila} item
 * @param {number} momento
 * @returns {boolean}
 */
const lembreteForaDoHorario = (config, item, momento) => {
  const janela = janelaDoDia(config, momento);
  return item.dia !== janela.dia || momento >= janela.fim;
};

/* ───────────────────────── Envio ───────────────────────── */

/**
 * Reserva os próximos itens (marca ENVIANDO) e os horários de envio. Destrava ENVIANDO parado.
 * @param {ConfigSistema} config
 * @param {number} agora
 * @param {string} dia
 * @returns {{itens: ItemFila[], horarios: number[], vazia: boolean}}
 */
const reservarLembretes = (config, agora, dia) => comLockDoScript('lembretes.reservar', () => {
  const lidos = lerFilaDoDia(config, dia);
  const destravados = lidos.filter((i) => i.situacao === SITUACOES_FILA.ENVIANDO && agora - i.proximaTentativa > FILA.ENVIANDO_PARADO_MS)
    .map((i) => ({ ...i, situacao: SITUACOES_FILA.PENDENTE }));
  const todos = lidos.map((i) => destravados.find((d) => d.chave === i.chave) || i);
  const prontos = todos.filter((i) => i.situacao === SITUACOES_FILA.PENDENTE && i.proximaTentativa <= agora).sort(ordemDaFila);
  const props = PropertiesService.getScriptProperties();
  const horarios = prontos.length === 0 ? [] : horariosDeEnvio(agora, Number(props.getProperty(FILA.PROP_ULTIMO_ENVIO)) || 0, config.lembrete.porMinuto);
  const itens = prontos.slice(0, horarios.length).map((i) => ({ ...i, situacao: SITUACOES_FILA.ENVIANDO, proximaTentativa: agora }));
  regravarItensFila(config, [...itens, ...destravados.filter((d) => !itens.some((i) => i.chave === d.chave))]);
  if (itens.length > 0) props.setProperty(FILA.PROP_ULTIMO_ENVIO, String(horarios[itens.length - 1]));
  return { itens, horarios, vazia: !todos.some((i) => SITUACOES_FILA_ABERTAS.includes(i.situacao)) };
});

/**
 * Reconfere, logo antes do envio, se o lembrete ainda deve sair.
 * @param {ConfigSistema} config
 * @param {ItemFila} item
 * @returns {{motivo: string, colaborador: RegistroColaborador|null, alerta: AlertaConfig|null}}
 */
const conferirAntesDoLembrete = (config, item) => {
  const achada = buscarPorChaveComEscopo(config, ABAS_ESTADO.COLABORADORES, { empresa: item.empresa }, item.colaborador);
  const colaborador = achada ? registroColaboradorDaLinha(achada) : null;
  const fora = (motivo) => ({ motivo, colaborador, alerta: null });
  if (!colaborador || !colaborador.ativo) return fora('colaborador inativo');
  const situacao = lerSituacaoDaPessoa(config, item.empresa, item.colaborador);
  if (!situacao.casos.some((c) => c.situacao === SITUACOES_CASO.PENDENTE)) {
    return fora(motivoSemPendencia(situacao.casos.find((c) => c.id === item.caso)));
  }
  const alerta = alertaDoLembrete(config, item.empresa);
  if (!alerta) return fora('empresa sem lembrete ativo na aba Alertas');
  if (!celularValido(colaborador.telefone)) return fora('telefone do cadastro inválido');
  if (!telefonePermitidoNoModo(config, colaborador.telefone)) return fora('modo teste: telefone fora de teste.telefones');
  return { motivo: '', colaborador, alerta };
};

/**
 * Horários livres do serviço de lembrete no dia, guardados em memória durante a execução.
 * @param {AlertaConfig} alerta
 * @param {string} dia
 * @param {Map<string, string[]>} memoria
 * @returns {string[]|null} `null` se o AgendaZap não respondeu.
 */
const horasDoLembrete = (alerta, dia, memoria) => {
  const chave = `${alerta.servico}|${alerta.atendente}|${dia}`;
  if (!memoria.has(chave)) {
    const horas = horariosAz(alerta.servico, alerta.atendente, dia);
    if (horas === null) return null;
    memoria.set(chave, horas);
  }
  return memoria.get(chave);
};

/**
 * Reserva o lembrete no AgendaZap: primeiro horário livre a partir de agora; recusado → o seguinte.
 * Sempre o nome, o telefone e o CPF do próprio colaborador.
 * @param {ConfigSistema} config
 * @param {ItemFila} item
 * @param {RegistroColaborador} colaborador
 * @param {AlertaConfig} alerta
 * @param {Map<string, string[]>} memoria
 * @param {{cid: string, momento: number}} ctx
 * @returns {{r: {resultado: string, motivo: string, id?: string, hash?: string}, dataHora: string}}
 */
const reservarLembreteNoAz = (config, item, colaborador, alerta, memoria, ctx) => {
  const recusados = new Set();
  let r = { resultado: LEMBRETES.SEM_HORARIO, motivo: 'sem horário livre hoje no serviço de lembrete' };
  let dataHora = '';
  for (let tentativa = 0; tentativa < LEMBRETES.TENTATIVAS_HORARIO; tentativa += 1) {
    const horas = horasDoLembrete(alerta, item.dia, memoria);
    if (horas === null) {
      r = { resultado: RESULTADOS_AZ.TRANSITORIO, motivo: 'AgendaZap sem resposta em /horarios' };
      break;
    }
    const hora = escolherHorarioLembrete(horas, item.dia, ctx.momento, recusados);
    if (hora === null) break;
    dataHora = `${item.dia} ${hora}`;
    r = criarAgendamentoAz({
      servico: alerta.servico,
      atendente: alerta.atendente,
      dataHora,
      nome: colaborador.nome,
      telefone: colaborador.telefone,
      cpf: colaborador.cpf,
      chave: chaveIdempotenciaDoLembrete(item),
    });
    registrarIntegracao(config, {
      cid: ctx.cid,
      instante: ctx.momento,
      sistema: 'AgendaZap',
      rota: 'POST /agendamentos (lembrete)',
      status: r.status,
      ms: r.ms,
      tentativas: r.tentativas,
      resultado: r.resultado,
      erro: r.resultado === RESULTADOS_AZ.SUCESSO ? '' : r.motivo,
    });
    if (r.resultado !== RESULTADOS_AZ.HORARIO) break;
    recusados.add(hora);
    memoria.delete(`${alerta.servico}|${alerta.atendente}|${item.dia}`);
  }
  return { r, dataHora };
};

/**
 * Evento de negócio de um lembrete que terminou (enviado, recusado, dispensado, não enviado).
 * @param {ConfigSistema} config
 * @param {ItemFila} item
 * @param {RegistroColaborador|null} colaborador
 * @param {{cid: string, momento: number}} ctx
 * @returns {void}
 */
const registrarEventoLembrete = (config, item, colaborador, ctx) => {
  const resultados = {
    [SITUACOES_FILA.ENVIADO]: 'Enviado',
    [SITUACOES_FILA.RECUSADO]: 'Recusado pelo AgendaZap',
    [SITUACOES_FILA.DESCARTADO]: 'Dispensado',
    [SITUACOES_FILA.NAO_ENVIADO]: 'Não enviado',
  };
  if (!resultados[item.situacao]) return;
  registrarEvento(config, {
    cid: ctx.cid,
    instante: ctx.momento,
    empresa: item.empresa,
    papel: PAPEL_SISTEMA,
    quem: LEMBRETES.QUEM,
    cpfQuem: '',
    evento: 'Lembrete',
    caso: item.caso,
    cpfColaborador: colaborador ? colaborador.cpf : '',
    resultado: resultados[item.situacao],
    detalhe: item.situacao === SITUACOES_FILA.ENVIADO ? `${item.dataHora} · tentativa ${item.tentativas}` : item.ultimoErro,
  });
};

/**
 * Processa um item reservado: reconfere, envia e grava. Pausa ligada no meio da execução devolve o
 * item à fila; passou do fim → `NAO_ENVIADO`. Nunca lança.
 * @param {ItemFila} item
 * @param {Map<string, string[]>} memoria
 * @param {number} momento
 * @returns {ItemFila}
 */
const processarLembrete = (item, memoria, momento) => {
  const ctx = { cid: Utilities.getUuid().toLowerCase(), momento };
  let config = null;
  let colaborador = null;
  let final;
  try {
    config = obterConfig();
    if (config.pausas.lembretes) {
      final = { ...item, situacao: SITUACOES_FILA.PENDENTE };
    } else if (lembreteForaDoHorario(config, item, momento)) {
      final = { ...item, situacao: SITUACOES_FILA.NAO_ENVIADO, ultimoErro: `não saiu até ${textoDaHora(config.lembrete.fim)}` };
    } else {
      const conferido = conferirAntesDoLembrete(config, item);
      ({ colaborador } = conferido);
      if (conferido.motivo) {
        final = { ...item, situacao: SITUACOES_FILA.DESCARTADO, ultimoErro: conferido.motivo };
      } else {
        const { r, dataHora } = reservarLembreteNoAz(config, item, colaborador, conferido.alerta, memoria, ctx);
        final = itemDepoisDoEnvio(item, r, momento, dataHora);
      }
    }
  } catch (erro) {
    logErroTecnico('lembretes', 'falha ao processar lembrete', erro, { chave: item.chave, cid: ctx.cid });
    final = itemDepoisDoEnvio(item, { resultado: RESULTADOS_AZ.TRANSITORIO, motivo: textoLog(erro instanceof ConfigError ? `configuração: ${erro.message}` : 'falha interna') }, momento, '');
    if (config === null) return final;
  }
  comLockDoScript('lembretes.gravar', () => {
    regravarItensFila(config, [final]);
    if (final.situacao === SITUACOES_FILA.RECUSADO) {
      gravarAvisos(config, [AVISO.DESTINO_RH, AVISO.DESTINO_ADMIN].map((destino) => ({
        empresa: final.empresa,
        destino,
        tipo: TIPOS_AVISO.LEMBRETE_RECUSADO,
        colaborador: final.colaborador,
        caso: final.caso,
        detalhe: `O AgendaZap recusou o lembrete (${final.ultimoErro}). Confira o telefone e o CPF do cadastro`,
        chave: `lembrete-recusado|${destino}|${final.colaborador}`,
      })), momento);
    }
  });
  if (final.situacao === SITUACOES_FILA.RECUSADO) {
    registrarFalha(config, {
      cid: ctx.cid, instante: momento, origem: 'servidor', etapa: 'lembretes/enviar', codigo: 'LEMBRETE_RECUSADO', mensagem: final.ultimoErro, tentativas: final.tentativas,
    });
  }
  registrarEventoLembrete(config, final, colaborador, ctx);
  logTecnico('info', 'lembretes', 'item processado', {
    empresa: final.empresa, situacao: final.situacao, tentativas: final.tentativas, motivo: final.ultimoErro, ms: Date.now() - momento,
  });
  return final;
};

/**
 * Uma execução do gatilho. Devolve o resumo (log técnico e quem rodar no editor).
 * @param {number} agora
 * @returns {Record<string, unknown>}
 */
const processarLembretes = (agora) => {
  const config = obterConfig();
  const props = PropertiesService.getScriptProperties();
  props.setProperty(LEMBRETES.PROP_ULTIMA_EXECUCAO, String(agora));
  const janela = janelaDoDia(config, agora);
  const resumo = { dia: janela.dia };
  const propDiaFechado = propriedadeDoModo(config, LEMBRETES.PROP_DIA_FECHADO);
  const fechar = diasParaFechar(String(props.getProperty(propDiaFechado) || ''), janela, agora);
  if (fechar.length > 0) {
    resumo.fechados = fechar.map((dia) => fecharDiaDeLembretes(config, dia, agora));
    props.setProperty(propDiaFechado, fechar[fechar.length - 1]);
  }
  if (config.pausas.lembretes) return { ...resumo, pausado: true };
  if (agora < janela.inicio || agora >= janela.fim) return { ...resumo, foraDaJanela: true };
  const montagem = montarFilaDoDia(config, agora, janela);
  if (montagem) resumo.montagem = montagem;
  const flagVazia = `${LEMBRETES.PREFIXO_VAZIA}${janela.dia}`;
  if (cacheLerJson(flagVazia) !== null) return { ...resumo, fila: 'vazia' };
  const { itens, horarios, vazia } = reservarLembretes(config, agora, janela.dia);
  if (vazia) {
    cacheGravarJson(flagVazia, true, LEMBRETES.TTL_VAZIA_S);
    return { ...resumo, fila: 'vazia' };
  }
  const memoria = new Map();
  const finais = itens.map((item, i) => {
    const espera = horarios[i] - Date.now();
    if (espera > 0) Utilities.sleep(espera);
    return processarLembrete(item, memoria, Date.now());
  });
  const contar = (situacao) => finais.filter((f) => f.situacao === situacao).length;
  return {
    ...resumo,
    reservados: itens.length,
    enviados: contar(SITUACOES_FILA.ENVIADO),
    recusados: contar(SITUACOES_FILA.RECUSADO),
    dispensados: contar(SITUACOES_FILA.DESCARTADO),
    naoEnviados: contar(SITUACOES_FILA.NAO_ENVIADO),
    adiados: contar(SITUACOES_FILA.PENDENTE),
  };
};

/**
 * Gatilho de minuto em minuto. Resumo no log técnico a cada execução, mesmo sem nada a fazer.
 * @returns {void}
 */
function gatilhoLembretes() {
  rodarTarefa('gatilhoLembretes', () => processarLembretes(Date.now()));
}

/* ───────────────────────── Simulação e verificação ───────────────────────── */

/**
 * Linhas da simulação de hoje (pura): quem receberia, em que ordem, e quem fica de fora e por quê.
 * @param {ConfigSistema} config
 * @param {PlanoLembretes} plano
 * @param {ItemFila[]} filaDeHoje
 * @param {number} agora
 * @returns {string[]}
 */
const linhasDaSimulacao = (config, plano, filaDeHoje, agora) => {
  const janela = janelaDoDia(config, agora);
  const naFila = new Map(filaDeHoje.map((i) => [i.colaborador, i]));
  const desde = (p) => formatarInstante(p.pendenteDesde);
  const cabecalho = [
    `Lembretes de ${dataBr(plano.dia)} · de ${textoDaHora(config.lembrete.inicio)} a ${textoDaHora(config.lembrete.fim)} · `
      + `${config.lembrete.porMinuto} por minuto · vagas até o fim: ${capacidadeRestante(agora, janela, config.lembrete.porMinuto)}`,
    ...(config.pausas.lembretes ? ['⚠️ Lembretes pausados: nada sai enquanto pausado, e o que não sair até o fim não é compensado'] : []),
    ...(config.teste.ativo ? ['⚠️ Modo teste: só os telefones de teste.telefones recebem'] : []),
  ];
  const recebem = plano.recebem.map((p, i) => {
    const item = naFila.get(p.colaborador);
    return `${i + 1}. ${p.nome} · ${p.empresa} · CPF ${mascararCpf(p.cpf)} · pendente desde ${desde(p)} · `
      + `serviço ${p.alerta.servico} a partir de ${textoDaHora(p.alerta.inicio || config.lembrete.inicio)} · `
      + `${item ? `na fila: ${item.situacao}${item.ultimoErro ? ` (${item.ultimoErro})` : ''}` : 'ainda não está na fila'}`;
  });
  const deFora = plano.deFora.map((p) => `· ${p.nome || p.colaborador} · ${p.empresa} · ${p.motivo}`);
  const semPendencia = filaDeHoje.filter((i) => !plano.recebem.some((p) => p.colaborador === i.colaborador))
    .map((i) => `· ${i.colaborador} · ${i.empresa} · na fila de hoje como ${i.situacao}${i.ultimoErro ? ` (${i.ultimoErro})` : ''}, sem caso pendente agora`);
  return [
    ...cabecalho,
    `— Recebem hoje (${recebem.length}), nesta ordem:`, ...(recebem.length > 0 ? recebem : ['(ninguém)']),
    `— Ficam de fora (${deFora.length}):`, ...(deFora.length > 0 ? deFora : ['(ninguém)']),
    ...(semPendencia.length > 0 ? ['— Já na fila de hoje e sem pendência agora:', ...semPendencia] : []),
  ];
};

/**
 * Simulação de hoje, sem enviar nada.
 * @param {ConfigSistema} config
 * @param {number} agora
 * @returns {{linhas: string[], plano: PlanoLembretes}}
 */
const simularLembretes = (config, agora) => {
  const plano = planejarLembretes(lerEntradaDosLembretes(config, agora));
  return { linhas: linhasDaSimulacao(config, plano, lerFilaDoDia(config, plano.dia), agora), plano };
};

/**
 * Linhas da verificação (pura): alerta por empresa, gatilho, fila de hoje e dias sem fechamento.
 * @param {ConfigSistema} config
 * @param {ItemFila[]} itens       Todos os itens da aba Fila.
 * @param {number|null} ultimaExecucao
 * @param {number} agora
 * @returns {Array<[string, string]>}
 */
const linhasDosLembretes = (config, itens, ultimaExecucao, agora) => {
  const janela = janelaDoDia(config, agora);
  const alertas = Object.values(config.empresas).filter((e) => e.ativa).map((e) => [e, alertaDoLembrete(config, e.id)])
    .filter(([, a]) => a !== null)
    .map(([e, a]) => ['✅', `Lembretes de ${e.id}: serviço ${a.servico}, atendente ${a.atendente}, a partir de ${textoDaHora(a.inicio || config.lembrete.inicio)}`]);
  const minutos = ultimaExecucao === null ? null : Math.round((agora - ultimaExecucao) / 60000);
  let gatilho = ['⚠️', 'Lembretes: o gatilho ainda não rodou (rode instalarSistema)'];
  if (minutos !== null) {
    gatilho = agora - ultimaExecucao > LEMBRETES.PARADO_MS
      ? ['⚠️', `Lembretes: gatilho parado (última execução há ${minutos} min)`]
      : ['✅', `Lembretes: gatilho rodando (última execução há ${minutos} min)`];
  }
  const hoje = itens.filter((i) => i.dia === janela.dia);
  const c = resumoDoDia(hoje.map((i) => ({ ...i, empresa: '*' })))['*'] || {
    enviados: 0, recusados: 0, naoEnviados: 0, descartados: 0, abertos: 0,
  };
  const vagas = capacidadeRestante(agora, janela, config.lembrete.porMinuto);
  const naoCabe = agora < janela.fim && c.abertos > vagas;
  const atrasada = agora >= janela.fim + LEMBRETES.PARADO_MS && c.abertos > 0;
  const fila = [naoCabe || atrasada ? '⚠️' : '✅', `Fila de lembretes de hoje: ${c.enviados} enviado(s), ${c.recusados} recusado(s), `
    + `${c.abertos} na fila${naoCabe ? ` (vagas para ${vagas} até ${textoDaHora(config.lembrete.fim)})` : ''}${atrasada ? ' depois do horário-limite' : ''}, `
    + `${c.descartados} dispensado(s), ${c.naoEnviados} não enviado(s)`];
  const antigos = itens.filter((i) => i.dia < janela.dia && SITUACOES_FILA_ABERTAS.includes(i.situacao)).length;
  return [
    ...alertas, gatilho, fila,
    ...(antigos > 0 ? [['⚠️', `Fila de lembretes: ${antigos} item(ns) de dias anteriores sem fechamento`]] : []),
  ];
};
