/**
 * @file Bloqueio de login por CPF e escopo (prompt, seção 4; D12).
 *
 * Origem: nf-mediquo/apps-script/12_Bloqueio.gs. Mudou: chave CPF + escopo (`COLAB` para o endereço
 * do colaborador, `EQUIPE` para RH, médica e admin), aba Bloqueios da planilha de Estado pela camada
 * de escopo (aba global: só escopo "todas"), ID opaco para o desbloqueio pela API (D22: o CPF só
 * trafega no login) e desbloqueio dos dois escopos pelo menu.
 *
 * 3 falhas seguidas de um CPF existente no escopo da tela bloqueiam até um admin desbloquear;
 * sucesso zera o contador. O bloqueio impede login novo, mas não derruba sessão aberta.
 * Sem cache: lida e gravada na hora, sempre dentro do lock de script.
 */

/** Falhas consecutivas que bloqueiam (fixo, decisão tomada). */
const MAX_TENTATIVAS_LOGIN = 3;

/**
 * Escopos do bloqueio (D12).
 * @readonly
 * @enum {string}
 */
const ESCOPOS_BLOQUEIO = Object.freeze({ COLAB: 'COLAB', EQUIPE: 'EQUIPE' });

/**
 * @readonly
 * @enum {string}
 */
const RESULTADOS_TENTATIVA = Object.freeze({
  SUCESSO: 'SUCESSO',
  FALHA: 'FALHA',
  BLOQUEOU: 'BLOQUEOU',
  BLOQUEADO: 'BLOQUEADO',
});

/**
 * @typedef {Object} RegistroBloqueio
 * @property {string} chave              `{cpf}|{escopo}`.
 * @property {number} tentativas         Falhas consecutivas.
 * @property {number|null} bloqueadoEm   ms.
 * @property {number|null} desbloqueadoEm
 * @property {string} desbloqueadoPor
 * @property {number} linha              Linha na planilha (1-based); 0 = ainda não gravado.
 */

/**
 * @typedef {Object} DecisaoTentativa
 * @property {string} resultado          Um de RESULTADOS_TENTATIVA.
 * @property {RegistroBloqueio} registro Estado depois da tentativa.
 * @property {boolean} gravar            Se o registro mudou.
 */

/* ───────────────────────── Regras (puras) ───────────────────────── */

/**
 * @param {string} cpf
 * @param {string} escopo
 * @returns {string}
 */
const chaveBloqueio = (cpf, escopo) => `${cpf}|${escopo}`;

/**
 * @param {string} chave
 * @returns {RegistroBloqueio}
 */
const registroBloqueioVazio = (chave) => ({
  chave, tentativas: 0, bloqueadoEm: null, desbloqueadoEm: null, desbloqueadoPor: '', linha: 0,
});

/**
 * Bloqueado = há bloqueio posterior ao último desbloqueio.
 * @param {RegistroBloqueio} registro
 * @returns {boolean}
 */
const estaBloqueado = (registro) => registro.bloqueadoEm !== null
  && (registro.desbloqueadoEm === null || registro.bloqueadoEm > registro.desbloqueadoEm);

/**
 * Aplica uma tentativa ao registro (pura).
 * @param {RegistroBloqueio} registro
 * @param {boolean} confere
 * @param {number} instante
 * @returns {DecisaoTentativa}
 */
const decidirTentativa = (registro, confere, instante) => {
  if (estaBloqueado(registro)) return { resultado: RESULTADOS_TENTATIVA.BLOQUEADO, registro, gravar: false };
  if (confere) {
    return {
      resultado: RESULTADOS_TENTATIVA.SUCESSO, registro: { ...registro, tentativas: 0 }, gravar: registro.tentativas > 0,
    };
  }
  const tentativas = registro.tentativas + 1;
  // Bloqueio sempre depois do último desbloqueio, mesmo no mesmo milissegundo.
  const bloqueadoEm = Math.max(instante, (registro.desbloqueadoEm ?? 0) + 1);
  const novo = { ...registro, tentativas, bloqueadoEm: tentativas >= MAX_TENTATIVAS_LOGIN ? bloqueadoEm : registro.bloqueadoEm };
  return {
    resultado: estaBloqueado(novo) ? RESULTADOS_TENTATIVA.BLOQUEOU : RESULTADOS_TENTATIVA.FALHA,
    registro: novo,
    gravar: true,
  };
};

/**
 * @param {RegistroBloqueio} registro
 * @param {number} instante
 * @param {string} por Quem desbloqueou (nome ou e-mail).
 * @returns {RegistroBloqueio}
 */
