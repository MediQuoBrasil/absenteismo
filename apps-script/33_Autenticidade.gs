/**
 * @file Autenticidade do atestado como documento (prompt 8.2; especificação D2, 3.3).
 *
 * Três camadas, cada uma com resultado e motivo, guardadas na coluna "Camadas (JSON)":
 *   1. **Assinatura** (estrutura do PDF, lida pelo servidor nos bytes gravados): existe e cobre o
 *      arquivo inteiro (`/ByteRange` da última assinatura do início ao fim). A verificação
 *      criptográfica e da cadeia ICP-Brasil não roda no Apps Script: roda no navegador da médica
 *      (PKI.js, Incremento 6) e chega em `assinatura.verificacao` (38_ConferenciaMedica.gs).
 *      Assinatura presente sem verificação real não conta como conferida. Assinatura que não cobre o
 *      arquivo inteiro = alterado depois de assinar → divergente; verificação inválida → divergente;
 *      válida, cobrindo o arquivo e com cadeia ICP-Brasil → conferido.
 *   2. **Plataforma**: no link, o documento foi obtido pelo próprio servidor no endereço oficial →
 *      confirmado. No PDF da Mevo, o servidor consulta o endereço de validação montado com o token
 *      (contrato do validar.iti.gov.br: `?_format=application/validador-iti+json&_secretCode={código}`),
 *      baixa o arquivo que a plataforma devolve e compara o SHA-256 com o do arquivo gravado: igual →
 *      confirmado; diferente, código recusado (401) ou documento inexistente (404) → divergente.
 *      Plataforma fora do ar → nova tentativa pela fila (`gatilhoAutenticidade`), nunca divergência.
 *   3. **Coerência**: nome, CPF e nascimento do paciente contra o cadastro (D22: só o resultado),
 *      documento enviado por outra pessoa da mesma empresa (divergentes); emissão depois do envio ou
 *      muito antes dele, registro (CRM/CRO) ausente, CRM do texto diferente do dos metadados (alertas).
 *
 * Resultado (`combinarAutenticidade`, pura): `DIVERGENTE` se alguma camada divergir; `CONFERIDO` com
 * a plataforma confirmando; senão `NAO_CONFERIDO` com o motivo. Nunca recusa nem acusa: é alerta para
 * a médica, que confirma ou corrige (Incremento 6). O colaborador não vê.
 *
 * O navegador do colaborador só manda chaves de busca (plataforma, token, código); o resultado é
 * sempre do servidor (D2). Token, código de acesso e endereço de validação nunca vão para log nem
 * para a planilha: as novas tentativas guardam as chaves só no cache de script (6 h; perdido o
 * cache, a médica refaz a verificação pela tela dela).
 */

/**
 * @readonly
 */
const AUTENTICIDADE = Object.freeze({
  RESULTADOS: Object.freeze({ CONFERIDO: 'CONFERIDO', NAO_CONFERIDO: 'NAO_CONFERIDO', DIVERGENTE: 'DIVERGENTE' }),
  EMISSAO_MAX_DIAS: 30,
  ARQUIVO_MAX_BYTES: 5 * 1024 * 1024,
  FORMATO_ITI: 'application/validador-iti+json',
  CHAVE_PENDENTES: 'aut:pend',
  PENDENTES_MAX: 50,
  TENTATIVAS_MAX: 6,
  INTERVALO_MS: 10 * 60 * 1000,
  TTL_S: 21600,
});

/**
 * @typedef {Object} CamadaAssinatura
 * @property {'PRESENTE'|'AUSENTE'|'NAO_SE_APLICA'} resultado
 * @property {boolean} cobreTudo
 * @property {string} subfiltro   Ex.: 'PBAD.PAdES', 'adbe.pkcs7.detached'.
 * @property {VerificacaoAssinatura} [verificacao] Verificação criptográfica no navegador da médica (Incremento 6).
 */

