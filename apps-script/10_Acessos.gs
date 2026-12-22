/**
 * @file Acessos de RH, médica e admin (aba Acessos da configuração; prompt, seção 4; D4).
 *
 * Linha: ID · Nome · CPF · Nascimento · Código (HMAC) · Papel (RH/MEDICA/ADMIN) · Empresa (só RH) ·
 * CRM · Ativo (sim/nao). Login por CPF + nascimento, com código de acesso opcional por pessoa:
 * quem tem código só entra com ele, e quem não tem não entra digitando um (a resposta seria
 * diferente e revelaria quem tem código).
 *
 * Código: 6 dígitos gerados pelo sistema, mostrados uma única vez, guardados como
 * HMAC-SHA256(`{cpf}|{código}`) com o segredo `PEPPER_CODIGO` das Script Properties.
 *
 * Linha inválida é ignorada (ninguém entra por ela) e vira aviso, sem dado pessoal, no log técnico,
 * na verificação e na tela do admin: uma linha com erro não derruba o login dos outros.
 */

/**
 * Papéis do sistema.
 * @readonly
 * @enum {string}
 */
const PAPEIS = Object.freeze({
  COLABORADOR: 'COLABORADOR',
  RH: 'RH',
  MEDICA: 'MEDICA',
  ADMIN: 'ADMIN',
});

/** Papéis da aba Acessos. */
const PAPEIS_EQUIPE = Object.freeze([PAPEIS.RH, PAPEIS.MEDICA, PAPEIS.ADMIN]);

/**
 * @readonly
 */
const REGRAS_ACESSO = Object.freeze({
  ID: /^[A-Za-z0-9_-]{1,40}$/,
  HMAC: /^[0-9a-f]{64}$/,
  CODIGO_DIGITADO: /^\d{6,12}$/,
  CODIGO_GERADO_DIGITOS: 6,
});

/**
 * @typedef {Object} AcessoConfig
 * @property {string} id
 * @property {string} nome
 * @property {string} cpf          11 dígitos.
 * @property {string} nascimento   `aaaa-mm-dd`.
 * @property {string} codigo       HMAC em hexadecimal, ou '' (sem código).
 * @property {string} papel        RH, MEDICA ou ADMIN.
 * @property {string} empresa      ID (só RH), '' nos outros.
 * @property {string} crm
 * @property {boolean} ativo
 * @property {number} linha        Linha na aba (1-based).
 */

/* ───────────────────────── Leitura (pura) ───────────────────────── */

/**
 * Motivo para recusar uma linha da aba Acessos (pura).
 * @param {{id: string, nome: string, cpf: string, nascimento: string, codigo: string, papel: string,
 *   empresa: string, ativo: string}} campos Já normalizados.
 * @param {Record<string, EmpresaConfig>} empresas
 * @param {Set<string>} ids  IDs já aceitos.
 * @returns {string} '' quando a linha vale.
 */
const motivoAcessoInvalido = (campos, empresas, ids) => {
  if (!REGRAS_ACESSO.ID.test(campos.id)) return 'ID vazio ou com caracteres não aceitos';
  if (ids.has(campos.id)) return 'ID repetido';
  if (campos.nome === '') return 'nome vazio';
  if (!cpfValido(campos.cpf)) return 'CPF inválido';
  if (campos.nascimento === '') return 'data de nascimento inválida (use dd/mm/aaaa)';
  if (campos.codigo !== '' && !REGRAS_ACESSO.HMAC.test(campos.codigo)) return 'código fora do formato (gere pelo admin)';
  if (!PAPEIS_EQUIPE.includes(campos.papel)) return 'papel deve ser RH, MEDICA ou ADMIN';
  if (campos.papel === PAPEIS.RH && !empresas[campos.empresa]) return 'empresa do RH não está na aba Empresas';
  if (campos.ativo !== 'sim' && campos.ativo !== 'nao') return 'ativo deve ser sim ou nao';
  return '';
};

