/**
 * @file Instalação idempotente e atualização do sistema (prompt 13.1).
 *
 * Origem: nf-mediquo/apps-script/82_Instalacao.gs. Mudou: abas e parâmetros deste produto,
 * planilhas e pastas por modo (D21), planilha de logs por ano (D18), Script Properties conferidas
 * (o `PEPPER_CODIGO` é gerado se faltar), gatilhos pela lista única, limpeza de todos os caches e
 * `atualizarSistema` (instalar + testar + verificar).
 *
 * `instalarSistema` pode rodar a cada incremento: cria o que falta e nunca sobrescreve valor existente.
 */

/**
 * @readonly
 */
const NOMES_INSTALACAO = Object.freeze({
  RAIZ: 'Absenteísmo',
  RAIZ_TESTE: '[TESTE] Absenteísmo',
  ESTADO: 'Absenteísmo · Estado',
  ESTADO_TESTE: '[TESTE] Absenteísmo · Estado',
  LOGS: 'Absenteísmo · Logs',
  LOGS_TESTE: '[TESTE] Absenteísmo · Logs',
});

/**
 * Script Properties conferidas pela instalação e pela verificação.
 * @readonly
 */
const PROPRIEDADES = Object.freeze({
  AGENDAZAP: 'AGENDAZAP_TOKEN',
  PEPPER: 'PEPPER_CODIGO',
  OMS_ID: 'OMS_CLIENT_ID',
  OMS_SEGREDO: 'OMS_CLIENT_SECRET',
});

/**
 * Linhas padrão de `Parametros`: [chave, valor, descrição]. Valor '' = preenchido pela instalação.
 * Função (não constante) para não depender da ordem de carregamento dos arquivos.
 * @returns {Array<[string, string, string]>}
 */
const parametrosPadrao = () => ([
  [CHAVES_CONFIG.estadoId, '', 'ID da planilha "Absenteísmo · Estado" (criada pela instalação)'],
  [CHAVES_CONFIG.estadoTesteId, '', 'ID da planilha de Estado do modo teste (criada pela instalação)'],
  [CHAVES_CONFIG.raizId, '', 'ID da pasta "Absenteísmo" no Drive (criada pela instalação)'],
  [CHAVES_CONFIG.raizTesteId, '', 'ID da pasta do modo teste (criada pela instalação)'],
  [CHAVES_CONFIG.webAppUrl, '', 'URL /exec do Web App (Implantar → Gerenciar implantações). Usada para conferir a versão'],
  [CHAVES_CONFIG.testeAtivo, 'nao', 'sim = modo teste: planilhas e pasta de teste, WhatsApp e consultas só para teste.telefones'],
  [CHAVES_CONFIG.testeTelefones, '', 'Celulares do modo teste, com DDD, separados por ; (ex.: 34900000001)'],
  [CHAVES_CONFIG.pausaLembretes, 'nao', 'sim = nenhum lembrete sai (vale na hora, sem apagar gatilho)'],
  [CHAVES_CONFIG.pausaReconciliacao, 'nao', 'sim = a reconciliação com o AgendaZap não roda'],
  [CHAVES_CONFIG.agendaAntecedencia, '60', 'Agenda: horário mais próximo, em minutos a partir de agora'],
  [CHAVES_CONFIG.agendaJanelaDias, '7', 'Agenda: horário mais distante, em dias'],
  [CHAVES_CONFIG.lembreteInicio, '09:00', 'Lembretes: início da fila diária'],
  [CHAVES_CONFIG.lembreteFim, '12:00', 'Lembretes: depois deste horário nada é enviado'],
  [CHAVES_CONFIG.lembretePorMinuto, '2', 'Lembretes por minuto (1 ou 2; 30 s entre envios)'],
  [CHAVES_CONFIG.consultaDestaqueAntes, '10', 'Minutos antes da consulta em que aparece o aviso "Sua consulta é agora"'],
  [CHAVES_CONFIG.consultaDuracao, '30', 'Duração da consulta, em minutos (o aviso "Sua consulta é agora" vai até o fim dela)'],
]);