/**
 * @typedef {Object} VerificacaoAssinatura
 * @property {'VALIDA'|'INVALIDA'} resultado  Conteúdo coberto e assinatura conferem com o certificado.
 * @property {'ICP_BRASIL'|'INCOMPLETA'|'NAO_ICP'} cadeia  Até uma raiz da ICP-Brasil; sem AC para fechar; outra raiz.
 * @property {string} motivo
 * @property {string} ac        Nome da AC emissora do certificado do signatário ('' se não lido).
 * @property {number} em
 */

/**
 * @typedef {Object} CamadaPlataforma
 * @property {'OK'|'DIVERGENTE'|'INDISPONIVEL'|'NAO_CONFERIDO'|'NAO_SE_APLICA'} resultado
 * @property {string} motivo
 * @property {number} [tentativas]
 */

/**
 * @typedef {Object} ItemCoerencia
 * @property {string} texto
 * @property {boolean} grave  Divergência (e não só alerta).
 */

/**
 * @typedef {Object} CamadaCoerencia
 * @property {'OK'|'ALERTA'|'DIVERGENTE'|'NAO_LIDO'} resultado
 * @property {ItemCoerencia[]} itens
 */

/**
 * @typedef {Object} CamadasAutenticidade
 * @property {CamadaAssinatura} assinatura
 * @property {CamadaPlataforma} plataforma
 * @property {CamadaCoerencia} coerencia
 */

/**
 * @typedef {Object} ResultadoAutenticidade
 * @property {string} autenticidade  Um de AUTENTICIDADE.RESULTADOS.
 * @property {string} motivo
 * @property {CamadasAutenticidade} camadas
 * @property {boolean} novaTentativa A plataforma estava fora do ar.
 */

/* ───────────────────────── Camada 1: assinatura (pura) ───────────────────────── */

/**
 * Estrutura da assinatura no texto do PDF (bytes lidos como ISO-8859-1). Vale a última assinatura
 * (`/ByteRange` mais ao fim): ela precisa começar no byte 0 e terminar no último byte.
 * @param {string} conteudo
 * @param {number} tamanho Bytes do arquivo.
 * @returns {CamadaAssinatura}
 */
const analisarAssinaturaNoConteudo = (conteudo, tamanho) => {
  const faixas = [...conteudo.matchAll(/\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g)];
  if (faixas.length === 0) return { resultado: 'AUSENTE', cobreTudo: false, subfiltro: '' };
  const [, a, b, c, d] = faixas[faixas.length - 1].map(Number);
  const subfiltros = [...conteudo.matchAll(/\/SubFilter\s*\/([A-Za-z0-9._]{1,40})/g)].map((m) => m[1]);
  return {
    resultado: 'PRESENTE',
    cobreTudo: a === 0 && b <= c && c + d === tamanho,
    subfiltro: subfiltros.length > 0 ? subfiltros[subfiltros.length - 1] : '',
  };
};

/**
 * Camada 1 a partir dos bytes do PDF gravado.
 * @param {number[]} bytes
 * @returns {CamadaAssinatura}
 */
const analisarAssinaturaPdf = (bytes) => analisarAssinaturaNoConteudo(
  Utilities.newBlob(bytes).getDataAsString('ISO-8859-1'), bytes.length,
);

/* ───────────────────────── Camada 2: plataforma ───────────────────────── */

/**
 * Decide pela resposta do endereço de validação (pura). Contrato do validar.iti.gov.br para
 * documentos de saúde: 200 com `{prescription: {signatureFiles: [{url}]}}`, 401 código errado,
 * 404 inexistente.
 * @param {number} status
 * @param {string} corpo
 * @returns {{camada: CamadaPlataforma, arquivoUrl: string}}
 */
