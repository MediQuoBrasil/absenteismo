/**
 * @file Conferência da médica: valores que valem (correção sobre a leitura), correção da leitura,
 * releitura do documento no navegador dela e autenticidade (prompt 8, 8.2 e 9; especificação 5; D2).
 *
 * A médica só corrige a **leitura** (CID, dias, datas, emissor), nunca o mérito: os dias valem como
 * foram emitidos (seção 0). A correção fica na coluna "Correção da médica (JSON)" com todos os campos
 * do formulário (salvar = conferir os seis campos); a leitura original fica guardada. O valor corrigido
 * vale em todas as telas (`valoresEfetivosDoCaso`), no parecer e no "Emitido por médico da MediQuo?".
 *
 * Ações (médica):
 *   - `saude.leitura` {caso, versao, correcao}: grava a correção.
 *   - `saude.leitura` {caso, versao, sha256, leitura | falha, chaves?}: leitura feita no navegador da
 *     médica de um caso com "leitura pendente" ou "falha" (a aba do colaborador fechou antes, ou o PDF
 *     veio pelo link). Mesmas validações do `colab.registrarLeitura`; o SHA-256 tem de ser o do arquivo
 *     gravado. A autenticidade é recalculada, salvo se a médica já a confirmou à mão.
 *   - `saude.autenticidadeVerificar` {caso, versao, assinatura?, chaves?}: a verificação criptográfica da
 *     assinatura feita no navegador da médica (PKI.js, D2) e, com as chaves, a validação na plataforma
 *     de novo. Origem `AUTO`.
 *   - `saude.autenticidadeConfirmar` {caso, versao, resultado, motivo}: a médica confirma ou corrige o
 *     resultado, com motivo (origem `MEDICA`). Conferência documental, nunca sobre a doença ou os dias.
 * Nada disto vai para log com valor: só o evento e o resultado.
 */

/**
 * @readonly
 */
const CONFERENCIA = Object.freeze({
  CAMPOS: Object.freeze(['cid', 'dias', 'inicio', 'fim', 'emissao', 'emissor']),
  RESULTADOS_ASSINATURA: Object.freeze(['VALIDA', 'INVALIDA']),
  CADEIAS: Object.freeze(['ICP_BRASIL', 'INCOMPLETA', 'NAO_ICP']),
  TEXTO_MAX: 200,
});

/**
 * @typedef {Object} ValorEfetivo
 * @property {unknown} valor      `null` = não lido (ou, corrigido, "não consta no documento").
 * @property {boolean} corrigido  Conferido pela médica.
 */

/* ───────────────────────── Valores efetivos (puras) ───────────────────────── */

/**
 * Valor que vale para um campo do caso: o da correção, se a médica conferiu, senão o lido.
 * @param {Caso} caso
 * @param {string} campo Um de CONFERENCIA.CAMPOS.
 * @returns {ValorEfetivo}
 */
const valorEfetivo = (caso, campo) => {
  const c = caso.correcao;
  if (c && typeof c === 'object' && Object.prototype.hasOwnProperty.call(c, campo)) return { valor: c[campo] ?? null, corrigido: true };
  const lido = caso.leitura && caso.leitura.campos ? caso.leitura.campos[campo] : null;
  return { valor: lido && lido.valor !== undefined ? lido.valor : null, corrigido: false };
};

/**
 * Os seis campos que valem para o caso.
 * @param {Caso} caso
 * @returns {Record<string, ValorEfetivo>}
 */
const valoresEfetivosDoCaso = (caso) => CONFERENCIA.CAMPOS.reduce((acc, campo) => ({ ...acc, [campo]: valorEfetivo(caso, campo) }), {});

/**
 * O parecer de um atestado exige dias, início e fim (prompt 9).
 * @param {Caso} caso
 * @returns {boolean}
 */
const diasPreenchidosDoCaso = (caso) => ['dias', 'inicio', 'fim'].every((campo) => valorEfetivo(caso, campo).valor !== null);