const aplicarDesbloqueio = (registro, instante, por) => ({
  ...registro, tentativas: 0, desbloqueadoEm: instante, desbloqueadoPor: por,
});

/**
 * ID opaco de um bloqueio para a API (D22): HMAC da chave com o segredo do sistema.
 * @param {string} chave
 * @param {string} pepper
 * @returns {string} 24 caracteres hexadecimais.
 */
const idDoBloqueio = (chave, pepper) => hmacSha256Hex(`bloqueio|${chave}`, pepper).slice(0, 24);

/**
 * Linha da aba → registro (pura).
 * @param {LinhaTabela} linha
 * @returns {RegistroBloqueio|null}
 */
const registroDaLinha = (linha) => {
  const [cpf, escopo] = String(linha.valores[0] ?? '').replace(/^'/, '').split('|');
  const cpfNormal = normalizarCpf(cpf);
  if (cpfNormal === '' || !Object.values(ESCOPOS_BLOQUEIO).includes(escopo)) return null;
  const tentativas = Number(linha.valores[1]);
  return {
    chave: chaveBloqueio(cpfNormal, escopo),
    tentativas: Number.isInteger(tentativas) && tentativas > 0 ? tentativas : 0,
    bloqueadoEm: instanteDaCelula(linha.valores[2]),
    desbloqueadoEm: instanteDaCelula(linha.valores[3]),
    desbloqueadoPor: String(linha.valores[4] ?? ''),
    linha: linha.linha,
  };
};

/**
 * Registro → valores da linha (pura).
 * @param {RegistroBloqueio} registro
 * @returns {unknown[]}
 */
const valoresDoRegistro = (registro) => [
  registro.chave,
  registro.tentativas,
  celulaData(registro.bloqueadoEm),
  celulaData(registro.desbloqueadoEm),
  celulaSegura(registro.desbloqueadoPor),
];

/* ───────────────────────── Planilha ───────────────────────── */

/** Escopo "todas" (ESCOPO_TODAS): a aba Bloqueios é global. Literal para não depender da ordem dos arquivos. */
const ESCOPO_BLOQUEIOS = Object.freeze({ empresa: '*' });

/**
 * Todos os registros num único `getValues()`.
 * @param {ConfigSistema} config
 * @returns {Map<string, RegistroBloqueio>}
 */
const lerRegistrosBloqueio = (config) => lerComEscopo(config, ABAS_ESTADO.BLOQUEIOS, ESCOPO_BLOQUEIOS)
  .map(registroDaLinha)
  .filter((r) => r !== null)
  .reduce((mapa, r) => mapa.set(r.chave, r), new Map());

/**
 * Grava registros (atualiza linhas existentes e inclui os novos). Chamar dentro do lock.
 * @param {ConfigSistema} config
 * @param {RegistroBloqueio[]} registros
 * @returns {void}
 */
const gravarRegistrosBloqueio = (config, registros) => {
  const existentes = registros.filter((r) => r.linha > 0).map((r) => ({ linha: r.linha, valores: valoresDoRegistro(r) }));
  const novos = registros.filter((r) => r.linha === 0).map(valoresDoRegistro);
  if (existentes.length > 0) regravarComEscopo(config, ABAS_ESTADO.BLOQUEIOS, ESCOPO_BLOQUEIOS, existentes);
  if (novos.length > 0) anexarComEscopo(config, ABAS_ESTADO.BLOQUEIOS, ESCOPO_BLOQUEIOS, novos);
};

/**
 * Conta uma tentativa de login, sob lock.
 * @param {ConfigSistema} config
 * @param {string} cpf
 * @param {string} escopo Um de ESCOPOS_BLOQUEIO.
 * @param {boolean} confere
 * @param {number} instante
 * @returns {DecisaoTentativa}
 */
const contarTentativa = (config, cpf, escopo, confere, instante) => comLockDoScript('bloqueio.tentativa', () => {
  const chave = chaveBloqueio(cpf, escopo);
  const decisao = decidirTentativa(lerRegistrosBloqueio(config).get(chave) || registroBloqueioVazio(chave), confere, instante);
  if (decisao.gravar) gravarRegistrosBloqueio(config, [decisao.registro]);
  return decisao;
});

/**
 * Desbloqueia as chaves bloqueadas da lista, sob lock.
 * @param {ConfigSistema} config
 * @param {(registro: RegistroBloqueio) => boolean} escolher
 * @param {string} por
 * @param {number} instante
 * @returns {RegistroBloqueio[]} Os desbloqueados agora.
 */
const desbloquear = (config, escolher, por, instante) => comLockDoScript('bloqueio.desbloquear', () => {
  const alvos = [...lerRegistrosBloqueio(config).values()].filter((r) => estaBloqueado(r) && escolher(r));
  gravarRegistrosBloqueio(config, alvos.map((r) => aplicarDesbloqueio(r, instante, por)));
  return alvos;
});

/* ───────────────────────── Ações do admin ───────────────────────── */

/**
 * Nome, papel e empresa de cada CPF bloqueado (equipe: da configuração; colaborador: do Estado).
 * @param {ConfigSistema} config
 * @param {RegistroBloqueio[]} registros
 * @returns {Map<string, {nome: string, papel: string, empresa: string}>} Por chave.
 */
const descreverBloqueados = (config, registros) => {
  const cpfsColab = new Set(registros.filter((r) => r.chave.endsWith(`|${ESCOPOS_BLOQUEIO.COLAB}`)).map((r) => r.chave.split('|')[0]));
  const colaboradores = cpfsColab.size === 0 ? [] : lerComEscopo(config, ABAS_ESTADO.COLABORADORES, { empresa: ESCOPO_TODAS })
    .filter((l) => cpfsColab.has(normalizarCpf(l.valores[2])));
  const nomeEmpresa = (id) => (config.empresas[id] ? config.empresas[id].nome : '');
  return registros.reduce((mapa, r) => {
    const [cpf, escopo] = r.chave.split('|');
    if (escopo === ESCOPOS_BLOQUEIO.EQUIPE) {
      const acessos = config.acessos.filter((a) => a.cpf === cpf);
      return mapa.set(r.chave, {
        nome: acessos.length > 0 ? acessos[0].nome : '',
        papel: acessos.map((a) => a.papel).join(', ') || 'Equipe',
        empresa: acessos.map((a) => nomeEmpresa(a.empresa)).filter(Boolean).join(', '),
      });
    }
    const colaborador = colaboradores.find((l) => normalizarCpf(l.valores[2]) === cpf);
    return mapa.set(r.chave, {
      nome: colaborador ? normalizarEspacos(colaborador.valores[3]) : '',
      papel: 'Colaborador',
      empresa: colaborador ? nomeEmpresa(String(colaborador.valores[1])) : '',
    });
  }, new Map());
};

/**
 * `admin.bloqueados`: quem está bloqueado agora, com ID opaco e CPF mascarado.
 * @param {Record<string, unknown>} _dados
 * @param {ContextoAutenticado} contexto
 * @returns {{bloqueados: Array<{id: string, nome: string, papel: string, empresa: string, cpf: string, bloqueadoEm: string}>}}
 */
const acaoAdminBloqueados = (_dados, contexto) => {
  const { config } = contexto;
  const registros = [...lerRegistrosBloqueio(config).values()].filter(estaBloqueado);
  if (registros.length === 0) return { bloqueados: [] };
  const pepper = lerPepper();
  const descricoes = descreverBloqueados(config, registros);
  return {
    bloqueados: registros.map((r) => ({
      id: idDoBloqueio(r.chave, pepper),
      ...descricoes.get(r.chave),
      cpf: mascararCpf(r.chave.split('|')[0]),
      bloqueadoEm: formatarInstante(r.bloqueadoEm),
    })),
  };
};

/**
 * `admin.desbloquear` {id}: desbloqueia pelo ID opaco da lista.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {{desbloqueado: boolean}} `false` se já não estava bloqueado.
 * @throws {ErroApp} REQUISICAO_INVALIDA.
 */
const acaoAdminDesbloquear = (dados, contexto) => {
  const id = typeof dados.id === 'string' && /^[0-9a-f]{24}$/.test(dados.id) ? dados.id : '';
  if (id === '') throw new ErroApp(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'ID de bloqueio fora do formato');
  const { sessao, config } = contexto;
  const pepper = lerPepper();
  const feitos = desbloquear(config, (r) => idDoBloqueio(r.chave, pepper) === id, sessao.nome, contexto.instante);
  feitos.forEach((r) => registrarEvento(config, {
    cid: contexto.cid,
    instante: contexto.instante,
    empresa: '',
    papel: sessao.papel,
    quem: sessao.nome,
    cpfQuem: '',
    evento: 'Desbloqueio',
    cpfColaborador: r.chave.split('|')[0],
    resultado: 'Desbloqueado',
    detalhe: `escopo ${r.chave.split('|')[1]}`,
  }));
  return { desbloqueado: feitos.length > 0 };
};
