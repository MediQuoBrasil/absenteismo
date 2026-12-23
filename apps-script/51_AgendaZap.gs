/**
 * @file Cliente do AgendaZap (api-agendazap-v3.md). Só o sentido nosso → AgendaZap.
 *
 * Origem: nf-mediquo/apps-script/51_AgendaZap.gs. Mudou: PATCH (`/editar_agendamento`), novas
 * tentativas com espera para falhas transitórias, formulário em cache por serviço
 * (`az:form:{serviço}`), serviço e atendente sempre informados por quem chama (vêm da configuração
 * da empresa da sessão) e sem `cpfFicticio`: neste produto todo agendamento usa o CPF do próprio
 * colaborador (prompt 7.3).
 *
 * Token: Script Properties `AGENDAZAP_TOKEN` (nunca na planilha, no código ou em log).
 * Erros: rede, timeout, 5xx e 429 → transitório (até 3 tentativas, com espera de 0,5 s e 1 s);
 * horário recusado → HORARIO; CPF já cadastrado → CPF_REPETIDO; outros 4xx → permanente.
 * O corpo da resposta de erro vai só para o log técnico (até 300 caracteres).
 * Incremento 3: criar e cancelar devolvem também tempo e tentativas (para a aba Integracoes), e o
 * formato de data dos filtros da lista (`dd/mm/aaaa hh:mm`).
 */

/**
 * @readonly
 */
const AGENDAZAP = Object.freeze({
  BASE: 'https://agendazap.top/index.php/api',
  PROP_TOKEN: 'AGENDAZAP_TOKEN',
  PREFIXO_FORM: 'az:form:',
  TTL_FORM_S: 21600,
  TENTATIVAS: 3,
  ESPERA_BASE_MS: 500,
});

/**
 * @readonly
 * @enum {string}
 */
const RESULTADOS_AZ = Object.freeze({
  SUCESSO: 'SUCESSO',
  TRANSITORIO: 'TRANSITORIO',
  PERMANENTE: 'PERMANENTE',
  HORARIO: 'HORARIO',
  CPF_REPETIDO: 'CPF_REPETIDO',
});

/**
 * Status do PATCH que cancelam (prompt 7.2): A pelo colaborador, R remarcação, N pelo sistema.
 * @type {ReadonlyArray<string>}
 */
const STATUS_CANCELAMENTO_AZ = Object.freeze(['A', 'R', 'N']);

/**
 * @typedef {Object} RespostaAz
 * @property {number} status       0 = sem resposta (rede).
 * @property {Record<string, unknown>|null} json
 * @property {number} ms
 * @property {number} tentativas
 * @property {string} trechoErro   Até 300 caracteres do corpo, só em erro.
 */

/**
 * @returns {string}
 * @throws {ConfigError} Token ausente.
 */
const tokenAgendaZap = () => {
  const token = PropertiesService.getScriptProperties().getProperty(AGENDAZAP.PROP_TOKEN);
  if (!token) throw new ConfigError(`Script Properties sem ${AGENDAZAP.PROP_TOKEN}`);
  return token;
};

/**
 * @param {Record<string, string|number>} query
 * @returns {string}
 */
const montarQuery = (query) => Object.keys(query)
  .map((k) => `${encodeURIComponent(k)}=${encodeURIComponent(String(query[k]))}`)
  .join('&');

/**
 * Falha transitória (vale tentar de novo)?
 * @param {number} status
 * @returns {boolean}
 */
const statusTransitorio = (status) => status === 0 || status === 429 || status >= 500;

/**
 * Uma tentativa HTTP. Nunca lança: devolve status 0 em falha de rede.
 * @param {string} url
 * @param {GoogleAppsScript.URL_Fetch.URLFetchRequestOptions} params
 * @returns {{status: number, texto: string}}
 */
const tentarAgendaZap = (url, params) => {
  try {
    const resposta = UrlFetchApp.fetch(url, params);
    return { status: resposta.getResponseCode(), texto: resposta.getContentText() };
  } catch (erro) {
    logTecnico('warn', 'agendazap', 'sem resposta', { motivo: erro && erro.message });
    return { status: 0, texto: '' };
  }
};