/**
 * Textos ao colaborador (aba Textos). Só entram se a chave faltar.
 * @type {ReadonlyArray<[string, string]>}
 */
const TEXTOS_PADRAO = Object.freeze([
  ['privacidade', 'Texto do aviso de privacidade (a validar pelo jurídico).'],
  ['aviso_cid', 'O RH da sua empresa e a médica verão este atestado, inclusive o CID, se houver.'],
  ['declaracao_barrada', 'Este documento é uma declaração de comparecimento, não um atestado, e não precisa de consulta. Se você tem um atestado, envie-o aqui.'],
  ['link_nao_reconhecido', 'Este link não é de uma plataforma reconhecida. Envie o PDF do atestado.'],
  ['link_nao_abre', 'Não conseguimos abrir este link. Envie o PDF do atestado.'],
  ['orientacao_consulta', 'No dia {data}, às {hora}, abra o aplicativo MediQuo e procure a médica {medica}.'],
  ['consulta_agora', 'Sua consulta é agora. Abra o aplicativo MediQuo e envie uma mensagem para {medica} para começar.'],
  ['consulta_ja_marcada', 'Este atestado será visto na sua consulta de {data}.'],
].map((linha) => Object.freeze(linha)));

/**
 * Plataformas iniciais como linhas da aba.
 * @returns {Array<Array<string>>}
 */
const linhasPlataformasPadrao = () => PLATAFORMAS_PADRAO.map((p) => [
  p.id, p.nome, p.dominios.join(';'), p.padrao, p.parametros.join(';'), p.validacao, p.forma, p.ativa ? 'sim' : 'nao',
]);

/* ───────────────────────── Abas ───────────────────────── */

/**
 * Cria a aba com cabeçalho (e linhas iniciais) se faltar; se existir, completa só os títulos de
 * colunas novas que estão vazios (nunca mexe em dados).
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {string} nome
 * @param {ReadonlyArray<string>} cabecalho
 * @param {Array<Array<string>>} [iniciais] Só entram se a aba for criada agora.
 * @returns {{aba: GoogleAppsScript.Spreadsheet.Sheet, criada: boolean, completada: boolean}}
 */
const garantirAbaComCabecalho = (ss, nome, cabecalho, iniciais = []) => {
  const existente = ss.getSheetByName(nome);
  if (!existente) {
    const aba = ss.insertSheet(nome);
    const linhas = [[...cabecalho], ...iniciais];
    aba.getRange(1, 1, linhas.length, cabecalho.length).setValues(linhas);
    aba.getRange(1, 1, 1, cabecalho.length).setFontWeight('bold');
    aba.setFrozenRows(1);
    return { aba, criada: true, completada: false };
  }
  const atual = existente.getRange(1, 1, 1, cabecalho.length).getValues()[0];
  const faltam = atual.some((celula, i) => String(celula ?? '') === '' && cabecalho[i] !== '');
  if (faltam) {
    const completo = atual.map((celula, i) => (String(celula ?? '') === '' ? cabecalho[i] : celula));
    existente.getRange(1, 1, 1, cabecalho.length).setValues([completo]).setFontWeight('bold');
  }
  return { aba: existente, criada: false, completada: faltam };
};

/**
 * Cria ou completa todas as abas de um conjunto de cabeçalhos.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {Readonly<Record<string, ReadonlyArray<string>>>} cabecalhos
 * @param {Record<string, Array<Array<string>>>} [iniciais]
 * @returns {string[]} Resumo.
 */
const prepararAbas = (ss, cabecalhos, iniciais = {}) => Object.keys(cabecalhos).flatMap((nome) => {
  const r = garantirAbaComCabecalho(ss, nome, cabecalhos[nome], iniciais[nome] || []);
  if (r.criada) return [`aba ${nome} criada em "${ss.getName()}"`];
  return r.completada ? [`aba ${nome}: colunas novas incluídas`] : [];
});

