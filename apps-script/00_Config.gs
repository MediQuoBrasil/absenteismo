/**
 * @file Configuração do sistema (especificação 2.1).
 *
 * Origem: nf-mediquo/apps-script/00_Config.gs. Mudou: abas e chaves deste produto, IDs por modo
 * (produção e teste, D21), planilha de logs por ano (D18), códigos de endereço lidos de `Empresas`.
 *
 * Fonte: a planilha de configuração que hospeda este script. Validadas: `Parametros`, `Empresas`
 * (códigos de endereço, nome, aparência e tema), `Temas` e `Acessos` (Incremento 1), `Unidades`
 * (Incremento 2), no Incremento 3, serviço e atendente da consulta de cada empresa, `Textos` e
 * `Plataformas`, no Incremento 4, `Alertas` (lembretes), no Incremento 5, `Médicos MediQuo`
 * (8.3, 34_MedicosMediQuo.gs, no mesmo cache) e, no Incremento 7, `LinhaBase` (6.8, 62_LinhaBase.gs).
 * Erro em Parametros ou nos códigos de endereço para
 * a operação (ConfigError). Tema, acesso ou unidade inválidos não param: a linha fica de fora (ou
 * vale MediQuo) e vira aviso em `config.avisos`, mostrado na verificação e na tela do admin.
 *
 * Cache `cfg` (escopo Script, TTL 6 h). Invalidação: instalar, "Recarregar configuração", gatilho
 * onChange da planilha e toda mudança feita pelo admin. `null` no get é caminho esperado: lê a
 * planilha. Configuração inválida nunca vai para o cache e nunca ganha valor padrão (ConfigError).
 *
 * Nada de chamada a serviço no carregamento do arquivo: tudo é lido sob demanda.
 */

/** Fuso de todas as datas do sistema. */
const FUSO = 'America/Sao_Paulo';

/**
 * Nomes das abas da planilha de configuração.
 * @readonly
 */
const ABAS_CONFIG = Object.freeze({
  PARAMETROS: 'Parametros',
  EMPRESAS: 'Empresas',
  TEMAS: 'Temas',
  UNIDADES: 'Unidades',
  ACESSOS: 'Acessos',
  LINHA_BASE: 'LinhaBase',
  MEDICOS: 'Médicos MediQuo',
  PLATAFORMAS: 'Plataformas',
  TEXTOS: 'Textos',
  ALERTAS: 'Alertas',
});

/**
 * Cabeçalhos das abas de configuração (a ordem é o contrato das colunas).
 * @type {Readonly<Record<string, ReadonlyArray<string>>>}
 */
const CABECALHOS_CONFIG = Object.freeze({
  [ABAS_CONFIG.PARAMETROS]: Object.freeze(['Chave', 'Valor', 'Descrição']),
  [ABAS_CONFIG.EMPRESAS]: Object.freeze([
    'ID', 'Nome', 'Código do colaborador', 'Código do RH', 'Aparência (empresa/mediquo)', 'Tema',
    'Serviço da consulta', 'Atendente da consulta', 'Ativa (sim/nao)',
  ]),
  [ABAS_CONFIG.TEMAS]: Object.freeze(['ID', 'Nome', 'Tokens (JSON)', 'ID da logo no Drive']),
  [ABAS_CONFIG.UNIDADES]: Object.freeze(['Empresa', 'Nome', 'Ativa (sim/nao)', 'Início no produto']),
  [ABAS_CONFIG.ACESSOS]: Object.freeze([
    'ID', 'Nome', 'CPF', 'Nascimento', 'Código (HMAC)', 'Papel (RH/MEDICA/ADMIN)', 'Empresa (só RH)',
    'CRM', 'Ativo (sim/nao)',
  ]),
  [ABAS_CONFIG.LINHA_BASE]: Object.freeze([
    'Empresa', 'Unidade', 'Tipo (mes/semana)', 'Período', 'Atestados', 'Colaboradores (opcional)',
  ]),
  [ABAS_CONFIG.MEDICOS]: Object.freeze(['Nome completo', 'CRM']),
  [ABAS_CONFIG.PLATAFORMAS]: Object.freeze([
    'ID', 'Nome', 'Domínios aceitos', 'Padrão do link', 'Parâmetros aceitos do link',
    'Endereço de validação', 'Forma de validação', 'Ativa (sim/nao)',
  ]),
  [ABAS_CONFIG.TEXTOS]: Object.freeze(['Chave', 'Texto']),
  [ABAS_CONFIG.ALERTAS]: Object.freeze([
    'Tipo', 'Empresa', 'Tipo de destinatário', 'Serviço', 'Atendente', 'Horário', 'Ativo (sim/nao)',
  ]),
});

