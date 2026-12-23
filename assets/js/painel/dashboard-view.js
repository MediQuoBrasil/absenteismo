/**
 * @file Dashboard do RH e do admin (prompt 6.5 e 6.8; especificação 3.1; D7): filtros de período e
 * unidade e os cartões, desenhados a partir de `calcularPainel` (indicadores.js), sem chamar a API.
 *
 * Sem seletor de data de referência (D7): cada cartão diz no subtítulo se usa a data do afastamento
 * ou a do envio. Logo abaixo dos filtros, a cobertura ("38 de 42 atestados com dias") e quantos ainda
 * não foram conferidos pela médica. Texto só por `textContent`.
 */

import { criar, etiqueta, icone } from '../ui/dom.js';
import { preencherSelect } from '../cadastro/colaboradores-view.js';
import {
  calcularPainel, dataBr, dataLocal, duracaoTexto, numeroBr, porcento, variacaoTexto,
} from './indicadores.js';
import {
  barrasEmpilhadas, barrasHorizontais, cartao, graficoColunas, indicador, legenda, segmentado, tabela, tabelaEquivalente,
} from './graficos.js';

/**
 * @typedef {import('./indicadores.js').DadosPainel} DadosPainel
 * @typedef {import('./indicadores.js').FiltroPainel} FiltroPainel
 */

/**
 * Plural simples.
 * @param {number} n
 * @param {string} um
 * @param {string} varios
 * @returns {string}
 */
const plural = (n, um, varios) => `${numeroBr(n)} ${n === 1 ? um : varios}`;

/**
 * Campo de formulário com rótulo.
 * @param {string} id
 * @param {string} rotulo
 * @param {HTMLElement} controle
 * @returns {HTMLElement}
 */
const campo = (id, rotulo, controle) => {
  controle.id = id;
  return criar('div', { classe: 'campo', filhos: [criar('label', { texto: rotulo, atributos: { for: id } }), controle] });
};

/**
 * Figura da linha de base × operação de uma unidade.
 * @param {Record<string, any>} u      Unidade de `calcularPainel().linhaBase`.
 * @param {'mes'|'semana'} tipo
 * @returns {HTMLElement}
 */
const figuraLinhaBase = (u, tipo) => {
  const t = u[tipo];
  const casas = t.por100 ? 1 : 0;
  const colunas = [
    ...t.base.map((p) => ({
      rotulo: p.rotulo, valor: p.valor, classe: 'barra-neutra', titulo: `${p.titulo}: ${numeroBr(p.valor, casas)}`,
    })),
    ...t.operacao.map((p, i) => ({
      rotulo: p.rotulo,
      valor: p.valor,
      mostrarValor: t.operacao.length <= 8 || i >= t.operacao.length - 4,
      texto: numeroBr(p.valor, casas),
      titulo: `operação, ${p.titulo}${p.parcial ? ' (em andamento)' : ''}: ${numeroBr(p.valor, casas)}`,
    })),
  ];
  const refs = t.periodos > 0 ? [
    { valor: t.media, nome: `média ${numeroBr(t.media, 1)}` },
    { valor: t.mediana, nome: `mediana ${numeroBr(t.mediana, 1)}`, pontilhada: true },
  ] : [];
  const descricao = [
    t.periodos > 0 ? `linha de base com ${t.periodos} períodos, média ${numeroBr(t.media, 1)} e mediana ${numeroBr(t.mediana, 1)}` : 'sem linha de base',
    `operação: ${t.operacao.map((p) => `${p.titulo} ${numeroBr(p.valor, casas)}`).join(', ') || 'nenhum período'}`,
  ].join('. ');
  const variacoes = t.operacao.filter((p) => !p.parcial && t.periodos > 0)
    .map((p) => `${p.rotulo} ${variacaoTexto(p.varMedia)} da média e ${variacaoTexto(p.varMediana)} da mediana`);
  const subtitulo = [plural(u.ativos, 'colaborador', 'colaboradores'), u.inicio ? `no produto desde ${dataBr(u.inicio)}` : 'início no produto não informado']
    .join(' · ');
  return criar('figure', {
    filhos: [
      criar('figcaption', { filhos: [criar('strong', { texto: u.rotulo }), criar('span', { classe: 'subtitulo', texto: subtitulo })] }),
      ...(colunas.length > 0
        ? graficoColunas({
          colunas, refs, marco: t.base.length > 0 && t.operacao.length > 0 ? { n: t.base.length, texto: 'entrada' } : null, aria: `${u.rotulo}: ${descricao}`,
        })
        : [criar('p', { classe: 'apoio', texto: 'Sem dados para este período.' })]),
      t.periodos === 0 || variacoes.length === 0
        ? criar('p', { classe: 'apoio', texto: t.periodos === 0 ? `Sem linha de base por ${tipo === 'mes' ? 'mês' : 'semana'} informada para esta unidade.` : 'Sem período fechado de operação para comparar.' })
        : criar('ul', { classe: 'apoio variacoes', filhos: variacoes.slice(-6).map((v) => criar('li', { texto: v })) }),
    ],
  });
};