/**
 * Remove a aba padrão vazia que o Google cria junto da planilha.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {ReadonlyArray<string>} exigidas
 * @returns {void}
 */
const removerAbaPadraoVazia = (ss, exigidas) => {
  ss.getSheets()
    .filter((aba) => !exigidas.includes(aba.getName()) && aba.getLastRow() === 0 && ss.getSheets().length > 1)
    .forEach((aba) => ss.deleteSheet(aba));
};

/**
 * Prepara as abas da planilha de configuração.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @returns {string[]}
 */
const prepararAbasConfig = (ss) => {
  const resumo = prepararAbas(ss, CABECALHOS_CONFIG, {
    [ABAS_CONFIG.PLATAFORMAS]: linhasPlataformasPadrao(),
    [ABAS_CONFIG.TEXTOS]: TEXTOS_PADRAO.map((l) => [...l]),
  });
  ss.getSheetByName(ABAS_CONFIG.PARAMETROS).getRange('B:B').setNumberFormat('@');
  ss.getSheetByName(ABAS_CONFIG.ACESSOS).getRange('C:E').setNumberFormat('@');
  ss.getSheetByName(ABAS_CONFIG.EMPRESAS).getRange('C:D').setNumberFormat('@');
  removerAbaPadraoVazia(ss, Object.keys(CABECALHOS_CONFIG));
  return resumo;
};

/**
 * Prepara as abas de uma planilha de Estado (CPF, nascimento, telefone, chaves de bloqueio e de
 * sessão como texto).
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @returns {string[]}
 */
const prepararEstado = (ss) => {
  const resumo = prepararAbas(ss, CABECALHOS_ESTADO);
  ss.getSheetByName(ABAS_ESTADO.COLABORADORES).getRange('C:C').setNumberFormat('@');
  ss.getSheetByName(ABAS_ESTADO.COLABORADORES).getRange('E:F').setNumberFormat('@');
  ss.getSheetByName(ABAS_ESTADO.BLOQUEIOS).getRange('A:A').setNumberFormat('@');
  ss.getSheetByName(ABAS_ESTADO.SESSOES).getRange('A:B').setNumberFormat('@');
  ss.getSheetByName(ABAS_ESTADO.AGENDAMENTOS).getRange('G:I').setNumberFormat('@');
  removerAbaPadraoVazia(ss, Object.keys(CABECALHOS_ESTADO));
  return resumo;
};

/**
 * Prepara as abas de uma planilha de logs.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @returns {string[]}
 */
const prepararLogs = (ss) => {
  const resumo = Object.values(ABAS_LOG).flatMap((nome) => {
    const aba = ss.getSheetByName(nome);
    if (!aba) {
      garantirAbaLog(ss, nome);
      return [`aba ${nome} criada em "${ss.getName()}"`];
    }
    if (aba.getLastRow() === 0) {
      formatarAbaLog(aba, nome);
      return [`aba ${nome} preparada`];
    }
    return [];
  });
  removerAbaPadraoVazia(ss, Object.values(ABAS_LOG));
  return resumo;
};

/* ───────────────────────── Parâmetros ───────────────────────── */

/**
 * Inclui as chaves que faltam e preenche as vazias que a instalação resolveu. Nunca sobrescreve.
 * @param {GoogleAppsScript.Spreadsheet.Sheet} aba
 * @param {ReadonlyArray<ReadonlyArray<string>>} desejadas [chave, valor, descrição].
 * @param {Record<string, string>} resolvidos Chave → valor gerado (IDs).
 * @returns {string[]} Resumo.
 */