/**
 * Chaves fixas da aba `Parametros`. As de logs por ano são `{prefixo}{aaaa}`.
 * @readonly
 */
const CHAVES_CONFIG = Object.freeze({
  estadoId: 'planilha.estado_id',
  estadoTesteId: 'planilha.estado_teste_id',
  prefixoLogs: 'planilha.logs_id.',
  prefixoLogsTeste: 'planilha.logs_teste_id.',
  raizId: 'drive.raiz_id',
  raizTesteId: 'drive.raiz_teste_id',
  webAppUrl: 'webapp.url',
  testeAtivo: 'teste.ativo',
  testeTelefones: 'teste.telefones',
  pausaLembretes: 'pausa.lembretes',
  pausaReconciliacao: 'pausa.reconciliacao',
  agendaAntecedencia: 'agenda.antecedencia_minutos',
  agendaJanelaDias: 'agenda.janela_dias',
  lembreteInicio: 'lembrete.inicio',
  lembreteFim: 'lembrete.fim',
  lembretePorMinuto: 'lembrete.por_minuto',
  consultaDestaqueAntes: 'consulta.destaque_antes_minutos',
  consultaDuracao: 'consulta.duracao_minutos',
});

/**
 * @readonly
 */
const CACHE_CONFIG = Object.freeze({ CHAVE: 'cfg', TTL_S: 21600 });

/**
 * @readonly
 */
const PADROES_CONFIG = Object.freeze({
  ID_DRIVE: /^[A-Za-z0-9_-]{20,100}$/,
  ID_EMPRESA: /^[a-z0-9-]{2,30}$/,
  CODIGO_ENDERECO: /^[a-z0-9][a-z0-9_-]{1,63}$/,
  WEBAPP_URL: /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,200}\/exec$/,
  HORA: /^([01]\d|2[0-3]):([0-5]\d)$/,
  ANO: /^20\d{2}$/,
});

/**
 * Caminhos que já existem no site e não podem virar código de endereço (D28).
 * @readonly
 */
const ENDERECOS_RESERVADOS = Object.freeze(['assets', 'teste', 'saude', 'admin', 'api', 'index', 'demo']);

/**
 * Normaliza o código de endereço: sem espaços nas pontas, minúsculas e sem barras nas pontas.
 * O código é o caminho da URL (`/{código}`), por isso `/RH/` vira `rh` (D28).
 * @param {unknown} valor
 * @returns {string}
 */
const normalizarCodigoEndereco = (valor) => normalizarEspacos(valor).toLowerCase().replace(/^\/+|\/+$/g, '');

/**
 * @typedef {Object} HoraMinuto
 * @property {number} hora    0–23.
 * @property {number} minuto  0–59.
 */

/**
 * @typedef {'colaborador'|'rh'} FrenteEndereco
 */

/**
 * @typedef {Object} EnderecoEmpresa
 * @property {string} empresa         ID da empresa.
 * @property {FrenteEndereco} frente  Página a que o código pertence.
 */

