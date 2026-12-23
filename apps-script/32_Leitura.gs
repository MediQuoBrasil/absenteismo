/**
 * @file Leitura do atestado no servidor (prompt 8.0 a 8.2; especificação 3.3, 5; D1, D2, D22, D23).
 *
 * Duas origens, um formato gravado na coluna "Leitura (JSON)":
 *   - **Navegador** (`colab.registrarLeitura`): o PDF enviado pelo colaborador é lido no navegador
 *     dele (pdf.js e OCR) e os campos chegam aqui como "informados pelo navegador". O servidor valida
 *     formato e faixa de cada campo (o que não passa vira "não lido") e nunca decide nada sozinho com
 *     base neles: o tipo lido não muda a situação (só põe na fila "Possível declaração", D1).
 *   - **Servidor** (envio por link): o conteúdo obtido na plataforma, se vier como HTML ou JSON, é lido
 *     aqui com as mesmas regras do navegador (`REGRAS_ATESTADO`, 36_RegrasAtestado.gs). Só neste caso
 *     uma declaração lida com segurança é barrada (o caso nasce `DECLARACAO`). PDF obtido pelo link
 *     fica com "leitura pendente", para a médica (o Apps Script não lê texto de PDF).
 *
 * O CPF e o nascimento do paciente só servem para comparar com o cadastro: do navegador chegam como
 * SHA-256 (D22) e nada deles é gravado, só o resultado ("confere", "difere", "não lido"). Nunca vão
 * para log: CID, dias, nome do paciente, emissor, token ou código de acesso.
 *
 * `colab.registrarLeitura` vale uma vez, no próprio caso, enquanto a leitura estiver pendente: o
 * caso é achado pelo SHA-256 do arquivo (sem ID na resposta ao colaborador).
 */

/**
 * @readonly
 */
const LEITURA_SERVIDOR = Object.freeze({
  VERSAO: 1,
  TIPOS: Object.freeze(['atestado', 'declaracao', 'indefinido']),
  METODOS_PAGINA: Object.freeze(['texto', 'ocr', 'servidor']),
  METODOS: Object.freeze(['texto', 'ocr', 'misto', 'servidor']),
  REGISTROS: Object.freeze(['', 'CRM', 'CRO']),
  FONTES_REGISTRO: Object.freeze(['', 'metadados', 'texto']),
  MAX_PAGINAS: 10,
  MAX_CIDS: 5,
  DIAS_MAX: 365,
  ANOS_ANTES: 2,
  ANOS_DEPOIS: 1,
  HEX64: /^[0-9a-f]{64}$/,
  NOME: /^[A-Za-zÀ-ÖØ-öø-ÿ' .-]{2,120}$/,
  TEXTO_CURTO: /^[A-Za-zÀ-ÖØ-öø-ÿ0-9 ().,/-]{0,80}$/,
  OID_TIPO: /^2\.16\.76\.1\.12\.1\.\d{1,3}$/,
  TOKEN: /^\d{6,20}$/,
  CODIGO_ACESSO: /^\d{4,8}$/,
  CODIGO_FALHA: /^[A-Z][A-Z0-9_]{1,40}$/,
});

/**
 * @typedef {Object} CampoGravado
 * @property {unknown} valor
 * @property {string} metodo
 * @property {number} confianca
 */

/**
 * @typedef {Object} ComparacaoPaciente
 * @property {'confere'|'difere'|'nao_lido'} nome
 * @property {'confere'|'difere'|'nao_lido'} cpf
 * @property {'confere'|'difere'|'nao_lido'} nascimento
 */

/**
 * @typedef {Object} LeituraGravada
 * @property {number} v
 * @property {'navegador'|'servidor'} por
 * @property {number} em
 * @property {string} plataforma
 * @property {string} tipo
 * @property {Array<{tipo: string, metodo: string, confianca: number}>} paginas
 * @property {string} metodo
 * @property {Object|null} metadados
 * @property {{cid: CampoGravado, dias: CampoGravado, inicio: CampoGravado, fim: CampoGravado,
 *   emissao: CampoGravado, emissor: CampoGravado}} campos
 * @property {boolean|null} registroConfere
 * @property {ComparacaoPaciente} paciente
 */

/**
 * @typedef {Object} ChavesBusca
 * @property {string} plataforma  ID da aba Plataformas ('' sem plataforma).
 * @property {string} token
 * @property {string} codigo      Código de acesso: só para a consulta à plataforma, nunca gravado.
 */

/* ───────────────────────── Validação (pura) ───────────────────────── */

/**
 * Objeto simples ou `{}`.
 * @param {unknown} valor
 * @returns {Record<string, unknown>}
 */
const objetoOuVazio = (valor) => (valor !== null && typeof valor === 'object' && !Array.isArray(valor)
  ? /** @type {Record<string, unknown>} */ (valor) : {});

/**
 * Texto de um campo, ou ''.
 * @param {unknown} valor
 * @returns {string}
 */
const textoOuVazio = (valor) => (typeof valor === 'string' ? valor.trim() : '');

/**
 * Data ISO dentro da janela plausível em torno da referência (envio).
 * @param {unknown} valor
 * @param {number} referencia ms.
 * @returns {string} '' se inválida ou fora da janela.
 */
const dataLidaValida = (valor, referencia) => {
  const iso = textoOuVazio(valor);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || !dataIsoValida(iso)) return '';
  const hoje = dataLocalIso(referencia);
  const ano = Number(hoje.slice(0, 4));
  const de = `${ano - LEITURA_SERVIDOR.ANOS_ANTES}${hoje.slice(4)}`;
  const ate = `${ano + LEITURA_SERVIDOR.ANOS_DEPOIS}${hoje.slice(4)}`;
  return iso >= de && iso <= ate ? iso : '';
};