const completarParametros = (aba, desejadas, resolvidos) => {
  const ultima = aba.getLastRow();
  const atuais = ultima < 2 ? [] : aba.getRange(2, 1, ultima - 1, 2).getDisplayValues();
  const linhaDe = new Map(atuais.map((l, i) => [normalizarEspacos(l[0]), { linha: i + 2, valor: String(l[1]).trim() }]));
  const feitos = [];
  Object.keys(resolvidos).forEach((chave) => {
    const atual = linhaDe.get(chave);
    if (atual && atual.valor === '') {
      aba.getRange(atual.linha, 2).setValue(resolvidos[chave]);
      feitos.push(`${chave} preenchido`);
    }
  });
  const novas = desejadas
    .filter(([chave]) => !linhaDe.has(chave))
    .map(([chave, valor, descricao]) => [chave, resolvidos[chave] || valor, descricao]);
  if (novas.length > 0) {
    aba.getRange(Math.max(ultima, 1) + 1, 1, novas.length, 3).setValues(novas);
    feitos.push(`${novas.length} chave(s) incluída(s) em ${ABAS_CONFIG.PARAMETROS}`);
  }
  return feitos;
};

/**
 * Grava um parâmetro (cria a linha se faltar). Limpa o cache de configuração.
 * @param {string} chave
 * @param {string} valor
 * @param {string} [descricao]
 * @returns {void}
 */
const gravarParametro = (chave, valor, descricao = '') => {
  const aba = planilhaConfiguracao().getSheetByName(ABAS_CONFIG.PARAMETROS);
  const ultima = aba.getLastRow();
  const chaves = ultima < 2 ? [] : aba.getRange(2, 1, ultima - 1, 1).getDisplayValues().map((l) => normalizarEspacos(l[0]));
  const indice = chaves.indexOf(chave);
  if (indice >= 0) {
    aba.getRange(indice + 2, 2).setValue(valor);
  } else {
    aba.getRange(Math.max(ultima, 1) + 1, 1, 1, 3).setValues([[chave, valor, descricao]]);
  }
  cacheRemover([CACHE_CONFIG.CHAVE]);
};

/**
 * Parâmetros atuais, sem validar (para a instalação).
 * @returns {Record<string, string>}
 */
const lerParametrosBrutos = () => mapearParametros(lerCorpoAbaConfig(planilhaConfiguracao(), ABAS_CONFIG.PARAMETROS));

/* ───────────────────────── Drive ───────────────────────── */

/**
 * Pasta onde está a planilha de configuração.
 * @param {string} configId
 * @returns {GoogleAppsScript.Drive.Folder}
 */
const pastaDaConfiguracao = (configId) => {
  const pais = DriveApp.getFileById(configId).getParents();
  return pais.hasNext() ? pais.next() : DriveApp.getRootFolder();
};

/**
 * Acha ou cria uma subpasta.
 * @param {GoogleAppsScript.Drive.Folder} pai
 * @param {string} nome
 * @returns {GoogleAppsScript.Drive.Folder}
 */
const garantirPasta = (pai, nome) => {
  const existentes = pai.getFoldersByName(nome);
  return existentes.hasNext() ? existentes.next() : pai.createFolder(nome);
};

/**
 * Cria uma planilha numa pasta, no fuso de São Paulo, e devolve a planilha.
 * @param {string} nome
 * @param {GoogleAppsScript.Drive.Folder} pasta
 * @returns {GoogleAppsScript.Spreadsheet.Spreadsheet}
 */
const criarPlanilhaNaPasta = (nome, pasta) => {
  const nova = SpreadsheetApp.create(nome);
  nova.setSpreadsheetTimeZone(FUSO);
  DriveApp.getFileById(nova.getId()).moveTo(pasta);
  return nova;
};

/**
 * Garante as planilhas de logs do ano do instante (e, em dezembro, do ano seguinte), nos dois modos.
 * Chamada pela instalação e pelo gatilho diário.
 * @param {number} instante
 * @returns {string[]} Resumo.
 */