/**
 * @typedef {Object} ConfigSistema
 * @property {{estadoId: string, estadoTesteId: string,
 *   logsPorAno: Record<string, string>, logsTestePorAno: Record<string, string>}} planilhas
 * @property {{raizId: string, raizTesteId: string}} drive
 * @property {string} webAppUrl                       '' quando ainda não informada.
 * @property {{ativo: boolean, telefones: string[]}} teste  Telefones com 11 dígitos.
 * @property {{lembretes: boolean, reconciliacao: boolean}} pausas
 * @property {{antecedenciaMinutos: number, janelaDias: number}} agenda
 * @property {{inicio: HoraMinuto, fim: HoraMinuto, porMinuto: number}} lembrete
 * @property {{destaqueAntesMinutos: number, duracaoMinutos: number}} consulta
 * @property {Record<string, EnderecoEmpresa>} enderecos  Código → empresa ativa e frente.
 * @property {Record<string, EmpresaConfig>} empresas    ID → empresa (ativas e inativas).
 * @property {Record<string, TemaConfig>} temas          ID → tema.
 * @property {AcessoConfig[]} acessos                    Linhas válidas da aba Acessos.
 * @property {Record<string, UnidadeConfig[]>} unidades  ID da empresa → unidades válidas.
 * @property {Record<string, string>} textos             Chave → texto ao colaborador (aba Textos).
 * @property {Plataforma[]} plataformas                  Linhas válidas da aba Plataformas.
 * @property {AlertaConfig[]} alertas                    Linhas válidas da aba Alertas (lembretes, 7.5).
 * @property {MedicoMediquo[]} medicos                   Aba Médicos MediQuo (8.3). Nunca vai ao navegador.
 * @property {Record<string, LinhaBaseItem[]>} linhaBase  Aba LinhaBase por ID de empresa (6.8).
 * @property {string[]} avisos                           Linhas ignoradas ou que valem MediQuo, sem dado pessoal.
 */

/**
 * Conteúdo bruto das abas lidas, como texto exibido.
 * @typedef {Object} ConfigBruta
 * @property {Array<Array<string>>} parametros  Linhas [chave, valor].
 * @property {Array<Array<string>>} empresas    Linhas da aba Empresas (9 colunas).
 * @property {Array<Array<string>>} [temas]     Linhas da aba Temas (4 colunas).
 * @property {Array<Array<string>>} [acessos]   Linhas da aba Acessos (9 colunas).
 * @property {Array<Array<string>>} [unidades]  Linhas da aba Unidades (4 colunas).
 * @property {Array<Array<string>>} [textos]    Linhas da aba Textos (2 colunas). Ausente = textos padrão.
 * @property {Array<Array<string>>} [plataformas] Linhas da aba Plataformas (8 colunas). Ausente = plataformas padrão.
 * @property {Array<Array<string>>} [alertas]   Linhas da aba Alertas (7 colunas). Ausente = nenhum alerta.
 * @property {Array<Array<string>>} [medicos]   Linhas da aba Médicos MediQuo (2 colunas). Ausente = nenhum.
 * @property {Array<Array<string>>} [linhaBase] Linhas da aba LinhaBase (6 colunas). Ausente = nenhuma.
 */

/* ───────────────────────── Leitores de valor (puros) ───────────────────────── */

/**
 * @param {Record<string, string>} parametros
 * @param {string} chave
 * @returns {string}
 * @throws {ConfigError} Ausente ou vazio.
 */
const lerTextoConfig = (parametros, chave) => {
  const valor = normalizarEspacos(parametros[chave]);
  if (valor === '') throw new ConfigError(`${chave}: vazio`);
  return valor;
};

/**
 * @param {Record<string, string>} parametros
 * @param {string} chave
 * @returns {string}
 * @throws {ConfigError}
 */
const lerIdDriveConfig = (parametros, chave) => {
  const valor = lerTextoConfig(parametros, chave);
  if (!PADROES_CONFIG.ID_DRIVE.test(valor)) throw new ConfigError(`${chave}: ID do Google inválido`);
  return valor;
};

/**
 * `sim`/`nao` estrito.
 * @param {Record<string, string>} parametros
 * @param {string} chave
 * @returns {boolean}
 * @throws {ConfigError}
 */
const lerSimNaoConfig = (parametros, chave) => {
  const valor = lerTextoConfig(parametros, chave).toLowerCase();
  if (valor !== 'sim' && valor !== 'nao') throw new ConfigError(`${chave}: esperado sim ou nao`);
  return valor === 'sim';
};

