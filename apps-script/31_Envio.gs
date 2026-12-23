/**
 * @file Envio do atestado pelo colaborador: PDF ou link (prompt 5.1, 8.0 e 8.2; D1, D13, D23, D25, D26).
 *
 * Uma única entrada: o colaborador manda o PDF ou cola o link inteiro, sem dizer tipo nem plataforma.
 * O documento é gravado assim que chega e o caso nasce na hora (é isso que torna o abandono visível):
 *   - sem consulta marcada → `PENDENTE_AGENDAMENTO` (abre a agenda e, a partir do Incremento 4, os lembretes);
 *   - com consulta marcada que ainda não começou → `AGENDADO`, ligado a ela (D13), sem novo agendamento.
 * Um caso pendente por vez: outro envio só depois de agendar (ENVIO_PENDENTE). O mesmo arquivo (ou o
 * mesmo código de link) enviado de novo pela mesma pessoa com o caso em andamento devolve o caso que já
 * existe, sem duplicar (dois cliques, nova tentativa depois de um tempo esgotado).
 *
 * PDF: base64, até 5 MB, assinatura `%PDF-`. O indício de tipo do navegador (`tipoRapido`) só põe o
 * caso na fila "Possível declaração" da médica; nunca decide nada (D1, P8). O caso nasce com "leitura
 * pendente": a leitura completa chega depois, do navegador (`colab.registrarLeitura`, 32_Leitura.gs).
 * Incremento 5: as chaves de busca do navegador (plataforma e token, D2) dão o hash do token, para
 * achar o mesmo documento enviado de novo; o servidor lê a estrutura da assinatura nos bytes
 * (camada 1, 33_Autenticidade.gs) e o caso nasce `NAO_CONFERIDO` até a leitura chegar.
 * Link: só de plataformas da aba Plataformas. O servidor extrai o código (e o `hash` da Mevo), monta
 * ele mesmo o endereço oficial, busca sem sair dos domínios da plataforma e grava uma cópia. Sem
 * documento (link sem `hash`, `hash` vencido, plataforma fora do ar), o caso não nasce e a pessoa é
 * orientada a enviar o PDF (D26). Incremento 5: conteúdo em HTML ou JSON é lido aqui com as regras do
 * navegador; declaração lida com segurança nasce `DECLARACAO` (sem agenda, sem lembrete, sem ligar a
 * uma consulta marcada) e a pessoa vê o texto `declaracao_barrada`; PDF obtido pelo link fica com
 * leitura pendente, para a médica. Nunca vão para log: link, código, `hash`, token.
 *
 * A gravação no Drive fica fora do lock; a planilha, dentro. Se a planilha falhar depois do Drive, o
 * arquivo vai para `_orfaos/` (nada é apagado). Limite de 10 envios por pessoa por hora
 * (`lim:env:{colaborador}`, escopo Script, expira sozinho).
 */

/**
 * @readonly
 */
const ENVIO = Object.freeze({
  LIMITE: 10,
  JANELA_S: 3600,
  PREFIXO_LIMITE: 'lim:env:',
  LINK_MAX_CHARS: 2000,
  SALTOS_MAX: 3,
  DOCUMENTO_MIN_BYTES: 200,
  INDICIOS: Object.freeze(['atestado', 'declaracao', 'indefinido']),
});

/**
 * @typedef {Object} DocumentoObtido
 * @property {boolean} ok
 * @property {string} motivo     '' quando ok (sem link, código ou `hash`).
 * @property {number} status     HTTP da última resposta (0 = sem resposta).
 * @property {number} ms
 * @property {number} saltos
 * @property {number[]} [bytes]
 * @property {string} [mime]
 * @property {'pdf'|'html'|'json'} [extensao]
 */

/**
 * @typedef {Object} RespostaEnvio
 * @property {string} situacao      Situação do caso (nunca ID de arquivo nem dados lidos).
 * @property {string} consultaEm    `aaaa-mm-dd hh:mm` quando ligado a uma consulta já marcada (D13).
 * @property {string} mensagem      Texto para a tela ('' se nenhum).
 * @property {EstadoColaborador} estado
 */

