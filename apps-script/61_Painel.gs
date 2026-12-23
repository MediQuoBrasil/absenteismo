/**
 * @file Lista do painel por empresa e as ações que a usam (especificação 2.4, 3.1, 3.2 e 5; prompt 6.3
 * a 6.5, 9 e 12; D5, D7, D9, D22).
 *
 * Uma lista por empresa (colaboradores e casos, com o que as telas precisam), montada no servidor e
 * filtrada na memória do navegador. A médica combina as listas das empresas no navegador
 * (`saude.painel`); o RH e o admin usam `gestao.painel` (Incremento 7): o RH, só a da própria
 * empresa, sem o que é da conferência da médica (motivo e camadas da autenticidade, alertas de
 * leitura, indício e tipo lido) e com `DIVERGENTE` sem parecer como `EM_ANALISE` ("em análise pela
 * médica", 6.3); o admin, a lista inteira de uma empresa ou de todas. Sem CPF nem nascimento (D22):
 * a idade vai calculada. "Emitido por médico da MediQuo?" e os valores corrigidos pela médica são
 * calculados aqui, nunca gravados. "Aguardando parecer" e "Faltou" são etiquetas que a tela calcula
 * (D9) com a consulta e o último agendamento de cada caso. Os indicadores do dashboard também são
 * calculados no navegador (`assets/js/painel/indicadores.js`), com os períodos de atividade de cada
 * colaborador (Incremento 7, lista versão 2) e a linha de base da configuração.
 *
 * Cache (escopo Script, D5, risco aceito): `lista:{empresa}` comprimida (gzip) e fatiada em partes de
 * até 90 KB, por 6 h, válida só com a versão `lista:ver:{empresa}`, trocada a cada gravação da
 * empresa (casos, cadastro, fechamento do dia dos lembretes) e removida por instalar e recarregar a
 * configuração. A versão é lida antes das abas; `null` no get é caminho esperado (monta da planilha).
 * Lista em cache com outro formato (`v`) também é montada de novo. Acima de 10 partes a lista segue
 * sem cache (log técnico). Padrão: casos enviados nos últimos 12 meses, mais todos os casos em
 * andamento; os anteriores sob demanda (`{todos: true}`, sem cache). Avisos e linha de base não
 * entram no cache: os avisos são lidos da aba a cada `gestao.painel`; a linha de base vem da
 * configuração.
 *
 * `saude.caso` {caso}: o detalhe de um caso (leitura com método e confiança, camadas da
 * autenticidade, histórico, agendamentos, versões do parecer e os outros casos da pessoa), lido na
 * hora com `TextFinder`, sem cache: fica fora da lista para ela caber no cache.
 */

/**
 * @readonly
 */
const PAINEL = Object.freeze({
  MESES_PADRAO: 12,
  // Incremento 8: a lista padrão começa 60 dias antes dos 12 meses, para as janelas de recorrência e
  // INSS do período mais antigo (que podem começar antes dele) não ficarem sem os casos do começo.
  FOLGA_JANELA_DIAS: 60,
  PREFIXO_LISTA: 'lista:',
  PREFIXO_VERSAO: 'lista:ver:',
  VERSAO_LISTA: 2,
});

/**
 * @typedef {Object} DadosDaEmpresa
 * @property {RegistroColaborador[]} colaboradores
 * @property {Caso[]} casos
 * @property {Agendamento[]} agendamentos
 * @property {LinhaParecer[]} pareceres
 * @property {Map<string, number>} lembretes  Caso → lembretes enviados.
 */

/* ───────────────────────── Regras (puras) ───────────────────────── */

/**
 * Idade em anos completos numa data.
 * @param {string} nascimento `aaaa-mm-dd` ('' → null).
 * @param {string} hoje       `aaaa-mm-dd`.
 * @returns {number|null}
 */
const idadeEm = (nascimento, hoje) => {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(nascimento)) return null;
  const anos = Number(hoje.slice(0, 4)) - Number(nascimento.slice(0, 4));
  return hoje.slice(5) < nascimento.slice(5) ? anos - 1 : anos;
};

/**
 * Celular para a tela da equipe: `(34) 90000-0001`.
 * @param {string} digitos
 * @returns {string}
 */
const telefoneParaTela = (digitos) => (/^\d{11}$/.test(digitos)
  ? `(${digitos.slice(0, 2)}) ${digitos.slice(2, 7)}-${digitos.slice(7)}` : digitos);

