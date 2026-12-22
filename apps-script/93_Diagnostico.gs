/**
 * @file Diagnóstico das integrações, só leitura (Incremento 0; prompt 13.3 e especificação, seção 7).
 *
 * `diagnosticarIntegracoes()` pode rodar de novo sempre que algo mudar no AgendaZap, nas
 * plataformas ou na OMS. Não cria, não altera e não cancela nada: só GET. Os testes que criam e
 * cancelam agendamentos ficam em `testarIntegracoes()` (91_TestesIntegracao.gs).
 *
 * Dados reais para o diagnóstico ficam SÓ nas Script Properties, por pouco tempo, e nunca no código,
 * na planilha ou no GitHub (apague depois de rodar):
 *   DIAG_LINK_MEVO          link da Mevo inteiro, como chegou (com `hash`, se tiver)
 *   DIAG_LINK_MEVO_VENCIDO  (opcional) link da Mevo com `hash` vencido
 *   DIAG_LINK_MEMED         link da Memed inteiro, como chegou
 *   DIAG_MEVO_TOKEN         token impresso no PDF da Mevo
 *   DIAG_MEVO_CODIGO        código de acesso impresso no PDF da Mevo
 *   DIAG_PDF_MEVO_ID        ID no Drive do PDF da Mevo (Atestado_e_declaracao_mevo.pdf)
 *   DIAG_PDF_TELE_ID        (opcional) ID no Drive do atestado_tele.pdf
 *
 * Nenhum link, código, `hash`, token, código de acesso ou conteúdo de documento vai para log ou
 * para o relatório: só host, status, tipo e tamanho do conteúdo, marcas estruturais e resultados.
 */

/**
 * @readonly
 */
const DIAG = Object.freeze({
  LINK_MEVO: 'DIAG_LINK_MEVO',
  LINK_MEVO_VENCIDO: 'DIAG_LINK_MEVO_VENCIDO',
  LINK_MEMED: 'DIAG_LINK_MEMED',
  MEVO_TOKEN: 'DIAG_MEVO_TOKEN',
  MEVO_CODIGO: 'DIAG_MEVO_CODIGO',
  PDF_MEVO_ID: 'DIAG_PDF_MEVO_ID',
  PDF_TELE_ID: 'DIAG_PDF_TELE_ID',
  SALTOS_MAX: 5,
  PALAVRAS_HTML: Object.freeze(['Relatório', 'Atestado', 'Declaração', 'Declaro', 'CID', 'Receita Digital', 'Baixar receita', 'afastamento']),
  FORMATO_ITI: 'application/validador-iti+json',
});

/**
 * @typedef {Object} RelatorioDiag
 * @property {string[]} linhas
 * @property {(simbolo: string, texto: string) => void} item
 * @property {(texto: string) => void} info
 */

/**
 * Relatório em linhas, com símbolos.
 * @returns {RelatorioDiag}
 */
const novoRelatorio = () => {
  const linhas = [];
  return {
    linhas,
    item: (simbolo, texto) => linhas.push(`${simbolo} ${texto}`),
    info: (texto) => linhas.push(`   • ${texto}`),
  };
};

/**
 * Lê uma Script Property de diagnóstico (texto sem espaços nas pontas) ou ''.
 * @param {string} nome
 * @returns {string}
 */
const propriedadeDiag = (nome) => String(PropertiesService.getScriptProperties().getProperty(nome) || '').trim();

/* ───────────────────────── Análise de conteúdo (pura) ───────────────────────── */

/**
 * @typedef {Object} AnalisePdf
 * @property {number} bytes
 * @property {number} paginas         Contagem de `/Type /Page` (aproximada).
 * @property {number} assinaturas     Contagem de `/ByteRange`.
 * @property {string[]} filtros       Filtros de assinatura achados (ex.: /PBAD_PAdES).
 * @property {boolean|null} cobreTudo A última assinatura cobre o arquivo inteiro (null = sem assinatura).
 * @property {string[]} oids          OIDs ICP-Brasil achados no texto bruto (só os números do OID).
 * @property {boolean} marcaMevo      "Documento emitido via Mevo" no texto bruto.
 */

/**
 * Marcas estruturais de um PDF a partir dos bytes como texto latin-1 (pura). Não extrai texto nem
 * verifica a assinatura: diz se há assinatura, de que tipo, e se o intervalo assinado cobre o arquivo.
 * @param {string} bruto Bytes do PDF como texto ISO-8859-1.
 * @returns {AnalisePdf}
 */
