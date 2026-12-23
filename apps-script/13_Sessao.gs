/**
 * @file Sessões (prompt, seção 4; especificação 2.2, 2.4 e D3).
 *
 * Origem: nf-mediquo/apps-script/13_Sessao.gs. Mudou: a sessão é gravada na aba Sessoes da
 * planilha de Estado (só o SHA-256 do token), com papel, empresa e pessoa; o cache é a camada
 * rápida, nunca a verdade. Duração por papel, a partir do login e sem expirar por inatividade:
 * colaborador sem expiração, RH 48 h, médica e admin 12 h.
 *
 * Cada chamada lê `sess:{hash}` e a marca de encerrada `sessx:{hash}` num único `getAll` (~3 ms).
 * Sem as duas no cache, busca a linha com `TextFinder` e recoloca no cache. Encerrar grava a linha,
 * põe `sessx` e tira `sess`: a marca impede que uma chamada que leu a planilha antes do
 * encerramento recoloque a sessão no cache. `sess` vive 21.000 s e `sessx` 21.600 s, para a marca
 * sempre durar mais que uma sessão recolocada por uma chamada concorrente.
 * Escopo Script; `null` no get é caminho esperado (lê a planilha).
 */

const HORA_MS = 60 * 60 * 1000;

/**
 * @readonly
 */
const SESSAO = Object.freeze({
  PREFIXO: 'sess:',
  PREFIXO_ENCERRADA: 'sessx:',
  TTL_S: 21000,
  TTL_ENCERRADA_S: 21600,
  PADRAO_TOKEN: /^[0-9a-f]{64}$/,
  // Por papel (valores de PAPEIS, literais para não depender da ordem dos arquivos no carregamento).
  DURACAO_MS: Object.freeze({
    COLABORADOR: null,
    RH: 48 * HORA_MS,
    MEDICA: 12 * HORA_MS,
    ADMIN: 12 * HORA_MS,
  }),
});

/**
 * @typedef {Object} Sessao
 * @property {string} hash          SHA-256 do token.
 * @property {string} empresa       ID da empresa, ou '*' (médica e admin).
 * @property {string} papel         Um de PAPEIS.
 * @property {string} pessoa        ID do colaborador ou do acesso.
 * @property {string} nome          '' quando ainda não resolvido (sessão lida da planilha).
 * @property {number} criadaEm      ms.
 * @property {number|null} expiraEm ms; `null` = não expira (colaborador).
 * @property {string} [modo]       Modo em que foi lida ou criada (`t`/`p`, `modoDaConfig`); no cache,
 *   sessão de outro modo vale como ausente e é procurada na aba Sessoes do modo atual (Incremento 8).
 */

/**
 * @typedef {Object} LinhaSessao
 * @property {Sessao} sessao
 * @property {number|null} encerradaEm
 * @property {LinhaTabela} linha
 */

/* ───────────────────────── Regras (puras) ───────────────────────── */

/**
 * Quando uma sessão criada agora expira.
 * @param {string} papel
 * @param {number} instante
 * @returns {number|null}
 * @throws {ErroApp} ERRO_INTERNO para papel desconhecido (erro de programação).
 */
const expiracaoDaSessao = (papel, instante) => {
  if (!Object.prototype.hasOwnProperty.call(SESSAO.DURACAO_MS, papel)) {
    throw new ErroApp(CODIGOS_ERRO.ERRO_INTERNO, `papel sem duração de sessão: ${papel}`);
  }
  const duracao = SESSAO.DURACAO_MS[papel];
  return duracao === null ? null : instante + duracao;
};

/**
 * A sessão ainda vale neste instante?
 * @param {Sessao} sessao
 * @param {number} instante
 * @returns {boolean}
 */
const sessaoNoPrazo = (sessao, instante) => sessao.expiraEm === null || instante < sessao.expiraEm;

/**
 * Forma compacta para o cache.
 * @param {Sessao} sessao
 * @returns {string}
 */
const sessaoParaCache = (sessao) => JSON.stringify({
  e: sessao.empresa, p: sessao.papel, i: sessao.pessoa, n: sessao.nome, c: sessao.criadaEm, x: sessao.expiraEm, m: sessao.modo || '',
});

