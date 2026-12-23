/**
 * @file GERADO por tools/gerar-regras-gs.mjs a partir de assets/js/atestado/regras.js.
 * Não edite este arquivo: mude o regras.js e rode `node tools/gerar-regras-gs.mjs`.
 *
 * Regras de leitura do atestado (prompt 8.0 a 8.3), as mesmas do navegador, expostas ao Apps Script
 * como `REGRAS_ATESTADO`. O servidor usa para ler o conteúdo de um link (HTML ou JSON) e barrar a
 * declaração que ele mesmo leu (D1), e para comparar o emissor com a aba Médicos MediQuo (8.3).
 */

/* eslint-disable */
const REGRAS_ATESTADO = (() => {
  /**
   * @file Regras de leitura do atestado (prompt 8.0 a 8.3; especificação 3.3, D23, D24, D27).
   *
   * Um único código para o navegador e para o servidor: este módulo é importado pelas telas e pela
   * `/teste/`, e o Apps Script recebe uma cópia gerada em `apps-script/36_RegrasAtestado.gs` por
   * `tools/gerar-regras-gs.mjs` (o arquivo gerado não é editado à mão). Por isso aqui só há funções
   * puras sobre texto: sem import, sem DOM, sem serviço do Google, sem `?.`.
   *
   * O que decide o tipo é o conteúdo de cada página, nunca a palavra "declaro" nem o CID (D24):
   *   - sinal de afastamento (repouso, afastamento, "por N dias") → atestado, mesmo com frase de
   *     comparecimento na mesma página ("Esteve sob cuidados profissionais no dia…" da Mevo);
   *   - faixa de horário de atendimento, "compareceu" ou título de declaração → declaração;
   *   - título "Atestado Médico" sem outro sinal → atestado; nada → indefinido.
   * Havendo atestado em qualquer página, o documento é atestado. O metadado ICP-Brasil de tipo
   * (`2.16.76.1.12.1.2`) só confirma: num arquivo sem página de atestado, deixa o documento indefinido.
   * "Declaração com segurança" (a única que o servidor barra, e só num link que ele mesmo leu) exige
   * texto digital, nenhuma página de atestado e, em toda página, título de declaração ou faixa de horário.
   *
   * O título não depende da ordem do texto (na Mevo ele sai no fim): é uma linha inteira igual a
   * "Atestado Médico" ou "Declaração de Comparecimento". O CID só é lido depois de um rótulo ("CID",
   * "CID-10", "CID.10:", "C.I.D."), o que afasta os falsos positivos (CRM, CEP, token, telefone).
   * Campo não achado fica `null` ("não lido"): a médica confere e corrige (prompt 8 e 9).
   */

  /**
   * @typedef {'atestado'|'declaracao'|'indefinido'} TipoDocumento
   * @typedef {'texto'|'ocr'|'servidor'} MetodoPagina
   * @typedef {'texto'|'ocr'|'misto'|'servidor'} MetodoLeitura
   */

  /**
   * @typedef {Object} PaginaLida
   * @property {string} texto
   * @property {MetodoPagina} metodo
   * @property {number} confianca  0 a 100 (texto digital = 100).
   */

  /**
   * @typedef {Object} MetadadosIcp
   * @property {string} tipoOid        Ex.: '2.16.76.1.12.1.2' ('' sem metadado de tipo).
   * @property {string} tipoTexto      Ex.: 'Atestado médico'.
   * @property {string} crm            Só dígitos ('' sem metadado).
   * @property {string} uf             Duas letras ('' sem metadado).
   * @property {string} especialidade
   */

  /**
   * @typedef {Object} Emissor
   * @property {string} nome          Sem "Dr.", "Dra." ou "Dr(a).".
   * @property {''|'CRM'|'CRO'} registroTipo
   * @property {string} registro      Só dígitos.
   * @property {string} uf
   * @property {'metadados'|'texto'|''} fonte  De onde veio o registro.
   */

  /**
   * @typedef {Object} Campo
   * @property {unknown} valor        `null` = não lido.
   * @property {MetodoLeitura|''} metodo
   * @property {number} confianca
   */

  /**
   * @typedef {Object} PacienteLido
   * @property {string} nome
   * @property {string} cpf           Só dígitos ('' se não lido). Só para comparar: nunca é gravado.
   * @property {string} nascimento    `aaaa-mm-dd` ('' se não lido). Só para comparar: nunca é gravado.
   */

  /**
   * @typedef {Object} ChavesDocumento
   * @property {string} plataforma    'mevo', 'memed' ou ''.
   * @property {string} token         Token impresso (Mevo) ou ''.
   * @property {string} codigo        Código de acesso (Mevo) ou ''.
   */

  /**
   * @typedef {Object} LeituraAtestado
   * @property {string} plataforma
   * @property {TipoDocumento} tipo
   * @property {boolean} declaracaoSegura
   * @property {Array<{tipo: TipoDocumento, metodo: MetodoPagina, confianca: number}>} paginas
   * @property {MetodoLeitura} metodo
   * @property {MetadadosIcp|null} metadados
   * @property {{cid: Campo, dias: Campo, inicio: Campo, fim: Campo, emissao: Campo, emissor: Campo}} campos
   * @property {boolean|null} registroConfere   CRM e UF do texto iguais aos dos metadados (`null` sem os dois).
   * @property {PacienteLido} paciente
   * @property {ChavesDocumento} chaves
   */

  /** Versão do formato gravado na coluna "Leitura (JSON)". */
  const VERSAO_LEITURA = 1;

  /** Abaixo disso a página é tratada como digitalizada (decisão pela quantidade de texto, não pela imagem). */
  const MIN_CARACTERES_TEXTO = 80;

  /** UFs aceitas no registro do emissor. */
  const UFS = Object.freeze([
    'AC', 'AL', 'AM', 'AP', 'BA', 'CE', 'DF', 'ES', 'GO', 'MA', 'MG', 'MS', 'MT', 'PA', 'PB', 'PE', 'PI', 'PR',
    'RJ', 'RN', 'RO', 'RR', 'RS', 'SC', 'SE', 'SP', 'TO',
  ]);

  /** OIDs ICP-Brasil lidos dos metadados do PDF (D27). */
  const OIDS_ICP = Object.freeze({
    TIPO_PREFIXO: '2.16.76.1.12.1.',
    TIPO_ATESTADO: '2.16.76.1.12.1.2',
    CRM: '2.16.76.1.4.2.2.1',
    UF: '2.16.76.1.4.2.2.2',
    ESPECIALIDADE: '2.16.76.1.4.2.2.3',
  });

  /** Formatos de CID aceitos (código já em maiúsculas, com ponto). */
  const PADROES_CID = Object.freeze({
    CID10: /^[A-Z][0-9]{2}(?:\.[0-9A-Z]{1,2})?$/,
    CID11: /^[0-9A-HJ-NP-Z][A-HJ-NP-Z][0-9][0-9A-HJ-NP-Z](?:\.[0-9A-HJ-NP-Z]{1,2})?$/,
  });

  const MESES = Object.freeze({
    janeiro: 1, fevereiro: 2, marco: 3, abril: 4, maio: 5, junho: 6, julho: 7, agosto: 8, setembro: 9, outubro: 10, novembro: 11, dezembro: 12,
  });

  const NUMEROS_EXTENSO = Object.freeze({
    um: 1, uma: 1, dois: 2, duas: 2, tres: 3, quatro: 4, cinco: 5, seis: 6, sete: 7, oito: 8, nove: 9, dez: 10, onze: 11, doze: 12,
    treze: 13, quatorze: 14, catorze: 14, quinze: 15, dezesseis: 16, dezessete: 17, dezoito: 18, dezenove: 19, vinte: 20, trinta: 30,
    quarenta: 40, sessenta: 60, noventa: 90,
  });

  /* ───────────────────────── Texto ───────────────────────── */

  /**
   * Sem acento, minúsculas, espaços simples em cada linha (as quebras de linha ficam).
   * @param {unknown} texto
   * @returns {string}
   */
  const textoComparavel = (texto) => String(texto === null || texto === undefined ? '' : texto)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/\r/g, '')
    .split('\n')
    .map((linha) => linha.replace(/[ \t\u00a0]+/g, ' ').trim())
    .join('\n');

  /**
   * Espaços simples e sem acento, preservando maiúsculas (para nomes).
   * @param {unknown} texto
   * @returns {string}
   */
  const semAcento = (texto) => String(texto === null || texto === undefined ? '' : texto)
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '');

  /**
   * Quantidade de letras e números (mede se a página tem texto de verdade).
   * @param {string} texto
   * @returns {number}
   */
  const contarCaracteres = (texto) => semAcento(texto).replace(/[^A-Za-z0-9]/g, '').length;

  /**
   * Data `dd/mm/aaaa` (ou `dd/mm/aa`) → `aaaa-mm-dd`, conferindo o calendário. Ano de 2 dígitos vira 20aa.
   * @param {string} dia
   * @param {string} mes
   * @param {string} ano
   * @returns {string} '' se inválida.
   */
  const dataIso = (dia, mes, ano) => {
    const a = ano.length === 2 ? `20${ano}` : ano;
    if (!/^\d{4}$/.test(a)) return '';
    const d = Number(dia);
    const m = Number(mes);
    const data = new Date(Date.UTC(Number(a), m - 1, d));
    if (data.getUTCFullYear() !== Number(a) || data.getUTCMonth() !== m - 1 || data.getUTCDate() !== d) return '';
    return `${a}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
  };

  /**
   * `dd/mm/aaaa` → ISO.
   * @param {string} texto
   * @returns {string} '' se não for data.
   */
  const isoDeBr = (texto) => {
    const m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2}|\d{4})$/.exec(String(texto).trim());
    return m ? dataIso(m[1], m[2], m[3]) : '';
  };

  /**
   * Soma dias a uma data ISO.
   * @param {string} iso
   * @param {number} dias
   * @returns {string}
   */
  const somarDias = (iso, dias) => {
    const [a, m, d] = iso.split('-').map(Number);
    return new Date(Date.UTC(a, m - 1, d + dias)).toISOString().slice(0, 10);
  };

  /**
   * Dias corridos de `de` até `ate`, contando os dois.
   * @param {string} de
   * @param {string} ate
   * @returns {number}
   */
  const diasEntre = (de, ate) => Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86400000) + 1;

  /* ───────────────────────── Plataforma e metadados ───────────────────────── */

  /**
   * Metadados ICP-Brasil a partir do dicionário de informações do PDF (`getMetadata().info.Custom`
   * do pdf.js, ou o próprio `info`). Só os OIDs conhecidos; o resto é ignorado.
   * @param {Record<string, unknown>|null|undefined} info
   * @returns {MetadadosIcp|null} `null` sem nenhum OID ICP-Brasil.
   */
  const lerMetadadosIcp = (info) => {
    if (!info || typeof info !== 'object') return null;
    const fonte = info.Custom && typeof info.Custom === 'object' ? Object.assign({}, info, info.Custom) : info;
    const texto = (chave) => (typeof fonte[chave] === 'string' ? fonte[chave].trim().slice(0, 80) : '');
    const tipoOid = Object.keys(fonte).filter((k) => k.indexOf(OIDS_ICP.TIPO_PREFIXO) === 0 && /^[0-9.]{1,40}$/.test(k)).sort()[0] || '';
    const crm = texto(OIDS_ICP.CRM).replace(/\D/g, '').slice(0, 8);
    const uf = texto(OIDS_ICP.UF).toUpperCase();
    const especialidade = texto(OIDS_ICP.ESPECIALIDADE);
    if (!tipoOid && !crm && !uf) return null;
    return {
      tipoOid, tipoTexto: tipoOid ? texto(tipoOid) : '', crm, uf: UFS.indexOf(uf) >= 0 ? uf : '', especialidade,
    };
  };

  /**
   * O metadado de tipo diz "atestado"?
   * @param {MetadadosIcp|null} meta
   * @returns {boolean}
   */
  const metadadoDizAtestado = (meta) => Boolean(meta && (meta.tipoOid === OIDS_ICP.TIPO_ATESTADO || /atestado/.test(textoComparavel(meta.tipoTexto))));

  /**
   * Plataforma emissora pelos sinais do conteúdo (8.0, passo 2): só indício; plataforma
   * desconhecida não é erro ("outra ou papel").
   * @param {string} texto Texto de todas as páginas.
   * @param {string[]} [links] Endereços achados no texto e nas anotações de link.
   * @returns {string} 'mevo', 'memed' ou ''.
   */
  const reconhecerPlataformaPorConteudo = (texto, links = []) => {
    const t = textoComparavel(texto);
    const hosts = links.map((l) => (/^https?:\/\/([^/?#:]+)/i.exec(String(l)) || [null, ''])[1].toLowerCase());
    if (/documento emitido via\s+mevo/.test(t) || hosts.some((h) => /(^|\.)(mevosaude\.com\.br|nexodata\.com\.br)$/.test(h))) return 'mevo';
    if (/\bmemed\b/.test(t) || hosts.some((h) => /(^|\.)memed\.com\.br$/.test(h))) return 'memed';
    return '';
  };

  /* ───────────────────────── Tipo por página ───────────────────────── */

  /** Frases (em texto comparável) que indicam afastamento. */
  const SINAIS_AFASTAMENTO = Object.freeze([
    /\bafastamento\b/,
    /\bafastad[oa]s?\b/,
    /\b(?:se )?afastar(?:-se)?\b/,
    /\brepouso\b/,
    /\bdispensad[oa] d[ae]s? (?:suas )?atividades\b/,
    /\bimpossibilitad[oa] de (?:trabalhar|exercer)\b/,
    /\blicenca medica\b/,
    /\b(?:por|durante)\s+(?:o periodo de\s+)?\d{1,3}\s*(?:\([a-z ]+\)\s*)?dias?\b/,
    /\b\d{1,3}\s*\([a-z ]+\)\s*dias?\b/,
    /\b(?:por|durante)\s+(?:um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|quinze|vinte|trinta)\s+dias?\b/,
    /\b\d{1,3}\s*dia\(s\)/,
    /\b(?:por|durante)\s+\d{1,3}\s*(?:h|hs|horas)\b/,
  ]);

  /** Faixa de horário de atendimento ("das 08:30 às 09:30"). */
  const FAIXA_HORARIO = /\bdas?\s+\d{1,2}\s*(?::|h)\s*\d{2}\s*(?:h|hs|horas)?\s*(?:as|a|ate)\s+\d{1,2}\s*(?::|h)\s*\d{2}/;

  /** Frases de comparecimento (sem afastamento, indicam declaração). */
  const SINAIS_COMPARECIMENTO = Object.freeze([FAIXA_HORARIO, /\bcompareceu\b/, /\bcomparecimento\b/]);

  /**
   * Título da página, como linha inteira (não depende da ordem do texto).
   * @param {string} t Texto comparável.
   * @returns {''|'atestado'|'declaracao'}
   */
  const tituloDaPagina = (t) => {
    const linhas = t.split('\n');
    if (linhas.some((l) => /^declaracao de comparecimento$/.test(l) || /^declaracao$/.test(l))) return 'declaracao';
    if (linhas.some((l) => /^atestado(?: medico| odontologico)?$/.test(l))) return 'atestado';
    return '';
  };

  /**
   * @typedef {Object} TipoDaPagina
   * @property {TipoDocumento} tipo
   * @property {boolean} afastamento
   * @property {boolean} comparecimento
   * @property {boolean} faixaHorario
   * @property {''|'atestado'|'declaracao'} titulo
   */

  /**
   * Tipo de uma página pelo conteúdo (8.1). Sinal de afastamento prevalece; CID não conta (D24).
   * @param {string} texto
   * @returns {TipoDaPagina}
   */
  const classificarPagina = (texto) => {
    const t = textoComparavel(texto);
    const corrido = t.replace(/\n/g, ' ');
    const afastamento = SINAIS_AFASTAMENTO.some((r) => r.test(corrido));
    const faixaHorario = FAIXA_HORARIO.test(corrido);
    const titulo = tituloDaPagina(t);
    const comparecimento = titulo === 'declaracao' || SINAIS_COMPARECIMENTO.some((r) => r.test(corrido));
    let tipo = 'indefinido';
    if (afastamento) tipo = 'atestado';
    else if (comparecimento) tipo = 'declaracao';
    else if (titulo === 'atestado') tipo = 'atestado';
    return {
      tipo, afastamento, comparecimento, faixaHorario, titulo,
    };
  };

  /**
   * Tipo do documento a partir das páginas (8.1).
   * @param {Array<TipoDaPagina & {metodo: MetodoPagina}>} paginas
   * @param {MetadadosIcp|null} meta
   * @returns {{tipo: TipoDocumento, declaracaoSegura: boolean}}
   */
  const classificarDocumento = (paginas, meta) => {
    const comTexto = paginas.filter((p) => p.tipo !== 'indefinido' || p.titulo !== '');
    if (paginas.some((p) => p.tipo === 'atestado')) return { tipo: 'atestado', declaracaoSegura: false };
    const soDeclaracao = comTexto.length > 0 && comTexto.every((p) => p.tipo === 'declaracao');
    if (!soDeclaracao) return { tipo: 'indefinido', declaracaoSegura: false };
    if (metadadoDizAtestado(meta)) return { tipo: 'indefinido', declaracaoSegura: false };
    const segura = paginas.every((p) => p.metodo !== 'ocr')
      && comTexto.every((p) => p.titulo === 'declaracao' || p.faixaHorario);
    return { tipo: 'declaracao', declaracaoSegura: segura };
  };

  /* ───────────────────────── Campos ───────────────────────── */

  /**
   * Normaliza um código lido: maiúsculas, `O` no lugar de zero onde é número no CID-10 não é trocado.
   * CID-10 sem ponto com 4 caracteres (`M545`) ganha o ponto.
   * @param {string} bruto
   * @returns {{codigo: string, versao: '10'|'11'}|null}
   */
  const normalizarCid = (bruto) => {
    let c = String(bruto || '').toUpperCase().replace(/\s+/g, '').replace(/[,;.:]+$/, '');
    if (/^[A-Z][0-9]{3}$/.test(c)) c = `${c.slice(0, 3)}.${c.slice(3)}`;
    if (PADROES_CID.CID10.test(c)) return { codigo: c, versao: '10' };
    if (PADROES_CID.CID11.test(c)) return { codigo: c, versao: '11' };
    return null;
  };

  /**
   * CIDs depois de um rótulo "CID" (com ou sem ponto, "-10", "10", "-11"): um ou mais, separados por
   * vírgula, barra, ponto e vírgula ou "e". Aceita CID-10 e CID-11, maiúsculo ou minúsculo.
   * @param {string} texto
   * @returns {Array<{codigo: string, versao: '10'|'11'}>}
   */
  const extrairCids = (texto) => {
    const t = semAcento(texto).replace(/\r/g, '');
    const rotulo = /\bC\.?\s?I\.?\s?D\.?(?:\s*[-.]?\s*1[01])?\s*(?:[:\-=]|\s)\s*((?:[A-Za-z0-9]{3,4}(?:\.[A-Za-z0-9]{1,2})?\s*(?:,|;|\/|\be\b|\s)\s*){0,4}[A-Za-z0-9]{3,4}(?:\.[A-Za-z0-9]{1,2})?)/gi;
    const achados = [];
    let m = rotulo.exec(t);
    while (m !== null) {
      m[1].split(/\s*(?:,|;|\/|\be\b|\s)\s*/).forEach((parte) => {
        const cid = normalizarCid(parte);
        if (cid && !achados.some((a) => a.codigo === cid.codigo)) achados.push(cid);
      });
      m = rotulo.exec(t);
    }
    return achados.slice(0, 5);
  };

  /**
   * Número escrito em algarismos ou por extenso (até "noventa").
   * @param {string} texto
   * @returns {number|null}
   */
  const numeroDe = (texto) => {
    if (/^\d{1,3}$/.test(texto)) return Number(texto);
    return Object.prototype.hasOwnProperty.call(NUMEROS_EXTENSO, texto) ? NUMEROS_EXTENSO[texto] : null;
  };

  /**
   * Primeira data `dd/mm/aaaa` de um trecho.
   * @param {string} trecho
   * @returns {string}
   */
  const primeiraData = (trecho) => {
    const m = /(\d{1,2})\/(\d{1,2})\/(\d{4}|\d{2})\b/.exec(trecho);
    return m ? dataIso(m[1], m[2], m[3]) : '';
  };

  /**
   * Data de emissão: "Emissão: dd/mm/aaaa", "Data: dd/mm/aaaa", "Assinado … em dd/mm/aaaa" ou
   * "{cidade}, dd de {mês} de aaaa".
   * @param {string} texto
   * @returns {string} ISO ou ''.
   */
  const extrairEmissao = (texto) => {
    const t = textoComparavel(texto).replace(/\n/g, ' ');
    const rotulada = /\b(?:emissao|data de emissao|emitido em|data)\s*:\s*(\d{1,2}\/\d{1,2}\/\d{2,4})/.exec(t)
      || /\bassinado digitalmente[^.]{0,200}?\bem\s+(\d{1,2}\/\d{1,2}\/\d{4})/.exec(t);
    if (rotulada) return isoDeBr(rotulada[1]);
    const extenso = /\b(\d{1,2})\s+de\s+(janeiro|fevereiro|marco|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s+de\s+(\d{4})\b/.exec(t);
    return extenso ? dataIso(extenso[1], String(MESES[extenso[2]]), extenso[3]) : '';
  };

  /**
   * @typedef {Object} Periodo
   * @property {number|null} dias
   * @property {string} inicio  ISO ou ''.
   * @property {string} fim     ISO ou ''.
   */

  /**
   * Dias, início e fim do afastamento (8.0, tabela de campos). Exemplos aceitos: "a partir de hoje
   * (dd/mm/aaaa) por N dia(s)" (Mevo), "permanecer em repouso hoje (dd/mm/aaaa)" (1 dia), "no dia
   * dd/mm/aaaa, necessitando do afastamento … por 1 (um) dia" (Memed), "por 03 dias", "3 (três)
   * dias", "por dois dias", "48 horas", "de 10/12 a 12/12", "a partir desta data".
   * @param {string} texto  Texto das páginas de atestado.
   * @param {string} emissao ISO da emissão ('' se não lida): ano das datas sem ano e "desta data".
   * @returns {Periodo}
   */
  const extrairPeriodo = (texto, emissao) => {
    const t = textoComparavel(texto).replace(/\n/g, ' ');
    const anoPadrao = (emissao || primeiraData(t) || '').slice(0, 4);
    const dataCurta = (s) => {
      const m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}|\d{4}))?$/.exec(s);
      if (!m) return '';
      return m[3] ? dataIso(m[1], m[2], m[3]) : (anoPadrao ? dataIso(m[1], m[2], anoPadrao) : '');
    };
    const montar = (dias, inicio) => {
      if (dias === null || dias < 1 || dias > 365) return { dias: null, inicio: inicio || '', fim: '' };
      return { dias, inicio: inicio || '', fim: inicio ? somarDias(inicio, dias - 1) : '' };
    };
    const mevo = /a partir de hoje\s*\((\d{1,2}\/\d{1,2}\/\d{4})\)\s*por\s+(\d{1,3})\s*dias?(?:\(s\))?/.exec(t);
    if (mevo) return montar(Number(mevo[2]), isoDeBr(mevo[1]));
    const intervalo = /\b(?:de|do dia|no periodo de)\s+(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\s+(?:a|ate|ao dia)\s+(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\b/.exec(t);
    if (intervalo && /afast|repouso|atestad|licenca|dias?/.test(t)) {
      const de = dataCurta(intervalo[1]);
      const ate = dataCurta(intervalo[2]);
      if (de && ate && ate >= de) return { dias: diasEntre(de, ate), inicio: de, fim: ate };
    }
    const hoje = /repouso\s+(?:no dia de\s+)?hoje\s*\((\d{1,2}\/\d{1,2}\/\d{4})\)/.exec(t);
    const quantidade = /\b(?:por|durante)\s+(?:o periodo de\s+)?(\d{1,3}|[a-z]+)\s*(?:\(\s*([a-z ]+?)\s*\))?\s*dias?\b/.exec(t)
      || /\b(\d{1,3})\s*\(\s*[a-z ]+?\s*\)\s*dias?\b/.exec(t)
      || /\b(\d{1,3})\s*dia\(s\)/.exec(t);
    const horas = /\b(?:por|durante)\s+(\d{1,3})\s*(?:h|hs|horas)\b/.exec(t);
    let dias = null;
    if (quantidade) dias = numeroDe(quantidade[1]);
    if (dias === null && horas) dias = Math.max(1, Math.ceil(Number(horas[1]) / 24));
    if (dias === null && hoje) dias = 1;
    if (dias === null && /\brepouso\s+(?:no dia de\s+)?hoje\b/.test(t)) dias = 1;
    let inicio = hoje ? isoDeBr(hoje[1]) : '';
    if (!inicio) {
      const aPartir = /\ba partir de\s+(?:hoje\s*)?\(?(\d{1,2}\/\d{1,2}(?:\/\d{2,4})?)\)?/.exec(t);
      if (aPartir) inicio = dataCurta(aPartir[1]);
    }
    if (!inicio && /\ba partir (?:desta|da presente) data\b|\ba partir de hoje\b/.test(t)) inicio = emissao || '';
    if (!inicio && dias !== null) {
      const noDia = /\b(?:no dia|em)\s+(\d{1,2}\/\d{1,2}\/\d{2,4})[^.]{0,120}?(?:afast|repouso)/.exec(t);
      if (noDia) inicio = isoDeBr(noDia[1]);
    }
    return montar(dias, inicio);
  };

  /**
   * Nome sem tratamento ("Dr.", "Dra.", "Dr(a).") e com espaços simples.
   * @param {string} nome
   * @returns {string}
   */
  const limparNome = (nome) => String(nome || '')
    .replace(/\bDr\s*\(\s*a\s*\)\s*\.?/gi, '')
    .replace(/\b(?:Dra|Dr|Sra|Sr)\s*\.?(?:\s*\(\s*a\s*\)\s*\.?)?(?=\s)/gi, '')
    .replace(/[|]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);

  /**
   * Registro do emissor no texto: "CRM 123456 SP", "CRM-MG 12345", "CRM/SP: 1234", "CRM: 12345/MG", "CRO-SP 1234".
   * @param {string} texto
   * @returns {{registroTipo: ''|'CRM'|'CRO', registro: string, uf: string}}
   */
  const extrairRegistro = (texto) => {
    const t = semAcento(texto).toUpperCase().replace(/\n/g, ' ');
    const ufs = UFS.join('|');
    const antes = new RegExp(`\\b(CRM|CRO)\\s*[-/]?\\s*(${ufs})\\s*[:\\-/]?\\s*(?:N[O°º.]?\\s*)?(\\d{3,7})\\b`).exec(t);
    if (antes) return { registroTipo: /** @type {'CRM'|'CRO'} */ (antes[1]), registro: antes[3], uf: antes[2] };
    const depois = new RegExp(`\\b(CRM|CRO)\\s*[:\\-]?\\s*(?:N[O°º.]?\\s*)?(\\d{3,7})(?:\\s*[-/]?\\s*(${ufs})\\b)?`).exec(t);
    if (depois) return { registroTipo: /** @type {'CRM'|'CRO'} */ (depois[1]), registro: depois[2], uf: depois[3] || '' };
    return { registroTipo: '', registro: '', uf: '' };
  };

  /**
   * Nome do emissor: "Dr(a). NOME | CRM …" (Mevo), "Receita enviada por\nDr. Nome" (Memed),
   * "Dr. Nome - CRM …" ou "Dra. Nome" numa linha própria.
   * @param {string} texto
   * @returns {string}
   */
  const extrairNomeEmissor = (texto) => {
    const t = String(texto || '').replace(/\r/g, '');
    const letras = "A-Za-zÀ-ÖØ-öø-ÿ'";
    const memed = new RegExp(`receita enviada por\\s*\\n?\\s*((?:Dra?\\.?\\s*(?:\\(a\\)\\.?)?\\s*)?[${letras}][${letras} .]{3,100})`, 'i').exec(t);
    if (memed) return limparNome(memed[1].split('\n')[0]);
    const comRegistro = new RegExp(`Dr\\s*(?:\\(\\s*a\\s*\\)|a)?\\s*\\.?\\s+([${letras}][${letras} ]{3,100}?)\\s*(?:\\||-|,)?\\s*\\b(?:CRM|CRO)\\b`, 'i').exec(t);
    if (comRegistro) return limparNome(comRegistro[1]);
    const linha = new RegExp(`^\\s*Dr\\s*(?:\\(\\s*a\\s*\\)|a)?\\s*\\.\\s*([${letras}][${letras} ]{3,100})\\s*$`, 'im').exec(t);
    return linha ? limparNome(linha[1]) : '';
  };

  /**
   * Paciente, só para comparar com o cadastro (nunca gravado): nome, CPF e nascimento.
   * Mevo: "Paciente:" / "CPF do Paciente:" / "Nascimento:" no cabeçalho. Memed: "o(a) Sr. Nome,
   * portador(a) do CPF 00000000000". Declarações: "o(a) paciente Nome esteve".
   * @param {string} texto
   * @returns {PacienteLido}
   */
  const extrairPaciente = (texto) => {
    const t = String(texto || '').replace(/\r/g, '');
    const letras = "A-Za-zÀ-ÖØ-öø-ÿ'";
    const rotulado = new RegExp(`\\bPaciente\\s*:\\s*\\n?\\s*([${letras}][${letras} ]{3,100})`, 'i').exec(t);
    const memed = new RegExp(`o\\(a\\)\\s+Sra?\\.?(?:\\s*\\(a\\)\\.?)?\\s+([${letras}][${letras} ]{3,100}?)\\s*,\\s*portador`, 'i').exec(t);
    const corrido = new RegExp(`o\\(a\\)\\s+paciente\\s+([${letras}][${letras} ]{3,100}?)\\s+(?:esteve|foi|compareceu|necessita)`, 'i').exec(t);
    const achado = rotulado || memed || corrido;
    const cpf = /\bCPF(?:\s+do\s+paciente)?\s*:?\s*\n?\s*(\d{3}\.?\d{3}\.?\d{3}-?\d{2})\b/i.exec(t);
    const nasc = /\bNascimento\s*:?\s*\n?\s*(\d{1,2}\/\d{1,2}\/\d{4})/i.exec(t);
    return {
      nome: achado ? limparNome(achado[1].split('\n')[0]) : '',
      cpf: cpf ? cpf[1].replace(/\D/g, '') : '',
      nascimento: nasc ? isoDeBr(nasc[1]) : '',
    };
  };

  /**
   * Chaves de validação impressas (Mevo): token e código de acesso. Um só de cada por arquivo.
   * @param {string} texto
   * @param {string} plataforma
   * @returns {ChavesDocumento}
   */
  const extrairChaves = (texto, plataforma) => {
    const t = textoComparavel(texto).replace(/\n/g, ' ');
    if (plataforma !== 'mevo') return { plataforma, token: '', codigo: '' };
    const token = /\btoken\s*:?\s*(\d{6,20})\b/.exec(t);
    const codigo = /\bcodigo de acesso\s*(?:e|eh)?\s*:?\s*(\d{4,8})\b/.exec(t);
    return { plataforma, token: token ? token[1] : '', codigo: codigo ? codigo[1] : '' };
  };

  /* ───────────────────────── Leitura completa ───────────────────────── */

  /**
   * Campo lido, com o método e a confiança das páginas de onde veio.
   * @param {unknown} valor
   * @param {Array<{metodo: MetodoPagina, confianca: number}>} origem
   * @returns {Campo}
   */
  const campo = (valor, origem) => {
    const vazio = valor === null || valor === '' || (Array.isArray(valor) && valor.length === 0);
    if (vazio) return { valor: null, metodo: '', confianca: 0 };
    const metodos = origem.map((p) => p.metodo).filter((m, i, l) => l.indexOf(m) === i);
    let metodo = metodos[0] || '';
    if (metodos.length > 1) metodo = 'misto';
    const confianca = origem.length > 0 ? Math.round(Math.min.apply(null, origem.map((p) => p.confianca))) : 0;
    return { valor, metodo: /** @type {MetodoLeitura} */ (metodo), confianca };
  };

  /**
   * Método geral da leitura.
   * @param {PaginaLida[]} paginas
   * @returns {MetodoLeitura}
   */
  const metodoGeral = (paginas) => {
    const metodos = paginas.map((p) => p.metodo).filter((m, i, l) => l.indexOf(m) === i);
    if (metodos.length === 1) return /** @type {MetodoLeitura} */ (metodos[0]);
    return metodos.length === 0 ? 'texto' : 'misto';
  };

  /**
   * Lê o atestado: plataforma, tipo por página, campos e chaves (8.0 a 8.2). Nenhum passo lança:
   * o que não for reconhecido fica `null` ou `indefinido`.
   * @param {PaginaLida[]} paginas Em ordem; texto vazio vale como página sem texto.
   * @param {{metadados?: MetadadosIcp|null, links?: string[]}} [extra]
   * @returns {LeituraAtestado}
   */
  const lerAtestado = (paginas, extra = {}) => {
    const meta = extra.metadados || null;
    const lidas = (Array.isArray(paginas) ? paginas : []).slice(0, 10).map((p) => ({
      texto: String((p && p.texto) || '').slice(0, 20000),
      metodo: /** @type {MetodoPagina} */ (p && (p.metodo === 'ocr' || p.metodo === 'servidor') ? p.metodo : 'texto'),
      confianca: p && Number.isFinite(p.confianca) ? Math.max(0, Math.min(100, Math.round(p.confianca))) : 100,
    }));
    const todo = lidas.map((p) => p.texto).join('\n');
    const plataforma = reconhecerPlataformaPorConteudo(todo, extra.links || []);
    const tipos = lidas.map((p) => Object.assign(classificarPagina(p.texto), { metodo: p.metodo }));
    const documento = classificarDocumento(tipos, meta);
    const deAtestado = lidas.filter((p, i) => tipos[i].tipo === 'atestado');
    const base = deAtestado.length > 0 ? deAtestado : lidas;
    const textoBase = base.map((p) => p.texto).join('\n');
    const emissao = extrairEmissao(todo);
    const periodo = documento.tipo === 'declaracao' ? { dias: null, inicio: '', fim: '' } : extrairPeriodo(textoBase, emissao);
    const cids = extrairCids(textoBase).concat(extrairCids(todo)).filter((c, i, l) => l.findIndex((x) => x.codigo === c.codigo) === i).slice(0, 5);
    const registroTexto = extrairRegistro(todo);
    const nome = extrairNomeEmissor(todo);
    const temMetaCrm = Boolean(meta && meta.crm);
    const emissor = {
      nome,
      registroTipo: temMetaCrm ? 'CRM' : registroTexto.registroTipo,
      registro: temMetaCrm ? meta.crm : registroTexto.registro,
      uf: temMetaCrm ? (meta.uf || registroTexto.uf) : registroTexto.uf,
      fonte: temMetaCrm ? 'metadados' : (registroTexto.registro ? 'texto' : ''),
    };
    const temEmissor = Boolean(emissor.nome || emissor.registro);
    return {
      plataforma,
      tipo: documento.tipo,
      declaracaoSegura: documento.declaracaoSegura,
      paginas: lidas.map((p, i) => ({ tipo: tipos[i].tipo, metodo: p.metodo, confianca: p.confianca })),
      metodo: metodoGeral(lidas),
      metadados: meta,
      campos: {
        cid: campo(cids.map((c) => c.codigo), base),
        dias: campo(periodo.dias, base),
        inicio: campo(periodo.inicio, base),
        fim: campo(periodo.fim, base),
        emissao: campo(emissao, lidas),
        emissor: campo(temEmissor ? emissor : null, temMetaCrm ? [{ metodo: 'texto', confianca: 100 }] : lidas),
      },
      registroConfere: temMetaCrm && registroTexto.registro
        ? registroTexto.registro === meta.crm && (!meta.uf || !registroTexto.uf || registroTexto.uf === meta.uf) : null,
      paciente: extrairPaciente(todo),
      chaves: extrairChaves(todo, plataforma),
    };
  };

  /* ───────────────────────── Comparações (servidor) ───────────────────────── */

  /**
   * Nome para comparação: sem acento, maiúsculas, sem tratamento e sem "de/da/do/dos/das/e".
   * @param {string} nome
   * @returns {string[]}
   */
  const palavrasDoNome = (nome) => semAcento(limparNome(nome)).toUpperCase().replace(/[^A-Z ]/g, ' ')
    .split(/\s+/).filter((p) => p && ['DE', 'DA', 'DO', 'DOS', 'DAS', 'E'].indexOf(p) < 0);

  /**
   * Dois nomes são da mesma pessoa? Iguais, ou com o mesmo primeiro e último nome e as palavras do mais
   * curto, na mesma ordem, no mais longo (nome do meio omitido ou abreviado pela inicial).
   * @param {string} a
   * @param {string} b
   * @returns {boolean|null} `null` se algum estiver vazio.
   */
  const nomesConferem = (a, b) => {
    const x = palavrasDoNome(a);
    const y = palavrasDoNome(b);
    if (x.length === 0 || y.length === 0) return null;
    if (x.join(' ') === y.join(' ')) return true;
    const [curto, longo] = x.length <= y.length ? [x, y] : [y, x];
    if (curto.length < 2) return false;
    const bate = (p, q) => p === q || (p.length === 1 && q.charAt(0) === p) || (q.length === 1 && p.charAt(0) === q);
    let j = 0;
    const emOrdem = curto.every((p) => {
      while (j < longo.length && !bate(p, longo[j])) j += 1;
      j += 1;
      return j <= longo.length;
    });
    return emOrdem && curto[0] === longo[0] && curto[curto.length - 1] === longo[longo.length - 1];
  };

  /**
   * CRM para comparação: só dígitos, sem zeros à esquerda; UF, se vier junto.
   * @param {string} texto
   * @returns {{numero: string, uf: string}}
   */
  const normalizarCrm = (texto) => {
    const t = semAcento(texto).toUpperCase();
    const uf = (new RegExp(`\\b(${UFS.join('|')})\\b`).exec(t.replace(/\bCRM\b/g, ' ')) || [null, ''])[1];
    return { numero: t.replace(/\D/g, '').replace(/^0+/, ''), uf };
  };

  /**
   * @typedef {Object} MedicoMediquo
   * @property {string} nome
   * @property {string} crm   Só dígitos, sem zeros à esquerda.
   * @property {string} uf    '' se a aba não trouxer.
   */

  /**
   * "Emitido por médico da MediQuo?" (8.3): pelo CRM quando lido (número e, se as duas pontas
   * tiverem, UF); sem CRM, pelo nome completo. Médico não lido nunca vira "Não"; CRO sai "Não".
   * @param {Emissor|null} emissor
   * @param {MedicoMediquo[]} medicos
   * @returns {{resultado: 'SIM'|'NAO'|'NAO_IDENTIFICADO', porNome: boolean}}
   */
  const emitidoPorMedicoMediquo = (emissor, medicos) => {
    if (!emissor || (!emissor.nome && !emissor.registro)) return { resultado: 'NAO_IDENTIFICADO', porNome: false };
    if (emissor.registroTipo === 'CRO') return { resultado: 'NAO', porNome: false };
    if (emissor.registro) {
      const numero = emissor.registro.replace(/\D/g, '').replace(/^0+/, '');
      const sim = medicos.some((m) => m.crm === numero && (!m.uf || !emissor.uf || m.uf === emissor.uf));
      return { resultado: sim ? 'SIM' : 'NAO', porNome: false };
    }
    const nome = palavrasDoNome(emissor.nome).join(' ');
    const sim = medicos.some((m) => palavrasDoNome(m.nome).join(' ') === nome);
    return { resultado: sim ? 'SIM' : 'NAO', porNome: sim };
  };

  /* ───────────────────────── Página HTML ou JSON (servidor) ───────────────────────── */

  /**
   * Entidades HTML mais comuns e numéricas.
   * @param {string} texto
   * @returns {string}
   */
  const decodificarEntidades = (texto) => texto
    .replace(/&#x([0-9a-f]{1,6});/gi, (_, h) => String.fromCharCode(parseInt(h, 16)))
    .replace(/&#(\d{1,7});/g, (_, d) => String.fromCharCode(Number(d)))
    .replace(/&nbsp;/g, ' ')
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&amp;/g, '&');

  /**
   * Texto visível de uma página HTML: sem scripts, estilos, SVG e atributos, com quebra de linha
   * nos blocos. Não executa nada.
   * @param {string} html
   * @returns {string}
   */
  const textoDeHtml = (html) => decodificarEntidades(String(html || '')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<(script|style|svg|noscript|template|head)\b[\s\S]*?<\/\1\s*>/gi, ' ')
    .replace(/<(br|\/p|\/div|\/li|\/h[1-6]|\/tr|\/header|\/section|\/button)\b[^>]*>/gi, '\n')
    .replace(/<[^>]*>/g, ' '))
    .split('\n')
    .map((l) => l.replace(/[ \t\u00a0]+/g, ' ').trim())
    .filter(Boolean)
    .join('\n');

  /**
   * Textos de um JSON (todas as strings, em ordem), uma por linha.
   * @param {unknown} dado
   * @returns {string}
   */
  const textoDeJson = (dado) => {
    const partes = [];
    const visitar = (v, profundidade) => {
      if (profundidade > 12 || partes.length > 2000) return;
      if (typeof v === 'string') partes.push(v.indexOf('<') >= 0 ? textoDeHtml(v) : v);
      else if (Array.isArray(v)) v.forEach((x) => visitar(x, profundidade + 1));
      else if (v && typeof v === 'object') Object.keys(v).forEach((k) => visitar(v[k], profundidade + 1));
    };
    visitar(dado, 0);
    return partes.join('\n');
  };

  return Object.freeze({
    VERSAO_LEITURA,
    MIN_CARACTERES_TEXTO,
    UFS,
    OIDS_ICP,
    PADROES_CID,
    textoComparavel,
    contarCaracteres,
    somarDias,
    lerMetadadosIcp,
    reconhecerPlataformaPorConteudo,
    classificarPagina,
    classificarDocumento,
    normalizarCid,
    extrairCids,
    extrairEmissao,
    extrairPeriodo,
    limparNome,
    extrairRegistro,
    extrairNomeEmissor,
    extrairPaciente,
    extrairChaves,
    lerAtestado,
    nomesConferem,
    normalizarCrm,
    emitidoPorMedicoMediquo,
    textoDeHtml,
    textoDeJson,
  });
})();