/**
 * Lê a aba Acessos. Linhas inválidas ou repetidas ficam de fora e viram aviso (sem CPF nem nome).
 * @param {Array<Array<string>>} linhas Corpo da aba, como texto exibido.
 * @param {Record<string, EmpresaConfig>} empresas
 * @returns {{acessos: AcessoConfig[], avisos: string[]}}
 */
const lerAcessosConfig = (linhas, empresas) => {
  const acessos = [];
  const avisos = [];
  const ids = new Set();
  const chaves = new Set();
  linhas.forEach((linha, i) => {
    const campos = {
      id: normalizarEspacos(linha[0]),
      nome: normalizarEspacos(linha[1]),
      cpf: normalizarCpf(linha[2]),
      nascimento: lerDataIso(linha[3]),
      codigo: normalizarEspacos(linha[4]).toLowerCase(),
      papel: normalizarNomeComparacao(linha[5]),
      empresa: normalizarEspacos(linha[6]).toLowerCase(),
      ativo: normalizarEspacos(linha[8]).toLowerCase(),
    };
    if (campos.id === '' && normalizarEspacos(linha[2]) === '') return;
    const rotulo = `${ABAS_CONFIG.ACESSOS} linha ${i + 2}`;
    const motivo = motivoAcessoInvalido(campos, empresas, ids);
    const empresa = campos.papel === PAPEIS.RH ? campos.empresa : '';
    const chave = `${campos.cpf}|${campos.papel}|${empresa}`;
    if (motivo !== '' || chaves.has(chave)) {
      avisos.push(`${rotulo}: ${motivo || 'mesmo CPF, papel e empresa de outra linha'} (linha ignorada)`);
      return;
    }
    if (campos.empresa !== empresa) avisos.push(`${rotulo}: empresa ignorada (só vale para RH)`);
    ids.add(campos.id);
    chaves.add(chave);
    acessos.push({
      ...campos,
      empresa,
      crm: normalizarEspacos(linha[7]),
      ativo: campos.ativo === 'sim',
      linha: i + 2,
    });
  });
  return { acessos, avisos };
};

/* ───────────────────────── Código de acesso ───────────────────────── */

/**
 * Segredo dos códigos (Script Property gerada pela instalação). Lido só quando é preciso.
 * @returns {string}
 * @throws {ConfigError} Ausente.
 */
const lerPepper = () => {
  const pepper = PropertiesService.getScriptProperties().getProperty(PROPRIEDADES.PEPPER);
  if (!pepper) throw new ConfigError(`${PROPRIEDADES.PEPPER} ausente (rode instalarSistema)`);
  return pepper;
};

/**
 * HMAC do código de uma pessoa (pura, com o segredo recebido).
 * @param {string} cpf
 * @param {string} codigo
 * @param {string} pepper
 * @returns {string}
 */
const hmacCodigoAcesso = (cpf, codigo, pepper) => hmacSha256Hex(`${cpf}|${codigo}`, pepper);

/**
 * O código digitado confere com o registrado? Sem código registrado, só passa com o campo vazio.
 * @param {string} registrado  HMAC ou ''.
 * @param {string} digitado    Dígitos ou ''.
 * @param {string} cpf
 * @param {() => string} pepper Lido só se houver algo a comparar.
 * @returns {boolean}
 */
const codigoAcessoConfere = (registrado, digitado, cpf, pepper) => {
  if (registrado === '') return digitado === '';
  if (digitado === '') return false;
  return iguaisEmTempoConstante(hmacCodigoAcesso(cpf, digitado, pepper()), registrado);
};

/**
 * Código novo de 6 dígitos, a partir de 48 bits aleatórios.
 * @returns {string}
 */
const gerarCodigoAcesso = () => String(parseInt(tokenAleatorioHex().slice(0, 12), 16) % 1000000)
  .padStart(REGRAS_ACESSO.CODIGO_GERADO_DIGITOS, '0');

/**
 * Grava o HMAC na coluna E da linha do acesso, conferindo que o ID continua na mesma linha.
 * @param {AcessoConfig} acesso
 * @param {string} hmac
 * @returns {void}
 * @throws {ErroApp} NAO_ENCONTRADO se a linha mudou.
 */