/**
 * Inteiro dentro de uma faixa.
 * @param {Record<string, string>} parametros
 * @param {string} chave
 * @param {number} minimo
 * @param {number} maximo
 * @returns {number}
 * @throws {ConfigError}
 */
const lerInteiroConfig = (parametros, chave, minimo, maximo) => {
  const texto = lerTextoConfig(parametros, chave);
  if (!/^\d{1,6}$/.test(texto)) throw new ConfigError(`${chave}: esperado número inteiro`);
  const valor = Number(texto);
  if (valor < minimo || valor > maximo) throw new ConfigError(`${chave}: fora de ${minimo} a ${maximo}`);
  return valor;
};

/**
 * `HH:MM`.
 * @param {Record<string, string>} parametros
 * @param {string} chave
 * @returns {HoraMinuto}
 * @throws {ConfigError}
 */
const lerHoraConfig = (parametros, chave) => {
  const achado = PADROES_CONFIG.HORA.exec(lerTextoConfig(parametros, chave));
  if (!achado) throw new ConfigError(`${chave}: esperado HH:MM`);
  return { hora: Number(achado[1]), minuto: Number(achado[2]) };
};

/**
 * URL /exec do Web App, ou '' enquanto não informada.
 * @param {Record<string, string>} parametros
 * @returns {string}
 * @throws {ConfigError} Preenchida fora do formato.
 */
const lerWebAppUrlConfig = (parametros) => {
  const valor = normalizarEspacos(parametros[CHAVES_CONFIG.webAppUrl]);
  if (valor !== '' && !PADROES_CONFIG.WEBAPP_URL.test(valor)) {
    throw new ConfigError(`${CHAVES_CONFIG.webAppUrl}: esperado https://script.google.com/macros/s/…/exec`);
  }
  return valor;
};

/**
 * Telefones do modo teste (`;` ou `,`), cada um celular com WhatsApp (D14).
 * Obrigatório quando o modo teste está ligado.
 * @param {Record<string, string>} parametros
 * @param {boolean} testeAtivo
 * @returns {string[]} 11 dígitos cada.
 * @throws {ConfigError}
 */
const lerTelefonesTesteConfig = (parametros, testeAtivo) => {
  const chave = CHAVES_CONFIG.testeTelefones;
  const itens = normalizarEspacos(parametros[chave]).split(/[;,]/).map(somenteDigitos).filter(Boolean);
  const invalido = itens.find((tel) => !celularValido(tel));
  if (invalido) throw new ConfigError(`${chave}: telefone inválido (${invalido})`);
  if (testeAtivo && itens.length === 0) throw new ConfigError(`${chave}: obrigatório com o modo teste ligado`);
  return [...new Set(itens)];
};

/**
 * IDs das planilhas de logs por ano, a partir das chaves `{prefixo}{aaaa}` preenchidas.
 * @param {Record<string, string>} parametros
 * @param {string} prefixo
 * @returns {Record<string, string>} Ano → ID.
 * @throws {ConfigError} Ano ou ID fora do formato.
 */
const lerLogsPorAnoConfig = (parametros, prefixo) => Object.keys(parametros)
  .filter((chave) => chave.startsWith(prefixo) && normalizarEspacos(parametros[chave]) !== '')
  .reduce((acc, chave) => {
    const ano = chave.slice(prefixo.length);
    if (!PADROES_CONFIG.ANO.test(ano)) throw new ConfigError(`${chave}: ano inválido`);
    return { ...acc, [ano]: lerIdDriveConfig(parametros, chave) };
  }, {});

/* ───────────────────────── Abas (puras) ───────────────────────── */

/**
 * Linhas [chave, valor] → mapa. Chave repetida é erro (qual valor valeria?).
 * @param {Array<Array<string>>} linhas
 * @returns {Record<string, string>}
 * @throws {ConfigError}
 */
const mapearParametros = (linhas) => linhas.reduce((mapa, linha) => {
  const chave = normalizarEspacos(linha[0]);
  if (chave === '') return mapa;
  if (Object.prototype.hasOwnProperty.call(mapa, chave)) {
    throw new ConfigError(`${ABAS_CONFIG.PARAMETROS}: chave repetida ${chave}`);
  }
  return { ...mapa, [chave]: String(linha[1] ?? '').trim() };
}, {});