/**
 * @param {string} texto
 * @param {string} hash
 * @returns {Sessao|null} `null` se ilegível.
 */
const sessaoDoCache = (texto, hash) => {
  try {
    const s = JSON.parse(texto);
    return {
      hash, empresa: s.e, papel: s.p, pessoa: s.i, nome: s.n || '', criadaEm: s.c, expiraEm: s.x ?? null, modo: s.m || '',
    };
  } catch (erro) {
    return null;
  }
};

/**
 * Linha da aba Sessoes → sessão (pura).
 * @param {LinhaTabela} linha
 * @returns {LinhaSessao}
 */
const sessaoDaLinha = (linha) => {
  const v = linha.valores;
  return {
    sessao: {
      hash: String(v[0]),
      empresa: String(v[1]),
      papel: String(v[2]),
      pessoa: String(v[3]),
      nome: '',
      criadaEm: instanteDaCelula(v[4]) ?? 0,
      expiraEm: instanteDaCelula(v[5]),
    },
    encerradaEm: instanteDaCelula(v[6]),
    linha,
  };
};

/**
 * Sessões ativas (não encerradas e no prazo) que atendem ao filtro (pura).
 * @param {LinhaSessao[]} linhas
 * @param {(sessao: Sessao) => boolean} filtro
 * @param {number} instante
 * @returns {LinhaSessao[]}
 */
const sessoesAtivas = (linhas, filtro, instante) => linhas
  .filter((l) => l.encerradaEm === null && sessaoNoPrazo(l.sessao, instante) && filtro(l.sessao));

/**
 * O acesso da configuração que corresponde à sessão de equipe (mesmo ID, papel e empresa, ativo).
 * @param {ConfigSistema} config
 * @param {Sessao} sessao
 * @returns {AcessoConfig|undefined}
 */
const acessoDaSessao = (config, sessao) => config.acessos.find((a) => a.id === sessao.pessoa
  && a.ativo && a.papel === sessao.papel && (a.papel === PAPEIS.RH ? a.empresa === sessao.empresa : sessao.empresa === ESCOPO_TODAS));

/* ───────────────────────── Planilha e cache ───────────────────────── */

/** Escopo "todas" (ESCOPO_TODAS), literal para não depender da ordem dos arquivos. */
const ESCOPO_SESSOES = Object.freeze({ empresa: '*' });

/**
 * Cria a sessão: linha na planilha (appendRow, sem lock) e cache. O token só existe na resposta.
 * @param {ConfigSistema} config
 * @param {{empresa: string, papel: string, pessoa: string, nome: string}} dados
 * @param {number} instante
 * @returns {{token: string, sessao: Sessao}}
 */
const criarSessao = (config, dados, instante) => {
  const token = tokenAleatorioHex();
  const sessao = {
    ...dados, hash: sha256Hex(token), criadaEm: instante, expiraEm: expiracaoDaSessao(dados.papel, instante), modo: modoDaConfig(config),
  };
  anexarLinhaAtomicaComEscopo(config, ABAS_ESTADO.SESSOES, { empresa: sessao.empresa }, [
    sessao.hash, sessao.empresa, sessao.papel, sessao.pessoa, new Date(instante), celulaData(sessao.expiraEm), '', '', '',
  ]);
  cacheGravarVarios({ [`${SESSAO.PREFIXO}${sessao.hash}`]: sessaoParaCache(sessao) }, SESSAO.TTL_S);
  return { token, sessao };
};

/**
 * Lê e confere a sessão de um token.
 * @param {ConfigSistema} config
 * @param {unknown} token
 * @param {number} instante
 * @returns {Sessao}
 * @throws {ErroApp} SESSAO_INVALIDA (formato, inexistente, encerrada ou vencida).
 */