const gravarCodigoDoAcesso = (acesso, hmac) => comLockDoScript('acessos.codigo', () => {
  const aba = planilhaConfiguracao().getSheetByName(ABAS_CONFIG.ACESSOS);
  const idNaLinha = normalizarEspacos(aba.getRange(acesso.linha, 1).getDisplayValue());
  if (idNaLinha !== acesso.id) throw new ErroApp(CODIGOS_ERRO.NAO_ENCONTRADO, 'acesso mudou de linha');
  aba.getRange(acesso.linha, 5).setValue(hmac);
  cacheRemover([CACHE_CONFIG.CHAVE]);
});

/* ───────────────────────── Ações do admin ───────────────────────── */

/**
 * Unidades de uma empresa como a tela usa (nome e se está ativa).
 * @param {ConfigSistema} config
 * @param {string} empresaId
 * @returns {Array<{nome: string, ativa: boolean}>}
 */
const unidadesParaTela = (config, empresaId) => unidadesDaEmpresa(config, empresaId).map((u) => ({ nome: u.nome, ativa: u.ativa }));

/**
 * Empresas para os seletores do admin, com as unidades (Incremento 2: cadastro).
 * @param {ConfigSistema} config
 * @returns {Array<{id: string, nome: string, ativa: boolean, aparencia: string, temaEmpresa: boolean,
 *   unidades: Array<{nome: string, ativa: boolean}>}>}
 */
const empresasParaAdmin = (config) => Object.values(config.empresas).map((e) => ({
  id: e.id,
  nome: e.nome,
  ativa: e.ativa,
  aparencia: e.aparencia,
  temaEmpresa: temaDaEmpresaValido(config, e.id),
  unidades: unidadesParaTela(config, e.id),
}));

/**
 * `admin.acessos`: acessos da configuração (sem CPF, nascimento nem código) e avisos da configuração.
 * @param {Record<string, unknown>} _dados
 * @param {ContextoAutenticado} contexto
 * @returns {{acessos: Array<Record<string, unknown>>, empresas: Array<Record<string, unknown>>, avisosConfig: string[]}}
 */
const acaoAdminAcessos = (_dados, contexto) => {
  const { config } = contexto;
  return {
    acessos: config.acessos.map((a) => ({
      id: a.id,
      nome: a.nome,
      papel: a.papel,
      empresa: a.empresa,
      empresaNome: a.empresa ? config.empresas[a.empresa].nome : '',
      temCodigo: a.codigo !== '',
      ativo: a.ativo,
    })),
    empresas: empresasParaAdmin(config),
    avisosConfig: config.avisos,
  };
};

/**
 * `admin.gerarCodigo` {acesso}: gera e grava um código novo; devolve-o uma única vez.
 * O código antigo deixa de valer na hora. O log guarda quem gerou, nunca o código.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {{codigo: string, nome: string}}
 * @throws {ErroApp} NAO_ENCONTRADO.
 */
const acaoAdminGerarCodigo = (dados, contexto) => {
  const { sessao, config } = contexto;
  const acesso = config.acessos.find((a) => a.id === dados.acesso);
  if (!acesso) throw new ErroApp(CODIGOS_ERRO.NAO_ENCONTRADO, 'acesso inexistente ao gerar código');
  const codigo = gerarCodigoAcesso();
  gravarCodigoDoAcesso(acesso, hmacCodigoAcesso(acesso.cpf, codigo, lerPepper()));
  registrarEvento(config, {
    cid: contexto.cid,
    instante: contexto.instante,
    empresa: acesso.empresa,
    papel: sessao.papel,
    quem: sessao.nome,
    cpfQuem: '',
    evento: 'Código de acesso gerado',
    cpfColaborador: acesso.cpf,
    resultado: 'Gerado',
    detalhe: `acesso ${acesso.id} (${acesso.papel})`,
  });
  return { codigo, nome: acesso.nome };
};
