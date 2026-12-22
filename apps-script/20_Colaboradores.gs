/**
 * @file Colaboradores na planilha de Estado: índice CPF → linha e leitura para o login
 * (especificação 2.2 e 2.4). O cadastro por planilha e manual chega no Incremento 2.
 *
 * Aba Colaboradores: ID · Empresa · CPF · Nome · Nascimento · Telefone · Unidade · Ativo (sim/nao) ·
 * Períodos (JSON) · Criado em · Atualizado em · Atualizado por. O CPF é único entre empresas.
 *
 * Cache `cad:{empresa}` (escopo Script): `{cpf: linha}` (~25 B por pessoa; 1.000 pessoas ≈ 17 KB).
 * TTL 6 h. Invalidação: gravação no cadastro (Incremento 2) e "Recarregar configuração". `null` no
 * get: monta lendo a aba. CPF fora do índice também remonta (pega quem foi incluído na planilha
 * depois do cache), no máximo uma vez por minuto por empresa (`lim:cad:{empresa}`), para CPFs
 * inventados em série não fazerem o servidor ler a aba a cada tentativa. O login lê só a linha do
 * CPF e confere que ela ainda é dele.
 */

/**
 * @readonly
 */
const CACHE_CADASTRO = Object.freeze({
  PREFIXO: 'cad:', TTL_S: 21600, PREFIXO_REMONTAR: 'lim:cad:', REMONTAR_JANELA_S: 60,
});

/**
 * @typedef {Object} ColaboradorLogin
 * @property {string} id
 * @property {string} empresa
 * @property {string} cpf
 * @property {string} nome
 * @property {string} nascimento  `aaaa-mm-dd` ('' se inválida).
 * @property {boolean} ativo
 */

/**
 * Índice CPF → linha das linhas de uma empresa (pura).
 * @param {LinhaTabela[]} linhas Já filtradas pelo escopo da empresa.
 * @returns {Record<string, number>}
 */
const montarIndiceColaboradores = (linhas) => linhas.reduce((indice, l) => {
  const cpf = normalizarCpf(l.valores[2]);
  return cpf === '' ? indice : { ...indice, [cpf]: l.linha };
}, {});

/**
 * Linha exibida → colaborador para o login (pura).
 * @param {unknown[]} valores Colunas A–H como texto exibido.
 * @returns {ColaboradorLogin}
 */
const colaboradorDaLinha = (valores) => ({
  id: normalizarEspacos(valores[0]),
  empresa: normalizarEspacos(valores[1]),
  cpf: normalizarCpf(valores[2]),
  nome: normalizarEspacos(valores[3]),
  nascimento: lerDataIso(valores[4]),
  ativo: normalizarEspacos(valores[7]).toLowerCase() === 'sim',
});

/**
 * Índice da empresa, do cache ou da planilha.
 * @param {ConfigSistema} config
 * @param {string} empresa
 * @param {boolean} [remontar] Ignora o cache.
 * @returns {Record<string, number>}
 */
const indiceColaboradores = (config, empresa, remontar = false) => {
  const chave = `${CACHE_CADASTRO.PREFIXO}${empresa}`;
  if (!remontar) {
    const emCache = cacheLerJson(chave);
    if (emCache !== null) return emCache;
  }
  const indice = montarIndiceColaboradores(lerComEscopo(config, ABAS_ESTADO.COLABORADORES, { empresa }));
  cacheGravarJson(chave, indice, CACHE_CADASTRO.TTL_S);
  return indice;
};

/**
 * Lê uma linha da aba (colunas A–H, como texto exibido).
 * @param {ConfigSistema} config
 * @param {number} linha
 * @returns {ColaboradorLogin}
 */
const lerLinhaColaborador = (config, linha) => colaboradorDaLinha(
  abaEstado(config, ABAS_ESTADO.COLABORADORES).getRange(linha, 1, 1, 8).getDisplayValues()[0],
);

/**
 * Colaborador ativo de uma empresa pelo CPF, para o login.
 * @param {ConfigSistema} config
 * @param {string} empresa
 * @param {string} cpf
 * @returns {ColaboradorLogin|null} `null` se não existir, for de outra empresa ou estiver inativo.
 */
const buscarColaboradorParaLogin = (config, empresa, cpf) => {
  const tentar = (remontar) => {
    const linha = indiceColaboradores(config, empresa, remontar)[cpf];
    if (linha === undefined) return null;
    const colaborador = lerLinhaColaborador(config, linha);
    return colaborador.cpf === cpf && colaborador.empresa === empresa ? colaborador : null;
  };
  const podeRemontar = () => consumirLimite(`${CACHE_CADASTRO.PREFIXO_REMONTAR}${empresa}`, 1, CACHE_CADASTRO.REMONTAR_JANELA_S);
  const achado = tentar(false) || (podeRemontar() ? tentar(true) : null);
  return achado && achado.ativo ? achado : null;
};

/**
 * Nome de um colaborador pelo ID (sessão lida da planilha, sem nome no cache).
 * @param {ConfigSistema} config
 * @param {string} empresa
 * @param {string} id
 * @returns {string} '' se não achar.
 */
const nomeDoColaborador = (config, empresa, id) => {
  const achada = buscarPorChaveComEscopo(config, ABAS_ESTADO.COLABORADORES, { empresa }, id);
  return achada ? normalizarEspacos(achada.valores[3]) : '';
};