const decidirRespostaValidacao = (status, corpo) => {
  const camada = (resultado, motivo) => ({ camada: { resultado, motivo }, arquivoUrl: '' });
  if (status === 401 || status === 403) return camada('DIVERGENTE', 'a plataforma recusou o código de acesso impresso no documento');
  if (status === 404) return camada('DIVERGENTE', 'a plataforma não encontrou documento com o token impresso');
  if (status === 0 || status === 429 || status >= 500) return camada('INDISPONIVEL', `plataforma indisponível (HTTP ${status})`);
  if (status !== 200) return camada('NAO_CONFERIDO', `resposta inesperada da plataforma (HTTP ${status})`);
  let dados;
  try {
    dados = JSON.parse(corpo);
  } catch (erro) {
    return camada('NAO_CONFERIDO', 'resposta da plataforma fora do formato do validador');
  }
  const arquivos = dados && dados.prescription && Array.isArray(dados.prescription.signatureFiles) ? dados.prescription.signatureFiles : [];
  const url = arquivos.map((a) => String((a && a.url) || '')).find((u) => /^https:\/\/[^\s]+$/i.test(u)) || '';
  if (!url) return camada('NAO_CONFERIDO', 'a plataforma respondeu sem o arquivo assinado');
  return { camada: { resultado: 'OK', motivo: '' }, arquivoUrl: url };
};

/**
 * Host de um endereço HTTPS (pura).
 * @param {string} url
 * @returns {string}
 */