/**
 * Emissor para a tela: nome e registro ("CRM 123456/SP").
 * @param {unknown} valor
 * @returns {{nome: string, registro: string}|null}
 */
const emissorParaTela = (valor) => {
  if (!valor || typeof valor !== 'object') return null;
  const e = /** @type {Record<string, string>} */ (valor);
  const registro = e.registro ? `${e.registroTipo || 'CRM'} ${e.registro}${e.uf ? `/${e.uf}` : ''}` : '';
  return { nome: e.nome || '', registro };
};

/**
 * Alertas de leitura de um caso (pura), sem valor lido.
 * @param {Caso} caso
 * @returns {string[]}
 */
const alertasDoCaso = (caso) => {
  if (caso.situacaoLeitura === 'PENDENTE') return ['Leitura pendente'];
  if (caso.situacaoLeitura === 'FALHA') return ['Falha na leitura'];
  const alertas = [];
  const declaracao = caso.situacao === SITUACOES_CASO.DECLARACAO;
  if (!declaracao && valorEfetivo(caso, 'dias').valor === null) alertas.push('Dias não lidos');
  const emissor = valorEfetivo(caso, 'emissor');
  if (emissor.valor === null && !emissor.corrigido) alertas.push('Emissor não lido');
  const p = caso.leitura && caso.leitura.paciente;
  if (p && p.nome === 'difere') alertas.push('Nome difere do cadastro');
  if (p && p.cpf === 'difere') alertas.push('CPF difere do cadastro');
  if (p && p.nascimento === 'difere') alertas.push('Nascimento difere do cadastro');
  if (caso.leitura && caso.leitura.registroConfere === false) alertas.push('CRM do texto difere dos metadados');
  return alertas;
};

/**
 * Caso como vai para a lista (pura).
 * @param {ConfigSistema} config
 * @param {Caso} caso
 * @param {{agendamentos: Agendamento[], parecer: LinhaParecer|null, lembretes: number}} ctx
 * @returns {Record<string, unknown>}
 */
const casoParaLista = (config, caso, ctx) => {
  const v = valoresEfetivosDoCaso(caso);
  const plataforma = config.plataformas.find((p) => p.id === caso.plataforma);
  const atual = ctx.agendamentos.find((a) => a.id === caso.agendamentoAtual) || null;
  const ultimo = [...ctx.agendamentos].sort((a, b) => (b.criadoEm || 0) - (a.criadoEm || 0))[0] || null;
  const leitura = caso.leitura && caso.leitura.campos ? caso.leitura : null;
  return {
    id: caso.id,
    colaborador: caso.colaborador,
    situacao: caso.situacao,
    origem: caso.origem,
    plataforma: plataforma ? plataforma.nome : '',
    enviadoEm: caso.enviadoEm,
    indicio: caso.indicioTipo,
    tipoLido: caso.tipoServidor || (leitura ? leitura.tipo : ''),
    tipoConfirmado: caso.tipoConfirmado && caso.tipoConfirmado.tipo ? caso.tipoConfirmado.tipo : '',
    leitura: caso.situacaoLeitura,
    cid: v.cid,
    dias: v.dias,
    inicio: v.inicio,
    fim: v.fim,
    emissao: v.emissao,
    emissor: { valor: emissorParaTela(v.emissor.valor), corrigido: v.emissor.corrigido },
    autenticidade: caso.autenticidade,
    motivoAutenticidade: caso.motivoAutenticidade,
    origemAutenticidade: caso.origemAutenticidade,
    emitidoMediquo: emitidoPorMediquoDoCaso(config, caso),
    primeiroAgendamentoEm: caso.primeiroAgendamentoEm,
    consultaRealizadaEm: caso.consultaRealizadaEm,
    faltas: caso.faltas,
    cancelamentos: caso.cancelamentos,
    conflito: caso.conflitoEm !== null,
    consulta: atual ? { dataHora: atual.dataHora, situacao: atual.situacao } : null,
    ultimoAgendamento: ultimo ? ultimo.situacao : '',
    lembretes: ctx.lembretes,
    parecer: ctx.parecer ? { numero: ctx.parecer.numero, versao: ctx.parecer.versao, emitidoEm: ctx.parecer.emitidoEm } : null,
    encerramento: caso.encerramento ? { motivo: String(caso.encerramento.motivo || ''), em: Number(caso.encerramento.em) || null } : null,
    alertas: alertasDoCaso(caso),
    pendenteDesde: caso.situacao === SITUACOES_CASO.PENDENTE ? pendenteDesdeDoCaso(caso, ctx.agendamentos) : null,
    versao: caso.versao,
  };
};