/**
 * Liga o dashboard ao contêiner (uma vez por página).
 * @param {HTMLElement} destino
 * @returns {{desenhar: (dados: DadosPainel|null) => void, limpar: () => void}}
 */
const criarDashboard = (destino) => {
  /** @type {FiltroPainel} */
  const filtro = { periodo: '3', unidade: '' };
  const estado = { agrupar: /** @type {'mes'|'semana'} */ ('mes'), motivos: /** @type {'atestados'|'dias'} */ ('atestados') };
  /** @type {DadosPainel|null} */
  let dados = null;

  const periodo = /** @type {HTMLSelectElement} */ (criar('select'));
  preencherSelect(periodo, [
    { valor: 'mes', texto: 'Mês atual' }, { valor: '3', texto: 'Últimos 3 meses' }, { valor: '6', texto: 'Últimos 6 meses' },
    { valor: '12', texto: 'Últimos 12 meses' }, { valor: 'personalizado', texto: 'Personalizado' },
  ]);
  periodo.value = '3';
  const de = /** @type {HTMLInputElement} */ (criar('input', { atributos: { type: 'date' } }));
  const ate = /** @type {HTMLInputElement} */ (criar('input', { atributos: { type: 'date' } }));
  const unidade = /** @type {HTMLSelectElement} */ (criar('select'));
  const campoDe = campo('dashDe', 'De', de);
  const campoAte = campo('dashAte', 'Até', ate);
  const cobertura = criar('p', { classe: 'apoio', atributos: { role: 'status' } });
  const indicadores = criar('div', { classe: 'indicadores' });
  const painel = criar('div', { classe: 'painel' });
  destino.replaceChildren(
    criar('section', {
      classe: 'cartao',
      filhos: [criar('div', {
        classe: 'filtros',
        filhos: [campo('dashPeriodo', 'Período', periodo), campoDe, campoAte, campo('dashUnidade', 'Unidade', unidade)],
      }), cobertura],
    }),
    indicadores,
    painel,
  );

  /* eslint-disable no-use-before-define -- os cartões redesenham o painel. */
  const ler = () => {
    filtro.periodo = /** @type {FiltroPainel['periodo']} */ (periodo.value);
    filtro.de = de.value;
    filtro.ate = ate.value;
    filtro.unidade = unidade.value;
    campoDe.hidden = filtro.periodo !== 'personalizado';
    campoAte.hidden = filtro.periodo !== 'personalizado';
    desenharTudo();
  };
  [periodo, de, ate, unidade].forEach((c) => c.addEventListener('change', ler));
  /* eslint-enable no-use-before-define */

  /**
   * @param {Record<string, any>} r
   * @returns {HTMLElement}
   */
  const cartaoLinhaBase = (r) => {
    const tipo = estado.agrupar;
    const por100 = r.linhaBase.some((u) => u[tipo].por100);
    const linhas = r.linhaBase.flatMap((u) => [
      [`${u.rotulo} · linha de base`, `média ${numeroBr(u[tipo].media, 1)} · mediana ${numeroBr(u[tipo].mediana, 1)}`, '', ''],
      ...u[tipo].operacao.map((p) => [`${u.rotulo} · ${p.titulo}${p.parcial ? ' (em andamento)' : ''}`, numeroBr(p.valor, u[tipo].por100 ? 1 : 0),
        variacaoTexto(p.varMedia), variacaoTexto(p.varMediana)]),
    ]);
    return cartao('Linha de base × operação', `Atestados por ${tipo === 'mes' ? 'mês' : 'semana'}, comparados com a média e a mediana da linha de base de cada unidade · pelo afastamento`, [
      legenda([{ texto: 'Linha de base (informada)', classe: 'ln' }, { texto: 'Operação', classe: '' }, { texto: 'Média da linha de base', classe: 'lr' }, { texto: 'Mediana da linha de base', classe: 'lr2' }]),
      r.linhaBase.length > 0 ? criar('div', { classe: 'multiplos', filhos: r.linhaBase.map((u) => figuraLinhaBase(u, tipo)) }) : criar('p', { classe: 'apoio', texto: 'Nenhuma unidade com colaboradores ou linha de base.' }),
      criar('p', {
        classe: 'subtitulo',
        texto: `* Período em andamento: sem variação até fechar. ${por100 ? 'Com o número de colaboradores em todos os períodos da linha de base, a comparação é por 100 colaboradores (ativos em média no período).' : 'Sem o número de colaboradores na linha de base, a comparação é pelo número bruto; com ele, por 100 colaboradores.'}`,
      }),
      tabelaEquivalente(['Período', '#Atestados', '#× média', '#× mediana'], linhas),
    ], {
      largo: true,
      extra: segmentado('dashAgrupar', 'Agrupar por', [{ valor: 'mes', texto: 'Mês' }, { valor: 'semana', texto: 'Semana' }], tipo, (v) => {
        estado.agrupar = /** @type {'mes'|'semana'} */ (v);
        desenharTudo(); // eslint-disable-line no-use-before-define
      }),
    });
  };

  /**
   * @param {Record<string, any>} r
   * @returns {HTMLElement}
   */
  const cartaoMeses = (r) => {
    const colunas = (campoMes) => r.porMes.map((m, i) => ({
      rotulo: m.rotulo, valor: m[campoMes], mostrarValor: r.porMes.length <= 6 || i >= r.porMes.length - 3, titulo: `${m.rotulo}: ${m[campoMes]}`,
    }));
    const aria = (nome, campoMes) => `${nome}: ${r.porMes.map((m) => `${m.rotulo} ${m[campoMes]}`).join(', ')}`;
    return cartao('Atestados e dias por mês', 'Atestado conta no mês de início; os dias são distribuídos pelos meses · pelo afastamento', [
      criar('div', {
        classe: 'multiplos',
        filhos: [
          criar('figure', { filhos: [criar('figcaption', { filhos: [criar('strong', { texto: 'Atestados' })] }), ...graficoColunas({ colunas: colunas('atestados'), aria: aria('Atestados', 'atestados') })] }),
          criar('figure', { filhos: [criar('figcaption', { filhos: [criar('strong', { texto: 'Dias de afastamento' })] }), ...graficoColunas({ colunas: colunas('dias'), aria: aria('Dias de afastamento', 'dias') })] }),
        ],
      }),
      criar('p', { classe: 'subtitulo', texto: 'Ex.: atestado de 28/01 a 05/02 = 1 atestado em janeiro; 4 dias em janeiro e 5 em fevereiro. * mês em andamento.' }),
    ]);
  };

  /**
   * @param {Record<string, any>} r
   * @param {string} hoje
   * @returns {HTMLElement}
   */
  const cartaoAfastados = (r, hoje) => cartao('Afastados hoje', `${dataBr(hoje)} · pelo afastamento`, [
    r.afastados.length === 0 ? criar('p', { classe: 'apoio', texto: 'Ninguém afastado hoje.' }) : tabela(['Colaborador', 'Unidade', 'Último dia', 'Volta'], r.afastados.map((a) => [
      a.nome, a.unidade, dataBr(a.ultimoDia).slice(0, 5),
      a.voltaEm <= 7 ? etiqueta(`${dataBr(a.volta).slice(0, 5)}${a.voltaEm === 1 ? ', amanhã' : ''}`, '', 'agenda') : dataBr(a.volta).slice(0, 5),
    ])),
  ]);

  /**
   * @param {Record<string, any>} r
   * @returns {HTMLElement}
   */
  const cartaoUnidades = (r) => {
    const total = r.unidades.reduce((s, u) => ({
      ativos: s.ativos + u.ativos, atestados: s.atestados + u.atestados, dias: s.dias + u.dias, declaracoes: s.declaracoes + u.declaracoes,
    }), {
      ativos: 0, atestados: 0, dias: 0, declaracoes: 0,
    });
    return cartao('Comparação entre unidades', 'Cada unidade sobre os próprios colaboradores ativos · pelo afastamento', [
      tabela(['Unidade', '#Colaboradores ativos', '#Atestados', '#Dias', '#Taxa de afastamento', '#Declarações'], [
        ...r.unidades.map((u) => [u.rotulo, u.ativos, u.atestados, u.dias, porcento(u.taxa), u.declaracoes]),
        [criar('strong', { texto: 'Total' }), total.ativos, total.atestados, total.dias, porcento(r.kpis.taxa), total.declaracoes],
      ]),
    ], { largo: true });
  };

  /**
   * @param {Record<string, any>} r
   * @returns {HTMLElement}
   */
  const cartaoFunil = (r) => {
    const f = r.funil;
    const parte = (n) => (f.enviaram > 0 ? ` (${Math.round((n / f.enviaram) * 100)}%)` : '');
    return cartao('Funil', 'Do envio ao parecer · pelo envio', [
      barrasHorizontais([
        { rotulo: 'Enviaram atestado', valor: f.enviaram },
        { rotulo: `Agendaram${parte(f.agendaram)}`, valor: f.agendaram },
        { rotulo: `Compareceram${parte(f.compareceram)}`, valor: f.compareceram },
        { rotulo: `Parecer emitido${parte(f.parecer)}`, valor: f.parecer },
      ], Math.max(1, f.enviaram)),
      criar('dl', {
        classe: 'dados',
        filhos: [['Envio → 1º agendamento', f.envioAgendamento], ['Agendamento → consulta', f.agendamentoConsulta], ['Consulta → parecer', f.consultaParecer]]
          .map(([t, ms]) => criar('div', { filhos: [criar('dt', { texto: t }), criar('dd', { texto: `${duracaoTexto(ms)}${ms === null ? '' : ' (mediana)'}` })] })),
      }),
    ]);
  };

  /**
   * @param {Record<string, any>} r
   * @returns {HTMLElement}
   */
  const cartaoPendencias = (r) => {
    const p = r.pendencias;
    return cartao('Pendências', 'Agora (faltas: atestados enviados no período)', [criar('div', {
      classe: 'indicadores',
      filhos: [
        indicador('Sem agendar', numeroBr(p.semAgendar), p.depoisDeFaltar > 0 ? `${p.depoisDeFaltar} depois de faltar` : 'enviaram e não agendaram', true),
        indicador('Faltaram à consulta', numeroBr(p.faltaram), 'no período', true),
        indicador('Aguardando parecer', numeroBr(p.aguardando), 'consulta já feita', true),
      ],
    })]);
  };

  /**
   * @param {Record<string, any>} r
   * @returns {HTMLElement[]}
   */
  const cartoesPorEnvio = (r) => {
    const somar = (campoMes, i) => r.porMes.reduce((s, m) => s + m[campoMes][i], 0);
    const totalEmissor = [0, 1, 2].map((i) => somar('emissor', i));
    const totalEmissores = totalEmissor.reduce((s, n) => s + n, 0);
    const pctEmissor = (n) => (totalEmissores > 0 ? ` (${Math.round((n / totalEmissores) * 100)}%)` : '');
    const totalAut = [0, 1, 2].map((i) => somar('autenticidade', i));
    return [
      cartao('Declarações identificadas', 'Barradas ou reclassificadas por não serem atestado, sem consulta e sem somar dias · pelo envio', [
        barrasHorizontais(r.porMes.map((m) => ({ rotulo: m.rotulo, valor: m.declaracoes }))),
      ]),
      cartao('Emitidos por médico da MediQuo?', 'A MediQuo avalia os atestados, mas não os emite · pelo envio', [
        legenda([{ texto: `Não · ${totalEmissor[0]}${pctEmissor(totalEmissor[0])}`, classe: '' }, { texto: `Sim · ${totalEmissor[1]}${pctEmissor(totalEmissor[1])}`, classe: 'l2' },
          { texto: `Não identificado · ${totalEmissor[2]}${pctEmissor(totalEmissor[2])}`, classe: 'ln' }]),
        barrasEmpilhadas(r.porMes.map((m) => ({ rotulo: m.rotulo, segmentos: m.emissor })), ['Não', 'Sim', 'Não identificado'], ['', 's2', 's3']),
      ]),
      cartao('Autenticidade', 'Conferência documental, não clínica · pelo envio', [
        legenda([{ texto: `Conferido · ${totalAut[0]}`, classe: '' }, { texto: `Não conferido · ${totalAut[1]}`, classe: 'ln' }, { texto: `Divergente ou em análise · ${totalAut[2]}`, classe: 'l2' }]),
        barrasEmpilhadas(r.porMes.map((m) => ({ rotulo: m.rotulo, segmentos: [m.autenticidade[0], m.autenticidade[1], m.autenticidade[2]] })), ['Conferidos', 'Não conferidos', 'Divergentes ou em análise'], ['', 's3', 's2']),
        criar('p', { classe: 'subtitulo', texto: 'Não conferido não é suspeita: inclui os atestados de papel. Divergente sem parecer aparece ao RH como "em análise pela médica".' }),
      ]),
    ];
  };

  /**
   * @param {Record<string, any>} r
   * @returns {HTMLElement[]}
   */
  const cartoesAlertas = (r) => [
    cartao('Recorrência', '3 ou mais atestados em qualquer janela de 60 dias que termine no período · pelo afastamento', [
      r.recorrencia.length === 0 ? criar('p', { classe: 'apoio', texto: 'Ninguém neste período.' }) : tabela(['Colaborador', 'Unidade', '#Atestados', 'Datas de início'],
        r.recorrencia.map((x) => [x.nome, x.unidade, x.n, x.datas.map((d) => (d.slice(0, 4) === r.periodo.ate.slice(0, 4) ? dataBr(d).slice(0, 5) : dataBr(d))).join(' · ')])),
    ]),
    cartao('Atenção ao INSS', 'Mais de 15 dias em 60 dias. Alerta para o DP conferir, sem afirmar direito a benefício', [
      r.inss.length === 0 ? criar('p', { classe: 'apoio', texto: 'Ninguém neste período.' }) : tabela(['Nível', 'Colaborador', 'Unidade', '#Dias em 60 dias', 'Motivo'],
        r.inss.map((x) => [etiqueta(x.nivel, x.nivel === 'Provável' ? 'e-aviso' : 'e-neutra', 'alerta'), x.nome, x.unidade, x.dias, x.motivo])),
      criar('p', { classe: 'subtitulo', texto: '"Provável" quando os atestados da janela têm a mesma categoria da CID (código antes do ponto); a regra da Previdência fala em mesma doença.' }),
    ]),
  ];

  /**
   * @param {Record<string, any>} r
   * @returns {HTMLElement}
   */
  const cartaoMotivos = (r) => {
    const lista = r.motivos[estado.motivos];
    return cartao('Principais motivos', 'Capítulos da CID-11 · pelo afastamento', [
      lista.length === 0 ? criar('p', { classe: 'apoio', texto: 'Sem atestados no período.' }) : barrasHorizontais(lista.map((m) => ({
        rotulo: m.rotulo, valor: m.n, titulo: m.titulo, neutra: Boolean(m.neutra),
      }))),
      tabelaEquivalente(['Capítulo da CID-11', '#Atestados', '#Dias'], r.motivos.tabela.map((m) => [m.rotulo, m.atestados, m.dias])),
      criar('p', { classe: 'subtitulo', texto: 'Pelo primeiro CID do atestado. CID-10 convertido para o capítulo correspondente da CID-11.' }),
    ], {
      extra: segmentado('dashMotivos', 'Medida', [{ valor: 'atestados', texto: 'Atestados' }, { valor: 'dias', texto: 'Dias' }], estado.motivos, (v) => {
        estado.motivos = /** @type {'atestados'|'dias'} */ (v);
        desenharTudo(); // eslint-disable-line no-use-before-define
      }),
    });
  };

  /**
   * @param {Record<string, any>} r
   * @returns {HTMLElement}
   */
  const cartaoSemana = (r) => cartao('Dia da semana em que começam', 'Atestados por dia de início · pelo afastamento', [
    ...graficoColunas({
      colunas: r.diaSemana.map((d) => ({ rotulo: d.rotulo, valor: d.n, mostrarValor: true })),
      aria: `Atestados por dia de início: ${r.diaSemana.map((d) => `${d.rotulo} ${d.n}`).join(', ')}`,
    }),
    criar('h3', { texto: 'Começam na segunda, semana a semana' }),
    ...graficoColunas({
      colunas: r.segundas.map((s, i) => ({
        rotulo: String(i + 1), valor: s.n, mostrarValor: i === r.segundas.length - 1, titulo: `semana de ${dataBr(s.semana)}: ${s.n}`,
      })),
      aria: `Atestados que começam na segunda, por semana: ${r.segundas.map((s) => `semana de ${dataBr(s.semana)} ${s.n}`).join(', ')}`,
    }),
    criar('p', { classe: 'subtitulo', texto: 'A linha de base não tem dia da semana: acompanhe a evolução durante a operação.' }),
  ]);

  const desenharTudo = () => {
    if (!dados) return;
    const r = calcularPainel(dados, filtro);
    const c = r.cobertura;
    cobertura.replaceChildren(
      `${dataBr(r.periodo.de)} a ${dataBr(r.periodo.ate)} · `,
      criar('strong', { texto: `${numeroBr(c.comDias)} de ${plural(c.atestados, 'atestado', 'atestados')} com dias` }),
      c.atestados > c.comDias ? ` (${numeroBr(c.atestados - c.comDias)} não lidos, fora das contas de dias)` : '',
      ` · ${plural(c.naoConferidos, 'ainda não conferido', 'ainda não conferidos')} pela médica`,
      c.semInicio > 0 ? ` · ${plural(c.semInicio, 'sem início lido (entra pela emissão ou pelo envio)', 'sem início lido (entram pela emissão ou pelo envio)')}` : '',
      '.',
    );
    const k = r.kpis;
    indicadores.replaceChildren(
      indicador('Atestados', numeroBr(k.atestados), 'pelo afastamento'),
      indicador('Dias de afastamento', numeroBr(k.dias), 'dias corridos, sem sobreposição'),
      indicador('Taxa de afastamento por atestado', porcento(k.taxa), 'dias ÷ colaboradores ativos a cada dia'),
      indicador('Afastados hoje', numeroBr(k.afastadosHoje), `${plural(k.voltam7, 'volta', 'voltam')} nos próximos 7 dias`),
      indicador('Média de dias por atestado', numeroBr(k.mediaDias, 1), `nos ${numeroBr(c.comDias)} atestados com dias`),
      indicador('Declarações identificadas', numeroBr(k.declaracoes), 'barradas sem consulta'),
    );
    painel.replaceChildren(
      cartaoLinhaBase(r), cartaoMeses(r), cartaoAfastados(r, dataLocal(dados.agora)),
      cartao('Dias por atestado', `Média de ${numeroBr(k.mediaDias, 1)} dias · ${plural(c.comDias, 'atestado com dias', 'atestados com dias')} · pelo afastamento`, [
        barrasHorizontais(r.faixas.map((f) => ({ rotulo: f.rotulo, valor: f.n }))),
      ]),
      cartaoUnidades(r), cartaoFunil(r), cartaoPendencias(r), ...cartoesPorEnvio(r), ...cartoesAlertas(r), cartaoMotivos(r), cartaoSemana(r),
    );
  };

  return {
    desenhar: (novos) => {
      dados = novos;
      if (!dados) return;
      const varias = dados.empresas.length > 1;
      const opcoes = dados.empresas.flatMap((e) => e.unidades.map((u) => ({
        valor: `${e.id}|${u.nome}`, texto: `${varias ? `${e.nome} · ` : ''}${u.nome}${u.ativa ? '' : ' (inativa)'}`,
      })));
      preencherSelect(unidade, [{ valor: '', texto: 'Todas' }, ...opcoes]);
      filtro.unidade = unidade.value;
      campoDe.hidden = filtro.periodo !== 'personalizado';
      campoAte.hidden = filtro.periodo !== 'personalizado';
      desenharTudo();
    },
    limpar: () => {
      dados = null;
      cobertura.replaceChildren();
      indicadores.replaceChildren();
      painel.replaceChildren(criar('p', { classe: 'apoio', filhos: [icone('relogio'), ' Carregando o painel…'] }));
    },
  };
};

export default criarDashboard;