const analisarPdfBruto = (bruto) => {
  const intervalos = [...bruto.matchAll(/\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g)];
  const ultimo = intervalos.length > 0 ? intervalos[intervalos.length - 1].slice(1).map(Number) : null;
  const filtros = [...new Set([...bruto.matchAll(/\/(?:Filter|SubFilter)\s*\/([A-Za-z0-9._]+)/g)]
    .map((m) => `/${m[1]}`)
    .filter((f) => /PAdES|CAdES|pkcs7|adbe|ETSI|PBAD/i.test(f)))];
  return {
    bytes: bruto.length,
    paginas: (bruto.match(/\/Type\s*\/Page(?![s\w])/g) || []).length,
    assinaturas: intervalos.length,
    filtros,
    cobreTudo: ultimo === null ? null : ultimo[0] === 0 && ultimo[2] + ultimo[3] === bruto.length,
    oids: [...new Set(bruto.match(/2\.16\.76\.1\.[0-9.]*[0-9]/g) || [])].sort(),
    marcaMevo: /Documento emitido via Mevo/i.test(bruto),
  };
};

/**
 * Descreve uma análise de PDF em uma linha.
 * @param {AnalisePdf} a
 * @returns {string}
 */
const descreverPdf = (a) => {
  const assinatura = a.assinaturas === 0
    ? 'sem assinatura digital'
    : `${a.assinaturas} assinatura(s) ${a.filtros.join(' ') || '(filtro não achado)'}, ${a.cobreTudo ? 'cobrindo o arquivo inteiro' : 'SEM cobrir o arquivo inteiro'}`;
  const oids = a.oids.length > 0 ? `OIDs ICP-Brasil: ${a.oids.join(', ')}` : 'OIDs ICP-Brasil não achados no texto bruto (podem estar comprimidos)';
  return `PDF de ${(a.bytes / 1024).toFixed(1)} KB, ~${a.paginas} página(s), ${assinatura}; ${oids}`;
};

/**
 * @typedef {Object} AnaliseHtml
 * @property {number} tamanho
 * @property {number} scripts
 * @property {string[]} hostsDeScript
 * @property {string[]} palavras        Palavras-chave achadas no HTML recebido.
 * @property {string[]} dadosEmbutidos  Marcas de dados embutidos (__NEXT_DATA__ etc.).
 * @property {string[]} candidatosApi   Endereços com cara de API (código trocado por {codigo}).
 */

/**
 * Marcas de uma página HTML (pura): se veio montada no servidor e por onde ela busca os dados.
 * @param {string} html
 * @param {string} codigo Código do link, para tirar dos endereços relatados.
 * @returns {AnaliseHtml}
 */