/**
 * Um campo lido: valor validado, método e confiança. Valor que não passa vira "não lido".
 * @param {unknown} bruto
 * @param {(valor: unknown) => unknown} validarValor Devolve o valor normalizado ou `null`.
 * @returns {CampoGravado}
 */
const campoLido = (bruto, validarValor) => {
  const c = objetoOuVazio(bruto);
  const valor = c.valor === null || c.valor === undefined ? null : validarValor(c.valor);
  if (valor === null) return { valor: null, metodo: '', confianca: 0 };
  const metodo = LEITURA_SERVIDOR.METODOS.includes(/** @type {string} */ (c.metodo)) ? /** @type {string} */ (c.metodo) : '';
  const confianca = Number.isInteger(c.confianca) && c.confianca >= 0 && c.confianca <= 100 ? /** @type {number} */ (c.confianca) : 0;
  return { valor, metodo, confianca };
};

/**
 * Emissor lido: nome e registro (CRM ou CRO, só dígitos) e UF. Sem nome nem registro → não lido.
 * @param {unknown} bruto
 * @returns {Object|null}
 */
const emissorValido = (bruto) => {
  const e = objetoOuVazio(bruto);
  const L = LEITURA_SERVIDOR;
  const nome = textoOuVazio(e.nome).replace(/\s+/g, ' ');
  const registroTipo = textoOuVazio(e.registroTipo);
  const registro = textoOuVazio(e.registro);
  const uf = textoOuVazio(e.uf).toUpperCase();
  const fonte = textoOuVazio(e.fonte);
  const limpo = {
    nome: L.NOME.test(nome) ? nome : '',
    registroTipo: L.REGISTROS.includes(registroTipo) ? registroTipo : '',
    registro: /^\d{3,8}$/.test(registro) ? registro : '',
    uf: REGRAS_ATESTADO.UFS.includes(uf) ? uf : '',
    fonte: L.FONTES_REGISTRO.includes(fonte) ? fonte : '',
  };
  if (!limpo.registro) {
    limpo.registroTipo = '';
    limpo.uf = '';
    limpo.fonte = '';
  }
  return limpo.nome || limpo.registro ? limpo : null;
};

