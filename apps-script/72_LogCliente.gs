/**
 * @file Ação `log.cliente`: falhas e tempos das etapas do navegador (prompt, seção 11).
 *
 * Ninguém vê o console do celular do colaborador, então o navegador manda ao servidor só campos
 * fixos e validados aqui: etapa, código, tempo, método, navegador e sistema, versão do frontend e
 * o ID de correlação. Nunca texto livre nem valor lido do atestado.
 *
 * Quem pode: sessão válida ou, sem sessão, um código de endereço válido de empresa ativa, da mesma
 * frente. Limite: 60 registros por código (ou sessão) a cada 10 minutos. Tudo vai para o log
 * técnico; as falhas vão também para a aba Falhas do ano. `cidOrigem` (Incremento 1) é o ID da ação
 * que falhou no navegador: com ele, a linha da aba Falhas tem o mesmo ID mostrado na tela.
 */

/**
 * @readonly
 */
const LOG_CLIENTE = Object.freeze({
  LIMITE: 60,
  JANELA_S: 600,
  PREFIXO_LIMITE: 'lim:lc:',
  FRENTES: Object.freeze(['colaborador', 'rh', 'saude', 'admin', 'inicio', 'teste']),
  TIPOS: Object.freeze(['falha', 'tempo']),
  METODOS: Object.freeze(['', 'texto', 'ocr', 'misto']),
  CAMPOS: Object.freeze([
    'frente', 'codigoEndereco', 'tipo', 'etapa', 'codigo', 'ms', 'metodo', 'navegador', 'sistema', 'versaoFrontend',
    'cidOrigem',
  ]),
  PADRAO_ETAPA: /^[a-z][a-z0-9_.-]{1,40}$/,
  PADRAO_CODIGO: /^[A-Z][A-Z0-9_]{1,40}$/,
  PADRAO_AMBIENTE: /^[A-Za-z0-9 ._()/-]{0,60}$/,
  PADRAO_VERSAO: /^\d{1,3}\.\d{1,3}\.\d{1,3}$/,
  MS_MAX: 600000,
});

/**
 * @typedef {Object} RegistroCliente
 * @property {string} frente
 * @property {string} codigoEndereco  '' quando há sessão.
 * @property {'falha'|'tempo'} tipo
 * @property {string} etapa
 * @property {string} codigo          Obrigatório em falha.
 * @property {number} ms
 * @property {string} metodo
 * @property {string} navegador
 * @property {string} sistema
 * @property {string} versaoFrontend
 * @property {string} cidOrigem       ID da ação que falhou ('' se não houver).
 */

/**
 * Valida o corpo do `log.cliente`: só campos fixos, nos formatos esperados (pura).
 * @param {Record<string, unknown>} dados
 * @returns {RegistroCliente}
 * @throws {ErroApp} REQUISICAO_INVALIDA.
 */
const validarLogCliente = (dados) => {
  const L = LOG_CLIENTE;
  const invalido = (motivo) => new ErroApp(CODIGOS_ERRO.REQUISICAO_INVALIDA, `log.cliente: ${motivo}`);
  const extra = Object.keys(dados).find((campo) => !L.CAMPOS.includes(campo));
  if (extra) throw invalido(`campo não aceito (${extra})`);
  const texto = (campo) => (typeof dados[campo] === 'string' ? dados[campo] : '');
  const registro = {
    frente: texto('frente'),
    codigoEndereco: normalizarCodigoEndereco(texto('codigoEndereco')),
    tipo: texto('tipo'),
    etapa: texto('etapa'),
    codigo: texto('codigo'),
    ms: dados.ms,
    metodo: texto('metodo'),
    navegador: texto('navegador'),
    sistema: texto('sistema'),
    versaoFrontend: texto('versaoFrontend'),
    cidOrigem: texto('cidOrigem'),
  };
  if (!L.FRENTES.includes(registro.frente)) throw invalido('frente');
  if (!L.TIPOS.includes(registro.tipo)) throw invalido('tipo');
  if (!L.PADRAO_ETAPA.test(registro.etapa)) throw invalido('etapa');
  if (registro.tipo === 'falha' ? !L.PADRAO_CODIGO.test(registro.codigo)
    : (registro.codigo !== '' && !L.PADRAO_CODIGO.test(registro.codigo))) throw invalido('codigo');
  if (!Number.isInteger(registro.ms) || registro.ms < 0 || registro.ms > L.MS_MAX) throw invalido('ms');
  if (!L.METODOS.includes(registro.metodo)) throw invalido('metodo');
  if (!L.PADRAO_AMBIENTE.test(registro.navegador) || !L.PADRAO_AMBIENTE.test(registro.sistema)) throw invalido('ambiente');
  if (!L.PADRAO_VERSAO.test(registro.versaoFrontend)) throw invalido('versaoFrontend');
  if (registro.codigoEndereco !== '' && !PADROES_CONFIG.CODIGO_ENDERECO.test(registro.codigoEndereco)) {
    throw invalido('codigoEndereco');
  }
  if (registro.cidOrigem !== '' && !PADROES_REQUISICAO.CID.test(registro.cidOrigem)) throw invalido('cidOrigem');
  return /** @type {RegistroCliente} */ (registro);
};