const hostDaUrl = (url) => (/^https:\/\/([^/?#:@]+)(?:[/?#]|$)/i.exec(url) || [null, ''])[1].toLowerCase();

/**
 * Compara o arquivo devolvido pela plataforma com o gravado (pura).
 * @param {string} shaDaPlataforma
 * @param {string} shaGravado
 * @returns {CamadaPlataforma}
 */
const decidirArquivoValidacao = (shaDaPlataforma, shaGravado) => (shaDaPlataforma === shaGravado
  ? { resultado: 'OK', motivo: 'a plataforma devolveu o mesmo arquivo para o token impresso' }
  : { resultado: 'DIVERGENTE', motivo: 'o arquivo enviado não é o que a plataforma emitiu para o token impresso' });

/**
 * GET sem seguir redirecionamento; falha de rede vira status 0. Nunca registra o endereço.
 * @param {string} url
 * @returns {{status: number, resposta: GoogleAppsScript.URL_Fetch.HTTPResponse|null, ms: number}}
 */
const buscarSemRedirecionar = (url) => {
  const inicio = Date.now();
  try {
    const resposta = UrlFetchApp.fetch(url, {
      method: 'get', followRedirects: false, muteHttpExceptions: true, headers: { Accept: 'application/json, application/pdf' },
    });
    return { status: resposta.getResponseCode(), resposta, ms: Date.now() - inicio };
  } catch (erro) {
    return { status: 0, resposta: null, ms: Date.now() - inicio };
  }
};

/**
 * Validação pela plataforma (PDF da Mevo): consulta pelo token e código, baixa o arquivo devolvido
 * (só nos domínios da plataforma ou no da própria validação) e compara o SHA-256.
 * @param {ConfigSistema} config
 * @param {{cid: string, instante: number}} contexto
 * @param {Plataforma} plataforma
 * @param {ChavesBusca} chaves
 * @param {string} shaGravado
 * @returns {CamadaPlataforma}
 */
const validarNaPlataforma = (config, contexto, plataforma, chaves, shaGravado) => {
  const base = montarUrlValidacao(plataforma, chaves.token);
  if (base === null) return { resultado: 'NAO_SE_APLICA', motivo: 'plataforma sem validação automática' };
  const url = `${base}?_format=${encodeURIComponent(AUTENTICIDADE.FORMATO_ITI)}&_secretCode=${encodeURIComponent(chaves.codigo)}`;
  const consulta = buscarSemRedirecionar(url);
  const decisao = decidirRespostaValidacao(consulta.status, consulta.resposta ? consulta.resposta.getContentText() : '');
  registrarIntegracao(config, {
    cid: contexto.cid, instante: contexto.instante, sistema: plataforma.nome, rota: 'validação pelo token', status: consulta.status, ms: consulta.ms, tentativas: 1, resultado: decisao.camada.resultado, erro: decisao.camada.resultado === 'OK' ? '' : decisao.camada.motivo,
  });
  if (decisao.camada.resultado !== 'OK') return decisao.camada;
  const host = hostDaUrl(decisao.arquivoUrl);
  const permitidos = [...plataforma.dominios, hostDaUrl(base)];
  if (!permitidos.includes(host)) {
    return { resultado: 'NAO_CONFERIDO', motivo: `arquivo da validação em domínio não cadastrado na aba Plataformas (${host || 'sem host'})` };
  }
  const arquivo = buscarSemRedirecionar(decisao.arquivoUrl);
  let camada;
  if (arquivo.status === 0 || arquivo.status === 429 || arquivo.status >= 500) camada = { resultado: 'INDISPONIVEL', motivo: `arquivo da validação indisponível (HTTP ${arquivo.status})` };
  else if (arquivo.status !== 200) camada = { resultado: 'NAO_CONFERIDO', motivo: `arquivo da validação não abriu (HTTP ${arquivo.status})` };
  else {
    const bytes = arquivo.resposta.getBlob().getBytes();
    camada = bytes.length > AUTENTICIDADE.ARQUIVO_MAX_BYTES
      ? { resultado: 'NAO_CONFERIDO', motivo: 'arquivo da validação acima de 5 MB' }
      : decidirArquivoValidacao(sha256Hex(bytes), shaGravado);
  }
  registrarIntegracao(config, {
    cid: contexto.cid, instante: contexto.instante, sistema: plataforma.nome, rota: 'arquivo da validação', status: arquivo.status, ms: arquivo.ms, tentativas: 1, resultado: camada.resultado, erro: camada.resultado === 'OK' ? '' : camada.motivo,
  });
  return camada;
};

/**
 * Camada 2 de um caso.
 * @param {ConfigSistema} config
 * @param {{cid: string, instante: number}} contexto
 * @param {{origem: 'PDF'|'LINK', chaves: ChavesBusca, sha256: string}} doc
 * @returns {CamadaPlataforma}
 */
const camadaPlataforma = (config, contexto, doc) => {
  if (doc.origem === 'LINK') return { resultado: 'OK', motivo: 'documento obtido pelo servidor no endereço oficial da plataforma' };
  const plataforma = config.plataformas.find((p) => p.ativa && p.id === doc.chaves.plataforma);
  if (!plataforma) return { resultado: 'NAO_SE_APLICA', motivo: 'sem plataforma emissora reconhecida' };
  if (plataforma.forma !== 'validador-iti' || !plataforma.validacao) return { resultado: 'NAO_SE_APLICA', motivo: 'plataforma sem validação automática' };
  if (!doc.chaves.token || !doc.chaves.codigo) return { resultado: 'NAO_CONFERIDO', motivo: 'token ou código de acesso não lido no documento' };
  return validarNaPlataforma(config, contexto, plataforma, doc.chaves, doc.sha256);
};

/* ───────────────────────── Camada 3: coerência (pura) ───────────────────────── */

/**
 * Coerência do documento com o cadastro e com o envio.
 * O registro (CRM/CRO) só é cobrado de documento enviado em PDF: no link, quem responde pelo emissor é
 * a plataforma, e a Memed não mostra o registro.
 * @param {{leitura: Object|null, paciente: ComparacaoPaciente|null, enviadoEm: number, deOutraPessoa: boolean,
 *   exigeRegistro?: boolean}} e
 * @returns {CamadaCoerencia}
 */
const coerenciaDoDocumento = (e) => {
  /** @type {ItemCoerencia[]} */
  const itens = [];
  if (e.deOutraPessoa) itens.push({ texto: 'o mesmo documento foi enviado por outra pessoa', grave: true });
  if (e.leitura === null || e.paciente === null) {
    return { resultado: itens.length > 0 ? 'DIVERGENTE' : 'NAO_LIDO', itens };
  }
  const p = e.paciente;
  if (p.nome === 'difere') itens.push({ texto: 'nome do paciente diferente do cadastro', grave: true });
  if (p.cpf === 'difere') itens.push({ texto: 'CPF do paciente diferente do cadastro', grave: true });
  if (p.nascimento === 'difere') itens.push({ texto: 'nascimento do paciente diferente do cadastro', grave: true });
  const campos = e.leitura.campos || {};
  const emissao = campos.emissao && campos.emissao.valor;
  const envio = dataLocalIso(e.enviadoEm);
  if (emissao && emissao > envio) itens.push({ texto: 'emissão depois da data do envio', grave: false });
  if (emissao && emissao < somarDiasIso(envio, -AUTENTICIDADE.EMISSAO_MAX_DIAS)) {
    itens.push({ texto: `emissão mais de ${AUTENTICIDADE.EMISSAO_MAX_DIAS} dias antes do envio`, grave: false });
  }
  const emissor = campos.emissor && campos.emissor.valor;
  if (e.exigeRegistro !== false && e.leitura.tipo !== 'declaracao' && !(emissor && emissor.registro)) itens.push({ texto: 'sem CRM ou CRO legível', grave: false });
  if (e.leitura.registroConfere === false) itens.push({ texto: 'CRM do texto diferente do CRM dos metadados da assinatura', grave: false });
  let resultado = 'OK';
  if (itens.some((i) => i.grave)) resultado = 'DIVERGENTE';
  else if (itens.length > 0) resultado = 'ALERTA';
  return { resultado, itens };
};

/* ───────────────────────── Resultado (pura) ───────────────────────── */

/**
 * Junta as camadas num resultado com motivo.
 * @param {CamadasAutenticidade} camadas
 * @returns {{autenticidade: string, motivo: string}}
 */
const combinarAutenticidade = (camadas) => {
  const R = AUTENTICIDADE.RESULTADOS;
  const { assinatura, plataforma, coerencia } = camadas;
  const v = assinatura.resultado === 'PRESENTE' ? assinatura.verificacao || null : null;
  const divergencias = [
    ...(assinatura.resultado === 'PRESENTE' && !assinatura.cobreTudo ? ['a assinatura não cobre o arquivo inteiro (alterado depois de assinar)'] : []),
    ...(v && v.resultado === 'INVALIDA' ? [`assinatura digital inválida${v.motivo ? ` (${v.motivo})` : ''}`] : []),
    ...(plataforma.resultado === 'DIVERGENTE' ? [plataforma.motivo] : []),
    ...coerencia.itens.filter((i) => i.grave).map((i) => i.texto),
  ];
  const alertas = coerencia.itens.filter((i) => !i.grave).map((i) => i.texto);
  const juntar = (principal) => [principal, ...alertas].filter(Boolean).join('; ');
  if (divergencias.length > 0) return { autenticidade: R.DIVERGENTE, motivo: [...divergencias, ...alertas].join('; ') };
  if (plataforma.resultado === 'OK') return { autenticidade: R.CONFERIDO, motivo: juntar(plataforma.motivo) };
  if (v && v.resultado === 'VALIDA' && v.cadeia === 'ICP_BRASIL' && assinatura.cobreTudo) {
    return { autenticidade: R.CONFERIDO, motivo: juntar(`assinatura ICP-Brasil verificada: documento íntegro${v.ac ? ` (${v.ac})` : ''}`) };
  }
  let principal = 'sem assinatura digital (papel ou PDF comum)';
  if (plataforma.resultado === 'INDISPONIVEL') principal = `${plataforma.motivo}; nova tentativa automática`;
  else if (plataforma.resultado === 'NAO_CONFERIDO') principal = plataforma.motivo;
  else if (v && v.cadeia === 'NAO_ICP') principal = 'assinatura íntegra, mas o certificado não é da ICP-Brasil';
  else if (v) principal = 'assinatura íntegra; cadeia até a raiz ICP-Brasil não confirmada';
  else if (assinatura.resultado === 'PRESENTE') principal = 'assinatura digital presente, sem verificação automática (a médica confere)';
  else if (assinatura.resultado === 'NAO_SE_APLICA') principal = 'documento sem assinatura verificável';
  return { autenticidade: R.NAO_CONFERIDO, motivo: juntar(principal) };
};

/**
 * Autenticidade inicial de um PDF recém-enviado (antes da leitura): só a estrutura da assinatura.
 * @param {CamadaAssinatura} assinatura
 * @returns {{autenticidade: string, motivo: string, camadas: CamadasAutenticidade}}
 */
const autenticidadeInicial = (assinatura) => {
  const camadas = {
    assinatura,
    plataforma: { resultado: 'NAO_SE_APLICA', motivo: 'aguardando a leitura do documento' },
    coerencia: { resultado: 'NAO_LIDO', itens: [] },
  };
  const r = combinarAutenticidade(camadas);
  return {
    autenticidade: r.autenticidade,
    motivo: assinatura.resultado === 'PRESENTE' && assinatura.cobreTudo ? 'aguardando a leitura do documento' : r.motivo,
    camadas,
  };
};

/* ───────────────────────── Verificação de um caso ───────────────────────── */

/**
 * O mesmo arquivo (ou o mesmo token/código) já foi enviado por outra pessoa da mesma empresa?
 * Só dentro da empresa: uma empresa nunca descobre nada da outra.
 * @param {ConfigSistema} config
 * @param {Caso} caso
 * @param {string} hashCodigo
 * @returns {boolean}
 */
const documentoDeOutraPessoa = (config, caso, hashCodigo) => {
  const escopo = { empresa: caso.empresa };
  const outros = (coluna, valor) => (valor ? buscarLinhasPorColunaComEscopo(config, ABAS_ESTADO.CASOS, escopo, coluna, valor) : [])
    .map(casoDaLinha).some((c) => c.colaborador !== caso.colaborador && c.situacao !== SITUACOES_CASO.ENCERRADO);
  return outros(7, caso.sha256) || outros(8, hashCodigo);
};

/**
 * Verifica a autenticidade de um caso (camadas 2 e 3; a 1 vem do envio). Fora do lock: pode
 * consultar a plataforma.
 * @param {{config: ConfigSistema, cid: string, instante: number}} contexto
 * @param {{caso: Caso, leitura: Object|null, paciente: ComparacaoPaciente|null, chaves: ChavesBusca,
 *   origem: 'PDF'|'LINK'}} e
 * @returns {ResultadoAutenticidade}
 */
const verificarAutenticidade = (contexto, e) => {
  const { config } = contexto;
  const anteriores = e.caso.camadas && e.caso.camadas.assinatura ? e.caso.camadas : null;
  const assinatura = anteriores ? anteriores.assinatura : { resultado: 'NAO_SE_APLICA', cobreTudo: false, subfiltro: '' };
  const hashCodigo = e.caso.hashCodigo || hashDoToken(e.chaves);
  const plataforma = camadaPlataforma(config, contexto, { origem: e.origem, chaves: e.chaves, sha256: e.caso.sha256 });
  const coerencia = coerenciaDoDocumento({
    leitura: e.leitura,
    paciente: e.paciente,
    enviadoEm: e.caso.enviadoEm,
    deOutraPessoa: documentoDeOutraPessoa(config, e.caso, hashCodigo),
    exigeRegistro: e.origem === 'PDF',
  });
  const camadas = { assinatura, plataforma, coerencia };
  return { ...combinarAutenticidade(camadas), camadas, novaTentativa: plataforma.resultado === 'INDISPONIVEL' };
};

/* ───────────────────────── Novas tentativas (plataforma fora do ar) ───────────────────────── */

/**
 * @typedef {Object} TentativaPendente
 * @property {string} caso
 * @property {string} empresa
 * @property {ChavesBusca} chaves
 * @property {number} tentativas
 * @property {number} proxima   ms.
 */

/**
 * Lista de novas tentativas (cache de script; `null` no get = lista vazia).
 * @returns {TentativaPendente[]}
 */
const lerTentativasPendentes = () => {
  const lista = cacheLerJson(AUTENTICIDADE.CHAVE_PENDENTES);
  return Array.isArray(lista) ? lista : [];
};

/**
 * Inclui o caso na lista de novas tentativas (sem repetir). As chaves ficam só no cache.
 * @param {Caso} caso
 * @param {ChavesBusca} chaves
 * @param {number} instante
 * @returns {void}
 */
const agendarNovaTentativaAutenticidade = (caso, chaves, instante) => {
  const lista = lerTentativasPendentes().filter((t) => t.caso !== caso.id);
  lista.push({
    caso: caso.id, empresa: caso.empresa, chaves, tentativas: 1, proxima: instante + AUTENTICIDADE.INTERVALO_MS,
  });
  cacheGravarJson(AUTENTICIDADE.CHAVE_PENDENTES, lista.slice(-AUTENTICIDADE.PENDENTES_MAX), AUTENTICIDADE.TTL_S);
};

/**
 * Refaz a camada da plataforma de um caso e grava o novo resultado, se ele ainda espera por ela.
 * @param {ConfigSistema} config
 * @param {TentativaPendente} t
 * @param {number} agora
 * @returns {'conferido'|'de_novo'|'desistiu'|'ignorado'}
 */
const repetirAutenticidade = (config, t, agora) => {
  const contexto = { cid: Utilities.getUuid(), instante: agora };
  const escopo = { empresa: t.empresa };
  const achado = buscarPorChaveComEscopo(config, ABAS_ESTADO.CASOS, escopo, t.caso);
  if (!achado) return 'ignorado';
  const caso = casoDaLinha(achado);
  if (!caso.camadas || !caso.camadas.plataforma || caso.camadas.plataforma.resultado !== 'INDISPONIVEL') return 'ignorado';
  const plataforma = camadaPlataforma(config, contexto, { origem: 'PDF', chaves: t.chaves, sha256: caso.sha256 });
  const desistir = plataforma.resultado === 'INDISPONIVEL' && t.tentativas + 1 >= AUTENTICIDADE.TENTATIVAS_MAX;
  const camada = desistir
    ? { resultado: 'NAO_CONFERIDO', motivo: `plataforma indisponível em ${AUTENTICIDADE.TENTATIVAS_MAX} tentativas`, tentativas: t.tentativas + 1 }
    : { ...plataforma, tentativas: t.tentativas + 1 };
  const camadas = { ...caso.camadas, plataforma: camada };
  const r = combinarAutenticidade(camadas);
  comLockDoScript('autenticidade.repetir', () => {
    const relido = buscarPorChaveComEscopo(config, ABAS_ESTADO.CASOS, escopo, t.caso);
    if (!relido) return;
    const atual = casoDaLinha(relido);
    if (atual.origemAutenticidade !== 'AUTO') return;
    gravarCasos(config, t.empresa, {
      casosAlterados: [{
        ...atual, autenticidade: r.autenticidade, motivoAutenticidade: r.motivo, camadas, versao: atual.versao + 1, atualizadoEm: agora, linha: atual.linha,
      }],
    }, agora, contexto.cid);
  });
  invalidarCachesDoCaso(t.empresa, [caso.colaborador]);
  if (camada.resultado === 'INDISPONIVEL') return 'de_novo';
  return desistir ? 'desistiu' : 'conferido';
};

/**
 * Gatilho a cada 10 min: repete a validação na plataforma dos casos que a encontraram fora do ar.
 * Sem nada a fazer, só deixa o resumo no log técnico.
 * @returns {void}
 */
function gatilhoAutenticidade() {
  rodarTarefa('gatilhoAutenticidade', () => {
    const agora = Date.now();
    const lista = lerTentativasPendentes();
    const vencidas = lista.filter((t) => t.proxima <= agora);
    if (vencidas.length === 0) return { pendentes: lista.length, repetidas: 0 };
    const config = obterConfig();
    const resultado = {
      conferido: 0, de_novo: 0, desistiu: 0, ignorado: 0,
    };
    const restantes = lista.filter((t) => t.proxima > agora);
    vencidas.forEach((t) => {
      let r = 'de_novo';
      try {
        r = repetirAutenticidade(config, t, agora);
      } catch (erro) {
        logErroTecnico('autenticidade', 'nova tentativa falhou', erro, { caso: t.caso });
      }
      resultado[r] += 1;
      if (r === 'de_novo') restantes.push({ ...t, tentativas: t.tentativas + 1, proxima: agora + AUTENTICIDADE.INTERVALO_MS });
    });
    if (restantes.length > 0) cacheGravarJson(AUTENTICIDADE.CHAVE_PENDENTES, restantes, AUTENTICIDADE.TTL_S);
    else cacheRemover([AUTENTICIDADE.CHAVE_PENDENTES]);
    return { pendentes: restantes.length, repetidas: vencidas.length, ...resultado };
  });
}