/**
 * Metadados ICP-Brasil informados (D27), só os campos conhecidos.
 * @param {unknown} bruto
 * @returns {Object|null}
 */
const metadadosValidos = (bruto) => {
  if (bruto === null || bruto === undefined) return null;
  const m = objetoOuVazio(bruto);
  const L = LEITURA_SERVIDOR;
  const curto = (v) => (L.TEXTO_CURTO.test(textoOuVazio(v)) ? textoOuVazio(v) : '');
  const limpo = {
    tipoOid: L.OID_TIPO.test(textoOuVazio(m.tipoOid)) ? textoOuVazio(m.tipoOid) : '',
    tipoTexto: curto(m.tipoTexto),
    crm: /^\d{1,8}$/.test(textoOuVazio(m.crm)) ? textoOuVazio(m.crm) : '',
    uf: REGRAS_ATESTADO.UFS.includes(textoOuVazio(m.uf).toUpperCase()) ? textoOuVazio(m.uf).toUpperCase() : '',
    especialidade: curto(m.especialidade),
  };
  return limpo.tipoOid || limpo.crm || limpo.uf ? limpo : null;
};

/**
 * Normaliza uma leitura (do navegador ou do servidor) no formato gravado, sem o paciente. Cada campo
 * é validado sozinho: um valor fora do formato ou da faixa vira "não lido" e não derruba os outros.
 * Fim recalculado a partir do início e dos dias, quando os dois existem.
 * @param {unknown} bruta
 * @param {{plataformas: Plataforma[], referencia: number, por: 'navegador'|'servidor', instante: number}} ctx
 * @returns {Omit<LeituraGravada, 'paciente'>}
 */
const normalizarLeitura = (bruta, ctx) => {
  const L = LEITURA_SERVIDOR;
  const r = objetoOuVazio(bruta);
  const campos = objetoOuVazio(r.campos);
  const plataforma = textoOuVazio(r.plataforma);
  const paginas = (Array.isArray(r.paginas) ? r.paginas : []).slice(0, L.MAX_PAGINAS).map(objetoOuVazio)
    .map((p) => ({
      tipo: L.TIPOS.includes(/** @type {string} */ (p.tipo)) ? /** @type {string} */ (p.tipo) : 'indefinido',
      metodo: L.METODOS_PAGINA.includes(/** @type {string} */ (p.metodo)) ? /** @type {string} */ (p.metodo) : 'texto',
      confianca: Number.isInteger(p.confianca) && p.confianca >= 0 && p.confianca <= 100 ? /** @type {number} */ (p.confianca) : 0,
    }));
  const cid = campoLido(campos.cid, (v) => {
    if (!Array.isArray(v)) return null;
    const codigos = v.slice(0, L.MAX_CIDS).map((c) => REGRAS_ATESTADO.normalizarCid(String(c))).filter(Boolean).map((c) => c.codigo);
    const unicos = codigos.filter((c, i) => codigos.indexOf(c) === i);
    return unicos.length > 0 ? unicos : null;
  });
  const dias = campoLido(campos.dias, (v) => (Number.isInteger(v) && v >= 1 && v <= L.DIAS_MAX ? v : null));
  const data = (v) => dataLidaValida(v, ctx.referencia) || null;
  const inicio = campoLido(campos.inicio, data);
  let fim = campoLido(campos.fim, data);
  if (inicio.valor !== null && dias.valor !== null) {
    fim = { ...inicio, valor: somarDiasIso(/** @type {string} */ (inicio.valor), /** @type {number} */ (dias.valor) - 1) };
  } else if (fim.valor !== null && inicio.valor !== null && fim.valor < inicio.valor) {
    fim = { valor: null, metodo: '', confianca: 0 };
  }
  return {
    v: L.VERSAO,
    por: ctx.por,
    em: ctx.instante,
    plataforma: ctx.plataformas.some((p) => p.id === plataforma) ? plataforma : '',
    tipo: L.TIPOS.includes(/** @type {string} */ (r.tipo)) ? /** @type {string} */ (r.tipo) : 'indefinido',
    paginas,
    metodo: L.METODOS.includes(/** @type {string} */ (r.metodo)) ? /** @type {string} */ (r.metodo) : 'texto',
    metadados: metadadosValidos(r.metadados),
    campos: {
      cid, dias, inicio, fim, emissao: campoLido(campos.emissao, data), emissor: campoLido(campos.emissor, emissorValido),
    },
    registroConfere: typeof r.registroConfere === 'boolean' ? r.registroConfere : null,
  };
};