/* ───────────────────────── Correção (pura) ───────────────────────── */

/**
 * Lê e confere a correção enviada pela tela da médica. Datas em `aaaa-mm-dd`, dentro da janela
 * plausível em torno do envio; fim calculado por início + dias − 1 (ou dias por início e fim).
 * @param {unknown} bruto
 * @param {number} referencia Envio do caso (ms).
 * @returns {Record<string, unknown>} Os seis campos (`null` = não consta).
 * @throws {ErroApp} DADOS_INVALIDOS com `{campos}`.
 */
const lerCorrecao = (bruto, referencia) => {
  const c = objetoOuVazio(bruto);
  /** @type {Record<string, string>} */
  const erros = {};
  const textoData = (campo) => {
    const t = textoOuVazio(c[campo]);
    if (t === '') return null;
    const valida = dataLidaValida(t, referencia);
    if (!valida) erros[campo] = 'Data inválida ou fora do período plausível.';
    return valida || null;
  };
  const cidsBrutos = Array.isArray(c.cid) ? c.cid : String(c.cid ?? '').split(/[\s,;/]+/);
  const cids = [];
  cidsBrutos.map((x) => String(x).trim()).filter(Boolean).slice(0, LEITURA_SERVIDOR.MAX_CIDS).forEach((x) => {
    const n = REGRAS_ATESTADO.normalizarCid(x);
    if (!n) erros.cid = `Código CID inválido: ${x.slice(0, 12)}.`;
    else if (!cids.includes(n.codigo)) cids.push(n.codigo);
  });
  let dias = null;
  if (c.dias !== null && c.dias !== undefined && String(c.dias).trim() !== '') {
    const n = Number(c.dias);
    if (Number.isInteger(n) && n >= 1 && n <= LEITURA_SERVIDOR.DIAS_MAX) dias = n;
    else erros.dias = `Dias: número inteiro de 1 a ${LEITURA_SERVIDOR.DIAS_MAX}.`;
  }
  const inicio = textoData('inicio');
  let fim = textoData('fim');
  const emissao = textoData('emissao');
  if (inicio && fim && fim < inicio) erros.fim = 'O fim não pode ser antes do início.';
  else if (inicio && dias !== null) {
    const calculado = somarDiasIso(inicio, dias - 1);
    if (fim && fim !== calculado) erros.fim = `O fim não confere com início e dias (seria ${dataBr(calculado)}).`;
    fim = calculado;
  } else if (inicio && fim && dias === null) {
    dias = Math.round((instanteDaDataHora(`${fim} 12:00`) - instanteDaDataHora(`${inicio} 12:00`)) / (24 * HORA_MS)) + 1;
  }
  const e = objetoOuVazio(c.emissor);
  const temEmissor = ['nome', 'registro', 'uf'].some((k) => textoOuVazio(e[k]) !== '');
  let emissor = null;
  if (temEmissor) {
    const registro = textoOuVazio(e.registro).replace(/\D/g, '');
    emissor = emissorValido({ ...e, registro, fonte: 'texto' });
    if (!emissor || (textoOuVazio(e.nome) !== '' && !emissor.nome)) erros.emissor = 'Nome do emissor inválido.';
    else if (registro !== '' && (!emissor.registro || !['CRM', 'CRO'].includes(textoOuVazio(e.registroTipo)))) {
      erros.emissor = 'Registro: escolha CRM ou CRO e informe só os números.';
    } else if (registro !== '' && !emissor.uf) erros.emissor = 'Informe a UF do registro.';
  }
  if (Object.keys(erros).length > 0) throw new ErroApp(CODIGOS_ERRO.DADOS_INVALIDOS, 'correção fora do formato', { campos: erros });
  return {
    cid: cids.length > 0 ? cids : null, dias, inicio, fim, emissao, emissor,
  };
};

/* ───────────────────────── Assinatura verificada pela médica (pura) ───────────────────────── */

