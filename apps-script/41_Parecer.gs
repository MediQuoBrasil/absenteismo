/**
 * @file Parecer da médica em PDF (prompt 0 e 9; especificação 2.2, 4 e 5; D17, P1).
 *
 * Origem: nf-mediquo/apps-script/41_PdfIndividual.gs (HTML → PDF com escape de todo texto vindo da
 * planilha). Mudou: o conteúdo é o parecer da consulta de acompanhamento, sempre na marca MediQuo; um
 * parecer por caso, com versões (o emitido nunca é editado: a correção gera nova versão e a anterior
 * fica guardada, `Vigente = nao`); gerado na hora da emissão, não por gatilho.
 *
 * `saude.parecer` {caso, versao, texto} (médica):
 *   - caso `AGENDADO` → `CONCLUIDO`: só depois do início da consulta marcada (D17) e com dias, início e
 *     fim do atestado preenchidos (corrigidos pela médica quando a leitura não achou). Os outros casos
 *     ligados à mesma consulta (D13) ficam com "consulta realizada em" e o agendamento vira `REALIZADO`;
 *   - caso `CONCLUIDO` → nova versão do mesmo parecer;
 *   - caso `DECLARACAO` → parecer de declaração (a médica registra a reclassificação), sem mudar a situação.
 * Texto livre num campo só (seção 0): sem campos pré-definidos e sem decisão sobre o atestado. O PDF
 * traz empresa, colaborador, data do atestado e da consulta, o texto, nome e CRM da médica, data e
 * número do parecer, sem assinatura digital (P1).
 *
 * Numeração `aaaa-nnnn` **por empresa** (decisão do Incremento 6): um número global revelaria a uma
 * empresa o volume de pareceres da outra. O número é calculado fora do lock e reconferido dentro; se
 * outra emissão da mesma empresa o tomou no meio (raro: uma médica), o PDF vai para `_orfaos` e a tela
 * pede para tentar de novo. O PDF é gerado e gravado no Drive fora do lock
 * (`{empresa}/{aaaa}/Pareceres/{número}-v{versão}.pdf`, sem nome, CPF ou CID no nome do arquivo).
 * O texto do parecer nunca vai para log.
 */

/**
 * @readonly
 */
const PARECER = Object.freeze({
  TEXTO_MAX: 5000,
  PASTA: 'Pareceres',
  PREFIXO_CACHE: 'pasta:',
  TTL_S: 21600,
  COR_MARCA: '#5418ac',
});

/**
 * @typedef {Object} LinhaParecer
 * @property {number} linha
 * @property {string} numero
 * @property {string} empresa
 * @property {string} caso
 * @property {number} versao
 * @property {string} texto
 * @property {string} arquivoId
 * @property {string} medica
 * @property {string} crm
 * @property {number|null} emitidoEm
 * @property {boolean} vigente
 */

/**
 * @typedef {Object} ConteudoParecer
 * @property {string} numero
 * @property {number} versao
 * @property {number} emitidoEm
 * @property {string} empresa      Nome da empresa.
 * @property {string} colaborador  Nome completo.
 * @property {'atestado'|'declaracao'} documento
 * @property {{inicio: string|null, fim: string|null, dias: number|null}} periodo
 * @property {string|null} emissao  `aaaa-mm-dd`.
 * @property {string} consulta      `aaaa-mm-dd hh:mm` ('' sem consulta).
 * @property {string} texto
 * @property {string} medica
 * @property {string} crm
 */

/* ───────────────────────── Regras (puras) ───────────────────────── */

/**
 * Linha da aba Pareceres → registro.
 * @param {LinhaTabela} l
 * @returns {LinhaParecer}
 */