const lerSessao = (config, token, instante) => {
  if (typeof token !== 'string' || !SESSAO.PADRAO_TOKEN.test(token)) {
    throw new ErroApp(CODIGOS_ERRO.SESSAO_INVALIDA, 'sem token de sessão');
  }
  const hash = sha256Hex(token);
  const chave = `${SESSAO.PREFIXO}${hash}`;
  const chaveEncerrada = `${SESSAO.PREFIXO_ENCERRADA}${hash}`;
  const lidos = cacheLerVarios([chave, chaveEncerrada]);
  if (lidos[chaveEncerrada] !== undefined) throw new ErroApp(CODIGOS_ERRO.SESSAO_INVALIDA, 'sessão encerrada');
  const modo = modoDaConfig(config);
  const doCache = lidos[chave] === undefined ? null : sessaoDoCache(lidos[chave], hash);
  let sessao = doCache !== null && doCache.modo === modo ? doCache : null;
  if (sessao === null) {
    const achada = buscarPorChaveComEscopo(config, ABAS_ESTADO.SESSOES, ESCOPO_SESSOES, hash);
    if (achada === null) throw new ErroApp(CODIGOS_ERRO.SESSAO_INVALIDA, 'sessão inexistente');
    const { sessao: daPlanilha, encerradaEm } = sessaoDaLinha(achada);
    if (encerradaEm !== null) {
      cacheGravarVarios({ [chaveEncerrada]: '1' }, SESSAO.TTL_ENCERRADA_S);
      throw new ErroApp(CODIGOS_ERRO.SESSAO_INVALIDA, 'sessão encerrada (planilha)');
    }
    sessao = { ...daPlanilha, modo };
    cacheGravarVarios({ [chave]: sessaoParaCache(sessao) }, SESSAO.TTL_S);
  }
  if (!sessaoNoPrazo(sessao, instante)) throw new ErroApp(CODIGOS_ERRO.SESSAO_INVALIDA, 'sessão vencida');
  return sessao;
};

/**
 * Guarda o nome resolvido de uma sessão lida da planilha (para não buscar de novo).
 * @param {Sessao} sessao
 * @returns {void}
 */
const lembrarNomeDaSessao = (sessao) => {
  cacheGravarVarios({ [`${SESSAO.PREFIXO}${sessao.hash}`]: sessaoParaCache(sessao) }, SESSAO.TTL_S);
};

/**
 * Grava o encerramento das linhas, põe `sessx` e tira `sess` do cache. Chamar dentro do lock.
 * @param {ConfigSistema} config
 * @param {LinhaSessao[]} alvos
 * @param {{por: string, motivo: string, instante: number}} registro
 * @returns {Sessao[]}
 */
const gravarEncerramento = (config, alvos, registro) => {
  if (alvos.length === 0) return [];
  regravarComEscopo(config, ABAS_ESTADO.SESSOES, ESCOPO_SESSOES, alvos.map((a) => {
    const valores = [...a.linha.valores];
    valores[6] = new Date(registro.instante);
    valores[7] = celulaSegura(registro.por);
    valores[8] = celulaSegura(registro.motivo);
    return { linha: a.linha.linha, valores };
  }));
  const hashes = alvos.map((a) => a.sessao.hash);
  cacheGravarVarios(hashes.reduce((acc, h) => ({ ...acc, [`${SESSAO.PREFIXO_ENCERRADA}${h}`]: '1' }), {}), SESSAO.TTL_ENCERRADA_S);
  cacheRemover(hashes.map((h) => `${SESSAO.PREFIXO}${h}`));
  return alvos.map((a) => a.sessao);
};

/**
 * Encerra as sessões escolhidas (lê a aba inteira), sob lock.
 * @param {ConfigSistema} config
 * @param {(sessao: Sessao) => boolean} filtro
 * @param {{por: string, motivo: string, instante: number}} registro
 * @returns {Sessao[]} As encerradas agora.
 */
const encerrarSessoes = (config, filtro, registro) => comLockDoScript('sessao.encerrar', () => {
  const linhas = lerComEscopo(config, ABAS_ESTADO.SESSOES, ESCOPO_SESSOES).map(sessaoDaLinha);
  return gravarEncerramento(config, sessoesAtivas(linhas, filtro, registro.instante), registro);
});

/**
 * Encerra a sessão de um token ("Sair"), achando a linha com `TextFinder`. Token inválido ou já
 * encerrado: nada a fazer.
 * @param {ConfigSistema} config
 * @param {string} token
 * @param {{por: string, motivo: string, instante: number}} registro
 * @returns {Sessao|null}
 */