/**
 * Chaves de busca do navegador (D2): plataforma da aba, token e código de acesso só com dígitos.
 * O que não passa fica vazio (a verificação na plataforma não acontece).
 * @param {unknown} bruto
 * @param {Plataforma[]} plataformas
 * @returns {ChavesBusca}
 */
const lerChavesDeBusca = (bruto, plataformas) => {
  const c = objetoOuVazio(bruto);
  const plataforma = textoOuVazio(c.plataforma).toLowerCase();
  const conhecida = plataformas.some((p) => p.ativa && p.id === plataforma);
  return {
    plataforma: conhecida ? plataforma : '',
    token: conhecida && LEITURA_SERVIDOR.TOKEN.test(textoOuVazio(c.token)) ? textoOuVazio(c.token) : '',
    codigo: conhecida && LEITURA_SERVIDOR.CODIGO_ACESSO.test(textoOuVazio(c.codigo)) ? textoOuVazio(c.codigo) : '',
  };
};

/**
 * Hash do token impresso, para achar o mesmo documento enviado de novo (coluna "Hash do código/token").
 * @param {ChavesBusca} chaves
 * @returns {string} '' sem token.
 */
const hashDoToken = (chaves) => (chaves.plataforma && chaves.token ? sha256Hex(`${chaves.plataforma}|token|${chaves.token}`) : '');

/**
 * Compara o paciente do documento com o cadastro. Do navegador, CPF e nascimento chegam como
 * SHA-256; do servidor, em claro (e são descartados aqui). Só o resultado é gravado.
 * @param {{nome?: unknown, cpfSha256?: unknown, nascimentoSha256?: unknown, cpf?: unknown, nascimento?: unknown}} lido
 * @param {{nome: string, cpf: string, nascimento: string}} colaborador
 * @returns {ComparacaoPaciente}
 */
const compararPaciente = (lido, colaborador) => {
  const hex = (v) => (LEITURA_SERVIDOR.HEX64.test(textoOuVazio(v)) ? textoOuVazio(v) : '');
  const cpfLido = somenteDigitos(lido.cpf);
  const nascLido = textoOuVazio(lido.nascimento);
  const cpfHash = hex(lido.cpfSha256) || (cpfLido.length === 11 ? sha256Hex(cpfLido) : '');
  const nascHash = hex(lido.nascimentoSha256) || (/^\d{4}-\d{2}-\d{2}$/.test(nascLido) ? sha256Hex(nascLido) : '');
  const nome = REGRAS_ATESTADO.nomesConferem(textoOuVazio(lido.nome), colaborador.nome);
  const resultado = (lidoHash, valor) => {
    if (!lidoHash) return 'nao_lido';
    return valor && iguaisEmTempoConstante(lidoHash, sha256Hex(valor)) ? 'confere' : 'difere';
  };
  return {
    nome: nome === null ? 'nao_lido' : (nome ? 'confere' : 'difere'),
    cpf: resultado(cpfHash, colaborador.cpf),
    nascimento: resultado(nascHash, colaborador.nascimento),
  };
};

/**
 * A leitura achou algo? (Página do link que veio sem o texto do documento não conta.)
 * @param {Omit<LeituraGravada, 'paciente'>} leitura
 * @returns {boolean}
 */
const leituraTemConteudo = (leitura) => leitura.tipo !== 'indefinido'
  || Object.keys(leitura.campos).some((k) => leitura.campos[k].valor !== null);

/* ───────────────────────── Conteúdo do link (servidor) ───────────────────────── */