/**
 * Chamada ao AgendaZap com novas tentativas para falhas transitórias. GET e PATCH (idempotentes)
 * repetem sempre; POST só com `Idempotency-Key`.
 * @param {'get'|'post'|'patch'} metodo
 * @param {string} rota  Ex.: '/horarios'.
 * @param {{query?: Record<string, string|number>, corpo?: unknown, idempotencia?: string}} [opcoes]
 * @returns {RespostaAz}
 */
const chamarAgendaZap = (metodo, rota, opcoes = {}) => {
  const inicio = Date.now();
  const url = `${AGENDAZAP.BASE}${rota}${opcoes.query ? `?${montarQuery(opcoes.query)}` : ''}`;
  const headers = { Authorization: `Bearer ${tokenAgendaZap()}` };
  if (opcoes.idempotencia) headers['Idempotency-Key'] = opcoes.idempotencia;
  const params = { method: metodo, headers, muteHttpExceptions: true };
  if (opcoes.corpo !== undefined) {
    params.contentType = 'application/json';
    params.payload = JSON.stringify(opcoes.corpo);
  }
  const podeRepetir = metodo !== 'post' || Boolean(opcoes.idempotencia);
  const maximo = podeRepetir ? AGENDAZAP.TENTATIVAS : 1;
  let tentativa = 0;
  let bruto = { status: 0, texto: '' };
  while (tentativa < maximo) {
    tentativa += 1;
    bruto = tentarAgendaZap(url, params);
    if (!statusTransitorio(bruto.status) || tentativa === maximo) break;
    Utilities.sleep(AGENDAZAP.ESPERA_BASE_MS * (2 ** (tentativa - 1)));
  }
  let json = null;
  try {
    json = JSON.parse(bruto.texto);
  } catch (erro) {
    json = null;
  }
  const ok = bruto.status >= 200 && bruto.status < 300;
  const resultado = {
    status: bruto.status, json, ms: Date.now() - inicio, tentativas: tentativa, trechoErro: ok ? '' : bruto.texto.slice(0, 300),
  };
  logTecnico(ok ? 'info' : 'warn', 'agendazap', `${metodo.toUpperCase()} ${rota}`, {
    status: resultado.status, ms: resultado.ms, tentativas: tentativa, corpo: ok ? undefined : resultado.trechoErro,
  });
  return resultado;
};

/**
 * Mensagem de erro do AgendaZap, se houver.
 * @param {Record<string, unknown>|null} json
 * @returns {string}
 */
const mensagemAz = (json) => {
  if (!json) return '';
  if (typeof json.message === 'string') return json.message;
  if (typeof json.mensagem === 'string') return json.mensagem;
  if (typeof json.error === 'string') return json.error;
  return JSON.stringify(json).slice(0, 200);
};

/**
 * Classifica a resposta de criação ou edição (pura).
 * @param {number} status
 * @param {Record<string, unknown>|null} json
 * @returns {{resultado: string, motivo: string}}
 */
const classificarRespostaAz = (status, json) => {
  if (status >= 200 && status < 300 && json && json.status === 'success') {
    return { resultado: RESULTADOS_AZ.SUCESSO, motivo: '' };
  }
  if (statusTransitorio(status)) return { resultado: RESULTADOS_AZ.TRANSITORIO, motivo: `HTTP ${status}` };
  // Incremento 8: token recusado é problema do sistema, nunca do cadastro da pessoa: a agenda fica
  // "indisponível" (caso preservado, falha no log), e não "conflito de cadastro".
  if (status === 401 || status === 403) return { resultado: RESULTADOS_AZ.TRANSITORIO, motivo: `HTTP ${status}: acesso ao AgendaZap recusado (confira o token)` };
  const mensagem = mensagemAz(json);
  if (/cpf\s+j[aá]\s+(est[aá]\s+)?cadastrad/i.test(mensagem)) {
    return { resultado: RESULTADOS_AZ.CPF_REPETIDO, motivo: `HTTP ${status}: ${mensagem}` };
  }
  if (status === 409 || /hor[aá]rio|indispon|ocupad|conflit|lotad/i.test(mensagem)) {
    return { resultado: RESULTADOS_AZ.HORARIO, motivo: `HTTP ${status}: ${mensagem}` };
  }
  return { resultado: RESULTADOS_AZ.PERMANENTE, motivo: `HTTP ${status}: ${mensagem}` };
};

