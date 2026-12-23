/**
 * @file Funções de suporte rodadas no editor (prompt 13.3), no padrão do `92_CorrecaoPontual.gs` do
 * Portal de NF: parâmetros no topo do arquivo, resultado no Registro de execução e uso registrado no
 * log de Eventos (com o e-mail de quem rodou).
 *
 * `rastrearCaso`: pelo CPF do colaborador ou pelo código curto de um erro (os 8 caracteres que a tela
 * mostra), monta a linha do tempo a partir do Estado e dos logs: casos e situação, histórico,
 * agendamentos, sessões, eventos, integrações e falhas. Só leitura. Sem CID nem dado lido do atestado
 * (essas colunas nunca são impressas).
 *
 * `simularLembretesDeHoje` (Incremento 4): quem receberia lembrete hoje, em que ordem, e quem fica de
 * fora e por quê, com a situação de cada um na fila de hoje. Usa o mesmo plano da montagem da fila
 * (`planejarLembretes`), então bate com o que sai. Não envia nada nem grava na fila.
 *
 * Como usar: preencha UM dos dois campos de RASTREAR abaixo, salve, selecione `rastrearCaso` e
 * Executar. Para a simulação, selecione `simularLembretesDeHoje` e Executar (sem parâmetros).
 */

/**
 * Parâmetros do `rastrearCaso`. Preencha um deles.
 * @readonly
 */
const RASTREAR = Object.freeze({
  cpf: '',
  codigo: '',
});

/**
 * @typedef {Object} RegistroLinhaDoTempo
 * @property {number} instante
 * @property {string} fonte     Ex.: 'Caso', 'Histórico', 'Agendamento', 'Evento', 'Falha'.
 * @property {string} texto     Sem CID nem dado lido do atestado.
 */

/* ───────────────────────── Regras (puras) ───────────────────────── */

/**
 * Código curto digitado → 8 caracteres hexadecimais minúsculos, ou ''.
 * @param {unknown} valor
 * @returns {string}
 */
const normalizarCodigoCurto = (valor) => {
  const texto = normalizarEspacos(valor).toLowerCase().replace(/[^0-9a-f]/g, '');
  return /^[0-9a-f]{8}$/.test(texto) ? texto : '';
};

/**
 * Linha do tempo em ordem, uma linha por registro (pura).
 * @param {RegistroLinhaDoTempo[]} registros
 * @returns {string[]}
 */
const montarLinhaDoTempo = (registros) => [...registros]
  .sort((a, b) => a.instante - b.instante || a.fonte.localeCompare(b.fonte))
  .map((r) => `${r.instante ? formatarInstante(r.instante) : '—'} · ${r.fonte} · ${r.texto}`);

/**
 * Registros de um caso (pura): o envio e a situação atual, sem leitura, CID ou arquivo.
 * @param {Caso} caso
 * @returns {RegistroLinhaDoTempo[]}
 */
const registrosDoCaso = (caso) => [{
  instante: caso.enviadoEm,
  fonte: 'Caso',
  texto: `${caso.id} · ${caso.origem}${caso.plataforma ? ` (${caso.plataforma})` : ''} · situação atual ${caso.situacao}`
    + `${caso.agendamentoAtual ? ` · agendamento ${caso.agendamentoAtual}` : ''} · faltas ${caso.faltas} · cancelamentos ${caso.cancelamentos}`
    + `${caso.conflitoEm ? ' · conflito de cadastro' : ''} · leitura ${caso.situacaoLeitura}`
    + `${caso.indicioTipo ? ` · indício ${caso.indicioTipo}` : ''}${caso.tipoServidor ? ` · lido pelo servidor: ${caso.tipoServidor}` : ''}`
    + ` · autenticidade ${caso.autenticidade || '—'}${caso.motivoAutenticidade ? ` (${caso.motivoAutenticidade})` : ''}`,
}];

/**
 * Registros de um agendamento (pura).
 * @param {Agendamento} a
 * @returns {RegistroLinhaDoTempo[]}
 */
const registrosDoAgendamento = (a) => [{
  instante: a.criadoEm ?? 0,
  fonte: 'Agendamento',
  texto: `${a.id} · consulta ${a.dataHora} · ${a.situacao} · casos ${a.casos.join(',')} · AgendaZap ${a.idAz} · origem ${a.origem}`
    + `${a.cancelamentoPendente ? ` · cancelamento ${a.cancelamentoPendente} pendente` : ''}`,
}];

/* ───────────────────────── Leitura ───────────────────────── */