const garantirPlanilhasDeLogs = (instante) => {
  const p = lerParametrosBrutos();
  const { ano, mes } = partesLocais(instante);
  const anos = mes === 12 ? [ano, ano + 1] : [ano];
  const modos = [
    { prefixo: CHAVES_CONFIG.prefixoLogs, raiz: p[CHAVES_CONFIG.raizId], nome: NOMES_INSTALACAO.LOGS },
    { prefixo: CHAVES_CONFIG.prefixoLogsTeste, raiz: p[CHAVES_CONFIG.raizTesteId], nome: NOMES_INSTALACAO.LOGS_TESTE },
  ];
  const resumo = [];
  modos.forEach((modo) => anos.forEach((umAno) => {
    const chave = `${modo.prefixo}${umAno}`;
    if (normalizarEspacos(p[chave]) !== '') {
      resumo.push(...prepararLogs(abrirPlanilhaConfigurada(p[chave], chave)));
      return;
    }
    if (!PADROES_CONFIG.ID_DRIVE.test(normalizarEspacos(modo.raiz))) {
      resumo.push(`⚠️ ${chave}: pasta raiz ainda não definida`);
      return;
    }
    const planilha = criarPlanilhaNaPasta(`${modo.nome} ${umAno}`, DriveApp.getFolderById(modo.raiz));
    prepararLogs(planilha);
    gravarParametro(chave, planilha.getId(), `ID da planilha "${modo.nome} ${umAno}" (criada automaticamente)`);
    resumo.push(`planilha "${modo.nome} ${umAno}" criada`);
  }));
  return resumo;
};

/* ───────────────────────── Caches ───────────────────────── */

/**
 * Todas as chaves de cache derivadas da configuração (especificação 2.4), sem as de sessão (pura).
 * @param {string[]} empresas IDs.
 * @param {number[]} servicos IDs de serviço do AgendaZap.
 * @param {string[]} dias     `aaaa-mm-dd` da janela de agendamento.
 * @returns {string[]}
 */
const chavesDeCacheDoSistema = (empresas, servicos, dias) => [
  CACHE_CONFIG.CHAVE,
  'med',
  ...empresas.flatMap((e) => [`tema:${e}`, `cad:${e}`, `lista:ver:${e}`, `dat:${e}`, ...dias.map((d) => `hor:${e}:${d}`)]),
  ...servicos.map((s) => `${AGENDAZAP.PREFIXO_FORM}${s}`),
  ...dias.slice(0, 1).flatMap((d) => [`${LEMBRETES.PREFIXO_MONTADA}${d}`, `${LEMBRETES.PREFIXO_VAZIA}${d}`]),
];

/**
 * Limpa todos os caches do sistema (configuração, temas, médicos, índices, listas, horários,
 * formulários do AgendaZap e as marcas da fila de lembretes de hoje, para uma mudança na aba
 * Alertas valer na hora). As listas comprimidas ficam inválidas porque a versão some.
 * Lê Empresas e Alertas direto da planilha, sem validar (funciona mesmo com configuração inválida).
 * @returns {number} Chaves removidas.
 */
const limparCachesDoSistema = () => {
  const ss = planilhaConfiguracao();
  const empresas = lerCorpoAbaConfig(ss, ABAS_CONFIG.EMPRESAS);
  const alertas = lerCorpoAbaConfig(ss, ABAS_CONFIG.ALERTAS);
  const ids = empresas.map((l) => normalizarEspacos(l[0]).toLowerCase()).filter((id) => PADROES_CONFIG.ID_EMPRESA.test(id));
  const servicos = [...empresas.map((l) => l[6]), ...alertas.map((l) => l[3])]
    .map(somenteDigitos).filter(Boolean).map(Number);
  const agora = Date.now();
  const dias = Array.from({ length: 31 }, (_, i) => dataLocalIso(agora + (i * 24 * 60 * 60 * 1000)));
  const chaves = [...new Set(chavesDeCacheDoSistema(ids, [...new Set(servicos)], dias))];
  for (let i = 0; i < chaves.length; i += 500) cacheRemover(chaves.slice(i, i + 500));
  return chaves.length;
};