/**
 * Aplica a máscara do AgendaZap (`0`/`9` dígito, `S` letra, `A` letra ou dígito; resto literal).
 * @param {string} valor  Só os caracteres significativos (ex.: dígitos do CPF).
 * @param {string} mascara
 * @returns {string}
 */
const aplicarMascara = (valor, mascara) => {
  if (!mascara) return valor;
  let i = 0;
  let saida = '';
  for (let p = 0; p < mascara.length && i < valor.length; p += 1) {
    if ('09SA'.includes(mascara[p])) {
      saida += valor[i];
      i += 1;
    } else {
      saida += mascara[p];
    }
  }
  return saida;
};

/**
 * @typedef {Object} CampoCpfAz
 * @property {number} id
 * @property {string} mascara
 */

/**
 * Campo CPF do formulário de um serviço. Cache `az:form:{serviço}` (Script, 6 h); `null` no get →
 * pergunta ao AgendaZap. Invalidação: instalar e "Recarregar configuração".
 * @param {number} idServico
 * @returns {CampoCpfAz}
 * @throws {ConfigError} Formulário indisponível, endereço obrigatório ou sem campo CPF.
 */
const campoCpfDoServico = (idServico) => {
  const chave = `${AGENDAZAP.PREFIXO_FORM}${idServico}`;
  const emCache = cacheLerJson(chave);
  if (emCache !== null) return emCache;
  const { status, json } = chamarAgendaZap('get', '/formulario', { query: { id_servico: idServico } });
  if (status !== 200 || !json || json.status !== 'success') {
    throw new ConfigError(`AgendaZap /formulario do serviço ${idServico} indisponível (${status})`);
  }
  if (json.campos_endereco_obrigatorios === true) throw new ConfigError(`AgendaZap: serviço ${idServico} exige endereço`);
  const campo = (Array.isArray(json.campos) ? json.campos : [])
    .find((c) => c && normalizarNomeComparacao(c.nome) === 'CPF');
  if (!campo || !Number.isInteger(campo.id)) throw new ConfigError(`AgendaZap: serviço ${idServico} sem campo CPF`);
  const resultado = { id: campo.id, mascara: typeof campo.mascara === 'string' ? campo.mascara : '' };
  cacheGravarJson(chave, resultado, AGENDAZAP.TTL_FORM_S);
  return resultado;
};

/**
 * Horários livres de um dia.
 * @param {number} servico
 * @param {number} atendente
 * @param {string} data `aaaa-mm-dd`.
 * @returns {string[]|null} `null` se o AgendaZap não respondeu com sucesso.
 */
const horariosAz = (servico, atendente, data) => {
  const { status, json } = chamarAgendaZap('get', '/horarios', {
    query: { id_servico: servico, id_atendente: atendente, data },
  });
  if (status !== 200 || !json || !Array.isArray(json.horarios)) return null;
  return json.horarios.filter((h) => typeof h === 'string' && /^\d{2}:\d{2}$/.test(h)).sort();
};

/**
 * Datas disponíveis de um mês.
 * @param {number} servico
 * @param {number} atendente
 * @param {string} mes `aaaa-mm`.
 * @returns {string[]|null}
 */