/* ───────────────────────── Regras (puras) ───────────────────────── */

/**
 * Indício de tipo do navegador: só os valores conhecidos; o resto vira '' (sem indício).
 * @param {unknown} valor
 * @returns {string}
 */
const lerIndicioTipo = (valor) => (typeof valor === 'string' && ENVIO.INDICIOS.includes(valor) ? valor : '');

/**
 * Tipo do conteúdo recebido de uma plataforma (pura): PDF pela assinatura, JSON se interpretável,
 * HTML pela marca. Outro formato ou pequeno demais não conta como documento.
 * @param {number[]} bytes
 * @param {string} texto UTF-8 dos bytes.
 * @returns {{extensao: 'pdf'|'html'|'json', mime: string}|null}
 */
const tipoDoDocumento = (bytes, texto) => {
  if (bytes.length < ENVIO.DOCUMENTO_MIN_BYTES) return null;
  if (temAssinaturaPdf(bytes)) return { extensao: 'pdf', mime: 'application/pdf' };
  try {
    JSON.parse(texto);
    return { extensao: 'json', mime: 'application/json' };
  } catch (erro) {
    // Não é JSON: segue para HTML.
  }
  return /<html|<!doctype html/i.test(texto) ? { extensao: 'html', mime: 'text/html' } : null;
};

/**
 * Destino de um redirecionamento, só se continuar HTTPS num domínio da própria plataforma (pura).
 * @param {string} local      Cabeçalho Location.
 * @param {string} hostAtual
 * @param {string[]} dominios
 * @returns {string|null}
 */