const analisarHtml = (html, codigo) => {
  const semCodigo = (texto) => (codigo ? texto.split(codigo).join('{codigo}') : texto);
  const scripts = [...html.matchAll(/<script\b([^>]*)>/gi)];
  const hosts = scripts.map((m) => (/\bsrc=["']([^"']+)["']/i.exec(m[1]) || [])[1]).filter(Boolean)
    .map((src) => (/^https?:\/\/([^/]+)/i.exec(src) || [null, '(mesmo host)'])[1]);
  const absolutos = (html.match(/https?:\/\/[a-z0-9.-]+(?:\/[A-Za-z0-9_\-./{}]*)?/gi) || [])
    .filter((u) => /api|graphql|\/v\d\//i.test(u));
  const relativos = [...html.matchAll(/["'](\/(?:api|v\d|graphql)[A-Za-z0-9_\-./{}]*)["']/gi)].map((m) => m[1]);
  return {
    tamanho: html.length,
    scripts: scripts.length,
    hostsDeScript: [...new Set(hosts)].slice(0, 10),
    palavras: DIAG.PALAVRAS_HTML.filter((p) => html.toLowerCase().includes(p.toLowerCase())),
    dadosEmbutidos: ['__NEXT_DATA__', '__NUXT__', '__INITIAL_STATE__', '__APOLLO_STATE__', 'application/ld+json']
      .filter((m) => html.includes(m)),
    candidatosApi: [...new Set([...absolutos, ...relativos].map(semCodigo))].slice(0, 12),
  };
};

/**
 * Chaves de um JSON até dois níveis (pura), para descrever a forma sem mostrar valores.
 * @param {unknown} json
 * @returns {string[]}
 */
const formaDoJson = (json) => {
  if (!json || typeof json !== 'object') return [];
  return Object.keys(json).flatMap((k) => {
    const v = json[k];
    if (v && typeof v === 'object' && !Array.isArray(v)) return [k, ...Object.keys(v).map((s) => `${k}.${s}`)];
    if (Array.isArray(v)) return [`${k}[${v.length}]`];
    return [k];
  }).slice(0, 30);
};

/* ───────────────────────── Busca HTTP com saltos visíveis ───────────────────────── */

/**
 * @typedef {Object} RespostaBuscada
 * @property {number} status
 * @property {string} tipo           Content-Type.
 * @property {string[]} hosts        Host de cada salto (sem caminho nem parâmetros).
 * @property {GoogleAppsScript.Base.Blob|null} blob
 * @property {number} ms
 */

/**
 * GET seguindo redirecionamentos à mão, para relatar por onde passou. Só HTTPS.
 * @param {string} url
 * @returns {RespostaBuscada}
 */
const buscarComSaltos = (url) => {
  const inicio = Date.now();
  const hosts = [];
  let atual = url;
  for (let salto = 0; salto <= DIAG.SALTOS_MAX; salto += 1) {
    const host = (/^https:\/\/([^/?#]+)/i.exec(atual) || [null, ''])[1].toLowerCase();
    if (!host) return { status: 0, tipo: 'salto para endereço não HTTPS', hosts, blob: null, ms: Date.now() - inicio };
    hosts.push(host);
    let resposta;
    try {
      resposta = UrlFetchApp.fetch(atual, {
        method: 'get', followRedirects: false, muteHttpExceptions: true, headers: { 'User-Agent': 'Mozilla/5.0 (diagnostico MediQuo)' },
      });
    } catch (erro) {
      return { status: 0, tipo: 'sem resposta', hosts, blob: null, ms: Date.now() - inicio };
    }
    const status = resposta.getResponseCode();
    const cabecalhos = resposta.getAllHeaders();
    const local = cabecalhos.Location || cabecalhos.location;
    if (status >= 300 && status < 400 && local) {
      atual = /^https?:\/\//i.test(local) ? local : `https://${host}${local.startsWith('/') ? '' : '/'}${local}`;
    } else {
      return {
        status, tipo: String(cabecalhos['Content-Type'] || cabecalhos['content-type'] || ''), hosts, blob: resposta.getBlob(), ms: Date.now() - inicio,
      };
    }
  }
  return { status: 0, tipo: 'redirecionamentos demais', hosts, blob: null, ms: Date.now() - inicio };
};

/**
 * Descreve o conteúdo recebido (PDF, JSON, HTML ou outro) sem mostrar valores.
 * @param {RespostaBuscada} r
 * @param {string} codigo
 * @returns {{resumo: string, tipo: 'pdf'|'json'|'html'|'outro'|'vazio', status: number, pdf?: AnalisePdf, json?: unknown,
 *   html?: AnaliseHtml, sha256?: string}}
 */
const descreverResposta = (r, codigo) => {
  const caminho = `HTTP ${r.status} em ${r.ms} ms via ${r.hosts.join(' → ')}`;
  if (!r.blob) return { resumo: `${caminho}; ${r.tipo}`, tipo: 'vazio', status: r.status };
  const bytes = r.blob.getBytes();
  const bruto = r.blob.getDataAsString('ISO-8859-1');
  if (bruto.startsWith('%PDF-')) {
    const pdf = analisarPdfBruto(bruto);
    return {
      resumo: `${caminho}; ${descreverPdf(pdf)}`, tipo: 'pdf', pdf, sha256: sha256Hex(bytes), status: r.status,
    };
  }
  const texto = r.blob.getDataAsString('UTF-8');
  try {
    const json = JSON.parse(texto);
    return {
      resumo: `${caminho}; JSON com ${formaDoJson(json).join(', ') || '(vazio)'}`, tipo: 'json', json, status: r.status,
    };
  } catch (erro) {
    // Não é JSON: segue como HTML ou outro.
  }
  if (/<html|<!doctype html/i.test(texto)) {
    const html = analisarHtml(texto, codigo);
    return {
      resumo: `${caminho}; HTML de ${(html.tamanho / 1024).toFixed(1)} KB, ${html.scripts} script(s); palavras no HTML recebido: ${html.palavras.join(', ') || 'nenhuma'}`,
      tipo: 'html',
      html,
      status: r.status,
    };
  }
  return { resumo: `${caminho}; ${r.tipo || 'tipo não informado'}, ${texto.length} caracteres`, tipo: 'outro', status: r.status };
};

/* ───────────────────────── Seções ───────────────────────── */

/**
 * Pares serviço/atendente configurados nas abas Empresas (consulta) e Alertas (lembrete).
 * @returns {Array<{rotulo: string, servico: number, atendente: number}>}
 */
const paresAgendaZapConfigurados = () => {
  const ss = planilhaConfiguracao();
  const numero = (v) => Number(somenteDigitos(v)) || 0;
  const consultas = lerCorpoAbaConfig(ss, ABAS_CONFIG.EMPRESAS)
    .filter((l) => normalizarEspacos(l[0]) !== '')
    .map((l) => ({ rotulo: `consulta ${normalizarEspacos(l[0])}`, servico: numero(l[6]), atendente: numero(l[7]) }));
  const lembretes = lerCorpoAbaConfig(ss, ABAS_CONFIG.ALERTAS)
    .filter((l) => normalizarEspacos(l[0]) !== '')
    .map((l) => ({ rotulo: `${normalizarEspacos(l[0])} ${normalizarEspacos(l[1])}`, servico: numero(l[3]), atendente: numero(l[4]) }));
  return [...consultas, ...lembretes].filter((p) => p.servico > 0 && p.atendente > 0);
};

/**
 * AgendaZap, só leitura: serviços, profissionais, formulário, datas, horários e lista recente.
 * @param {RelatorioDiag} rel
 * @returns {void}
 */
const diagnosticarAgendaZap = (rel) => {
  rel.linhas.push('— AgendaZap (só leitura)');
  const servicos = chamarAgendaZap('get', '/lista_servicos');
  if (servicos.status !== 200 || !servicos.json) {
    rel.item('❌', `GET /lista_servicos: HTTP ${servicos.status} (token, conta ou fora do ar)`);
    return;
  }
  const lista = Array.isArray(servicos.json.servicos) ? servicos.json.servicos : [];
  rel.item('✅', `GET /lista_servicos: ${lista.length} serviço(s) em ${servicos.ms} ms`);
  const pares = paresAgendaZapConfigurados();
  if (pares.length === 0) {
    rel.item('⚠️', 'Nenhum serviço configurado nas abas Empresas e Alertas. Serviços na conta:');
    lista.forEach((s) => rel.info(`${s.id} · ${s.descricao}`));
    return;
  }
  const agora = Date.now();
  const hoje = dataLocalIso(agora);
  const meses = [hoje.slice(0, 7), dataLocalIso(agora + (32 * 24 * 60 * 60 * 1000)).slice(0, 7)];
  pares.forEach((par) => {
    const servico = lista.find((s) => Number(s.id) === par.servico);
    rel.item(servico ? '✅' : '❌', `${par.rotulo}: serviço ${par.servico}${servico ? ` "${servico.descricao}"` : ' não existe na conta'}`);
    const atendentes = chamarAgendaZap('get', '/atendentes', { query: { id_servico: par.servico } });
    const doServico = atendentes.json && Array.isArray(atendentes.json.atendentes) ? atendentes.json.atendentes : [];
    const atendente = doServico.find((a) => Number(a.id) === par.atendente);
    rel.item(atendente ? '✅' : '❌', `   profissional ${par.atendente}${atendente ? ` "${atendente.descricao}"` : ' não vinculado ao serviço'} (${doServico.length} vinculado(s))`);
    const form = chamarAgendaZap('get', '/formulario', { query: { id_servico: par.servico } });
    if (form.status === 200 && form.json) {
      const campos = Array.isArray(form.json.campos) ? form.json.campos : [];
      const cpf = campos.find((c) => c && normalizarNomeComparacao(c.nome) === 'CPF');
      rel.item(cpf && form.json.campos_endereco_obrigatorios !== true ? '✅' : '❌',
        `   formulário: campo CPF ${cpf ? `id ${cpf.id}, máscara "${cpf.mascara || ''}", obrigatório ${cpf.obrigatorio}` : 'AUSENTE'}; endereço obrigatório: ${form.json.campos_endereco_obrigatorios === true ? 'SIM' : 'não'}; campos: ${campos.map((c) => c.nome).join(', ')}`);
    } else {
      rel.item('❌', `   GET /formulario: HTTP ${form.status}`);
    }
    const datas = [...new Set(meses.flatMap((mes) => datasDisponiveisAz(par.servico, par.atendente, mes) || []))].filter((d) => d >= hoje);
    rel.item(datas.length > 0 ? '✅' : '⚠️', `   datas disponíveis (este mês e o próximo): ${datas.length}${datas.length > 0 ? `, primeira ${datas[0]}` : ''}`);
    if (datas.length > 0) {
      const horarios = horariosAz(par.servico, par.atendente, datas[0]) || [];
      rel.info(`horários em ${datas[0]}: ${horarios.length}${horarios.length > 0 ? ` (${horarios[0]} a ${horarios[horarios.length - 1]})` : ''}`);
    }
    const inicio = formatarDataHoraAz(agora - (25 * 24 * 60 * 60 * 1000));
    const recentes = listarAgendamentosAz({ criado_apos: inicio, id_servico: par.servico, incluir_cancelados: 'S' });
    if (recentes === null) {
      rel.item('⚠️', '   GET /lista_agendamentos sem resposta');
    } else {
      const contar = (campo) => recentes.reduce((acc, a) => ({ ...acc, [String(a[campo])]: (acc[String(a[campo])] || 0) + 1 }), {});
      rel.info(`agendamentos criados nos últimos 25 dias: ${recentes.length}; status ${JSON.stringify(contar('status_codigo'))}; forma ${JSON.stringify(contar('forma_agendamento'))}; com hash: ${recentes.filter((a) => a.hash).length}`);
    }
  });
};

/**
 * `dd/mm/aaaa hh:mm` local (formato dos filtros do AgendaZap).
 * @param {number} instante
 * @returns {string}
 */
const formatarDataHoraAz = (instante) => {
  const p = partesLocais(instante);
  return `${doisDigitos(p.dia)}/${doisDigitos(p.mes)}/${p.ano} ${doisDigitos(p.hora)}:${doisDigitos(p.minuto)}`;
};

/**
 * PDFs enviados ao Drive: assinatura, cobertura e OIDs.
 * @param {RelatorioDiag} rel
 * @returns {Record<string, string>} Rótulo → SHA-256 do arquivo.
 */
const diagnosticarPdfsDoDrive = (rel) => {
  rel.linhas.push('— PDFs de exemplo no Drive');
  const hashes = {};
  [[DIAG.PDF_MEVO_ID, 'Atestado_e_declaracao_mevo.pdf'], [DIAG.PDF_TELE_ID, 'atestado_tele.pdf']].forEach(([prop, rotulo]) => {
    const id = propriedadeDiag(prop);
    if (!id) {
      rel.item('⚠️', `${rotulo}: defina ${prop} com o ID do arquivo no Drive`);
      return;
    }
    try {
      const blob = DriveApp.getFileById(id).getBlob();
      const analise = analisarPdfBruto(blob.getDataAsString('ISO-8859-1'));
      hashes[rotulo] = sha256Hex(blob.getBytes());
      rel.item(analise.assinaturas > 0 && analise.cobreTudo ? '✅' : 'ℹ️', `${rotulo}: ${descreverPdf(analise)}${analise.marcaMevo ? '; marca "Documento emitido via Mevo" no texto bruto' : ''}`);
    } catch (erro) {
      rel.item('❌', `${rotulo}: arquivo inacessível (${erro && erro.message})`);
    }
  });
  return hashes;
};

/**
 * Validação da Mevo pelo contrato do Validar do ITI (guia do desenvolvedor do validar.iti.gov.br):
 * GET {endereço do QR}?_format=application/validador-iti+json&_secretCode={código de acesso}
 * → JSON `{version, prescription: {signatureFiles: [{url}]}}`; 401 = código errado; 404 = não existe.
 * @param {RelatorioDiag} rel
 * @param {Record<string, string>} hashesDrive
 * @returns {void}
 */
const diagnosticarValidacaoMevo = (rel, hashesDrive) => {
  rel.linhas.push('— Mevo: validação pelo token e código de acesso');
  const token = propriedadeDiag(DIAG.MEVO_TOKEN);
  const codigo = propriedadeDiag(DIAG.MEVO_CODIGO);
  const mevo = PLATAFORMAS_PADRAO.find((p) => p.id === 'mevo');
  const base = montarUrlValidacao(mevo, token);
  if (!base || !codigo) {
    rel.item('⚠️', `defina ${DIAG.MEVO_TOKEN} e ${DIAG.MEVO_CODIGO} (impressos no PDF) para testar`);
    return;
  }
  const semCodigo = descreverResposta(buscarComSaltos(base), token);
  rel.item('ℹ️', `sem parâmetros: ${semCodigo.resumo}`);
  const comFormato = (segredo, cru) => `${base}?_format=${cru ? DIAG.FORMATO_ITI : encodeURIComponent(DIAG.FORMATO_ITI)}&_secretCode=${encodeURIComponent(segredo)}`;
  let certo = descreverResposta(buscarComSaltos(comFormato(codigo, false)), token);
  if (certo.tipo !== 'json') certo = descreverResposta(buscarComSaltos(comFormato(codigo, true)), token);
  const arquivosDe = (d) => (d.tipo === 'json' && d.json && d.json.prescription && Array.isArray(d.json.prescription.signatureFiles)
    ? d.json.prescription.signatureFiles : []);
  const arquivos = arquivosDe(certo);
  rel.item(arquivos.length > 0 ? '✅' : '❌', `com o código de acesso (formato do Validar): ${certo.resumo}`);
  arquivos.slice(0, 3).forEach((arquivo, i) => {
    const url = String(arquivo && arquivo.url || '');
    const host = (/^https:\/\/([^/?#]+)/i.exec(url) || [null, ''])[1];
    if (!host) {
      rel.item('❌', `   arquivo ${i + 1}: URL ausente ou não HTTPS`);
      return;
    }
    const pdf = descreverResposta(buscarComSaltos(url), token);
    rel.item(pdf.tipo === 'pdf' ? '✅' : '❌', `   arquivo ${i + 1} (host ${host}): ${pdf.resumo}`);
    if (pdf.sha256 && hashesDrive['Atestado_e_declaracao_mevo.pdf']) {
      const igual = pdf.sha256 === hashesDrive['Atestado_e_declaracao_mevo.pdf'];
      rel.item(igual ? '✅' : '⚠️', igual
        ? '   SHA-256 igual ao do PDF do Drive: a plataforma devolve o mesmo arquivo (camada 2 automatizável)'
        : '   SHA-256 diferente do PDF do Drive (pode ser outro documento ou nova emissão)');
    }
  });
  if (codigo !== '0000') {
    const errado = descreverResposta(buscarComSaltos(comFormato('0000', false)), token);
    const aceitou = arquivosDe(errado).length > 0;
    rel.item(aceitou ? '❌' : '✅', `com código de acesso errado (esperado 401): ${errado.resumo}${aceitou ? ' — ACEITOU código errado' : ''}`);
  }
};

/**
 * Link da Mevo: reconhecimento, `hash` e o que `re.mevosaude.com.br/{código}` devolve com e sem `hash`.
 * @param {RelatorioDiag} rel
 * @returns {void}
 */
const diagnosticarLinkMevo = (rel) => {
  rel.linhas.push('— Mevo: link');
  [[DIAG.LINK_MEVO, 'link'], [DIAG.LINK_MEVO_VENCIDO, 'link com hash vencido']].forEach(([prop, rotulo]) => {
    const texto = propriedadeDiag(prop);
    if (!texto) {
      rel.item(prop === DIAG.LINK_MEVO ? '⚠️' : 'ℹ️', `${rotulo}: defina ${prop} para testar`);
      return;
    }
    const link = reconhecerLink(texto, PLATAFORMAS_PADRAO);
    if (!link.ok || link.plataforma.id !== 'mevo') {
      rel.item('❌', `${rotulo}: não reconhecido como Mevo (${link.motivo || link.plataforma.id})`);
      return;
    }
    rel.item('✅', `${rotulo}: reconhecido como Mevo; código com ${link.codigo.length} caracteres; parâmetros descartados: ${link.descartados.join(', ') || 'nenhum'}`);
    const { hash } = link.parametros;
    if (hash) {
      const a = analisarHashMevo(hash, link.codigo, Date.now());
      rel.info(`hash: ${a.valido ? 'válido no formato' : `recusado (${a.motivo})`}${a.expiraEm ? `, expira em ${formatarInstante(a.expiraEm)}` : ''}`);
    } else {
      rel.info('link sem hash');
    }
    const semHash = descreverResposta(buscarComSaltos(montarUrlOficial(link.plataforma, link.codigo)), link.codigo);
    rel.item('ℹ️', `   sem hash: ${semHash.resumo}`);
    if (hash) {
      const comHash = descreverResposta(buscarComSaltos(montarUrlOficial(link.plataforma, link.codigo, link.parametros)), link.codigo);
      rel.item(comHash.tipo === 'pdf' || comHash.tipo === 'json' ? '✅' : 'ℹ️', `   com hash: ${comHash.resumo}`);
      if (comHash.html) rel.info(`dados embutidos: ${comHash.html.dadosEmbutidos.join(', ') || 'nenhum'}; possíveis APIs: ${comHash.html.candidatosApi.join(' | ') || 'nenhuma'}`);
    }
  });
};

/**
 * Link da Memed: o HTML que o servidor recebe vem com o texto ou só monta por JavaScript?
 * @param {RelatorioDiag} rel
 * @returns {void}
 */
const diagnosticarLinkMemed = (rel) => {
  rel.linhas.push('— Memed: link');
  const texto = propriedadeDiag(DIAG.LINK_MEMED);
  if (!texto) {
    rel.item('⚠️', `defina ${DIAG.LINK_MEMED} para testar`);
    return;
  }
  const link = reconhecerLink(texto, PLATAFORMAS_PADRAO);
  if (!link.ok || link.plataforma.id !== 'memed') {
    rel.item('❌', `não reconhecido como Memed (${link.motivo || link.plataforma.id})`);
    return;
  }
  rel.item('✅', `reconhecido como Memed; código com ${link.codigo.length} caracteres; parâmetros descartados: ${link.descartados.join(', ') || 'nenhum'}`);
  const pagina = descreverResposta(buscarComSaltos(montarUrlOficial(link.plataforma, link.codigo)), link.codigo);
  const temTexto = pagina.html && pagina.html.palavras.some((p) => ['Relatório', 'Declaro', 'CID', 'afastamento'].includes(p));
  rel.item(temTexto ? '✅' : 'ℹ️', `página: ${pagina.resumo}${pagina.html ? (temTexto ? ' (texto já vem no HTML)' : ' (texto NÃO vem no HTML: página montada por JavaScript)') : ''}`);
  if (pagina.html) {
    rel.info(`scripts de: ${pagina.html.hostsDeScript.join(', ') || 'mesmo host'}`);
    rel.info(`dados embutidos: ${pagina.html.dadosEmbutidos.join(', ') || 'nenhum'}`);
    rel.info(`possíveis APIs citadas no HTML: ${pagina.html.candidatosApi.join(' | ') || 'nenhuma'} (só relatório: nada é chamado sem sua aprovação)`);
  }
};

/**
 * OMS: autenticação, release em português, títulos CID-11 e acesso à CID-10.
 * @param {RelatorioDiag} rel
 * @returns {void}
 */
const diagnosticarOms = (rel) => {
  rel.linhas.push('— OMS (ICD-API v2)');
  try {
    obterTokenOms();
    rel.item('✅', 'token OAuth2 obtido');
  } catch (erro) {
    rel.item(erro instanceof ConfigError && /faltam/.test(erro.message) ? '⚠️' : '❌', `token: ${descreverErroMenu(erro)}`);
    return;
  }
  const releases = chamarOms('/icd/release/11/mms');
  const ultima = releases.json && typeof releases.json.latestRelease === 'string' ? releases.json.latestRelease : '';
  const releaseId = (/\/release\/11\/([^/]+)\/mms/.exec(ultima) || [null, ''])[1];
  rel.item(releaseId ? '✅' : '❌', `CID-11 MMS: HTTP ${releases.status}; release mais recente ${releaseId || 'não identificada'}`);
  if (!releaseId) return;
  ['CA40', '1E30', 'ME84.2'].forEach((codigo) => {
    const info = chamarOms(`/icd/release/11/${releaseId}/mms/codeinfo/${encodeURIComponent(codigo)}`);
    const stem = info.json && typeof info.json.stemId === 'string' ? info.json.stemId : '';
    if (!stem) {
      rel.item('❌', `codeinfo ${codigo}: HTTP ${info.status}`);
      return;
    }
    const titulo = tituloOms(chamarOms(stem).json);
    rel.item(titulo && titulo.idioma === 'pt' ? '✅' : '⚠️', `CID-11 ${codigo}: "${titulo ? titulo.texto : '(sem título)'}" [${titulo ? titulo.idioma : '?'}]`);
  });
  const cid10 = chamarOms('/icd/release/10/2019/J11');
  const titulo10 = tituloOms(cid10.json);
  rel.item(cid10.status === 200 ? '✅' : '⚠️', `CID-10 J11 (release 2019): HTTP ${cid10.status}${titulo10 ? `, título em [${titulo10.idioma}]` : ''}`);
  rel.info('correspondência CID-10 → CID-11: não há rota de mapeamento na documentação da ICD-API v2 consultada; a OMS publica as tabelas de mapeamento como arquivo ("ICD-10 / ICD-11 mapping tables", no navegador da CID-11). A proposta é gerar a tabela estática a partir desse arquivo');
};

/**
 * Tamanho real do índice `cad:` e da lista comprimida de uma empresa, com dados sintéticos.
 * @param {RelatorioDiag} rel
 * @returns {void}
 */
const diagnosticarTamanhosDeCache = (rel) => {
  rel.linhas.push('— Cache: tamanhos com dados sintéticos (1.000 colaboradores, 3.600 casos = 1 ano; IDs aleatórios)');
  const cpf = (i) => String(10000000000 + (i * 7919)).slice(0, 11);
  const indice = Array.from({ length: 1000 }, (_, i) => [cpf(i), i + 2]).reduce((acc, [c, l]) => ({ ...acc, [c]: l }), {});
  const bytesIndice = bytesDeTexto(JSON.stringify(indice));
  rel.item(bytesIndice <= CACHE_LIMITES.VALOR_MAX_BYTES ? '✅' : '❌', `índice cad: CPF → linha: ${Math.round(bytesIndice / 1024)} KB (limite 100 KB por chave)`);
  const ids = Array.from({ length: 1000 }, () => Utilities.getUuid());
  const colaboradores = ids.map((id, i) => [id, `Nome${(i * 7919) % 997} Sobrenome${(i * 104729) % 991} Silva`, `Unidade ${i % 4}`, 1, 1704067200000 + (i * 86400)]);
  const casos = Array.from({ length: 3600 }, (_, i) => [Utilities.getUuid(), ids[i % 1000], 'CONCLUIDO', 1704067200000 + (i * 3607),
    `J${10 + (i % 80)}.${i % 9}`, 1 + (i % 9), 1704067200000 + (i * 86400), 1704326400000 + (i * 86400), 'NAO_CONFERIDO', 'NAO',
    1704153600000 + (i * 977), 1704240000000 + (i * 1313), `2027-${String(i).padStart(4, '0')}`]);
  const { partes, bytesJson, charsBase64 } = comprimirEmPartes({ colaboradores, casos });
  rel.item(partes.length <= CACHE_LIMITES.PARTES_MAX ? '✅' : '❌', `lista do painel: JSON ${Math.round(bytesJson / 1024)} KB → gzip+base64 ${Math.round(charsBase64 / 1024)} KB em ${partes.length} parte(s) de até 90 KB (limite ${CACHE_LIMITES.PARTES_MAX})`);
};

/* ───────────────────────── Entrada ───────────────────────── */

/**
 * Diagnóstico das integrações, só leitura. Selecione no editor e clique em Executar (ou pelo menu).
 * @returns {string[]} Relatório (também no registro de execução).
 */
function diagnosticarIntegracoes() {
  const inicio = Date.now();
  const cid = Utilities.getUuid();
  const rel = novoRelatorio();
  rel.linhas.push(`Diagnóstico das integrações · versão ${VERSAO_BACKEND} · ${formatarInstante(inicio)}`);
  const secoes = [
    ['AgendaZap', () => diagnosticarAgendaZap(rel)],
    ['PDFs', () => diagnosticarValidacaoMevo(rel, diagnosticarPdfsDoDrive(rel))],
    ['Mevo', () => diagnosticarLinkMevo(rel)],
    ['Memed', () => diagnosticarLinkMemed(rel)],
    ['OMS', () => diagnosticarOms(rel)],
    ['Cache', () => diagnosticarTamanhosDeCache(rel)],
  ];
  const resultados = secoes.map(([nome, executar]) => {
    const antes = rel.linhas.length;
    try {
      executar();
    } catch (erro) {
      rel.item('❌', `${nome}: ${descreverErroMenu(erro)}`);
      logErroTecnico('diagnostico', nome, erro, { cid });
    }
    const novas = rel.linhas.slice(antes);
    return { nome, erros: novas.filter((l) => l.startsWith('❌')).length };
  });
  rel.linhas.push(`Concluído em ${Math.round((Date.now() - inicio) / 1000)} s`);
  try {
    const config = obterConfig();
    resultados.forEach((r) => registrarIntegracao(config, {
      cid, instante: Date.now(), sistema: r.nome, rota: 'diagnosticarIntegracoes', status: 0, ms: Date.now() - inicio,
      tentativas: 1, resultado: r.erros === 0 ? 'sem ❌' : `${r.erros} ❌`, erro: '',
    }));
  } catch (erro) {
    logErroTecnico('diagnostico', 'sem registro em Integracoes', erro, { cid });
  }
  rel.linhas.forEach((linha) => console.log(linha));
  return rel.linhas;
}