/**
 * Linhas de uma aba de log cuja coluna é igual (ou começa com) o valor.
 * @param {GoogleAppsScript.Spreadsheet.Sheet|null} aba
 * @param {number} coluna 1-based.
 * @param {string} valor
 * @param {boolean} inteira
 * @returns {unknown[][]}
 */
const linhasDoLog = (aba, coluna, valor, inteira) => {
  if (!aba || aba.getLastRow() < 2 || valor === '') return [];
  const largura = aba.getLastColumn();
  const achados = aba.getRange(2, coluna, aba.getLastRow() - 1, 1).createTextFinder(valor).matchEntireCell(inteira).findAll();
  return [...new Set(achados.map((r) => r.getRow()))].sort((a, b) => a - b)
    .map((linha) => aba.getRange(linha, 1, 1, largura).getValues()[0])
    .filter((v) => inteira || String(v[coluna - 1]).startsWith(valor));
};

/**
 * Planilhas de logs do ano do instante e do anterior (as que existirem).
 * @param {ConfigSistema} config
 * @param {number} agora
 * @returns {GoogleAppsScript.Spreadsheet.Spreadsheet[]}
 */
const planilhasDeLogsRecentes = (config, agora) => {
  const ano = partesLocais(agora).ano;
  return [ano - 1, ano].map((a) => idLogsDoAno(config, a)).filter(Boolean)
    .map((id) => abrirPlanilhaConfigurada(id, 'logs'));
};

/**
 * Registros dos logs pelo ID de correlação (prefixo) ou pelo CPF do colaborador.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet[]} planilhas
 * @param {{codigo?: string, cpf?: string}} filtro
 * @returns {{registros: RegistroLinhaDoTempo[], cpfs: string[]}}
 */
const registrosDosLogs = (planilhas, filtro) => {
  const registros = [];
  const cpfs = new Set();
  planilhas.forEach((ss) => {
    const eventos = ss.getSheetByName(ABAS_LOG.EVENTOS);
    const linhasEventos = filtro.codigo
      ? linhasDoLog(eventos, 2, filtro.codigo, false)
      : [...linhasDoLog(eventos, 9, filtro.cpf, true), ...linhasDoLog(eventos, 6, filtro.cpf, true)];
    const vistas = new Set();
    linhasEventos.forEach((v) => {
      const chave = `${v[0]}|${v[1]}|${v[6]}|${v[7]}`;
      if (vistas.has(chave)) return;
      vistas.add(chave);
      if (/^\d{11}$/.test(String(v[8]))) cpfs.add(String(v[8]));
      registros.push({
        instante: instanteDaCelula(v[0]) ?? 0,
        fonte: 'Evento',
        texto: `${v[6]} · ${v[9]}${v[7] ? ` · caso ${v[7]}` : ''}${v[10] ? ` · ${v[10]}` : ''} · ${v[3]} ${v[4]} · código ${String(v[1]).slice(0, 8).toUpperCase()}`,
      });
    });
    const cids = filtro.codigo ? [filtro.codigo] : [...new Set(linhasEventos.map((v) => String(v[1]).slice(0, 8)))];
    cids.forEach((cid) => {
      linhasDoLog(ss.getSheetByName(ABAS_LOG.INTEGRACOES), 2, cid, false).forEach((v) => registros.push({
        instante: instanteDaCelula(v[0]) ?? 0, fonte: 'Integração', texto: `${v[2]} ${v[3]} · HTTP ${v[4]} · ${v[5]} ms · ${v[7]}${v[8] ? ` · ${v[8]}` : ''}`,
      }));
      linhasDoLog(ss.getSheetByName(ABAS_LOG.FALHAS), 2, cid, false).forEach((v) => registros.push({
        instante: instanteDaCelula(v[0]) ?? 0, fonte: 'Falha', texto: `${v[2]} · ${v[3]} · ${v[4]} · ${v[5]}`,
      }));
    });
  });
  return { registros, cpfs: [...cpfs] };
};

/**
 * Registros do Estado de um colaborador: casos, histórico, agendamentos e sessões.
 * @param {ConfigSistema} config
 * @param {RegistroColaborador} colaborador
 * @returns {RegistroLinhaDoTempo[]}
 */