/**
 * Códigos de endereço das empresas ativas (colunas C e D da aba Empresas).
 * O código é o caminho da URL (`/{código}`, D28), gravado em minúsculas.
 * Código vazio é permitido (empresa ainda sem endereço). Código fora do formato, reservado ou repetido é erro.
 * @param {Array<Array<string>>} linhas
 * @returns {Record<string, EnderecoEmpresa>}
 * @throws {ConfigError}
 */
const lerEnderecosConfig = (linhas) => {
  const enderecos = {};
  const ids = new Set();
  linhas.forEach((linha, i) => {
    const id = normalizarEspacos(linha[0]).toLowerCase();
    if (id === '') return;
    const rotulo = `${ABAS_CONFIG.EMPRESAS} linha ${i + 2}`;
    if (!PADROES_CONFIG.ID_EMPRESA.test(id)) throw new ConfigError(`${rotulo}: ID inválido`);
    if (ids.has(id)) throw new ConfigError(`${rotulo}: ID repetido`);
    ids.add(id);
    const ativa = normalizarEspacos(linha[8]).toLowerCase();
    if (ativa !== 'sim' && ativa !== 'nao') throw new ConfigError(`${rotulo}: ativa deve ser sim ou nao`);
    /** @type {Array<[number, FrenteEndereco]>} */
    const colunas = [[2, 'colaborador'], [3, 'rh']];
    colunas.forEach(([coluna, frente]) => {
      const codigo = normalizarCodigoEndereco(linha[coluna]);
      if (codigo === '') return;
      if (!PADROES_CONFIG.CODIGO_ENDERECO.test(codigo)) {
        throw new ConfigError(`${rotulo}: código de ${frente} precisa de 2 a 64 letras sem acento, números, - ou _, começando por letra ou número`);
      }
      if (ENDERECOS_RESERVADOS.includes(codigo)) {
        throw new ConfigError(`${rotulo}: código de ${frente} "${codigo}" é um endereço reservado do site`);
      }
      if (Object.prototype.hasOwnProperty.call(enderecos, codigo)) {
        throw new ConfigError(`${rotulo}: código de ${frente} repetido`);
      }
      if (ativa === 'sim') enderecos[codigo] = { empresa: id, frente };
    });
  });
  return enderecos;
};

/**
 * Textos ao colaborador (aba Textos): chave → texto. A aba é criada pela instalação com os textos
 * padrão (`TEXTOS_PADRAO`, 82_Instalacao.gs). Chave que falta ou ficou vazia vale o texto padrão, com
 * aviso (aparece no "Verificar sistema" e no "Recarregar configuração"): um texto ausente nunca impede o
 * envio nem o agendamento. Sem a aba lida (`undefined`, só nos testes), valem os padrões, sem aviso.
 * @param {Array<Array<string>>|undefined} linhas
 * @returns {{textos: Record<string, string>, avisos: string[]}}
 */
const lerTextosConfig = (linhas) => {
  const padrao = Object.fromEntries(TEXTOS_PADRAO.map(([chave, texto]) => [chave, texto]));
  if (linhas === undefined) return { textos: padrao, avisos: [] };
  const lidos = linhas.reduce((acc, linha) => {
    const chave = normalizarEspacos(linha[0]);
    const texto = normalizarEspacos(linha[1]);
    return chave === '' || texto === '' ? acc : { ...acc, [chave]: texto.slice(0, 1000) };
  }, {});
  const faltando = Object.keys(padrao).filter((chave) => lidos[chave] === undefined);
  return {
    textos: { ...padrao, ...lidos },
    avisos: faltando.length > 0 ? [`${ABAS_CONFIG.TEXTOS}: sem ${faltando.join(', ')} (vale o texto padrão)`] : [],
  };
};

/**
 * Valida e tipa a configuração. Pura: testável sem planilhas.
 * @param {ConfigBruta} bruta
 * @returns {ConfigSistema}
 * @throws {ConfigError} Primeiro problema encontrado.
 */