/**
 * @typedef {Object} LeituraDoLink
 * @property {boolean} lida               O conteúdo tinha texto de documento.
 * @property {LeituraGravada|null} leitura
 * @property {boolean} declaracaoSegura   Só com texto lido aqui (D1).
 * @property {ChavesBusca} chaves
 */

/**
 * Lê o documento obtido pelo link (pura sobre os bytes): HTML ou JSON com as regras do navegador;
 * PDF fica para a médica.
 * @param {{bytes: number[], extensao: string}} doc
 * @param {{plataformas: Plataforma[], colaborador: {nome: string, cpf: string, nascimento: string}, instante: number}} ctx
 * @returns {LeituraDoLink}
 */
const lerDocumentoDoLink = (doc, ctx) => {
  const vazio = {
    lida: false, leitura: null, declaracaoSegura: false, chaves: { plataforma: '', token: '', codigo: '' },
  };
  if (doc.extensao !== 'html' && doc.extensao !== 'json') return vazio;
  const bruto = Utilities.newBlob(doc.bytes).getDataAsString('UTF-8');
  let texto = '';
  if (doc.extensao === 'json') {
    try {
      texto = REGRAS_ATESTADO.textoDeJson(JSON.parse(bruto));
    } catch (erro) {
      return vazio;
    }
  } else {
    texto = REGRAS_ATESTADO.textoDeHtml(bruto);
  }
  const r = REGRAS_ATESTADO.lerAtestado([{ texto, metodo: 'servidor', confianca: 100 }]);
  const normalizada = normalizarLeitura(r, {
    plataformas: ctx.plataformas, referencia: ctx.instante, por: 'servidor', instante: ctx.instante,
  });
  if (!leituraTemConteudo(normalizada)) return vazio;
  return {
    lida: true,
    leitura: { ...normalizada, paciente: compararPaciente(r.paciente, ctx.colaborador) },
    declaracaoSegura: r.tipo === 'declaracao' && r.declaracaoSegura,
    chaves: lerChavesDeBusca(r.chaves, ctx.plataformas),
  };
};

/* ───────────────────────── colab.registrarLeitura ───────────────────────── */

/**
 * @typedef {Object} RegistroLeituraRecebido
 * @property {string} sha256
 * @property {Omit<LeituraGravada, 'paciente'>|null} leitura  `null` quando o navegador relatou falha.
 * @property {Object} paciente                                 Do navegador (nome e SHA-256), só para comparar.
 * @property {ChavesBusca} chaves
 * @property {string} falha                                    Código da falha ('' sem falha).
 */

/**
 * Lê o corpo de `colab.registrarLeitura` (pura).
 * @param {Record<string, unknown>} dados
 * @param {{plataformas: Plataforma[], instante: number}} ctx
 * @returns {RegistroLeituraRecebido}
 * @throws {ErroApp} REQUISICAO_INVALIDA.
 */
const lerRegistroLeitura = (dados, ctx) => {
  const sha256 = textoOuVazio(dados.sha256).toLowerCase();
  const falha = textoOuVazio(dados.falha);
  const temLeitura = dados.leitura !== null && typeof dados.leitura === 'object' && !Array.isArray(dados.leitura);
  if (!LEITURA_SERVIDOR.HEX64.test(sha256) || (falha === '' && !temLeitura)
    || (falha !== '' && !LEITURA_SERVIDOR.CODIGO_FALHA.test(falha))) {
    throw new ErroApp(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'registrarLeitura fora do formato');
  }
  const bruta = objetoOuVazio(dados.leitura);
  return {
    sha256,
    leitura: falha === '' ? normalizarLeitura(bruta, {
      plataformas: ctx.plataformas, referencia: ctx.instante, por: 'navegador', instante: ctx.instante,
    }) : null,
    paciente: objetoOuVazio(bruta.paciente),
    chaves: lerChavesDeBusca(dados.chaves, ctx.plataformas),
    falha,
  };
};

