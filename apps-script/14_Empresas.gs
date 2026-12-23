/**
 * @file Empresas, unidades, temas e aparência (especificação 2.1 e 2.4; prompt 6.1, 6.2 e 6.6).
 *
 * Incremento 2: aba Unidades (o cadastro aceita só unidades da empresa) e a empresa das ações do RH
 * e do admin (`empresaDaGestao`).
 *
 * Cada empresa usa o tema dela (tokens e logo da aba Temas) ou o tema MediQuo, que é o do CSS do
 * repositório. O tema troca só tokens e logo, nunca HTML ou CSS por empresa. Tema inválido ou logo
 * indisponível → MediQuo, com registro no log técnico: a aparência nunca impede o acesso.
 *
 * Cache `tema:{empresa}` (escopo Script). Conteúdo: versão + tokens + logo em data URI (~10 a 90 KB).
 * TTL 6 h (falha de logo: 10 min, para tentar de novo logo). Invalidação: mudança de aparência e
 * qualquer mudança na configuração (`limparCachesDoSistema`). `null` no get: monta de novo.
 * O navegador manda a versão que já tem (D16); a resposta só traz o tema quando ela mudou.
 */

/**
 * Nomes dos tokens de tema (os de `#temas` do frontend de referência). Tema novo traz todos.
 * @type {ReadonlyArray<string>}
 */
const TOKENS_TEMA = Object.freeze([
  '--esquema', '--fundo', '--superficie', '--superficie-2', '--borda', '--texto', '--texto-2', '--texto-3',
  '--primaria', '--titulo', '--acao', '--acao-hover', '--sobre-acao', '--topo-fundo', '--topo-texto',
  '--marca-fundo', '--destaque-fundo', '--destaque-texto', '--destaque-filete', '--login-fundo', '--login-cartao',
  '--fonte-titulo', '--fonte-texto', '--titulo-peso', '--titulo-caixa', '--titulo-espaco', '--botao-peso',
  '--botao-caixa', '--campo-fundo', '--campo-borda', '--campo-lados', '--campo-recuo', '--raio-campo',
  '--raio-botao', '--raio-cartao', '--raio-etiqueta', '--sombra', '--erro', '--erro-fundo', '--ok', '--ok-fundo',
  '--aviso', '--aviso-fundo', '--info', '--info-fundo', '--grafico-1', '--grafico-2', '--grafico-neutro',
]);

/**
 * Regras dos valores de token (as mesmas do navegador, `assets/js/tema/tema.js`).
 * @readonly
 */