const validarConfig = (bruta) => {
  const p = mapearParametros(bruta.parametros);
  const C = CHAVES_CONFIG;
  const testeAtivo = lerSimNaoConfig(p, C.testeAtivo);
  const lembrete = {
    inicio: lerHoraConfig(p, C.lembreteInicio),
    fim: lerHoraConfig(p, C.lembreteFim),
    porMinuto: lerInteiroConfig(p, C.lembretePorMinuto, 1, 2),
  };
  const minutos = (h) => (h.hora * 60) + h.minuto;
  if (minutos(lembrete.inicio) >= minutos(lembrete.fim)) {
    throw new ConfigError(`${C.lembreteInicio}: precisa ser antes de ${C.lembreteFim}`);
  }
  const enderecos = lerEnderecosConfig(bruta.empresas);
  const { temas, avisos: avisosTemas } = lerTemasConfig(bruta.temas || []);
  const { empresas, avisos: avisosEmpresas } = lerEmpresasConfig(bruta.empresas, temas);
  const { acessos, avisos: avisosAcessos } = lerAcessosConfig(bruta.acessos || [], empresas);
  const { unidades, avisos: avisosUnidades } = lerUnidadesConfig(bruta.unidades || [], empresas);
  const { textos, avisos: avisosTextos } = lerTextosConfig(bruta.textos);
  const { plataformas, avisos: avisosPlataformas } = lerPlataformasConfig(bruta.plataformas);
  const { alertas, avisos: avisosAlertas } = lerAlertasConfig(bruta.alertas, empresas, lembrete.fim);
  const { medicos, avisos: avisosMedicos } = lerMedicosConfig(bruta.medicos);
  const { linhaBase, avisos: avisosLinhaBase } = lerLinhaBaseConfig(bruta.linhaBase || [], empresas, unidades);
  return {
    planilhas: {
      estadoId: lerIdDriveConfig(p, C.estadoId),
      estadoTesteId: lerIdDriveConfig(p, C.estadoTesteId),
      logsPorAno: lerLogsPorAnoConfig(p, C.prefixoLogs),
      logsTestePorAno: lerLogsPorAnoConfig(p, C.prefixoLogsTeste),
    },
    drive: { raizId: lerIdDriveConfig(p, C.raizId), raizTesteId: lerIdDriveConfig(p, C.raizTesteId) },
    webAppUrl: lerWebAppUrlConfig(p),
    teste: { ativo: testeAtivo, telefones: lerTelefonesTesteConfig(p, testeAtivo) },
    pausas: {
      lembretes: lerSimNaoConfig(p, C.pausaLembretes),
      reconciliacao: lerSimNaoConfig(p, C.pausaReconciliacao),
    },
    agenda: {
      antecedenciaMinutos: lerInteiroConfig(p, C.agendaAntecedencia, 0, 1440),
      janelaDias: lerInteiroConfig(p, C.agendaJanelaDias, 1, 30),
    },
    lembrete,
    consulta: {
      destaqueAntesMinutos: lerInteiroConfig(p, C.consultaDestaqueAntes, 0, 120),
      duracaoMinutos: lerInteiroConfig(p, C.consultaDuracao, 5, 240),
    },
    enderecos,
    empresas,
    temas,
    acessos,
    unidades,
    textos,
    plataformas,
    alertas,
    medicos,
    linhaBase,
    avisos: [
      ...avisosTemas, ...avisosEmpresas, ...avisosAcessos, ...avisosUnidades, ...avisosDaAgenda(empresas, enderecos),
      ...avisosTextos, ...avisosPlataformas, ...avisosAlertas, ...avisosDosLembretes(empresas, enderecos, alertas),
      ...avisosMedicos, ...avisosLinhaBase,
    ],
  };
};

/* ───────────────────────── Leitura das planilhas ───────────────────────── */

/**
 * Corpo de uma aba (sem cabeçalho) como texto exibido, num único `getDisplayValues()`.
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @param {string} nomeAba
 * @returns {Array<Array<string>>}
 * @throws {ConfigError} Aba ausente.
 */