/**
 * Resultado da verificação criptográfica feita no navegador da médica (D2), só com os valores conhecidos.
 * @param {unknown} bruto
 * @param {number} instante
 * @returns {VerificacaoAssinatura|null} `null` se não veio ou está fora do formato.
 */
const lerVerificacaoAssinatura = (bruto, instante) => {
  if (bruto === null || bruto === undefined) return null;
  const v = objetoOuVazio(bruto);
  const C = CONFERENCIA;
  if (!C.RESULTADOS_ASSINATURA.includes(/** @type {string} */ (v.resultado)) || !C.CADEIAS.includes(/** @type {string} */ (v.cadeia))) return null;
  const curto = (x) => normalizarEspacos(textoOuVazio(x)).replace(/[<>"]/g, '').slice(0, C.TEXTO_MAX);
  return {
    resultado: /** @type {'VALIDA'|'INVALIDA'} */ (v.resultado),
    cadeia: /** @type {'ICP_BRASIL'|'INCOMPLETA'|'NAO_ICP'} */ (v.cadeia),
    motivo: curto(v.motivo),
    ac: curto(v.ac).slice(0, 120),
    em: instante,
  };
};

/**
 * Recalcula a autenticidade de um caso com a verificação da médica e, se vierem, as chaves de busca
 * (validação na plataforma de novo). Sem chaves, a camada da plataforma anterior fica. Fora do lock.
 * @param {ContextoAutenticado} contexto
 * @param {Caso} caso
 * @param {{verificacao: VerificacaoAssinatura|null, chaves: ChavesBusca}} e
 * @returns {ResultadoAutenticidade}
 */
const reverificarAutenticidade = (contexto, caso, e) => {
  const anteriores = caso.camadas || {};
  const base = anteriores.assinatura || { resultado: 'NAO_SE_APLICA', cobreTudo: false, subfiltro: '' };
  const assinatura = e.verificacao && base.resultado === 'PRESENTE' ? { ...base, verificacao: e.verificacao } : base;
  const hashCodigo = caso.hashCodigo || hashDoToken(e.chaves);
  const plataforma = e.chaves.plataforma || caso.origem === 'LINK'
    ? camadaPlataforma(contexto.config, contexto, { origem: caso.origem, chaves: e.chaves, sha256: caso.sha256 })
    : anteriores.plataforma || { resultado: 'NAO_SE_APLICA', motivo: 'sem plataforma emissora reconhecida' };
  const leituraOk = caso.situacaoLeitura === 'OK' && caso.leitura && caso.leitura.campos ? caso.leitura : null;
  const coerencia = coerenciaDoDocumento({
    leitura: leituraOk,
    paciente: leituraOk ? leituraOk.paciente || null : null,
    enviadoEm: caso.enviadoEm,
    deOutraPessoa: documentoDeOutraPessoa(contexto.config, caso, hashCodigo),
    exigeRegistro: caso.origem === 'PDF',
  });
  const camadas = { assinatura, plataforma, coerencia };
  return { ...combinarAutenticidade(camadas), camadas, novaTentativa: plataforma.resultado === 'INDISPONIVEL' };
};

/* ───────────────────────── Gravação ───────────────────────── */

/**
 * Altera um caso sob o lock, com o caso relido e a versão conferida, e limpa os caches da pessoa.
 * Não muda a situação (isso é só por `aplicarEvento`).
 * @param {ContextoAutenticado} contexto
 * @param {Caso} caso
 * @param {number} versao
 * @param {(atual: Caso & {linha: number}) => Partial<Caso>} campos
 * @param {string} etapa
 * @returns {Caso}
 */
const alterarCasoSemEvento = (contexto, caso, versao, campos, etapa) => {
  const { config, instante } = contexto;
  const novo = comLockDoScript(etapa, () => {
    const { atual } = relerCasoEPessoa(config, caso);
    exigirVersaoDoCaso(atual, versao);
    const alterado = {
      ...atual, ...campos(atual), situacao: atual.situacao, versao: atual.versao + 1, atualizadoEm: instante,
    };
    gravarCasos(config, caso.empresa, { casosAlterados: [alterado] }, instante, contexto.cid);
    return alterado;
  });
  invalidarCachesDoCaso(caso.empresa, [caso.colaborador]);
  return novo;
};

/**
 * Releitura feita no navegador da médica (caso com leitura pendente ou com falha).
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @param {Caso} caso
 * @param {number} versao
 * @returns {{versao: number, situacaoLeitura: string, autenticidade: string}}
 */
const registrarReleitura = (dados, contexto, caso, versao) => {
  const { config, instante } = contexto;
  if (caso.situacao === SITUACOES_CASO.ENCERRADO || !['PENDENTE', 'FALHA'].includes(caso.situacaoLeitura)) {
    throw new ErroApp(CODIGOS_ERRO.TRANSICAO_INVALIDA, `releitura com leitura ${caso.situacaoLeitura}`);
  }
  const r = lerRegistroLeitura(dados, { plataformas: config.plataformas, instante });
  if (r.sha256 !== caso.sha256) throw new ErroApp(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'releitura de outro arquivo');
  const leitura = r.leitura === null ? null : { ...r.leitura, por: 'medica' };
  const achada = buscarPorChaveComEscopo(config, ABAS_ESTADO.COLABORADORES, { empresa: caso.empresa }, caso.colaborador);
  const colaborador = achada ? registroColaboradorDaLinha(achada) : { nome: '', cpf: '', nascimento: '' };
  const paciente = leitura === null ? null : compararPaciente(r.paciente, colaborador);
  const manual = caso.origemAutenticidade === 'MEDICA';
  const aut = manual ? null : verificarAutenticidade(contexto, {
    caso, leitura, paciente, chaves: r.chaves, origem: caso.origem,
  });
  const novo = alterarCasoSemEvento(contexto, caso, versao, (atual) => {
    const comLeitura = casoComLeitura(atual, { ...r, leitura }, paciente, aut || {
      autenticidade: atual.autenticidade, motivo: atual.motivoAutenticidade, camadas: atual.camadas,
    }, instante);
    return manual ? { ...comLeitura, origemAutenticidade: 'MEDICA' } : comLeitura;
  }, 'leitura.medica');
  if (aut && aut.novaTentativa) agendarNovaTentativaAutenticidade(novo, r.chaves, instante);
  registrarEventoEquipe(contexto, caso, {
    evento: 'Leitura do atestado (médica)',
    resultado: leitura === null ? `Falha no navegador (${r.falha})` : `${leitura.tipo} · ${leitura.metodo}`,
    detalhe: manual ? 'autenticidade confirmada pela médica mantida' : `autenticidade ${aut.autenticidade}`,
  });
  return { versao: novo.versao, situacaoLeitura: novo.situacaoLeitura, autenticidade: novo.autenticidade };
};

/* ───────────────────────── Ações ───────────────────────── */

/**
 * `saude.leitura`: correção da leitura ({correcao}) ou releitura ({sha256, leitura | falha, chaves?}).
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {{versao: number, situacaoLeitura?: string, autenticidade?: string}}
 */
const acaoSaudeLeitura = (dados, contexto) => {
  const { config, sessao, instante } = contexto;
  const versao = lerVersaoDoCaso(dados.versao);
  const caso = lerCasoDaSessao(config, sessao, dados.caso);
  exigirVersaoDoCaso(caso, versao);
  if (dados.correcao === undefined) return registrarReleitura(dados, contexto, caso, versao);
  if (caso.situacao === SITUACOES_CASO.ENCERRADO) throw new ErroApp(CODIGOS_ERRO.TRANSICAO_INVALIDA, 'caso encerrado');
  const correcao = lerCorrecao(dados.correcao, caso.enviadoEm);
  const novo = alterarCasoSemEvento(contexto, caso, versao, () => ({
    correcao: { ...correcao, por: sessao.nome, em: instante },
  }), 'leitura.correcao');
  registrarEventoEquipe(contexto, caso, {
    evento: 'Correção da leitura', resultado: 'Conferida pela médica', detalhe: `campos: ${CONFERENCIA.CAMPOS.join(', ')}`,
  });
  return { versao: novo.versao };
};

/**
 * `saude.autenticidadeVerificar` {caso, versao, assinatura?, chaves?}.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {{versao: number, autenticidade: string, motivo: string}}
 */
const acaoSaudeAutenticidadeVerificar = (dados, contexto) => {
  const { config, sessao, instante } = contexto;
  const versao = lerVersaoDoCaso(dados.versao);
  const caso = lerCasoDaSessao(config, sessao, dados.caso);
  exigirVersaoDoCaso(caso, versao);
  const verificacao = lerVerificacaoAssinatura(dados.assinatura, instante);
  const chaves = lerChavesDeBusca(dados.chaves, config.plataformas);
  if (verificacao === null && chaves.plataforma === '') {
    throw new ErroApp(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'verificação sem assinatura nem chaves');
  }
  const aut = reverificarAutenticidade(contexto, caso, { verificacao, chaves });
  const novo = alterarCasoSemEvento(contexto, caso, versao, (atual) => ({
    autenticidade: aut.autenticidade,
    motivoAutenticidade: aut.motivo,
    camadas: aut.camadas,
    origemAutenticidade: 'AUTO',
    hashCodigo: atual.hashCodigo || hashDoToken(chaves),
  }), 'autenticidade.verificar');
  if (aut.novaTentativa) agendarNovaTentativaAutenticidade(novo, chaves, instante);
  registrarEventoEquipe(contexto, caso, {
    evento: 'Autenticidade verificada (médica)',
    resultado: aut.autenticidade,
    detalhe: [verificacao ? `assinatura ${verificacao.resultado.toLowerCase()} · cadeia ${verificacao.cadeia.toLowerCase()}` : '',
      chaves.plataforma ? `plataforma ${aut.camadas.plataforma.resultado.toLowerCase()}` : ''].filter(Boolean).join(' · '),
  });
  return { versao: novo.versao, autenticidade: novo.autenticidade, motivo: novo.motivoAutenticidade };
};

/**
 * `saude.autenticidadeConfirmar` {caso, versao, resultado, motivo}: a médica confirma ou corrige o
 * resultado da verificação documental (origem `MEDICA`). Motivo obrigatório.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {{versao: number, autenticidade: string}}
 */
const acaoSaudeAutenticidadeConfirmar = (dados, contexto) => {
  const { config, sessao } = contexto;
  const resultados = Object.values(AUTENTICIDADE.RESULTADOS);
  if (!resultados.includes(/** @type {string} */ (dados.resultado))) throw new ErroApp(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'resultado fora do formato');
  const versao = lerVersaoDoCaso(dados.versao);
  const motivo = lerMotivo(dados.motivo);
  if (motivo === '') throw new ErroApp(CODIGOS_ERRO.DADOS_INVALIDOS, 'motivo obrigatório', { campos: { motivo: 'Informe o motivo (só sobre o documento).' } });
  const caso = lerCasoDaSessao(config, sessao, dados.caso);
  exigirVersaoDoCaso(caso, versao);
  const resultado = /** @type {string} */ (dados.resultado);
  const novo = alterarCasoSemEvento(contexto, caso, versao, () => ({
    autenticidade: resultado, motivoAutenticidade: `${motivo} (confirmado pela médica)`, origemAutenticidade: 'MEDICA',
  }), 'autenticidade.confirmar');
  registrarEventoEquipe(contexto, caso, { evento: 'Autenticidade confirmada (médica)', resultado, detalhe: motivo });
  return { versao: novo.versao, autenticidade: novo.autenticidade };
};