const REGRAS_TEMA = Object.freeze({
  VALOR: /^[#a-zA-Z0-9 .,%()/'-]{1,600}$/,
  PROIBIDO: /url|expression|javascript|image|attr|var\(|env\(/i,
  ESQUEMA: /^(light|dark)$/,
  FONTE: /^'(Inter|Roboto|Montserrat|Work Sans)',\s?(sans-serif|serif)$/,
  ID_TEMA: /^[a-z0-9-]{2,30}$/,
  LOGO_MAX_BYTES: 64 * 1024,
  LOGO_TIPOS: Object.freeze(['image/png', 'image/jpeg', 'image/webp', 'image/svg+xml']),
});

/** Aparências que a empresa pode escolher (o servidor recusa qualquer outra). */
const APARENCIAS = Object.freeze(['empresa', 'mediquo']);

/**
 * @readonly
 */
const CACHE_TEMA = Object.freeze({ PREFIXO: 'tema:', TTL_S: 21600, TTL_FALHA_S: 600 });

/** Versão do tema MediQuo (o do CSS): o navegador não precisa de tokens nem logo. */
const VERSAO_TEMA_MEDIQUO = 'mediquo';

/**
 * @typedef {Object} EmpresaConfig
 * @property {string} id
 * @property {string} nome
 * @property {'empresa'|'mediquo'} aparencia
 * @property {string} tema       ID da aba Temas ('' se nenhum).
 * @property {{servico: number, atendente: number}} consulta  IDs do AgendaZap (0 = não configurado).
 * @property {boolean} ativa
 * @property {number} linha      Linha na aba Empresas (1-based).
 */

/**
 * @typedef {Object} TemaConfig
 * @property {string} id
 * @property {string} nome
 * @property {Record<string, string>|null} tokens  `null` se inválidos.
 * @property {string} logoId                       '' se inválido.
 */

/**
 * @typedef {Object} TemaPublico
 * @property {Record<string, string>} tokens
 * @property {string} logo  data URI.
 */

/**
 * @typedef {Object} TemaVersionado
 * @property {string} versao
 * @property {TemaPublico|null} tema  `null` = MediQuo.
 */

/* ───────────────────────── Regras (puras) ───────────────────────── */

/**
 * Valida um conjunto de tokens: todos os nomes conhecidos, nenhum a mais, valores no formato.
 * @param {unknown} tokens
 * @returns {{ok: boolean, motivo: string}}
 */
const validarTokensTema = (tokens) => {
  if (tokens === null || typeof tokens !== 'object' || Array.isArray(tokens)) return { ok: false, motivo: 'tokens não são um objeto JSON' };
  const nomes = Object.keys(tokens);
  const desconhecido = nomes.find((nome) => !TOKENS_TEMA.includes(nome));
  if (desconhecido) return { ok: false, motivo: `token desconhecido ${desconhecido}` };
  const faltando = TOKENS_TEMA.find((nome) => !nomes.includes(nome));
  if (faltando) return { ok: false, motivo: `falta o token ${faltando}` };
  const invalido = nomes.find((nome) => {
    const valor = tokens[nome];
    if (typeof valor !== 'string' || !REGRAS_TEMA.VALOR.test(valor) || REGRAS_TEMA.PROIBIDO.test(valor)) return true;
    if (nome === '--esquema') return !REGRAS_TEMA.ESQUEMA.test(valor);
    if (nome === '--fonte-titulo' || nome === '--fonte-texto') return !REGRAS_TEMA.FONTE.test(valor);
    return false;
  });
  return invalido ? { ok: false, motivo: `valor inválido em ${invalido}` } : { ok: true, motivo: '' };
};

/**
 * Lê a aba Temas. Tema inválido fica com `tokens: null` e gera aviso; nunca derruba a configuração.
 * @param {Array<Array<string>>} linhas
 * @returns {{temas: Record<string, TemaConfig>, avisos: string[]}}
 */
const lerTemasConfig = (linhas) => linhas.reduce((acc, linha, i) => {
  const id = normalizarEspacos(linha[0]).toLowerCase();
  if (id === '') return acc;
  const rotulo = `${ABAS_CONFIG.TEMAS} linha ${i + 2}`;
  if (!REGRAS_TEMA.ID_TEMA.test(id) || acc.temas[id]) {
    acc.avisos.push(`${rotulo}: ID inválido ou repetido (tema ignorado)`);
    return acc;
  }
  let tokens = null;
  try {
    tokens = JSON.parse(String(linha[2] ?? ''));
  } catch (erro) {
    tokens = undefined;
  }
  const validacao = validarTokensTema(tokens);
  if (!validacao.ok) acc.avisos.push(`${rotulo}: ${validacao.motivo} (vale MediQuo)`);
  const logoId = normalizarEspacos(linha[3]);
  const logoOk = PADROES_CONFIG.ID_DRIVE.test(logoId);
  if (!logoOk) acc.avisos.push(`${rotulo}: ID da logo inválido (vale MediQuo)`);
  acc.temas[id] = {
    id,
    nome: normalizarEspacos(linha[1]) || id,
    tokens: validacao.ok ? tokens : null,
    logoId: logoOk ? logoId : '',
  };
  return acc;
}, { temas: {}, avisos: [] });

/**
 * Lê nome, aparência e tema da aba Empresas (IDs, códigos e "ativa" já validados em 00_Config).
 * Aparência vazia vale MediQuo (padrão documentado); fora das opções vale MediQuo com aviso.
 * @param {Array<Array<string>>} linhas
 * @param {Record<string, TemaConfig>} temas
 * @returns {{empresas: Record<string, EmpresaConfig>, avisos: string[]}}
 */
const lerEmpresasConfig = (linhas, temas) => linhas.reduce((acc, linha, i) => {
  const id = normalizarEspacos(linha[0]).toLowerCase();
  if (id === '') return acc;
  const rotulo = `${ABAS_CONFIG.EMPRESAS} linha ${i + 2}`;
  const bruta = normalizarEspacos(linha[4]).toLowerCase();
  const aparencia = bruta === 'empresa' ? 'empresa' : 'mediquo';
  if (bruta !== '' && !APARENCIAS.includes(bruta)) acc.avisos.push(`${rotulo}: aparência "${bruta}" fora das opções (vale MediQuo)`);
  const tema = normalizarEspacos(linha[5]).toLowerCase();
  if (aparencia === 'empresa' && !(temas[tema] && temas[tema].tokens && temas[tema].logoId)) {
    acc.avisos.push(`${rotulo}: aparência "empresa" sem tema válido na aba Temas (vale MediQuo até corrigir)`);
  }
  acc.empresas[id] = {
    id,
    nome: normalizarEspacos(linha[1]) || id,
    aparencia,
    tema,
    consulta: { servico: idAgendaZap(linha[6]), atendente: idAgendaZap(linha[7]) },
    ativa: normalizarEspacos(linha[8]).toLowerCase() === 'sim',
    linha: i + 2,
  };
  return acc;
}, { empresas: {}, avisos: [] });

/**
 * ID numérico do AgendaZap de uma célula (serviço ou atendente). Fora do formato vale 0 (não configurado).
 * @param {unknown} celula
 * @returns {number}
 */
const idAgendaZap = (celula) => {
  const texto = normalizarEspacos(celula);
  return /^\d{1,9}$/.test(texto) ? Number(texto) : 0;
};

/**
 * Empresas ativas com endereço de colaborador e sem serviço ou atendente da consulta (pura): o
 * colaborador envia o atestado, mas não consegue agendar até corrigir (aviso na verificação).
 * @param {Record<string, EmpresaConfig>} empresas
 * @param {Record<string, EnderecoEmpresa>} enderecos
 * @returns {string[]}
 */
const avisosDaAgenda = (empresas, enderecos) => {
  const comColaborador = new Set(Object.values(enderecos).filter((e) => e.frente === 'colaborador').map((e) => e.empresa));
  return Object.values(empresas)
    .filter((e) => e.ativa && comColaborador.has(e.id) && (e.consulta.servico === 0 || e.consulta.atendente === 0))
    .map((e) => `${ABAS_CONFIG.EMPRESAS} linha ${e.linha}: sem serviço ou atendente da consulta (número do AgendaZap): o agendamento fica indisponível`);
};

/**
 * @typedef {Object} UnidadeConfig
 * @property {string} nome     Como está na aba (o cadastro grava este nome).
 * @property {boolean} ativa
 * @property {string} inicio   Início no produto, `aaaa-mm-dd` ('' se vazio).
 */

/** Tamanho máximo do nome de uma unidade. */
const UNIDADE_NOME_MAX = 60;

/**
 * Lê a aba Unidades (Incremento 2). Linha com empresa desconhecida, nome vazio ou longo demais,
 * "ativa" fora de sim/nao ou repetida (mesma empresa e nome, sem diferença de acento ou maiúsculas)
 * fica de fora e vira aviso; início inválido vale vazio, com aviso. Nunca derruba a configuração.
 * @param {Array<Array<string>>} linhas Corpo da aba, como texto exibido.
 * @param {Record<string, EmpresaConfig>} empresas
 * @returns {{unidades: Record<string, UnidadeConfig[]>, avisos: string[]}} Por ID de empresa.
 */
const lerUnidadesConfig = (linhas, empresas) => {
  const unidades = {};
  const avisos = [];
  const vistas = new Set();
  linhas.forEach((linha, i) => {
    const empresa = normalizarEspacos(linha[0]).toLowerCase();
    const nome = normalizarEspacos(linha[1]);
    if (empresa === '' && nome === '') return;
    const rotulo = `${ABAS_CONFIG.UNIDADES} linha ${i + 2}`;
    const ativa = normalizarEspacos(linha[2]).toLowerCase();
    const chave = `${empresa}|${normalizarNomeComparacao(nome)}`;
    let motivo = '';
    if (!empresas[empresa]) motivo = 'empresa não está na aba Empresas';
    else if (nome === '' || nome.length > UNIDADE_NOME_MAX) motivo = `nome vazio ou com mais de ${UNIDADE_NOME_MAX} letras`;
    else if (ativa !== 'sim' && ativa !== 'nao') motivo = 'ativa deve ser sim ou nao';
    else if (vistas.has(chave)) motivo = 'unidade repetida na mesma empresa';
    if (motivo !== '') {
      avisos.push(`${rotulo}: ${motivo} (linha ignorada)`);
      return;
    }
    vistas.add(chave);
    const inicioBruto = normalizarEspacos(linha[3]);
    const inicio = inicioBruto === '' ? '' : lerDataIso(inicioBruto);
    if (inicioBruto !== '' && inicio === '') avisos.push(`${rotulo}: início no produto inválido (use dd/mm/aaaa)`);
    unidades[empresa] = [...(unidades[empresa] || []), { nome, ativa: ativa === 'sim', inicio }];
  });
  return { unidades, avisos };
};

/**
 * Unidades de uma empresa (vazio se nenhuma).
 * @param {ConfigSistema} config
 * @param {string} empresaId
 * @returns {UnidadeConfig[]}
 */
const unidadesDaEmpresa = (config, empresaId) => (config.unidades && config.unidades[empresaId]) || [];

/**
 * Empresa de uma ação do RH ou do admin: RH, sempre a da sessão (o que o navegador manda é
 * ignorado); admin, a informada, que precisa existir na configuração.
 * @param {ContextoAutenticado} contexto
 * @param {Record<string, unknown>} dados
 * @returns {string}
 * @throws {ErroApp} NAO_ENCONTRADO (empresa inexistente: a mesma resposta de qualquer ID desconhecido).
 */
const empresaDaGestao = (contexto, dados) => {
  const { sessao, config } = contexto;
  const empresaId = sessao.papel === PAPEIS.RH ? sessao.empresa : String(dados.empresa ?? '');
  if (!Object.prototype.hasOwnProperty.call(config.empresas, empresaId)) {
    throw new ErroApp(CODIGOS_ERRO.NAO_ENCONTRADO, 'empresa inexistente na ação de gestão');
  }
  return empresaId;
};

/**
 * O tema configurado para a empresa existe e é válido?
 * @param {ConfigSistema} config
 * @param {string} empresaId
 * @returns {boolean}
 */
const temaDaEmpresaValido = (config, empresaId) => {
  const empresa = config.empresas[empresaId];
  const tema = empresa ? config.temas[empresa.tema] : undefined;
  return Boolean(tema && tema.tokens && tema.logoId);
};

/**
 * Versão de um tema: os 16 primeiros caracteres do SHA-256 do JSON.
 * @param {TemaPublico} tema
 * @returns {string}
 */
const versaoDoTema = (tema) => sha256Hex(JSON.stringify(tema)).slice(0, 16);

/**
 * Parte do tema que vai na resposta: só a versão, se o navegador já tem a mesma (D16).
 * @param {TemaVersionado} tema
 * @param {unknown} versaoDoNavegador
 * @returns {{temaVersao: string, tema?: TemaPublico|null}}
 */
const temaParaResposta = (tema, versaoDoNavegador) => (versaoDoNavegador === tema.versao
  ? { temaVersao: tema.versao }
  : { temaVersao: tema.versao, tema: tema.tema });

/* ───────────────────────── Tema da empresa (cache e Drive) ───────────────────────── */

/**
 * Logo do Drive como data URI, com tipo e tamanho conferidos.
 * @param {string} logoId
 * @returns {string}
 * @throws {Error} Arquivo inacessível, tipo ou tamanho fora do esperado.
 */
const lerLogoDoDrive = (logoId) => {
  const blob = DriveApp.getFileById(logoId).getBlob();
  const tipo = blob.getContentType();
  const bytes = blob.getBytes();
  if (!REGRAS_TEMA.LOGO_TIPOS.includes(tipo)) throw new Error(`logo com tipo não aceito (${tipo})`);
  if (bytes.length > REGRAS_TEMA.LOGO_MAX_BYTES) throw new Error(`logo acima de 64 KB (${bytes.length} bytes)`);
  return `data:${tipo};base64,${Utilities.base64Encode(bytes)}`;
};

/**
 * Monta o tema de uma empresa (sem cache). Falha de tema ou logo → MediQuo, com log técnico.
 * @param {ConfigSistema} config
 * @param {string} empresaId
 * @returns {{tema: TemaVersionado, ttl: number}}
 */
const montarTemaDaEmpresa = (config, empresaId) => {
  const mediquo = { versao: VERSAO_TEMA_MEDIQUO, tema: null };
  const empresa = config.empresas[empresaId];
  if (!empresa || empresa.aparencia !== 'empresa') return { tema: mediquo, ttl: CACHE_TEMA.TTL_S };
  if (!temaDaEmpresaValido(config, empresaId)) {
    logTecnico('error', 'tema', 'aparência da empresa sem tema válido: vale MediQuo', { empresa: empresaId });
    return { tema: mediquo, ttl: CACHE_TEMA.TTL_S };
  }
  const temaConfig = config.temas[empresa.tema];
  try {
    const publico = { tokens: temaConfig.tokens, logo: lerLogoDoDrive(temaConfig.logoId) };
    return { tema: { versao: versaoDoTema(publico), tema: publico }, ttl: CACHE_TEMA.TTL_S };
  } catch (erro) {
    logErroTecnico('tema', 'logo indisponível: vale MediQuo', erro, { empresa: empresaId, tema: temaConfig.id });
    return { tema: mediquo, ttl: CACHE_TEMA.TTL_FALHA_S };
  }
};

/**
 * Tema da empresa, do cache ou montado agora.
 * @param {ConfigSistema} config
 * @param {string} empresaId
 * @returns {TemaVersionado}
 */
const temaDaEmpresa = (config, empresaId) => {
  const chave = `${CACHE_TEMA.PREFIXO}${empresaId}`;
  const emCache = cacheLerJson(chave);
  if (emCache !== null) return emCache;
  const { tema, ttl } = montarTemaDaEmpresa(config, empresaId);
  cacheGravarJson(chave, tema, ttl);
  return tema;
};

/* ───────────────────────── Aparência (RH e admin) ───────────────────────── */

/**
 * Grava a aparência na aba Empresas (coluna E) e limpa os caches da configuração e do tema.
 * @param {string} empresaId
 * @param {'empresa'|'mediquo'} aparencia
 * @returns {void}
 * @throws {ErroApp} NAO_ENCONTRADO se a linha sumiu da planilha.
 */
const gravarAparencia = (empresaId, aparencia) => comLockDoScript('empresas.aparencia', () => {
  const aba = planilhaConfiguracao().getSheetByName(ABAS_CONFIG.EMPRESAS);
  const ultima = aba.getLastRow();
  const ids = ultima < 2 ? [] : aba.getRange(2, 1, ultima - 1, 1).getDisplayValues()
    .map((l) => normalizarEspacos(l[0]).toLowerCase());
  const indice = ids.indexOf(empresaId);
  if (indice < 0) throw new ErroApp(CODIGOS_ERRO.NAO_ENCONTRADO, `empresa ${empresaId} fora da aba`);
  aba.getRange(indice + 2, 5).setValue(aparencia);
  cacheRemover([CACHE_CONFIG.CHAVE, `${CACHE_TEMA.PREFIXO}${empresaId}`]);
});

/**
 * `gestao.aparencia` {aparencia, empresa?, temaVersao?}. RH: a própria empresa (da sessão). Admin:
 * a empresa informada. Só "empresa" ou "mediquo". Vale na hora para o RH e os colaboradores dela.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {{aparencia: string, temaEmpresa: boolean, temaVersao: string, tema?: TemaPublico|null}}
 * @throws {ErroApp} REQUISICAO_INVALIDA ou NAO_ENCONTRADO.
 */
const acaoGestaoAparencia = (dados, contexto) => {
  const { sessao, config } = contexto;
  const aparencia = typeof dados.aparencia === 'string' ? dados.aparencia : '';
  if (!APARENCIAS.includes(aparencia)) throw new ErroApp(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'aparência fora das opções');
  const empresaId = sessao.papel === PAPEIS.RH ? sessao.empresa : String(dados.empresa ?? '');
  if (!config.empresas[empresaId]) throw new ErroApp(CODIGOS_ERRO.NAO_ENCONTRADO, 'empresa inexistente na aparência');
  gravarAparencia(empresaId, /** @type {'empresa'|'mediquo'} */ (aparencia));
  const atual = obterConfig();
  registrarEvento(atual, {
    cid: contexto.cid,
    instante: contexto.instante,
    empresa: empresaId,
    papel: sessao.papel,
    quem: sessao.nome,
    cpfQuem: '',
    evento: 'Aparência',
    resultado: aparencia === 'empresa' ? 'Cores e logo da empresa' : 'MediQuo',
    detalhe: temaDaEmpresaValido(atual, empresaId) ? '' : 'tema da empresa não configurado: vale MediQuo',
  });
  const tema = temaDaEmpresa(atual, empresaId);
  return {
    aparencia,
    temaEmpresa: temaDaEmpresaValido(atual, empresaId),
    ...(sessao.papel === PAPEIS.RH ? temaParaResposta(tema, dados.temaVersao) : { temaVersao: tema.versao }),
  };
};