/**
 * Períodos de atividade para a lista (pura). Cadastro antigo sem período: um período desde a
 * criação da linha ('' = desde sempre), aberto se a pessoa está ativa.
 * @param {RegistroColaborador} c
 * @returns {PeriodoAtividade[]}
 */
const periodosParaLista = (c) => {
  if (c.periodos.length > 0) return c.periodos;
  if (!c.ativo) return [];
  return [{ de: lerDataIso(c.valores ? c.valores[9] : ''), ate: null }];
};

/**
 * Lista do painel de uma empresa (pura).
 * @param {ConfigSistema} config
 * @param {string} empresa
 * @param {DadosDaEmpresa} d
 * @param {number} agora
 * @param {number|null} desde  Envio mínimo (ms); `null` = todos. Casos em andamento entram sempre.
 * @returns {Record<string, unknown>}
 */
const montarListaDaEmpresa = (config, empresa, d, agora, desde) => {
  const hoje = dataLocalIso(agora);
  const abertos = [SITUACOES_CASO.PENDENTE, SITUACOES_CASO.AGENDADO];
  const agendamentosDoCaso = new Map();
  d.agendamentos.forEach((a) => a.casos.forEach((id) => agendamentosDoCaso.set(id, [...(agendamentosDoCaso.get(id) || []), a])));
  const vigentes = new Map(d.pareceres.filter((p) => p.vigente).map((p) => [p.caso, p]));
  const casos = d.casos.filter((c) => desde === null || c.enviadoEm >= desde || abertos.includes(c.situacao))
    .sort((a, b) => b.enviadoEm - a.enviadoEm)
    .map((c) => casoParaLista(config, c, {
      agendamentos: agendamentosDoCaso.get(c.id) || [], parecer: vigentes.get(c.id) || null, lembretes: d.lembretes.get(c.id) || 0,
    }));
  const e = config.empresas[empresa];
  return {
    v: PAINEL.VERSAO_LISTA,
    empresa: { id: empresa, nome: e ? e.nome : empresa },
    unidades: unidadesDaEmpresa(config, empresa).map((u) => u.nome),
    desde,
    colaboradores: d.colaboradores.map((c) => ({
      id: c.id,
      nome: c.nome,
      unidade: c.unidade,
      ativo: c.ativo,
      idade: idadeEm(c.nascimento, hoje),
      telefone: telefoneParaTela(c.telefone),
      periodos: periodosParaLista(c),
    })).sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR')),
    casos,
  };
};

/**
 * Início da janela padrão: o primeiro dia do mês de 12 meses atrás, menos 60 dias de folga para as
 * janelas de recorrência e INSS (à meia-noite local).
 * @param {number} agora
 * @returns {number}
 */
const desdePadrao = (agora) => {
  const hoje = dataLocalIso(agora);
  const ano = Number(hoje.slice(0, 4));
  const mes = Number(hoje.slice(5, 7));
  const alvo = mes > PAINEL.MESES_PADRAO ? `${ano}-${String(mes - PAINEL.MESES_PADRAO).padStart(2, '0')}` : `${ano - 1}-${String(mes).padStart(2, '0')}`;
  return instanteDaDataHora(`${somarDiasIso(`${alvo}-01`, -PAINEL.FOLGA_JANELA_DIAS)} 00:00`);
};

/* ───────────────────────── Leitura ───────────────────────── */

/**
 * Lê as abas uma vez e separa por empresa.
 * @param {ConfigSistema} config
 * @param {string[]} empresas
 * @param {Escopo} escopo  `{empresa: id}` (RH) ou todas.
 * @returns {Map<string, DadosDaEmpresa>}
 */