const parecerDaLinha = (l) => {
  const v = l.valores;
  return {
    linha: l.linha,
    numero: String(v[0] ?? '').replace(/^'/, ''),
    empresa: String(v[1] ?? ''),
    caso: String(v[2] ?? ''),
    versao: numeroDaCelula(v[3]),
    texto: String(v[4] ?? '').replace(/^'/, ''),
    arquivoId: String(v[5] ?? ''),
    medica: String(v[6] ?? ''),
    crm: String(v[7] ?? ''),
    emitidoEm: instanteDaCelula(v[8]),
    vigente: String(v[9] ?? '').toLowerCase() === 'sim',
  };
};

/**
 * Registro → valores da linha (pura). Número como texto fixo (a planilha não converte `2027-0001`).
 * @param {LinhaParecer} p
 * @returns {unknown[]}
 */
const valoresDoParecer = (p) => [
  celulaTextoFixo(p.numero), p.empresa, p.caso, p.versao, celulaSegura(p.texto), p.arquivoId, celulaSegura(p.medica),
  celulaSegura(p.crm), celulaData(p.emitidoEm), p.vigente ? 'sim' : 'nao',
];

/**
 * Texto do parecer enviado pela tela: sem caracteres de controle (menos quebra de linha), até 5.000.
 * @param {unknown} valor
 * @returns {string}
 * @throws {ErroApp} DADOS_INVALIDOS (vazio ou longo demais).
 */
const lerTextoDoParecer = (valor) => {
  const texto = (typeof valor === 'string' ? valor : '').replace(/\r\n?/g, '\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(/\n{3,}/g, '\n\n').trim(); // eslint-disable-line no-control-regex
  if (texto === '') throw new ErroApp(CODIGOS_ERRO.DADOS_INVALIDOS, 'parecer vazio', { campos: { texto: 'Escreva o parecer.' } });
  if (texto.length > PARECER.TEXTO_MAX) {
    throw new ErroApp(CODIGOS_ERRO.DADOS_INVALIDOS, 'parecer longo demais', { campos: { texto: `Até ${PARECER.TEXTO_MAX} caracteres.` } });
  }
  return texto;
};

/**
 * Número e versão do parecer de um caso (pura): o mesmo número com versão nova se já houver parecer;
 * senão o próximo número do ano na empresa.
 * @param {Caso} caso
 * @param {LinhaParecer[]} pareceres Da empresa do caso.
 * @param {number} instante
 * @returns {{numero: string, versao: number}}
 */
const numeracaoDoParecer = (caso, pareceres, instante) => {
  const doCaso = pareceres.filter((p) => p.caso === caso.id);
  if (doCaso.length > 0) {
    const numero = caso.parecerVigente || doCaso[0].numero;
    return { numero, versao: Math.max(...doCaso.filter((p) => p.numero === numero).map((p) => p.versao), 0) + 1 };
  }
  const ano = String(partesLocais(instante).ano);
  const maior = pareceres.map((p) => /^(\d{4})-(\d{4,})$/.exec(p.numero)).filter((m) => m && m[1] === ano)
    .reduce((acc, m) => Math.max(acc, Number(m[2])), 0);
  return { numero: `${ano}-${String(maior + 1).padStart(4, '0')}`, versao: 1 };
};

/**
 * O que a emissão faz, pela situação do caso (pura).
 * @param {Caso} caso
 * @param {Agendamento[]} agendamentos Da pessoa.
 * @param {number} agora
 * @returns {{evento: EventoCaso, ag: Agendamento|null}}
 * @throws {ErroApp} TRANSICAO_INVALIDA, CONSULTA_NAO_COMECOU ou DIAS_OBRIGATORIOS.
 */
const planejarParecer = (caso, agendamentos, agora) => {
  const S = SITUACOES_CASO;
  const E = EVENTOS_CASO;
  if (caso.situacao === S.CONCLUIDO) return { evento: { tipo: E.NOVA_VERSAO_PARECER }, ag: agendamentoDoCaso(caso, agendamentos) };
  if (caso.situacao === S.DECLARACAO) return { evento: { tipo: E.PARECER_DECLARACAO }, ag: agendamentoDoCaso(caso, agendamentos) };
  if (caso.situacao !== S.AGENDADO) throw new ErroApp(CODIGOS_ERRO.TRANSICAO_INVALIDA, `parecer com caso ${caso.situacao}`);
  const ag = agendamentos.find((a) => a.id === caso.agendamentoAtual) || null;
  const inicio = ag ? inicioDoAgendamento(ag) : null;
  if (inicio === null || inicio > agora) throw new ErroApp(CODIGOS_ERRO.CONSULTA_NAO_COMECOU, 'parecer antes do início da consulta (D17)');
  if (!diasPreenchidosDoCaso(caso)) throw new ErroApp(CODIGOS_ERRO.DIAS_OBRIGATORIOS, 'parecer sem dias, início e fim');
  return { evento: { tipo: E.EMITIR_PARECER, inicioConsulta: inicio, diasPreenchidos: true }, ag };
};

/**
 * Escapa texto para HTML.
 * @param {unknown} texto
 * @returns {string}
 */
const escaparHtml = (texto) => String(texto ?? '').replace(/[&<>"']/g, (c) => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
}[c]));

/**
 * `aaaa-mm-dd hh:mm` → `dd/mm/aaaa às hh:mm`.
 * @param {string} dataHora
 * @returns {string}
 */
const dataHoraBr = (dataHora) => (dataHora ? `${dataBr(dataHora.slice(0, 10))} às ${dataHora.slice(11, 16)}` : '');

/**
 * Linhas de identificação do parecer (pura; as mesmas da prévia no navegador da médica).
 * @param {ConteudoParecer} c
 * @returns {Array<[string, string]>}
 */
const linhasDoParecer = (c) => {
  const p = c.periodo;
  let documento = 'Declaração de comparecimento';
  if (c.documento === 'atestado') {
    const periodo = p.inicio && p.fim ? `${dataBr(p.inicio)} a ${dataBr(p.fim)}` : '';
    documento = `Atestado${periodo ? ` de ${periodo}` : ''}${p.dias ? ` (${p.dias} ${p.dias === 1 ? 'dia' : 'dias'})` : ''}`;
  }
  return [
    ['Empresa', c.empresa],
    ['Colaborador', c.colaborador],
    ['Documento', documento],
    ['Emissão do documento', c.emissao ? dataBr(c.emissao) : 'não informada'],
    ['Consulta de acompanhamento', c.consulta ? dataHoraBr(c.consulta) : 'sem consulta'],
  ];
};

/**
 * HTML do parecer (pura). Todo texto é escapado; o parecer mantém as quebras de linha.
 * @param {ConteudoParecer} c
 * @returns {string}
 */
const htmlDoParecer = (c) => {
  const e = escaparHtml;
  const dados = linhasDoParecer(c).map(([rotulo, valor]) => `<tr><th>${e(rotulo)}</th><td>${e(valor)}</td></tr>`).join('');
  const paragrafos = c.texto.split(/\n{2,}/).map((p) => `<p>${p.split('\n').map(e).join('<br>')}</p>`).join('');
  return `<!DOCTYPE html><html lang="pt-BR"><head><meta charset="UTF-8"><style>
body{font-family:Arial,sans-serif;color:#1f1f29;font-size:11pt;margin:32px}
.marca{color:${PARECER.COR_MARCA};font-size:20pt;font-weight:bold;margin:0}
h1{font-size:15pt;margin:4px 0 2px}.sub{color:#555;margin:0 0 18px;font-size:10pt}
table{border-collapse:collapse;width:100%;margin:0 0 18px}th,td{text-align:left;padding:5px 8px;border-bottom:1px solid #ddd;vertical-align:top}
th{width:34%;color:#555;font-weight:normal}h2{font-size:12pt;margin:0 0 8px}p{margin:0 0 10px;line-height:1.45}
.assina{margin-top:28px;border-top:1px solid #999;padding-top:8px}.rodape{margin-top:28px;color:#777;font-size:8.5pt}
</style></head><body>
<p class="marca">MediQuo</p>
<h1>Parecer da consulta de acompanhamento</h1>
<p class="sub">Nº ${e(c.numero)}${c.versao > 1 ? ` · versão ${c.versao}` : ''} · emitido em ${e(formatarInstante(c.emitidoEm))}</p>
<table>${dados}</table>
<h2>Parecer</h2>
${paragrafos}
<div class="assina"><strong>${e(c.medica)}</strong><br>Medicina do trabalho${c.crm ? ` · CRM ${e(c.crm)}` : ''}</div>
<p class="rodape">Parecer da consulta de acompanhamento emitido pelo sistema de gestão de atestados da MediQuo. Os dias do atestado valem como foram emitidos. Documento sem assinatura digital.</p>
</body></html>`;
};

/* ───────────────────────── Drive ───────────────────────── */

/**
 * Pasta de pareceres da empresa no ano, com o ID em cache (escopo Script, 6 h; pasta que não abre pelo
 * ID é procurada de novo pelo nome; `null` no get: procura e cria).
 * @param {ConfigSistema} config
 * @param {string} empresa
 * @param {number} instante
 * @returns {GoogleAppsScript.Drive.Folder}
 */
const pastaDePareceres = (config, empresa, instante) => {
  const { ano } = partesLocais(instante);
  const chave = `${PARECER.PREFIXO_CACHE}${config.teste.ativo ? 't' : 'p'}:par:${empresa}:${ano}`;
  const emCache = cacheLerJson(chave);
  if (emCache !== null) {
    try {
      return DriveApp.getFolderById(String(emCache));
    } catch (erro) {
      logTecnico('warn', 'parecer', 'pasta em cache não abriu: procurando de novo', { empresa, ano });
    }
  }
  const pasta = pastaFilha(pastaFilha(pastaFilha(pastaRaizDoModo(config), empresa), String(ano)), PARECER.PASTA);
  cacheGravarJson(chave, pasta.getId(), PARECER.TTL_S);
  return pasta;
};

/**
 * Gera o PDF e grava no Drive. Fora do lock.
 * @param {ConfigSistema} config
 * @param {string} empresa
 * @param {ConteudoParecer} conteudo
 * @param {number} instante
 * @returns {GoogleAppsScript.Drive.File}
 */
const salvarPdfDoParecer = (config, empresa, conteudo, instante) => {
  const inicio = Date.now();
  const pdf = Utilities.newBlob(htmlDoParecer(conteudo), 'text/html', 'parecer.html').getAs('application/pdf')
    .setName(`${conteudo.numero}-v${conteudo.versao}.pdf`);
  const arquivo = pastaDePareceres(config, empresa, instante).createFile(pdf);
  logTecnico('info', 'parecer', 'PDF gravado', {
    empresa, numero: conteudo.numero, versao: conteudo.versao, ms: Date.now() - inicio,
  });
  return arquivo;
};

/**
 * Pareceres de uma empresa.
 * @param {ConfigSistema} config
 * @param {string} empresa
 * @returns {LinhaParecer[]}
 */
const lerPareceresDaEmpresa = (config, empresa) => lerComEscopo(config, ABAS_ESTADO.PARECERES, { empresa }).map(parecerDaLinha);

/* ───────────────────────── Ação ───────────────────────── */

/**
 * Conteúdo do PDF a partir do caso (valores que valem: os corrigidos pela médica).
 * @param {ContextoAutenticado} contexto
 * @param {Caso} caso
 * @param {{numero: string, versao: number}} numeracao
 * @param {Agendamento|null} ag
 * @param {string} texto
 * @returns {ConteudoParecer}
 */
const conteudoDoParecer = (contexto, caso, numeracao, ag, texto) => {
  const { config, sessao, instante } = contexto;
  const achada = buscarPorChaveComEscopo(config, ABAS_ESTADO.COLABORADORES, { empresa: caso.empresa }, caso.colaborador);
  const acesso = acessoDaSessao(config, sessao);
  const v = valoresEfetivosDoCaso(caso);
  const empresa = config.empresas[caso.empresa];
  return {
    numero: numeracao.numero,
    versao: numeracao.versao,
    emitidoEm: instante,
    empresa: empresa ? empresa.nome : caso.empresa,
    colaborador: achada ? registroColaboradorDaLinha(achada).nome : '',
    documento: caso.situacao === SITUACOES_CASO.DECLARACAO ? 'declaracao' : 'atestado',
    periodo: {
      inicio: /** @type {string|null} */ (v.inicio.valor), fim: /** @type {string|null} */ (v.fim.valor), dias: /** @type {number|null} */ (v.dias.valor),
    },
    emissao: /** @type {string|null} */ (v.emissao.valor),
    consulta: ag ? ag.dataHora : '',
    texto,
    medica: acesso ? acesso.nome : sessao.nome,
    crm: acesso ? acesso.crm : '',
  };
};

/**
 * `saude.parecer` {caso, versao, texto}: emite o parecer (ou nova versão) e gera o PDF.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {{numero: string, versao: number, emitidoEm: number, situacao: string, versaoCaso: number}}
 */
const acaoSaudeParecer = (dados, contexto) => {
  const { config, sessao, instante } = contexto;
  const versao = lerVersaoDoCaso(dados.versao);
  const texto = lerTextoDoParecer(dados.texto);
  const caso = lerCasoDaSessao(config, sessao, dados.caso);
  exigirVersaoDoCaso(caso, versao);
  const situacao = lerSituacaoDaPessoa(config, caso.empresa, caso.colaborador);
  const plano = planejarParecer(caso, situacao.agendamentos, instante);
  const ator = atorDaSessao(sessao);
  aplicarEvento(caso, { ...plano.evento, parecer: 'conferencia' }, ator, instante);
  const numeracao = numeracaoDoParecer(caso, lerPareceresDaEmpresa(config, caso.empresa), instante);
  const conteudo = conteudoDoParecer(contexto, caso, numeracao, plano.ag, texto);
  const arquivo = salvarPdfDoParecer(config, caso.empresa, conteudo, instante);
  let r;
  try {
    r = comLockDoScript('parecer.emitir', () => {
      const { situacao: agora, atual } = relerCasoEPessoa(config, caso);
      exigirVersaoDoCaso(atual, versao);
      const pareceres = lerPareceresDaEmpresa(config, caso.empresa);
      const conferida = numeracaoDoParecer(atual, pareceres, instante);
      if (conferida.numero !== numeracao.numero || conferida.versao !== numeracao.versao) {
        throw new ErroApp(CODIGOS_ERRO.LOCK_INDISPONIVEL, `numeração do parecer mudou (${numeracao.numero})`);
      }
      const p = planejarParecer(atual, agora.agendamentos, instante);
      const { caso: novo, historico } = aplicarEvento(atual, { ...p.evento, parecer: numeracao.numero }, ator, instante);
      const emitiu = p.evento.tipo === EVENTOS_CASO.EMITIR_PARECER;
      const inicio = p.ag ? inicioDoAgendamento(p.ag) : null;
      const ligados = emitiu && p.ag ? agora.casos.filter((c) => c.id !== atual.id && p.ag.casos.includes(c.id)
        && c.situacao === SITUACOES_CASO.AGENDADO && c.consultaRealizadaEm === null)
        .map((c) => ({ ...aplicarEvento(c, { tipo: EVENTOS_CASO.COMPARECEU, em: inicio }, ator, instante), linha: c.linha })) : [];
      const agendamentosAlterados = emitiu && p.ag && p.ag.situacao === SITUACOES_AGENDAMENTO.ATIVO
        ? [{ ...p.ag, situacao: SITUACOES_AGENDAMENTO.REALIZADO, encerradoEm: instante }] : [];
      const antigos = pareceres.filter((x) => x.caso === atual.id && x.vigente).map((x) => ({ ...x, vigente: false }));
      if (antigos.length > 0) {
        regravarComEscopo(config, ABAS_ESTADO.PARECERES, { empresa: caso.empresa }, antigos.map((x) => ({ linha: x.linha, valores: valoresDoParecer(x) })));
      }
      anexarComEscopo(config, ABAS_ESTADO.PARECERES, { empresa: caso.empresa }, [valoresDoParecer({
        linha: 0,
        numero: numeracao.numero,
        empresa: caso.empresa,
        caso: atual.id,
        versao: numeracao.versao,
        texto,
        arquivoId: arquivo.getId(),
        medica: conteudo.medica,
        crm: conteudo.crm,
        emitidoEm: instante,
        vigente: true,
      })]);
      gravarCasos(config, caso.empresa, {
        casosAlterados: [{ ...novo, linha: atual.linha }, ...ligados.map((x) => ({ ...x.caso, linha: x.linha }))],
        agendamentosAlterados,
        historico: [{ caso: novo, historico }, ...ligados.map((x) => ({ caso: x.caso, historico: x.historico }))],
      }, instante, contexto.cid);
      return novo;
    });
  } catch (erro) {
    moverParaOrfaos(config, arquivo);
    throw erro;
  }
  invalidarCachesDoCaso(caso.empresa, [caso.colaborador]);
  registrarEventoEquipe(contexto, caso, {
    evento: numeracao.versao > 1 ? 'Parecer: nova versão' : 'Parecer emitido',
    resultado: r.situacao,
    detalhe: `nº ${numeracao.numero} · versão ${numeracao.versao}`,
  });
  return {
    numero: numeracao.numero, versao: numeracao.versao, emitidoEm: instante, situacao: r.situacao, versaoCaso: r.versao,
  };
};