const registrosDoEstado = (config, colaborador) => {
  const escopo = { empresa: colaborador.empresa };
  const situacao = lerSituacaoDaPessoa(config, colaborador.empresa, colaborador.id);
  const historico = situacao.casos.flatMap((c) => {
    const aba = abaEstado(config, ABAS_ESTADO.HISTORICO);
    if (aba.getLastRow() < 2) return [];
    return linhasDoLog(aba, 1, `${c.id}|`, false).map((v) => ({
      instante: Number(String(v[0]).split('|')[1]) || 0,
      fonte: 'Histórico',
      texto: `${c.id} · ${v[2] || '(novo)'} → ${v[3]} · ${v[4]} · ${v[5]} ${v[6]}${v[7] ? ` · motivo: ${v[7]}` : ''} · código ${String(v[8]).slice(0, 8).toUpperCase()}`,
    }));
  });
  const sessoes = buscarLinhasPorColunaComEscopo(config, ABAS_ESTADO.SESSOES, escopo, 3, colaborador.id).map((l) => ({
    instante: instanteDaCelula(l.valores[4]) ?? 0,
    fonte: 'Sessão',
    texto: `${l.valores[2]} · ${instanteDaCelula(l.valores[6]) ? `encerrada em ${formatarInstante(instanteDaCelula(l.valores[6]))} (${l.valores[8]})` : 'aberta'}`,
  }));
  return [
    ...situacao.casos.flatMap(registrosDoCaso), ...historico, ...situacao.agendamentos.flatMap(registrosDoAgendamento), ...sessoes,
  ];
};

/**
 * Rastreia pelos parâmetros. Devolve as linhas do relatório.
 * @param {{cpf: string, codigo: string}} parametros
 * @param {number} agora
 * @returns {string[]}
 */
const rastrear = (parametros, agora) => {
  const config = obterConfig();
  const codigo = normalizarCodigoCurto(parametros.codigo);
  let cpf = normalizarCpf(parametros.cpf);
  if (codigo === '' && cpf === '') return ['❌ Preencha RASTREAR.cpf ou RASTREAR.codigo no topo do arquivo 92_Suporte.gs'];
  const planilhas = planilhasDeLogsRecentes(config, agora);
  const linhas = [];
  let registros = [];
  if (codigo !== '') {
    const doCodigo = registrosDosLogs(planilhas, { codigo });
    registros = doCodigo.registros;
    linhas.push(`Código ${codigo.toUpperCase()}: ${registros.length} registro(s) nos logs`);
    if (cpf === '' && doCodigo.cpfs.length === 1) [cpf] = doCodigo.cpfs;
  }
  if (cpf !== '') {
    const colaboradores = buscarLinhasPorColunaComEscopo(config, ABAS_ESTADO.COLABORADORES, { empresa: ESCOPO_TODAS }, 2, cpf)
      .map(registroColaboradorDaLinha);
    if (colaboradores.length === 0) linhas.push(`CPF ${mascararCpf(cpf)}: nenhum colaborador no Estado do modo atual`);
    colaboradores.forEach((c) => {
      linhas.push(`Colaborador ${c.id} · ${c.nome} · empresa ${c.empresa} · unidade ${c.unidade} · ${c.ativo ? 'ativo' : 'inativo'}`);
      registros = [...registros, ...registrosDoEstado(config, c)];
    });
    if (codigo === '') registros = [...registros, ...registrosDosLogs(planilhas, { cpf }).registros];
  }
  registrarEvento(config, {
    cid: Utilities.getUuid().toLowerCase(),
    instante: agora,
    empresa: '',
    papel: 'EDITOR',
    quem: Session.getEffectiveUser().getEmail(),
    cpfQuem: '',
    evento: 'Suporte: rastrearCaso',
    cpfColaborador: cpf,
    resultado: `${registros.length} registro(s)`,
    detalhe: codigo ? `por código ${codigo.toUpperCase()}` : 'por CPF',
  });
  return [...linhas, '— Linha do tempo', ...montarLinhaDoTempo(registros)];
};

/**
 * Linha do tempo de um caso. Preencha RASTREAR no topo deste arquivo, selecione e clique em Executar.
 * @returns {string[]}
 */
function rastrearCaso() {
  const linhas = rastrear(RASTREAR, Date.now());
  linhas.forEach((linha) => console.log(linha));
  return linhas;
}

/**
 * Quem recebe lembrete hoje, em que ordem, e quem fica de fora e por quê. Não envia nada.
 * Selecione no editor e clique em Executar.
 * @returns {string[]}
 */
function simularLembretesDeHoje() {
  const agora = Date.now();
  const config = obterConfig();
  const { linhas, plano } = simularLembretes(config, agora);
  registrarEvento(config, {
    cid: Utilities.getUuid().toLowerCase(),
    instante: agora,
    empresa: '',
    papel: 'EDITOR',
    quem: Session.getEffectiveUser().getEmail(),
    cpfQuem: '',
    evento: 'Suporte: simularLembretesDeHoje',
    resultado: `${plano.recebem.length} recebem, ${plano.deFora.length} de fora`,
    detalhe: plano.dia,
  });
  linhas.forEach((linha) => console.log(linha));
  return linhas;
}