const lerDadosDasEmpresas = (config, empresas, escopo) => {
  const inicio = Date.now();
  const doEscopo = (aba) => lerComEscopo(config, aba, escopo).filter((l) => empresas.includes(String(l.valores[1])));
  const colaboradores = doEscopo(ABAS_ESTADO.COLABORADORES).map(registroColaboradorDaLinha);
  const casos = doEscopo(ABAS_ESTADO.CASOS).map(casoDaLinha);
  const agendamentos = doEscopo(ABAS_ESTADO.AGENDAMENTOS).map(agendamentoDaLinha);
  const pareceres = doEscopo(ABAS_ESTADO.PARECERES).map(parecerDaLinha);
  const fila = doEscopo(ABAS_ESTADO.FILA);
  const porEmpresa = new Map(empresas.map((e) => [e, {
    colaboradores: [], casos: [], agendamentos: [], pareceres: [], lembretes: new Map(),
  }]));
  colaboradores.forEach((c) => porEmpresa.get(c.empresa).colaboradores.push(c));
  casos.forEach((c) => porEmpresa.get(c.empresa).casos.push(c));
  agendamentos.forEach((a) => porEmpresa.get(a.empresa).agendamentos.push(a));
  pareceres.forEach((p) => porEmpresa.get(p.empresa).pareceres.push(p));
  fila.filter((l) => String(l.valores[5]) === 'ENVIADO').forEach((l) => {
    const mapa = porEmpresa.get(String(l.valores[1])).lembretes;
    const caso = String(l.valores[2]);
    mapa.set(caso, (mapa.get(caso) || 0) + 1);
  });
  logTecnico('info', 'painel', 'abas lidas', {
    empresas: empresas.length, casos: casos.length, colaboradores: colaboradores.length, ms: Date.now() - inicio,
  });
  return porEmpresa;
};

/**
 * Listas das empresas: do cache quando a versão bate; as que faltam, das abas (uma leitura para todas).
 * @param {ConfigSistema} config
 * @param {string[]} empresas
 * @param {Escopo} escopo
 * @param {number} agora
 * @param {boolean} todos  Sem limite de data e sem cache.
 * @returns {Array<Record<string, unknown>>}
 */
const listasDasEmpresas = (config, empresas, escopo, agora, todos) => {
  if (todos) {
    const dados = lerDadosDasEmpresas(config, empresas, escopo);
    return empresas.map((e) => montarListaDaEmpresa(config, e, dados.get(e), agora, null));
  }
  const chaveVersao = (e) => `${PAINEL.PREFIXO_VERSAO}${e}`;
  const lidas = cacheLerVarios(empresas.map(chaveVersao));
  const versoes = new Map(empresas.map((e) => [e, lidas[chaveVersao(e)] || cacheNovaVersao(chaveVersao(e), CACHE_LIMITES.TTL_MAX_S)]));
  const doCache = new Map(empresas.map((e) => {
    const lida = cacheLerComprimido(`${PAINEL.PREFIXO_LISTA}${e}`, chaveVersao(e));
    return [e, lida && lida.v === PAINEL.VERSAO_LISTA ? lida : null];
  }));
  const faltam = empresas.filter((e) => doCache.get(e) === null);
  if (faltam.length > 0) {
    const dados = lerDadosDasEmpresas(config, faltam, escopo);
    const desde = desdePadrao(agora);
    faltam.forEach((e) => {
      const lista = montarListaDaEmpresa(config, e, dados.get(e), agora, desde);
      cacheGravarComprimido(`${PAINEL.PREFIXO_LISTA}${e}`, lista, versoes.get(e), CACHE_LIMITES.TTL_MAX_S);
      doCache.set(e, lista);
    });
  }
  logTecnico('info', 'painel', 'listas', { empresas: empresas.length, doCache: empresas.length - faltam.length });
  return empresas.map((e) => doCache.get(e));
};

/* ───────────────────────── Ações ───────────────────────── */

/**
 * `saude.painel` {todos?}: as listas de todas as empresas (médica e admin), para a fila de trabalho,
 * os casos e os colaboradores. 🩺
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {Record<string, unknown>}
 */
const acaoSaudePainel = (dados, contexto) => {
  const { config, instante } = contexto;
  const empresas = Object.keys(config.empresas);
  const todos = dados.todos === true;
  return {
    agora: instante,
    desde: todos ? null : desdePadrao(instante),
    consulta: { duracaoMinutos: config.consulta.duracaoMinutos },
    listas: listasDasEmpresas(config, empresas, { empresa: ESCOPO_TODAS }, instante, todos),
  };
};

/**
 * Linhas da aba Historico de um caso (chave `{caso}|{instante}|{sequência}`), com `TextFinder`.
 * @param {ConfigSistema} config
 * @param {Caso} caso
 * @returns {Array<Record<string, unknown>>}
 */