const encerrarSessaoDoToken = (config, token, registro) => {
  if (!SESSAO.PADRAO_TOKEN.test(token)) return null;
  const hash = sha256Hex(token);
  return comLockDoScript('sessao.sair', () => {
    const achada = buscarPorChaveComEscopo(config, ABAS_ESTADO.SESSOES, ESCOPO_SESSOES, hash);
    if (achada === null) return null;
    const alvos = sessoesAtivas([sessaoDaLinha(achada)], () => true, registro.instante);
    return gravarEncerramento(config, alvos, registro)[0] || null;
  });
};

/**
 * Encerra as sessões de equipe que não batem mais com a aba Acessos (inativado, papel ou empresa
 * mudou, linha removida ou ignorada). Roda quando a configuração muda.
 * @param {ConfigSistema} config
 * @param {number} instante
 * @returns {number} Sessões encerradas.
 */
const revogarSessoesForaDaConfig = (config, instante) => encerrarSessoes(
  config,
  (s) => s.papel !== PAPEIS.COLABORADOR && acessoDaSessao(config, s) === undefined,
  { por: 'sistema', motivo: 'Acesso alterado na configuração', instante },
).length;

/**
 * Tira do cache todas as sessões (não as marcas de encerrada): a próxima chamada de cada uma relê a
 * linha da planilha. Usado por "Recarregar configuração", para valer na hora uma mudança feita à mão
 * na aba Sessoes (ex.: conferir o prazo sem esperar 48 h).
 * @param {ConfigSistema} config
 * @returns {number} Sessões tiradas do cache.
 */
const esquecerSessoesNoCache = (config) => {
  const chaves = lerComEscopo(config, ABAS_ESTADO.SESSOES, ESCOPO_SESSOES).map((l) => `${SESSAO.PREFIXO}${l.valores[0]}`);
  for (let i = 0; i < chaves.length; i += 500) cacheRemover(chaves.slice(i, i + 500));
  return chaves.length;
};

/* ───────────────────────── Ação do admin ───────────────────────── */

/**
 * `admin.encerrarSessoes` {empresa} ou {acesso}: encerra na hora as sessões de uma empresa inteira
 * (colaboradores e RH) ou de um acesso de equipe.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {{encerradas: number}}
 * @throws {ErroApp} REQUISICAO_INVALIDA ou NAO_ENCONTRADO.
 */
const acaoAdminEncerrarSessoes = (dados, contexto) => {
  const { sessao, config } = contexto;
  const empresa = typeof dados.empresa === 'string' ? dados.empresa : '';
  const acessoId = typeof dados.acesso === 'string' ? dados.acesso : '';
  if ((empresa === '') === (acessoId === '')) {
    throw new ErroApp(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'informe empresa ou acesso, um dos dois');
  }
  const acesso = acessoId === '' ? undefined : config.acessos.find((a) => a.id === acessoId);
  if ((empresa !== '' && !config.empresas[empresa]) || (acessoId !== '' && !acesso)) {
    throw new ErroApp(CODIGOS_ERRO.NAO_ENCONTRADO, 'empresa ou acesso inexistente ao encerrar sessões');
  }
  const filtro = acesso
    ? (s) => s.pessoa === acesso.id && s.papel === acesso.papel
    : (s) => s.empresa === empresa;
  const encerradas = encerrarSessoes(config, filtro, {
    por: sessao.nome, motivo: 'Encerrada pelo admin', instante: contexto.instante,
  });
  registrarEvento(config, {
    cid: contexto.cid,
    instante: contexto.instante,
    empresa: acesso ? acesso.empresa : empresa,
    papel: sessao.papel,
    quem: sessao.nome,
    cpfQuem: '',
    evento: 'Encerrar sessões',
    cpfColaborador: acesso ? acesso.cpf : '',
    resultado: `${encerradas.length} encerrada(s)`,
    detalhe: acesso ? `acesso ${acesso.id}` : `empresa ${empresa}`,
  });
  return { encerradas: encerradas.length };
};