/**
 * Tira do cache o estado de todos os colaboradores (`col:`), para valer na hora uma mudança feita à
 * mão nas abas Casos ou Agendamentos. Usado por "Recarregar configuração" e pela instalação.
 * @param {ConfigSistema} config
 * @returns {number} Chaves removidas.
 */
const esquecerEstadosDeColaboradorNoCache = (config) => {
  const chaves = lerComEscopo(config, ABAS_ESTADO.COLABORADORES, { empresa: ESCOPO_TODAS })
    .map((l) => chaveEstadoColaborador(String(l.valores[0])));
  for (let i = 0; i < chaves.length; i += 500) cacheRemover(chaves.slice(i, i + 500));
  return chaves.length;
};

/* ───────────────────────── Script Properties ───────────────────────── */

/**
 * Confere as Script Properties; gera o `PEPPER_CODIGO` se faltar (nunca o troca: trocar invalida
 * os códigos de acesso já gerados).
 * @returns {string[]} Resumo.
 */
const conferirPropriedades = () => {
  const props = PropertiesService.getScriptProperties();
  const resumo = [];
  if (!props.getProperty(PROPRIEDADES.PEPPER)) {
    props.setProperty(PROPRIEDADES.PEPPER, tokenAleatorioHex());
    resumo.push(`${PROPRIEDADES.PEPPER} gerado`);
  }
  if (!props.getProperty(PROPRIEDADES.AGENDAZAP)) {
    resumo.push(`❌ Falta a propriedade ${PROPRIEDADES.AGENDAZAP} (Configurações do projeto → Propriedades do script)`);
  }
  if (!props.getProperty(PROPRIEDADES.OMS_ID) || !props.getProperty(PROPRIEDADES.OMS_SEGREDO)) {
    resumo.push(`⚠️ Faltam ${PROPRIEDADES.OMS_ID} e ${PROPRIEDADES.OMS_SEGREDO} (só para a tabela CID-11 e o diagnóstico)`);
  }
  return resumo;
};

/* ───────────────────────── Entradas ───────────────────────── */

/**
 * Instala ou completa a estrutura. Idempotente. Selecione no editor e clique em Executar.
 * @returns {string[]} Resumo (também vai para o registro de execução).
 */