const lerCorpoAbaConfig = (ss, nomeAba) => {
  const aba = ss.getSheetByName(nomeAba);
  if (!aba) throw new ConfigError(`aba ${nomeAba} não encontrada (rode instalarSistema)`);
  const ultima = aba.getLastRow();
  if (ultima < 2) return [];
  return aba.getRange(2, 1, ultima - 1, CABECALHOS_CONFIG[nomeAba].length).getDisplayValues();
};

/**
 * Abre uma planilha por ID; falta de acesso vira ConfigError.
 * @param {string} id
 * @param {string} rotulo
 * @returns {GoogleAppsScript.Spreadsheet.Spreadsheet}
 * @throws {ConfigError}
 */
const abrirPlanilhaConfigurada = (id, rotulo) => {
  try {
    return SpreadsheetApp.openById(id);
  } catch (erro) {
    throw new ConfigError(`${rotulo}: planilha inacessível (${erro && erro.message})`);
  }
};

/**
 * Planilha de configuração (a que hospeda o script).
 * @returns {GoogleAppsScript.Spreadsheet.Spreadsheet}
 * @throws {ConfigError} Script fora da planilha.
 */
const planilhaConfiguracao = () => {
  const ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new ConfigError('script fora da planilha de configuração');
  return ss;
};

/**
 * Lê as abas, valida e confere o acesso às planilhas e à pasta do modo ativo.
 * Só roda quando o cache está vazio.
 * @returns {ConfigSistema}
 * @throws {ConfigError}
 */
const lerConfigDasPlanilhas = () => {
  const inicio = Date.now();
  const ss = planilhaConfiguracao();
  const config = validarConfig({
    parametros: lerCorpoAbaConfig(ss, ABAS_CONFIG.PARAMETROS),
    empresas: lerCorpoAbaConfig(ss, ABAS_CONFIG.EMPRESAS),
    temas: lerCorpoAbaConfig(ss, ABAS_CONFIG.TEMAS),
    acessos: lerCorpoAbaConfig(ss, ABAS_CONFIG.ACESSOS),
    unidades: lerCorpoAbaConfig(ss, ABAS_CONFIG.UNIDADES),
    textos: lerCorpoAbaConfig(ss, ABAS_CONFIG.TEXTOS),
    plataformas: lerCorpoAbaConfig(ss, ABAS_CONFIG.PLATAFORMAS),
    alertas: lerCorpoAbaConfig(ss, ABAS_CONFIG.ALERTAS),
    medicos: lerCorpoAbaConfig(ss, ABAS_CONFIG.MEDICOS),
    linhaBase: lerCorpoAbaConfig(ss, ABAS_CONFIG.LINHA_BASE),
  });
  const ids = idsDoModo(config);
  abrirPlanilhaConfigurada(ids.estadoId, 'planilha de Estado do modo atual');
  try {
    DriveApp.getFolderById(ids.raizId).getName();
  } catch (erro) {
    throw new ConfigError('pasta raiz do modo atual inacessível');
  }
  logTecnico(config.avisos.length > 0 ? 'warn' : 'info', 'config', 'configuração lida e validada', {
    teste: config.teste.ativo,
    enderecos: Object.keys(config.enderecos).length,
    acessos: config.acessos.length,
    avisos: config.avisos,
    ms: Date.now() - inicio,
  });
  return config;
};

/**
 * Configuração validada, do cache ou das planilhas.
 * @returns {ConfigSistema}
 * @throws {ConfigError} Configuração inválida (registrada no log técnico; nunca vai para o cache).
 */
const obterConfig = () => {
  const emCache = cacheLerJson(CACHE_CONFIG.CHAVE);
  if (emCache !== null) return emCache;
  try {
    const config = lerConfigDasPlanilhas();
    cacheGravarJson(CACHE_CONFIG.CHAVE, config, CACHE_CONFIG.TTL_S);
    return config;
  } catch (erro) {
    if (erro instanceof ConfigError) logTecnico('error', 'config', 'configuração inválida', { motivo: erro.message });
    throw erro;
  }
};