/**
 * @typedef {Object} OrigemCliente
 * @property {string} empresa       ID da empresa do endereço (ou da sessão).
 * @property {string} chaveLimite   Chave do contador, sem dado pessoal.
 */

/**
 * Quem está registrando? Com sessão válida, ela; sem sessão, exige código de endereço válido da
 * mesma frente (pura).
 * @param {ConfigSistema} config
 * @param {RegistroCliente} registro
 * @param {Sessao|null} [sessao]
 * @returns {OrigemCliente}
 * @throws {ErroApp} NAO_AUTORIZADO.
 */
const autorizarLogCliente = (config, registro, sessao = null) => {
  if (sessao !== null) {
    return {
      empresa: sessao.empresa === ESCOPO_TODAS ? '' : sessao.empresa,
      chaveLimite: `${LOG_CLIENTE.PREFIXO_LIMITE}s${sessao.hash.slice(0, 24)}`,
    };
  }
  const endereco = registro.codigoEndereco === '' ? undefined : config.enderecos[registro.codigoEndereco];
  if (!endereco || endereco.frente !== registro.frente) {
    throw new ErroApp(CODIGOS_ERRO.NAO_AUTORIZADO, 'log.cliente sem sessão nem código de endereço válido');
  }
  return {
    empresa: endereco.empresa,
    chaveLimite: `${LOG_CLIENTE.PREFIXO_LIMITE}${sha256Hex(registro.codigoEndereco).slice(0, 24)}`,
  };
};

/**
 * Ação `log.cliente`.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAcao} contexto
 * @returns {{registrado: true}}
 * @throws {ErroApp} REQUISICAO_INVALIDA, NAO_AUTORIZADO, LIMITE_REGISTROS ou CONFIG_INVALIDA.
 */
const acaoLogCliente = (dados, contexto) => {
  const registro = validarLogCliente(dados);
  const config = obterConfig();
  let sessao = null;
  if (SESSAO.PADRAO_TOKEN.test(contexto.token)) {
    try {
      sessao = conferirSessao(config, REQUISITOS.QUALQUER, contexto.token, contexto.endereco, contexto.instante);
    } catch (erro) {
      if (!(erro instanceof ErroApp) || erro.codigo !== CODIGOS_ERRO.SESSAO_INVALIDA) throw erro;
    }
  }
  const origem = autorizarLogCliente(config, registro, sessao);
  if (!consumirLimite(origem.chaveLimite, LOG_CLIENTE.LIMITE, LOG_CLIENTE.JANELA_S)) {
    throw new ErroApp(CODIGOS_ERRO.LIMITE_REGISTROS, 'limite do log.cliente');
  }
  const cid = registro.cidOrigem || contexto.cid;
  const campos = {
    cid,
    cidEnvio: contexto.cid,
    empresa: origem.empresa,
    frente: registro.frente,
    tipo: registro.tipo,
    codigo: registro.codigo,
    ms: registro.ms,
    metodo: registro.metodo,
    navegador: registro.navegador,
    sistema: registro.sistema,
    versaoFrontend: registro.versaoFrontend,
  };
  logTecnico(registro.tipo === 'falha' ? 'warn' : 'info', 'navegador', registro.etapa, campos);
  if (registro.tipo === 'falha') {
    registrarFalha(config, {
      cid,
      instante: contexto.instante,
      origem: 'navegador',
      etapa: `${registro.frente}/${registro.etapa}`,
      codigo: registro.codigo,
      mensagem: `${registro.navegador} · ${registro.sistema} · frontend ${registro.versaoFrontend}`,
      tentativas: 1,
    });
  }
  return { registrado: true };
};