/**
 * O caso do próprio colaborador com este arquivo e leitura pendente (pura).
 * @param {Array<Caso & {linha: number}>} casos
 * @param {string} sha256
 * @returns {(Caso & {linha: number})|undefined}
 */
const casoComLeituraPendente = (casos, sha256) => casos
  .filter((c) => c.origem === 'PDF' && c.sha256 === sha256 && c.situacaoLeitura === 'PENDENTE')
  .sort((a, b) => b.enviadoEm - a.enviadoEm)[0];

/**
 * Campos do caso depois do registro da leitura (pura). O tipo lido vira indício só se o envio não
 * trouxe um (D1: nunca muda a situação).
 * @param {Caso} caso
 * @param {RegistroLeituraRecebido} r
 * @param {ComparacaoPaciente|null} paciente
 * @param {ResultadoAutenticidade} aut
 * @param {number} instante
 * @returns {Caso}
 */
const casoComLeitura = (caso, r, paciente, aut, instante) => ({
  ...caso,
  situacaoLeitura: r.leitura === null ? 'FALHA' : 'OK',
  leitura: r.leitura === null ? { v: LEITURA_SERVIDOR.VERSAO, por: 'navegador', em: instante, falha: r.falha } : { ...r.leitura, paciente },
  indicioTipo: caso.indicioTipo || (r.leitura && r.leitura.tipo !== 'indefinido' ? r.leitura.tipo : ''),
  hashCodigo: caso.hashCodigo || hashDoToken(r.chaves),
  autenticidade: aut.autenticidade,
  motivoAutenticidade: aut.motivo,
  camadas: aut.camadas,
  origemAutenticidade: 'AUTO',
  versao: caso.versao + 1,
  atualizadoEm: instante,
});

/**
 * `colab.registrarLeitura` {sha256, leitura | falha, chaves?}: a leitura completa do PDF feita no
 * navegador do colaborador, uma vez. A verificação na plataforma (rede) roda fora do lock; a
 * gravação, dentro, com o caso relido. Sem caso pendente com esse arquivo → `{registrada: false}`.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {{registrada: boolean}}
 */
const acaoColabRegistrarLeitura = (dados, contexto) => {
  const { config, sessao, instante } = contexto;
  const r = lerRegistroLeitura(dados, { plataformas: config.plataformas, instante });
  const colaborador = colaboradorDaSessao(config, sessao);
  const antes = casoComLeituraPendente(lerSituacaoDaPessoa(config, sessao.empresa, sessao.pessoa).casos, r.sha256);
  if (!antes) return { registrada: false };
  const paciente = r.leitura === null ? null : compararPaciente(r.paciente, colaborador);
  const aut = verificarAutenticidade(contexto, {
    caso: antes, leitura: r.leitura, paciente, chaves: r.chaves, origem: 'PDF',
  });
  const gravado = comLockDoScript('leitura.gravar', () => {
    const atual = casoComLeituraPendente(lerSituacaoDaPessoa(config, sessao.empresa, sessao.pessoa).casos, r.sha256);
    if (!atual || atual.id !== antes.id) return null;
    const novo = casoComLeitura(atual, r, paciente, aut, instante);
    gravarCasos(config, sessao.empresa, { casosAlterados: [{ ...novo, linha: atual.linha }] }, instante, contexto.cid);
    return novo;
  });
  if (gravado === null) return { registrada: false };
  invalidarCachesDoCaso(colaborador.empresa, [colaborador.id]);
  if (aut.novaTentativa) agendarNovaTentativaAutenticidade(gravado, r.chaves, instante);
  registrarEventoColaborador(contexto, colaborador, {
    evento: 'Leitura do atestado',
    caso: gravado.id,
    resultado: r.leitura === null ? `Falha no navegador (${r.falha})` : `${r.leitura.tipo} · ${r.leitura.metodo}`,
    detalhe: `autenticidade ${aut.autenticidade}${aut.novaTentativa ? ' (nova tentativa agendada)' : ''}`,
  });
  return { registrada: true };
};