const historicoDoCaso = (config, caso) => {
  const aba = abaEstado(config, ABAS_ESTADO.HISTORICO);
  if (aba.getLastRow() < 2) return [];
  const largura = CABECALHOS_ESTADO[ABAS_ESTADO.HISTORICO].length;
  const prefixo = `${caso.id}|`;
  const linhas = aba.getRange(2, 1, aba.getLastRow() - 1, 1).createTextFinder(prefixo).findAll()
    .map((r) => ({ linha: r.getRow(), valores: aba.getRange(r.getRow(), 1, 1, largura).getValues()[0] }))
    .filter((l) => String(l.valores[0]).startsWith(prefixo));
  return filtrarPorEscopo(linhas, ABAS_ESTADO.HISTORICO, { empresa: caso.empresa }).map((l) => {
    const v = l.valores;
    const [, instante, sequencia] = String(v[0]).split('|');
    return {
      em: Number(instante) || 0, ordem: Number(sequencia) || 0, anterior: String(v[2]), nova: String(v[3]), evento: String(v[4]), papel: String(v[5]), quem: String(v[6]), motivo: String(v[7]),
    };
  }).sort((a, b) => a.em - b.em || a.ordem - b.ordem);
};

/**
 * Leitura com método e confiança para a tela da médica (sem CPF nem nascimento lidos: só a comparação).
 * @param {Caso} caso
 * @returns {Record<string, unknown>|null}
 */
const leituraParaTela = (caso) => {
  const l = caso.leitura;
  if (!l || !l.campos) return l && l.falha ? { falha: String(l.falha), em: l.em || null } : null;
  const campos = {};
  Object.keys(l.campos).forEach((k) => {
    const c = l.campos[k] || {};
    campos[k] = {
      valor: k === 'emissor' ? emissorParaTela(c.valor) : c.valor ?? null, bruto: k === 'emissor' ? c.valor || null : undefined, metodo: c.metodo || '', confianca: c.confianca || 0,
    };
  });
  return {
    por: l.por,
    em: l.em,
    plataforma: l.plataforma,
    tipo: l.tipo,
    metodo: l.metodo,
    paginas: l.paginas || [],
    campos,
    paciente: l.paciente || null,
    registroConfere: l.registroConfere ?? null,
    metadados: l.metadados ? { tipoTexto: l.metadados.tipoTexto || '', especialidade: l.metadados.especialidade || '' } : null,
  };
};

/**
 * `saude.caso` {caso}: detalhe de um caso para a tela da médica (e do admin). 🩺
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {Record<string, unknown>}
 */
const acaoSaudeCaso = (dados, contexto) => {
  const { config, sessao, instante } = contexto;
  const caso = lerCasoDaSessao(config, sessao, dados.caso);
  const escopo = { empresa: caso.empresa };
  const situacao = lerSituacaoDaPessoa(config, caso.empresa, caso.colaborador);
  const pareceres = buscarLinhasPorColunaComEscopo(config, ABAS_ESTADO.PARECERES, escopo, 2, caso.id).map(parecerDaLinha);
  const lembretes = buscarLinhasPorColunaComEscopo(config, ABAS_ESTADO.FILA, escopo, 2, caso.id)
    .filter((l) => String(l.valores[5]) === 'ENVIADO').length;
  const achada = buscarPorChaveComEscopo(config, ABAS_ESTADO.COLABORADORES, escopo, caso.colaborador);
  const colaborador = achada ? registroColaboradorDaLinha(achada) : null;
  const ligados = situacao.agendamentos.filter((a) => a.casos.includes(caso.id));
  const vigente = pareceres.find((p) => p.vigente) || null;
  const empresa = config.empresas[caso.empresa];
  return {
    agora: instante,
    empresa: { id: caso.empresa, nome: empresa ? empresa.nome : caso.empresa },
    caso: {
      ...casoParaLista(config, caso, { agendamentos: ligados, parecer: vigente, lembretes }),
      leituraDetalhe: leituraParaTela(caso),
      correcao: caso.correcao ? { por: String(caso.correcao.por || ''), em: Number(caso.correcao.em) || null } : null,
      tipoConfirmadoDetalhe: caso.tipoConfirmado || null,
      camadas: caso.camadas || null,
      consultaInicio: caso.agendamentoAtual ? inicioDoAgendamento(ligados.find((a) => a.id === caso.agendamentoAtual) || { dataHora: '' }) : null,
    },
    colaborador: colaborador ? {
      id: colaborador.id, nome: colaborador.nome, unidade: colaborador.unidade, ativo: colaborador.ativo, idade: idadeEm(colaborador.nascimento, dataLocalIso(instante)), telefone: telefoneParaTela(colaborador.telefone),
    } : null,
    agendamentos: ligados.map((a) => ({ dataHora: a.dataHora, situacao: a.situacao, origem: a.origem }))
      .sort((a, b) => a.dataHora.localeCompare(b.dataHora)),
    pareceres: pareceres.map((p) => ({
      numero: p.numero, versao: p.versao, emitidoEm: p.emitidoEm, vigente: p.vigente, medica: p.medica, texto: p.texto,
    })).sort((a, b) => b.versao - a.versao),
    historico: historicoDoCaso(config, caso),
    outros: situacao.casos.filter((c) => c.id !== caso.id).sort((a, b) => b.enviadoEm - a.enviadoEm).map((c) => ({
      id: c.id,
      enviadoEm: c.enviadoEm,
      situacao: c.situacao,
      dias: valorEfetivo(c, 'dias').valor,
      parecer: c.parecerVigente,
    })),
  };
};