function instalarSistema() {
  const inicio = Date.now();
  const ss = planilhaConfiguracao();
  const resumo = prepararAbasConfig(ss);
  const abaParametros = ss.getSheetByName(ABAS_CONFIG.PARAMETROS);
  resumo.push(...completarParametros(abaParametros, parametrosPadrao(), {}));

  const p = lerParametrosBrutos();
  const pasta = pastaDaConfiguracao(ss.getId());
  const resolvidos = {};
  const raiz = p[CHAVES_CONFIG.raizId] ? DriveApp.getFolderById(p[CHAVES_CONFIG.raizId]) : garantirPasta(pasta, NOMES_INSTALACAO.RAIZ);
  const raizTeste = p[CHAVES_CONFIG.raizTesteId]
    ? DriveApp.getFolderById(p[CHAVES_CONFIG.raizTesteId]) : garantirPasta(pasta, NOMES_INSTALACAO.RAIZ_TESTE);
  if (!p[CHAVES_CONFIG.raizId]) resolvidos[CHAVES_CONFIG.raizId] = raiz.getId();
  if (!p[CHAVES_CONFIG.raizTesteId]) resolvidos[CHAVES_CONFIG.raizTesteId] = raizTeste.getId();
  if (!p[CHAVES_CONFIG.estadoId]) {
    resolvidos[CHAVES_CONFIG.estadoId] = criarPlanilhaNaPasta(NOMES_INSTALACAO.ESTADO, raiz).getId();
    resumo.push(`planilha "${NOMES_INSTALACAO.ESTADO}" criada`);
  }
  if (!p[CHAVES_CONFIG.estadoTesteId]) {
    resolvidos[CHAVES_CONFIG.estadoTesteId] = criarPlanilhaNaPasta(NOMES_INSTALACAO.ESTADO_TESTE, raizTeste).getId();
    resumo.push(`planilha "${NOMES_INSTALACAO.ESTADO_TESTE}" criada`);
  }
  resumo.push(...completarParametros(abaParametros, parametrosPadrao(), resolvidos));

  const final = lerParametrosBrutos();
  resumo.push(...prepararEstado(abrirPlanilhaConfigurada(final[CHAVES_CONFIG.estadoId], CHAVES_CONFIG.estadoId)));
  resumo.push(...prepararEstado(abrirPlanilhaConfigurada(final[CHAVES_CONFIG.estadoTesteId], CHAVES_CONFIG.estadoTesteId)));
  resumo.push(...garantirPlanilhasDeLogs(Date.now()));
  resumo.push(...conferirPropriedades());
  resumo.push(...sincronizarGatilhos(ss.getId()));
  resumo.push(`${limparCachesDoSistema()} chave(s) de cache limpas`);

  try {
    const config = obterConfig();
    esquecerEstadosDeColaboradorNoCache(config);
    resumo.push(`✅ Configuração válida${config.teste.ativo ? ' · ⚠️ modo teste ligado' : ''}`);
    config.avisos.forEach((aviso) => resumo.push(`⚠️ ${aviso}`));
    registrarEvento(config, {
      cid: Utilities.getUuid(), instante: Date.now(), empresa: '', papel: 'EDITOR',
      quem: Session.getEffectiveUser().getEmail(), cpfQuem: '', evento: 'Instalação', resultado: 'Concluída',
      detalhe: `versão ${VERSAO_BACKEND}`,
    });
  } catch (erro) {
    resumo.push(`❌ Configuração inválida: ${erro instanceof ConfigError ? erro.message : 'falha inesperada (ver Execuções)'}`);
  }
  resumo.push(`Instalação concluída em ${Math.round((Date.now() - inicio) / 1000)} s · versão ${VERSAO_BACKEND}`);
  resumo.forEach((linha) => console.log(linha));
  return resumo;
}

/**
 * O que rodar depois de qualquer mudança: instalar, testar e verificar, num resumo só.
 * @returns {string[]} Resumo, terminando em ✅ ou ❌ com o motivo.
 */
function atualizarSistema() {
  const linhas = [];
  const problemas = [];
  const etapa = (nome, executar) => {
    try {
      executar();
    } catch (erro) {
      problemas.push(`${nome}: ${erro && erro.message ? erro.message : String(erro)}`);
      logErroTecnico('atualizar', nome, erro);
    }
  };
  etapa('instalação', () => {
    const resumo = instalarSistema();
    linhas.push('— Instalação', ...resumo);
    resumo.filter((l) => l.startsWith('❌')).forEach((l) => problemas.push(`instalação: ${l.slice(2)}`));
  });
  etapa('testes', () => {
    const r = executarTestes();
    linhas.push('— Testes', `${r.falhas.length === 0 ? '✅' : '❌'} ${r.resumo}`);
    r.falhas.forEach((f) => linhas.push(`   ❌ [${f.suite}] ${f.caso} → ${f.erro}`));
    if (r.falhas.length > 0) problemas.push(`testes: ${r.resumo}`);
  });
  etapa('verificação', () => {
    const v = verificarSistemaComResultado();
    linhas.push('— Verificação', ...v.linhas);
    if (v.temErro) problemas.push('verificação com ❌');
  });
  linhas.push(problemas.length === 0
    ? `✅ Sistema atualizado (versão ${VERSAO_BACKEND})`
    : `❌ Atualização com problema: ${problemas.join(' · ')}`);
  linhas.forEach((linha) => console.log(linha));
  return linhas;
}