const datasDisponiveisAz = (servico, atendente, mes) => {
  const { status, json } = chamarAgendaZap('get', '/datas-disponiveis', {
    query: { id_servico: servico, id_atendente: atendente, mes },
  });
  if (status !== 200 || !json || !Array.isArray(json.disponiveis)) return null;
  return json.disponiveis.filter((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
};

/**
 * @typedef {Object} PedidoAgendamento
 * @property {number} servico
 * @property {number} atendente
 * @property {string} dataHora     `aaaa-mm-dd hh:mm`.
 * @property {string} nome
 * @property {string} telefone     11 dígitos (sem o 55).
 * @property {string} cpf          11 dígitos, sempre o do próprio colaborador.
 * @property {string} chave        Idempotency-Key estável por tentativa lógica.
 */

/**
 * @typedef {Object} ResultadoAgendamento
 * @property {string} resultado  Um de RESULTADOS_AZ.
 * @property {string} motivo
 * @property {number} status
 * @property {number} ms
 * @property {number} tentativas
 * @property {string} [id]
 * @property {string} [hash]
 */

/**
 * Cria um agendamento (o AgendaZap revalida o horário na criação).
 * @param {PedidoAgendamento} pedido
 * @returns {ResultadoAgendamento}
 */
const criarAgendamentoAz = (pedido) => {
  const campo = campoCpfDoServico(pedido.servico);
  const {
    status, json, ms, tentativas,
  } = chamarAgendaZap('post', '/agendamentos', {
    idempotencia: pedido.chave,
    corpo: {
      id_servico: pedido.servico,
      id_atendente: String(pedido.atendente),
      data_hora: pedido.dataHora,
      cliente: {
        nome: pedido.nome,
        telefone: telefoneE164(pedido.telefone),
        extras: [{ id: campo.id, valor: aplicarMascara(pedido.cpf, campo.mascara) }],
      },
    },
  });
  const { resultado, motivo } = classificarRespostaAz(status, json);
  if (resultado !== RESULTADOS_AZ.SUCESSO) {
    return {
      resultado, motivo, status, ms, tentativas,
    };
  }
  const agendamento = json.agendamento || {};
  return {
    resultado, motivo, status, ms, tentativas, id: String(agendamento.id ?? ''), hash: String(agendamento.hash ?? ''),
  };
};

/**
 * Cancela um agendamento pelo `hash` (`PATCH /editar_agendamento`).
 * @param {string} hash
 * @param {string} statusCancelamento 'A' (colaborador), 'R' (remarcação) ou 'N' (sistema).
 * @param {string} notas Motivo, sem dado de saúde.
 * @returns {ResultadoAgendamento}
 * @throws {Error} Status fora de A, R, N (erro de programação).
 */
const cancelarAgendamentoAz = (hash, statusCancelamento, notas) => {
  if (!STATUS_CANCELAMENTO_AZ.includes(statusCancelamento)) throw new Error(`status de cancelamento inválido: ${statusCancelamento}`);
  const {
    status, json, ms, tentativas,
  } = chamarAgendaZap('patch', '/editar_agendamento', {
    corpo: { hash, status_agendamento: statusCancelamento, notes: notas },
  });
  const { resultado, motivo } = classificarRespostaAz(status, json);
  return {
    resultado, motivo, status, ms, tentativas,
  };
};

/**
 * Lista agendamentos (reconciliação e conferência).
 * @param {Record<string, string|number>} query Filtros da API (período em `dd/mm/aaaa hh:mm`).
 * @returns {Array<Record<string, unknown>>|null}
 */
const listarAgendamentosAz = (query) => {
  const { status, json } = chamarAgendaZap('get', '/lista_agendamentos', { query });
  if (status !== 200 || !json || !Array.isArray(json.agendamentos)) return null;
  return json.agendamentos;
};

/**
 * `dd/mm/aaaa hh:mm` local, formato dos filtros de período do `/lista_agendamentos`.
 * @param {number} instante
 * @returns {string}
 */
const dataHoraFiltroAz = (instante) => {
  const p = partesLocais(instante);
  return `${doisDigitos(p.dia)}/${doisDigitos(p.mes)}/${p.ano} ${doisDigitos(p.hora)}:${doisDigitos(p.minuto)}`;
};