/* ───────────────────────── RH e admin (Incremento 7) ───────────────────────── */

/**
 * Caso como o RH vê (pura): sem o que é da conferência da médica; tipo só atestado ou declaração
 * (na dúvida, atestado); `DIVERGENTE` sem parecer vira `EM_ANALISE` (prompt 6.3).
 * @param {Record<string, any>} caso Da lista.
 * @returns {Record<string, unknown>}
 */
const casoParaRh = (caso) => {
  const {
    motivoAutenticidade, origemAutenticidade, alertas, indicio, tipoLido, ...resto
  } = caso;
  return {
    ...resto,
    tipo: caso.situacao === SITUACOES_CASO.DECLARACAO ? 'declaracao' : 'atestado',
    autenticidade: caso.autenticidade === 'DIVERGENTE' && !caso.parecer ? 'EM_ANALISE' : caso.autenticidade,
  };
};

/**
 * Lista do painel como o RH vê (pura).
 * @param {Record<string, any>} lista
 * @returns {Record<string, unknown>}
 */
const listaParaRh = (lista) => ({ ...lista, casos: lista.casos.map(casoParaRh) });

/**
 * Empresas pedidas no `gestao.painel`: RH, sempre a da sessão; admin, a escolhida ou todas ('*').
 * @param {ContextoAutenticado} contexto
 * @param {Record<string, unknown>} dados
 * @returns {string[]}
 * @throws {ErroApp} NAO_ENCONTRADO (empresa inexistente).
 */
const empresasDoPainel = (contexto, dados) => {
  const { sessao, config } = contexto;
  if (sessao.papel !== PAPEIS.RH && dados.empresa === ESCOPO_TODAS) return Object.keys(config.empresas);
  return [empresaDaGestao(contexto, dados)];
};

/**
 * `gestao.painel` {empresa?, todos?}: casos, colaboradores, unidades (com o início no produto),
 * linha de base e avisos, para o dashboard, os casos e os colaboradores do RH e do admin. 🩺
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {Record<string, unknown>}
 */
const acaoGestaoPainel = (dados, contexto) => {
  const { config, sessao, instante } = contexto;
  const ehRh = sessao.papel === PAPEIS.RH;
  const empresas = empresasDoPainel(contexto, dados);
  const escopo = ehRh ? { empresa: sessao.empresa } : { empresa: ESCOPO_TODAS };
  const todos = dados.todos === true;
  const listas = listasDasEmpresas(config, empresas, escopo, instante, todos);
  const filtroAvisos = { papel: sessao.papel, empresa: ehRh || empresas.length === 1 ? empresas[0] : ESCOPO_TODAS };
  return {
    agora: instante,
    desde: todos ? null : desdePadrao(instante),
    consulta: { duracaoMinutos: config.consulta.duracaoMinutos },
    empresas: empresas.map((e) => ({
      id: e,
      nome: config.empresas[e].nome,
      unidades: unidadesDaEmpresa(config, e).map((u) => ({ nome: u.nome, ativa: u.ativa, inicio: u.inicio })),
      linhaBase: linhaBaseDaEmpresa(config, e),
    })),
    listas: ehRh ? listas.map(listaParaRh) : listas,
    avisos: avisosParaTela(lerComEscopo(config, ABAS_ESTADO.AVISOS, escopo), filtroAvisos, instante),
  };
};