const destinoPermitido = (local, hostAtual, dominios) => {
  let absoluto = null;
  if (/^https:\/\//i.test(local)) absoluto = local;
  else if (local.startsWith('//')) absoluto = `https:${local}`;
  else if (local.startsWith('/')) absoluto = `https://${hostAtual}${local}`;
  if (absoluto === null) return null;
  const host = (/^https:\/\/([^/?#:@]+)(?:[/?#]|$)/i.exec(absoluto) || [null, ''])[1].toLowerCase();
  return dominios.includes(host) ? absoluto : null;
};

/* ───────────────────────── Link ───────────────────────── */

/**
 * Busca o documento no endereço oficial montado pelo servidor. Segue até 3 redirecionamentos, só
 * dentro dos domínios da plataforma; até 5 MB; só HTTP 200. Nunca lança e nunca registra o endereço.
 * @param {Plataforma} plataforma
 * @param {string} url  Montada por `montarUrlOficial` (nunca o texto colado).
 * @returns {DocumentoObtido}
 */
const obterDocumentoDoLink = (plataforma, url) => {
  const inicio = Date.now();
  const fim = (motivo, status, saltos, extra = {}) => ({
    ok: motivo === '', motivo, status, ms: Date.now() - inicio, saltos, ...extra,
  });
  let atual = url;
  for (let saltos = 0; saltos <= ENVIO.SALTOS_MAX; saltos += 1) {
    const host = (/^https:\/\/([^/?#]+)/i.exec(atual) || [null, ''])[1].toLowerCase();
    let resposta;
    try {
      resposta = UrlFetchApp.fetch(atual, {
        method: 'get', followRedirects: false, muteHttpExceptions: true, headers: { 'User-Agent': 'Mozilla/5.0 (MediQuo atestados)' },
      });
    } catch (erro) {
      return fim('sem resposta', 0, saltos);
    }
    const status = resposta.getResponseCode();
    if (status >= 300 && status < 400) {
      const cabecalhos = resposta.getAllHeaders();
      const proximo = destinoPermitido(String(cabecalhos.Location || cabecalhos.location || ''), host, plataforma.dominios);
      if (proximo === null) return fim('redirecionamento para fora da plataforma', status, saltos);
      atual = proximo;
    } else {
      if (status !== 200) return fim(`HTTP ${status}`, status, saltos);
      const blob = resposta.getBlob();
      const bytes = blob.getBytes();
      if (bytes.length > DRIVE.ARQUIVO_MAX_BYTES) return fim('documento acima de 5 MB', status, saltos);
      const tipo = tipoDoDocumento(bytes, blob.getDataAsString('UTF-8'));
      if (tipo === null) return fim('resposta sem documento', status, saltos);
      return fim('', status, saltos, { bytes, ...tipo });
    }
  }
  return fim('redirecionamentos demais', 0, ENVIO.SALTOS_MAX);
};

/* ───────────────────────── Gravação ───────────────────────── */

/**
 * Exige o limite de envios da pessoa.
 * @param {Sessao} sessao
 * @returns {void}
 * @throws {ErroApp} LIMITE_REGISTROS.
 */
const exigirLimiteDeEnvio = (sessao) => {
  if (!consumirLimite(`${ENVIO.PREFIXO_LIMITE}${sessao.pessoa}`, ENVIO.LIMITE, ENVIO.JANELA_S)) {
    throw new ErroApp(CODIGOS_ERRO.LIMITE_REGISTROS, 'limite de envios por hora');
  }
};

/**
 * O mesmo documento, da mesma pessoa, com o caso em andamento (envio repetido): o mesmo arquivo, ou o
 * mesmo código de link ou token impresso (Incremento 5: o mesmo PDF da Mevo baixado de novo).
 * @param {SituacaoDaPessoa} situacao
 * @param {{sha256: string, hashCodigo: string}} doc
 * @returns {(Caso & {linha: number})|undefined}
 */
const envioRepetido = (situacao, doc) => situacao.casos.find((c) => SITUACOES_CASO_ABERTO.includes(c.situacao)
  && ((doc.hashCodigo !== '' && c.hashCodigo === doc.hashCodigo) || (doc.sha256 !== '' && c.sha256 === doc.sha256)));

/**
 * Recusa um novo envio com atestado esperando agendamento (um caso pendente por vez).
 * @param {SituacaoDaPessoa} situacao
 * @returns {void}
 * @throws {ErroApp} ENVIO_PENDENTE.
 */
const exigirSemPendencia = (situacao) => {
  if (situacao.casos.some((c) => c.situacao === SITUACOES_CASO.PENDENTE)) {
    throw new ErroApp(CODIGOS_ERRO.ENVIO_PENDENTE, 'envio com caso pendente');
  }
};

/**
 * Resposta de um envio (sem ID de arquivo nem dado lido).
 * @param {ContextoAutenticado} contexto
 * @param {Caso} caso
 * @param {SituacaoDaPessoa} situacao
 * @returns {RespostaEnvio}
 */
const respostaDoEnvio = (contexto, caso, situacao) => {
  const ligado = caso.situacao === SITUACOES_CASO.AGENDADO
    ? situacao.agendamentos.find((a) => a.id === caso.agendamentoAtual) : null;
  const consultaEm = ligado ? ligado.dataHora : '';
  let mensagem = '';
  if (caso.situacao === SITUACOES_CASO.DECLARACAO) mensagem = contexto.config.textos.declaracao_barrada;
  else if (consultaEm) {
    mensagem = preencherTexto(contexto.config.textos.consulta_ja_marcada, { data: `${dataBr(consultaEm.slice(0, 10)).slice(0, 5)}, às ${consultaEm.slice(11)}` });
  }
  return {
    situacao: caso.situacao,
    consultaEm,
    mensagem,
    estado: estadoDoColaborador(contexto.config, contexto.sessao, contexto.instante, situacao),
  };
};

/**
 * Grava o caso novo (fora do lock: o arquivo; dentro: a planilha). Liga à consulta marcada que ainda
 * não começou (D13), salvo a declaração barrada pelo servidor (não abre agenda nem usa consulta).
 * Repetido → devolve o caso que já existe. `extras`: leitura, tipo lido e autenticidade (Incremento 5).
 * @param {ContextoAutenticado} contexto
 * @param {RegistroColaborador} colaborador
 * @param {{bytes: number[], mime: string, extensao: string, sha256: string, hashCodigo: string,
 *   origem: 'PDF'|'LINK', plataforma: string, indicioTipo: string, evento: string, extras?: Partial<Caso>}} doc
 * @returns {{caso: Caso, situacao: SituacaoDaPessoa, repetido: boolean}}
 */
const gravarEnvio = (contexto, colaborador, doc) => {
  const { config, sessao, instante } = contexto;
  const id = novoIdOpaco('k');
  const arquivo = salvarDocumentoDoCaso(config, sessao.empresa, id, doc.bytes, doc.mime, doc.extensao, instante);
  try {
    const r = comLockDoScript('envio.gravar', () => {
      const situacao = lerSituacaoDaPessoa(config, sessao.empresa, sessao.pessoa);
      const repetido = envioRepetido(situacao, doc);
      if (repetido) return { caso: repetido, situacao, repetido: true };
      exigirSemPendencia(situacao);
      const declaracao = doc.evento === EVENTOS_CASO.ENVIAR_LINK_DECLARACAO;
      const consulta = declaracao ? null : consultaFuturaAtiva(situacao.agendamentos, instante);
      const ator = declaracao ? { papel: PAPEL_SISTEMA, quem: 'leitura do link' } : { papel: PAPEIS.COLABORADOR, quem: colaborador.nome };
      const novo = {
        ...(doc.extras || {}),
        id,
        empresa: sessao.empresa,
        colaborador: sessao.pessoa,
        origem: doc.origem,
        plataforma: doc.plataforma,
        arquivoId: arquivo.getId(),
        sha256: doc.sha256,
        hashCodigo: doc.hashCodigo,
        enviadoEm: instante,
        indicioTipo: doc.indicioTipo,
      };
      const evento = consulta
        ? { tipo: EVENTOS_CASO.ENVIAR_COM_CONSULTA, agendamento: consulta.id, novo }
        : { tipo: doc.evento, novo };
      const { caso, historico } = aplicarEvento(null, evento, ator, instante);
      const agendamentosAlterados = consulta ? [{ ...consulta, casos: [...consulta.casos, caso.id] }] : [];
      gravarCasos(config, sessao.empresa, { casosNovos: [caso], agendamentosAlterados, historico: [{ caso, historico }] }, instante, contexto.cid);
      return {
        caso,
        situacao: {
          casos: [...situacao.casos, { ...caso, linha: 0 }],
          agendamentos: situacao.agendamentos.map((a) => agendamentosAlterados.find((x) => x.id === a.id) || a),
        },
        repetido: false,
      };
    });
    if (r.repetido) moverParaOrfaos(config, arquivo);
    return r;
  } catch (erro) {
    moverParaOrfaos(config, arquivo);
    throw erro;
  }
};

/**
 * Registra o envio e limpa os caches da pessoa.
 * @param {ContextoAutenticado} contexto
 * @param {RegistroColaborador} colaborador
 * @param {{caso: Caso, repetido: boolean}} r
 * @param {string} detalhe Sem link, código, `hash` nem dado de saúde.
 * @returns {void}
 */
const concluirEnvio = (contexto, colaborador, r, detalhe) => {
  invalidarCachesDoCaso(colaborador.empresa, [colaborador.id]);
  registrarEventoColaborador(contexto, colaborador, {
    evento: 'Envio de atestado',
    caso: r.caso.id,
    resultado: r.repetido ? 'Repetido (devolvido o caso existente)' : r.caso.situacao,
    detalhe,
  });
};

/* ───────────────────────── Ações ───────────────────────── */

/**
 * `colab.enviarPdf` {pdf (base64), tipoRapido?, chaves? {plataforma, token}}. As chaves são só de
 * busca (D2): dão o hash do token; a verificação na plataforma vem com a leitura completa.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {RespostaEnvio}
 */
const acaoColabEnviarPdf = (dados, contexto) => {
  const { config, sessao } = contexto;
  exigirLimiteDeEnvio(sessao);
  const bytes = bytesDoPdfEnviado(dados.pdf);
  const indicioTipo = lerIndicioTipo(dados.tipoRapido);
  const chaves = lerChavesDeBusca(dados.chaves, config.plataformas);
  const hashCodigo = hashDoToken(chaves);
  const colaborador = colaboradorDaSessao(config, sessao);
  const sha256 = sha256Hex(bytes);
  const antes = lerSituacaoDaPessoa(config, sessao.empresa, sessao.pessoa);
  const repetido = envioRepetido(antes, { sha256, hashCodigo });
  if (repetido) {
    concluirEnvio(contexto, colaborador, { caso: repetido, repetido: true }, 'PDF');
    return respostaDoEnvio(contexto, repetido, antes);
  }
  exigirSemPendencia(antes);
  const assinatura = analisarAssinaturaPdf(bytes);
  const inicial = autenticidadeInicial(assinatura);
  const r = gravarEnvio(contexto, colaborador, {
    bytes,
    mime: 'application/pdf',
    extensao: 'pdf',
    sha256,
    hashCodigo,
    origem: 'PDF',
    plataforma: chaves.plataforma,
    indicioTipo,
    evento: EVENTOS_CASO.ENVIAR_PDF,
    extras: {
      autenticidade: inicial.autenticidade, motivoAutenticidade: inicial.motivo, camadas: inicial.camadas, origemAutenticidade: 'AUTO',
    },
  });
  concluirEnvio(contexto, colaborador, r, `PDF · ${bytes.length} bytes · indício ${indicioTipo || 'nenhum'}`
    + ` · assinatura ${assinatura.resultado.toLowerCase()}${assinatura.resultado === 'PRESENTE' && !assinatura.cobreTudo ? ' sem cobrir o arquivo' : ''}`);
  return respostaDoEnvio(contexto, r.caso, r.situacao);
};

/**
 * Recusa de link com o texto da configuração em `dados.texto` (a tela usa no lugar da mensagem padrão).
 * @param {ConfigSistema} config
 * @param {string} codigo   LINK_NAO_RECONHECIDO ou LINK_NAO_ABRE.
 * @param {string} chaveTexto
 * @param {string} interno
 * @returns {ErroApp}
 */
const erroDoLink = (config, codigo, chaveTexto, interno) => new ErroApp(codigo, interno, { texto: config.textos[chaveTexto] });

/**
 * `colab.enviarLink` {link}: o texto colado inteiro, como chegou (D23).
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {RespostaEnvio}
 */
const acaoColabEnviarLink = (dados, contexto) => {
  const { config, sessao, instante } = contexto;
  exigirLimiteDeEnvio(sessao);
  const texto = typeof dados.link === 'string' ? dados.link : '';
  if (texto.trim() === '' || texto.length > ENVIO.LINK_MAX_CHARS) throw new ErroApp(CODIGOS_ERRO.ARQUIVO_INVALIDO, 'link vazio ou longo demais');
  const link = reconhecerLink(texto, config.plataformas);
  if (!link.ok) {
    if (link.motivo === 'NAO_E_LINK') throw new ErroApp(CODIGOS_ERRO.ARQUIVO_INVALIDO, 'texto colado não é link https');
    throw erroDoLink(config, CODIGOS_ERRO.LINK_NAO_RECONHECIDO, 'link_nao_reconhecido', `link não reconhecido (${link.motivo})`);
  }
  const { plataforma, codigo, parametros } = link;
  const colaborador = colaboradorDaSessao(config, sessao);
  const falhar = (motivo) => {
    registrarFalha(config, {
      cid: contexto.cid, instante, origem: 'servidor', etapa: `envio/link/${plataforma.id}`, codigo: CODIGOS_ERRO.LINK_NAO_ABRE, mensagem: motivo, tentativas: 1,
    });
    registrarEventoColaborador(contexto, colaborador, { evento: 'Envio por link', resultado: 'Link não abriu', detalhe: `${plataforma.nome}: ${motivo}` });
    return erroDoLink(config, CODIGOS_ERRO.LINK_NAO_ABRE, 'link_nao_abre', `${plataforma.id}: ${motivo}`);
  };
  if (parametros.hash !== undefined) {
    const analise = analisarHashMevo(parametros.hash, codigo, instante);
    if (!analise.valido) throw falhar(`hash do link ${analise.motivo}`);
  }
  const hashCodigo = sha256Hex(`${plataforma.id}|${codigo}`);
  const antes = lerSituacaoDaPessoa(config, sessao.empresa, sessao.pessoa);
  const repetido = envioRepetido(antes, { sha256: '', hashCodigo });
  if (repetido) {
    concluirEnvio(contexto, colaborador, { caso: repetido, repetido: true }, `link ${plataforma.nome}`);
    return respostaDoEnvio(contexto, repetido, antes);
  }
  exigirSemPendencia(antes);
  const doc = obterDocumentoDoLink(plataforma, montarUrlOficial(plataforma, codigo, parametros));
  registrarIntegracao(config, {
    cid: contexto.cid, instante, sistema: plataforma.nome, rota: 'documento pelo link', status: doc.status, ms: doc.ms, tentativas: doc.saltos + 1, resultado: doc.ok ? 'SUCESSO' : 'FALHA', erro: doc.motivo,
  });
  if (!doc.ok) throw falhar(doc.motivo);
  const sha256 = sha256Hex(doc.bytes);
  const lida = lerDocumentoDoLink(doc, { plataformas: config.plataformas, colaborador, instante });
  const plano = planejarEnvioDoLink(lida);
  const assinatura = doc.extensao === 'pdf' ? analisarAssinaturaPdf(doc.bytes) : { resultado: 'NAO_SE_APLICA', cobreTudo: false, subfiltro: '' };
  const aut = verificarAutenticidade(contexto, {
    caso: {
      ...casoVazio({}), empresa: sessao.empresa, colaborador: sessao.pessoa, sha256, hashCodigo, enviadoEm: instante, camadas: { assinatura },
    },
    leitura: lida.leitura,
    paciente: lida.leitura ? lida.leitura.paciente : null,
    chaves: lida.chaves,
    origem: 'LINK',
  });
  const r = gravarEnvio(contexto, colaborador, {
    bytes: doc.bytes,
    mime: doc.mime,
    extensao: doc.extensao,
    sha256,
    hashCodigo,
    origem: 'LINK',
    plataforma: plataforma.id,
    indicioTipo: '',
    evento: plano.evento,
    extras: {
      ...plano.extras, autenticidade: aut.autenticidade, motivoAutenticidade: aut.motivo, camadas: aut.camadas, origemAutenticidade: 'AUTO',
    },
  });
  concluirEnvio(contexto, colaborador, r, `link ${plataforma.nome} · ${doc.extensao} · ${doc.bytes.length} bytes`
    + ` · leitura ${lida.lida ? `${lida.leitura.tipo} pelo servidor` : 'pendente'}${plano.evento === EVENTOS_CASO.ENVIAR_LINK_DECLARACAO ? ' · declaração barrada' : ''}`
    + ` · autenticidade ${aut.autenticidade}`);
  return respostaDoEnvio(contexto, r.caso, r.situacao);
};

/**
 * O que o envio por link vira, pela leitura do servidor (pura; D1): declaração lida com segurança →
 * `DECLARACAO`; o resto (atestado, indefinido, não lido) → `PENDENTE_AGENDAMENTO`, na dúvida como
 * atestado. Com texto lido, a leitura nasce "OK" e o tipo lido fica em "Tipo lido pelo servidor".
 * @param {LeituraDoLink} lida
 * @returns {{evento: string, extras: Partial<Caso>}}
 */
const planejarEnvioDoLink = (lida) => {
  if (!lida.lida) return { evento: EVENTOS_CASO.ENVIAR_LINK_ATESTADO, extras: { situacaoLeitura: 'PENDENTE' } };
  const extras = { situacaoLeitura: 'OK', leitura: lida.leitura, tipoServidor: lida.leitura.tipo };
  return {
    evento: lida.declaracaoSegura ? EVENTOS_CASO.ENVIAR_LINK_DECLARACAO : EVENTOS_CASO.ENVIAR_LINK_ATESTADO,
    extras,
  };
};
