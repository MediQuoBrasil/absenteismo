/**
 * @file Indicadores do dashboard do RH e do admin (prompt 6.5 e 6.8; especificação 3.1; D7, D8),
 * puros: rodam na memória do navegador sobre a lista do `gestao.painel`, sem chamar a API.
 *
 * Regras (prompt 6.5):
 * - Cada cartão usa a própria data (D7): pelo afastamento (início do atestado; sem início lido, a
 *   emissão; sem ela, o envio, marcado "não lido") ou pelo envio.
 * - Dias corridos; períodos sobrepostos da mesma pessoa contam uma vez (cada dia fica com o atestado
 *   que começou primeiro). O atestado conta no mês de início; os dias vão para os meses do calendário.
 *   Dias contam até o fim do período (nos períodos prontos, hoje): dia que ainda não chegou não é
 *   afastamento.
 * - `ENCERRADO` fica fora de tudo; `DECLARACAO` só entra em "Declarações identificadas". Atestado sem
 *   dias é "não lido", nunca zero, e o painel mostra a cobertura.
 * - Taxa de afastamento = dias de afastamento ÷ soma, dia a dia, dos colaboradores ativos (pelos
 *   períodos de atividade). Nunca "absenteísmo total".
 * - Recorrência: 3 ou mais atestados em qualquer janela de 60 dias que termine dentro do período (a
 *   janela pode começar antes). INSS: mais de 15 dias numa janela de 60 dias (mesma regra); como o
 *   atestado vale como foi emitido, a janela pode terminar nos dias já emitidos depois do período.
 *   "Provável" quando todos os atestados da janela têm uma categoria-raiz da CID em comum (D8);
 *   "Conferir" quando os CIDs são diferentes ou faltam.
 * - Linha de base × operação: média e mediana da linha de base de cada unidade (mês e semana), por
 *   100 colaboradores quando todos os períodos informados trazem o número de colaboradores; senão,
 *   pelo número bruto. Mês ou semana em andamento não tem variação.
 */

import { capituloDoCid, raizDoCid, CAPITULOS_CID11 } from '../atestado/cid-capitulos.js';

const DIA_MS = 24 * 60 * 60 * 1000;
const FUSO = 'America/Sao_Paulo';
const MESES = Object.freeze(['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez']);
const SEMANA = Object.freeze(['seg', 'ter', 'qua', 'qui', 'sex', 'sáb', 'dom']);

/** Janela da recorrência e do INSS, em dias (prompt 6.5). */
export const JANELA_DIAS = 60;
/** Atestados na janela para a recorrência. */
export const RECORRENCIA_MIN = 3;
/** Dias na janela acima dos quais o INSS entra em atenção. */
export const INSS_DIAS = 15;
/** Pontos da linha de base mostrados no gráfico (os mais recentes). */
const LINHA_BASE_PONTOS = 12;
/** Capítulos mostrados em "Principais motivos" antes de "Outros capítulos". */
const MOTIVOS_MAX = 5;

/**
 * @typedef {import('../saude/painel-saude.js').CasoTela} CasoTela
 */

/**
 * @typedef {Object} PeriodoAtividade
 * @property {string} de    `aaaa-mm-dd` ('' = desde sempre).
 * @property {string|null} ate
 */

/**
 * @typedef {Object} ColaboradorPainel
 * @property {string} id
 * @property {string} nome
 * @property {string} unidade
 * @property {boolean} ativo
 * @property {string} empresa
 * @property {string} empresaNome
 * @property {PeriodoAtividade[]} [periodos]
 */

/**
 * @typedef {Object} LinhaBaseItem
 * @property {string} unidade
 * @property {'mes'|'semana'} tipo
 * @property {string} periodo
 * @property {number} atestados
 * @property {number|null} colaboradores
 */

/**
 * @typedef {Object} EmpresaPainel
 * @property {string} id
 * @property {string} nome
 * @property {Array<{nome: string, ativa: boolean, inicio: string}>} unidades
 * @property {LinhaBaseItem[]} linhaBase
 */

/**
 * @typedef {Object} DadosPainel
 * @property {number} agora
 * @property {EmpresaPainel[]} empresas
 * @property {CasoTela[]} casos
 * @property {ColaboradorPainel[]} colaboradores
 */

/**
 * @typedef {Object} FiltroPainel
 * @property {'mes'|'3'|'6'|'12'|'personalizado'} periodo
 * @property {string} [de]       `aaaa-mm-dd` (personalizado).
 * @property {string} [ate]      `aaaa-mm-dd` (personalizado).
 * @property {string} unidade    Chave `empresa|unidade`, ou '' (todas).
 */

/* ───────────────────────── Datas ───────────────────────── */

/**
 * `aaaa-mm-dd` local (São Paulo) de um instante.
 * @param {number} instante
 * @returns {string}
 */
export const dataLocal = (instante) => new Intl.DateTimeFormat('en-CA', {
  timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date(instante));

/**
 * É uma data `aaaa-mm-dd` válida?
 * @param {unknown} iso
 * @returns {boolean}
 */
export const isoValido = (iso) => {
  if (typeof iso !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) return false;
  const d = new Date(`${iso}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso;
};

/**
 * Número do dia (dias desde 1970-01-01) de uma data `aaaa-mm-dd`.
 * @param {string} iso
 * @returns {number}
 */
export const diaNum = (iso) => Math.round(Date.parse(`${iso}T00:00:00Z`) / DIA_MS);

/**
 * `aaaa-mm-dd` de um número de dia.
 * @param {number} n
 * @returns {string}
 */
export const isoDoDia = (n) => new Date(n * DIA_MS).toISOString().slice(0, 10);

/**
 * Dia da semana de um número de dia (0 = segunda … 6 = domingo).
 * @param {number} n
 * @returns {number}
 */
export const diaDaSemana = (n) => (new Date(n * DIA_MS).getUTCDay() + 6) % 7;

/**
 * `aaaa-mm-dd` → `dd/mm/aaaa`.
 * @param {string} iso
 * @returns {string}
 */
export const dataBr = (iso) => (isoValido(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

/**
 * Primeiro e último dia (números) de um mês `aaaa-mm`.
 * @param {string} mes
 * @returns {[number, number]}
 */
const limitesDoMes = (mes) => {
  const ano = Number(mes.slice(0, 4));
  const m = Number(mes.slice(5, 7));
  const inicio = diaNum(`${mes}-01`);
  const proximo = m === 12 ? `${ano + 1}-01-01` : `${ano}-${String(m + 1).padStart(2, '0')}-01`;
  return [inicio, diaNum(proximo) - 1];
};

/**
 * Meses `aaaa-mm` de `de` até `ate` (inclusive).
 * @param {string} de  `aaaa-mm-dd`
 * @param {string} ate `aaaa-mm-dd`
 * @returns {string[]}
 */
export const mesesEntre = (de, ate) => {
  const meses = [];
  let ano = Number(de.slice(0, 4));
  let m = Number(de.slice(5, 7));
  const fim = ate.slice(0, 7);
  for (let i = 0; i < 240; i += 1) {
    const atual = `${ano}-${String(m).padStart(2, '0')}`;
    if (atual > fim) break;
    meses.push(atual);
    m += 1;
    if (m > 12) {
      m = 1;
      ano += 1;
    }
  }
  return meses;
};

/**
 * Rótulo curto de um mês ("jan", ou "jan/27" quando a lista atravessa anos).
 * @param {string} mes      `aaaa-mm`
 * @param {boolean} comAno
 * @returns {string}
 */
export const rotuloDoMes = (mes, comAno) => `${MESES[Number(mes.slice(5, 7)) - 1]}${comAno ? `/${mes.slice(2, 4)}` : ''}`;

/**
 * Período do filtro (os prontos terminam hoje): mês atual; últimos 3, 6 ou 12 meses (do primeiro dia
 * do mês, contando o atual); personalizado (datas trocadas são desfeitas).
 * @param {FiltroPainel} filtro
 * @param {string} hoje `aaaa-mm-dd`
 * @returns {{de: string, ate: string}}
 */
export const periodoDoFiltro = (filtro, hoje) => {
  if (filtro.periodo === 'personalizado' && isoValido(filtro.de) && isoValido(filtro.ate)) {
    const [de, ate] = [filtro.de, filtro.ate].sort();
    return { de, ate };
  }
  const meses = { mes: 1, 3: 3, 6: 6, 12: 12 }[filtro.periodo] || 3;
  let ano = Number(hoje.slice(0, 4));
  let m = Number(hoje.slice(5, 7)) - (meses - 1);
  while (m < 1) {
    m += 12;
    ano -= 1;
  }
  return { de: `${ano}-${String(m).padStart(2, '0')}-01`, ate: hoje };
};

/* ───────────────────────── Estatística ───────────────────────── */

/**
 * Média (`null` sem valores).
 * @param {number[]} valores
 * @returns {number|null}
 */
export const media = (valores) => (valores.length > 0 ? valores.reduce((s, v) => s + v, 0) / valores.length : null);

/**
 * Mediana (`null` sem valores).
 * @param {number[]} valores
 * @returns {number|null}
 */
export const mediana = (valores) => {
  if (valores.length === 0) return null;
  const o = [...valores].sort((a, b) => a - b);
  const meio = Math.floor(o.length / 2);
  return o.length % 2 === 1 ? o[meio] : (o[meio - 1] + o[meio]) / 2;
};

/**
 * Variação relativa de `valor` sobre `referencia` (`null` se a referência é zero ou falta).
 * @param {number} valor
 * @param {number|null} referencia
 * @returns {number|null}
 */
export const variacao = (valor, referencia) => (referencia ? (valor - referencia) / referencia : null);

/* ───────────────────────── Base: atestados e pessoas ───────────────────────── */

/**
 * @typedef {Object} AtestadoBase
 * @property {CasoTela} caso
 * @property {string} pessoa     `empresa|colaborador`
 * @property {string} unidade    `empresa|unidade`
 * @property {string} ref        Data de referência pelo afastamento (`aaaa-mm-dd`).
 * @property {number} refNum
 * @property {'inicio'|'emissao'|'envio'} fonte
 * @property {string} envio      `aaaa-mm-dd`
 * @property {number|null} dias  Os dias emitidos (`null` = não lido).
 * @property {number|null} fimNum
 * @property {string[]} cids
 * @property {boolean} conferido Corrigido pela médica ou com parecer.
 */

/**
 * Atestado do caso para os indicadores (pura). Sem início lido, vale a emissão; sem ela, o envio.
 * @param {CasoTela} caso
 * @returns {AtestadoBase}
 */
export const atestadoDoCaso = (caso) => {
  const envio = dataLocal(caso.enviadoEm);
  const inicio = isoValido(caso.inicio.valor) ? /** @type {string} */ (caso.inicio.valor) : '';
  const emissao = isoValido(caso.emissao.valor) ? /** @type {string} */ (caso.emissao.valor) : '';
  let fonte = 'envio';
  if (inicio) fonte = 'inicio';
  else if (emissao) fonte = 'emissao';
  const ref = inicio || emissao || envio;
  const refNum = diaNum(ref);
  const dias = Number.isInteger(caso.dias.valor) && /** @type {number} */ (caso.dias.valor) > 0 ? /** @type {number} */ (caso.dias.valor) : null;
  let fimNum = dias === null ? null : refNum + dias - 1;
  if (dias !== null && fonte === 'inicio' && isoValido(caso.fim.valor)) fimNum = Math.max(refNum, diaNum(/** @type {string} */ (caso.fim.valor)));
  return {
    caso,
    pessoa: `${caso.empresa}|${caso.colaborador}`,
    unidade: `${caso.empresa}|${caso.pessoa ? caso.pessoa.unidade : ''}`,
    ref,
    refNum,
    fonte: /** @type {'inicio'|'emissao'|'envio'} */ (fonte),
    envio,
    dias,
    fimNum,
    cids: Array.isArray(caso.cid.valor) ? caso.cid.valor.map(String) : [],
    conferido: Boolean(caso.dias.corrigido || caso.cid.corrigido || caso.parecer),
  };
};

/**
 * Dias de cada atestado sem sobreposição (pura): por pessoa, cada dia fica com o atestado que começou
 * primeiro. Devolve o trecho `[de, ate]` (números de dia) de cada atestado com dias.
 * @param {AtestadoBase[]} atestados
 * @returns {Map<AtestadoBase, [number, number]>}
 */
export const trechosSemSobreposicao = (atestados) => {
  const porPessoa = new Map();
  atestados.filter((a) => a.fimNum !== null).forEach((a) => porPessoa.set(a.pessoa, [...(porPessoa.get(a.pessoa) || []), a]));
  const trechos = new Map();
  porPessoa.forEach((lista) => {
    let cobertoAte = -Infinity;
    [...lista].sort((a, b) => a.refNum - b.refNum || String(a.caso.id).localeCompare(String(b.caso.id))).forEach((a) => {
      const de = Math.max(a.refNum, cobertoAte + 1);
      const ate = /** @type {number} */ (a.fimNum);
      if (de <= ate) trechos.set(a, [de, ate]);
      cobertoAte = Math.max(cobertoAte, ate);
    });
  });
  return trechos;
};

/**
 * Dias de um trecho dentro de `[de, ate]` (números de dia).
 * @param {[number, number]|undefined} trecho
 * @param {number} de
 * @param {number} ate
 * @returns {number}
 */
export const diasNoIntervalo = (trecho, de, ate) => (trecho ? Math.max(0, Math.min(trecho[1], ate) - Math.max(trecho[0], de) + 1) : 0);

/**
 * Dias-pessoa ativos de um colaborador em `[de, ate]` (números de dia), pelos períodos de atividade.
 * @param {ColaboradorPainel} pessoa
 * @param {number} de
 * @param {number} ate
 * @returns {number}
 */
export const diasAtivos = (pessoa, de, ate) => (pessoa.periodos || []).reduce((soma, p) => {
  const inicio = isoValido(p.de) ? diaNum(p.de) : -Infinity;
  const fim = isoValido(p.ate) ? diaNum(/** @type {string} */ (p.ate)) : Infinity;
  return soma + Math.max(0, Math.min(fim, ate) - Math.max(inicio, de) + 1);
}, 0);

/**
 * Categoria de "Emitido por médico da MediQuo?" para o gráfico: 0 = Não, 1 = Sim (inclusive pelo
 * nome), 2 = Não identificado.
 * @param {unknown} valor
 * @returns {0|1|2}
 */
export const categoriaEmissor = (valor) => {
  if (valor === 'Não') return 0;
  if (typeof valor === 'string' && valor.startsWith('Sim')) return 1;
  return 2;
};

/**
 * Chave de unidade de um colaborador.
 * @param {ColaboradorPainel} p
 * @returns {string}
 */
const unidadeDaPessoa = (p) => `${p.empresa}|${p.unidade}`;

/* ───────────────────────── Recorrência e INSS ───────────────────────── */

/**
 * Maior número de atestados numa janela de 60 dias que termina em `[de, ate]` (pura). O máximo
 * acontece com a janela terminando em `de` ou num início de atestado dentro do período.
 * @param {number[]} inicios Números de dia (início de cada atestado da pessoa).
 * @param {number} de
 * @param {number} ate
 * @returns {{n: number, datas: number[]}}
 */
export const maiorRecorrencia = (inicios, de, ate) => {
  const ordenados = [...inicios].sort((a, b) => a - b);
  const fins = [de, ...ordenados.filter((d) => d >= de && d <= ate)];
  return fins.reduce((melhor, fim) => {
    const datas = ordenados.filter((d) => d <= fim && d > fim - JANELA_DIAS);
    return datas.length >= melhor.n ? { n: datas.length, datas } : melhor;
  }, { n: 0, datas: [] });
};

/**
 * Maior soma de dias de afastamento numa janela de 60 dias que termina em `[de, ate]` (pura).
 * @param {Array<[number, number]>} trechos Sem sobreposição.
 * @param {number} de
 * @param {number} ate
 * @returns {{dias: number, fim: number}}
 */
export const maiorJanelaDeDias = (trechos, de, ate) => {
  const inicio = de - JANELA_DIAS + 1;
  if (ate < de || trechos.length === 0) return { dias: 0, fim: de };
  const tamanho = ate - inicio + 1;
  const coberto = new Uint8Array(tamanho);
  trechos.forEach(([a, b]) => {
    for (let d = Math.max(a, inicio); d <= Math.min(b, ate); d += 1) coberto[d - inicio] = 1;
  });
  const acumulado = new Int32Array(tamanho + 1);
  for (let i = 0; i < tamanho; i += 1) acumulado[i + 1] = acumulado[i] + coberto[i];
  let melhor = { dias: 0, fim: de };
  for (let fim = de; fim <= ate; fim += 1) {
    const i = fim - inicio;
    const dias = acumulado[i + 1] - acumulado[Math.max(0, i + 1 - JANELA_DIAS)];
    if (dias > melhor.dias) melhor = { dias, fim };
  }
  return melhor;
};

/**
 * Nível do alerta do INSS pelos CIDs dos atestados da janela (pura): "Provável" quando todos têm CID
 * e há uma categoria-raiz em comum (D8); senão "Conferir".
 * @param {string[][]} cidsPorAtestado
 * @returns {{nivel: 'Provável'|'Conferir', motivo: string}}
 */
export const nivelInss = (cidsPorAtestado) => {
  if (cidsPorAtestado.length === 0 || cidsPorAtestado.some((c) => c.length === 0)) return { nivel: 'Conferir', motivo: 'Sem CID em algum atestado' };
  const [primeiro, ...resto] = cidsPorAtestado.map((c) => new Set(c.map(raizDoCid)));
  const comum = [...primeiro].find((raiz) => resto.every((s) => s.has(raiz)));
  return comum ? { nivel: 'Provável', motivo: `Mesma categoria (${comum})` } : { nivel: 'Conferir', motivo: 'CIDs diferentes' };
};

/* ───────────────────────── Linha de base ───────────────────────── */

/**
 * Resumo da linha de base de uma unidade num tipo (pura): valores, média e mediana; por 100
 * colaboradores quando todos os períodos trazem o número de colaboradores.
 * @param {LinhaBaseItem[]} itens Da unidade e do tipo.
 * @returns {{por100: boolean, pontos: Array<{periodo: string, valor: number, atestados: number}>, media: number|null, mediana: number|null}}
 */
export const resumoLinhaBase = (itens) => {
  const ordenados = [...itens].sort((a, b) => a.periodo.localeCompare(b.periodo));
  const por100 = ordenados.length > 0 && ordenados.every((i) => Number.isInteger(i.colaboradores) && /** @type {number} */ (i.colaboradores) > 0);
  const pontos = ordenados.map((i) => ({
    periodo: i.periodo,
    atestados: i.atestados,
    valor: por100 ? (i.atestados * 100) / /** @type {number} */ (i.colaboradores) : i.atestados,
  }));
  const valores = pontos.map((p) => p.valor);
  return {
    por100, pontos, media: media(valores), mediana: mediana(valores),
  };
};

/* ───────────────────────── Painel ───────────────────────── */

/**
 * @typedef {Object} PontoGrafico
 * @property {string} rotulo
 * @property {number} valor
 * @property {'base'|'operacao'} serie
 * @property {boolean} parcial      Mês ou semana em andamento (sem variação).
 * @property {number} [atestados]
 * @property {number|null} [varMedia]
 * @property {number|null} [varMediana]
 * @property {string} [titulo]
 */

/**
 * Pontos de operação de uma unidade, por mês ou por semana (pura).
 * @param {{tipo: 'mes'|'semana', inicio: number, ateNum: number, deNum: number, atestados: AtestadoBase[],
 *   pessoas: ColaboradorPainel[], por100: boolean, ref: {media: number|null, mediana: number|null}, comAno: boolean}} p
 * @returns {PontoGrafico[]}
 */
const pontosDeOperacao = (p) => {
  const desde = Math.max(p.deNum, p.inicio);
  if (desde > p.ateNum) return [];
  /** @type {Array<{de: number, ate: number, rotulo: string, titulo: string}>} */
  let blocos = [];
  if (p.tipo === 'mes') {
    blocos = mesesEntre(isoDoDia(desde), isoDoDia(p.ateNum)).map((mes) => {
      const [de, ate] = limitesDoMes(mes);
      return {
        de, ate, rotulo: rotuloDoMes(mes, p.comAno), titulo: `${rotuloDoMes(mes, true)}`,
      };
    });
  } else {
    for (let s = desde - diaDaSemana(desde); s <= p.ateNum; s += 7) {
      blocos.push({
        de: s, ate: s + 6, rotulo: dataBr(isoDoDia(s)).slice(0, 5), titulo: `semana de ${dataBr(isoDoDia(s))}`,
      });
    }
  }
  return blocos.map((b) => {
    const de = Math.max(b.de, desde);
    const ate = Math.min(b.ate, p.ateNum);
    const atestados = p.atestados.filter((a) => a.refNum >= de && a.refNum <= ate).length;
    let valor = atestados;
    if (p.por100) {
      const diasPessoa = p.pessoas.reduce((s, x) => s + diasAtivos(x, de, ate), 0);
      const mediaAtivos = diasPessoa / (ate - de + 1);
      valor = mediaAtivos > 0 ? (atestados * 100) / mediaAtivos : 0;
    }
    const parcial = b.ate > p.ateNum;
    return {
      rotulo: `${b.rotulo}${parcial ? '*' : ''}`,
      titulo: b.titulo,
      valor,
      atestados,
      serie: 'operacao',
      parcial,
      varMedia: parcial ? null : variacao(valor, p.ref.media),
      varMediana: parcial ? null : variacao(valor, p.ref.mediana),
    };
  });
};

/**
 * Calcula todos os cartões do dashboard (pura).
 * @param {DadosPainel} dados
 * @param {FiltroPainel} filtro
 * @returns {Record<string, any>}
 */
export const calcularPainel = (dados, filtro) => {
  const hoje = dataLocal(dados.agora);
  const hojeNum = diaNum(hoje);
  const { de, ate } = periodoDoFiltro(filtro, hoje);
  const deNum = diaNum(de);
  const ateNum = diaNum(ate);
  const ateConta = Math.min(ateNum, hojeNum);
  const variasEmpresas = dados.empresas.length > 1;
  const nomeEmpresa = new Map(dados.empresas.map((e) => [e.id, e.nome]));
  const rotuloUnidade = (chave) => {
    const [empresa, unidade] = chave.split('|');
    const nome = unidade || 'Sem unidade';
    return variasEmpresas ? `${nomeEmpresa.get(empresa) || empresa} · ${nome}` : nome;
  };
  const naUnidade = (chave) => !filtro.unidade || chave === filtro.unidade;

  const pessoas = dados.colaboradores.filter((p) => naUnidade(unidadeDaPessoa(p)));
  const validos = dados.casos.filter((c) => c.situacao !== 'ENCERRADO');
  const todosAtestados = validos.filter((c) => c.situacao !== 'DECLARACAO').map(atestadoDoCaso);
  const atestados = todosAtestados.filter((a) => naUnidade(a.unidade));
  const declaracoes = validos.filter((c) => c.situacao === 'DECLARACAO' && naUnidade(`${c.empresa}|${c.pessoa ? c.pessoa.unidade : ''}`));
  const trechos = trechosSemSobreposicao(atestados);
  const noPeriodo = atestados.filter((a) => a.refNum >= deNum && a.refNum <= ateNum);
  const enviadosNoPeriodo = atestados.filter((a) => a.envio >= de && a.envio <= ate);
  const diasNoPeriodo = (lista) => lista.reduce((s, a) => s + diasNoIntervalo(trechos.get(a), deNum, ateConta), 0);
  const diasPessoa = pessoas.reduce((s, p) => s + diasAtivos(p, deNum, ateConta), 0);
  const comDias = noPeriodo.filter((a) => a.dias !== null);
  const meses = mesesEntre(de, ate);
  const comAno = meses.length > 0 && meses[0].slice(0, 4) !== meses[meses.length - 1].slice(0, 4);
  const mesesInfo = meses.map((mes) => {
    const [a, b] = limitesDoMes(mes);
    return {
      mes, de: Math.max(a, deNum), ate: Math.min(b, ateNum), parcial: b > ateNum, rotulo: `${rotuloDoMes(mes, comAno)}${b > ateNum ? '*' : ''}`,
    };
  });
  const mesDoIso = (iso) => iso.slice(0, 7);

  /* Afastados hoje: blocos contínuos por pessoa. */
  const blocos = new Map();
  [...trechos.entries()].sort((x, y) => x[1][0] - y[1][0]).forEach(([a, [i, f]]) => {
    const lista = blocos.get(a.pessoa) || [];
    const ultimo = lista[lista.length - 1];
    if (ultimo && i <= ultimo.fim + 1) ultimo.fim = Math.max(ultimo.fim, f);
    else lista.push({ inicio: i, fim: f, caso: a.caso });
    blocos.set(a.pessoa, lista);
  });
  const afastados = [];
  blocos.forEach((lista) => lista.filter((b) => b.inicio <= hojeNum && b.fim >= hojeNum).forEach((b) => {
    afastados.push({
      nome: b.caso.pessoa ? b.caso.pessoa.nome : '–', unidade: rotuloUnidade(`${b.caso.empresa}|${b.caso.pessoa ? b.caso.pessoa.unidade : ''}`), ultimoDia: isoDoDia(b.fim), volta: isoDoDia(b.fim + 1), voltaEm: b.fim + 1 - hojeNum,
    });
  }));
  afastados.sort((x, y) => x.ultimoDia.localeCompare(y.ultimoDia) || x.nome.localeCompare(y.nome, 'pt-BR'));

  /* Faixas de dias. */
  const faixas = [['1 dia', 1, 1], ['2 a 3 dias', 2, 3], ['4 a 7 dias', 4, 7], ['8 a 15 dias', 8, 15], ['Mais de 15', 16, Infinity]]
    .map(([rotulo, min, max]) => ({ rotulo, n: comDias.filter((a) => a.dias >= min && a.dias <= max).length }));

  /* Comparação entre unidades. */
  const chavesUnidades = new Set([
    ...dados.empresas.flatMap((e) => e.unidades.filter((u) => u.ativa).map((u) => `${e.id}|${u.nome}`)),
    ...dados.colaboradores.map(unidadeDaPessoa),
  ]);
  const unidades = [...chavesUnidades].filter(naUnidade).sort((x, y) => rotuloUnidade(x).localeCompare(rotuloUnidade(y), 'pt-BR')).map((chave) => {
    const daUnidade = pessoas.filter((p) => unidadeDaPessoa(p) === chave);
    const ats = noPeriodo.filter((a) => a.unidade === chave);
    const diasU = diasNoPeriodo(atestados.filter((a) => a.unidade === chave));
    const pd = daUnidade.reduce((s, p) => s + diasAtivos(p, deNum, ateConta), 0);
    return {
      chave,
      rotulo: rotuloUnidade(chave),
      ativos: daUnidade.filter((p) => diasAtivos(p, ateConta, ateConta) > 0).length,
      atestados: ats.length,
      dias: diasU,
      taxa: pd > 0 ? diasU / pd : null,
      declaracoes: declaracoes.filter((c) => `${c.empresa}|${c.pessoa ? c.pessoa.unidade : ''}` === chave && dataLocal(c.enviadoEm) >= de && dataLocal(c.enviadoEm) <= ate).length,
    };
  }).filter((u) => u.ativos > 0 || u.atestados > 0 || u.declaracoes > 0);

  /* Funil (pelo envio). */
  const funilBase = enviadosNoPeriodo.map((a) => a.caso);
  const duracoes = (f) => funilBase.map(f).filter((v) => Number.isFinite(v) && v >= 0);
  const funil = {
    enviaram: funilBase.length,
    agendaram: funilBase.filter((c) => c.primeiroAgendamentoEm).length,
    compareceram: funilBase.filter((c) => c.consultaRealizadaEm).length,
    parecer: funilBase.filter((c) => c.parecer).length,
    envioAgendamento: mediana(duracoes((c) => (c.primeiroAgendamentoEm ? c.primeiroAgendamentoEm - c.enviadoEm : NaN))),
    agendamentoConsulta: mediana(duracoes((c) => (c.primeiroAgendamentoEm && c.consultaRealizadaEm ? c.consultaRealizadaEm - c.primeiroAgendamentoEm : NaN))),
    consultaParecer: mediana(duracoes((c) => (c.consultaRealizadaEm && c.parecer ? c.parecer.emitidoEm - c.consultaRealizadaEm : NaN))),
  };

  /* Pendências (agora; "faltaram" no período). */
  const abertos = atestados.map((a) => a.caso);
  const pendentes = abertos.filter((c) => c.situacao === 'PENDENTE_AGENDAMENTO');
  const pendencias = {
    semAgendar: pendentes.length,
    depoisDeFaltar: pendentes.filter((c) => c.ultimoAgendamento === 'FALTOU').length,
    faltaram: funilBase.filter((c) => c.faltas > 0).length,
    aguardando: abertos.filter((c) => {
      if (c.situacao !== 'AGENDADO' || !c.consulta) return false;
      const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(c.consulta.dataHora);
      return m !== null && Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 3, +m[5]) <= dados.agora;
    }).length,
  };

  /* Por mês: atestados e dias (afastamento); declarações, emissor e autenticidade (envio). */
  const porMes = mesesInfo.map((m) => ({
    ...m,
    atestados: noPeriodo.filter((a) => mesDoIso(a.ref) === m.mes).length,
    dias: atestados.reduce((s, a) => s + diasNoIntervalo(trechos.get(a), m.de, Math.min(m.ate, ateConta)), 0),
    declaracoes: declaracoes.filter((c) => { const d = dataLocal(c.enviadoEm); return mesDoIso(d) === m.mes && d >= de && d <= ate; }).length,
    emissor: [0, 1, 2].map((i) => enviadosNoPeriodo.filter((a) => mesDoIso(a.envio) === m.mes && categoriaEmissor(a.caso.emitidoMediquo) === i).length),
    autenticidade: [['CONFERIDO'], ['NAO_CONFERIDO'], ['DIVERGENTE', 'EM_ANALISE']].map((s) => enviadosNoPeriodo.filter((a) => mesDoIso(a.envio) === m.mes && s.includes(a.caso.autenticidade || 'NAO_CONFERIDO')).length),
  }));

  /* Recorrência e INSS (as janelas podem começar antes do período). */
  const porPessoa = new Map();
  atestados.forEach((a) => porPessoa.set(a.pessoa, [...(porPessoa.get(a.pessoa) || []), a]));
  const recorrencia = [];
  const inss = [];
  porPessoa.forEach((lista) => {
    const caso0 = lista[0].caso;
    const nome = caso0.pessoa ? caso0.pessoa.nome : '–';
    const unidade = rotuloUnidade(lista[0].unidade);
    const r = maiorRecorrencia(lista.map((a) => a.refNum), deNum, ateNum);
    if (r.n >= RECORRENCIA_MIN) recorrencia.push({ nome, unidade, n: r.n, datas: r.datas.map(isoDoDia) });
    const daPessoa = lista.filter((a) => trechos.has(a));
    const ateInss = Math.max(ateNum, ...daPessoa.filter((a) => a.refNum <= ateNum).map((a) => /** @type {number} */ (a.fimNum)));
    const janela = maiorJanelaDeDias(daPessoa.map((a) => trechos.get(a)), deNum, ateInss);
    if (janela.dias > INSS_DIAS) {
      const naJanela = daPessoa.filter((a) => a.refNum <= janela.fim && /** @type {number} */ (a.fimNum) > janela.fim - JANELA_DIAS);
      inss.push({
        nome, unidade, dias: janela.dias, ...nivelInss(naJanela.map((a) => a.cids)),
      });
    }
  });
  recorrencia.sort((x, y) => y.n - x.n || x.nome.localeCompare(y.nome, 'pt-BR'));
  inss.sort((x, y) => Number(x.nivel === 'Conferir') - Number(y.nivel === 'Conferir') || y.dias - x.dias);

  /* Principais motivos (capítulos da CID-11). */
  const capitulos = new Map();
  noPeriodo.forEach((a) => {
    const cap = a.cids.length > 0 ? capituloDoCid(a.cids[0]) || 'outro' : 'nao';
    const atual = capitulos.get(cap) || { atestados: 0, dias: 0 };
    capitulos.set(cap, { atestados: atual.atestados + 1, dias: atual.dias + diasNoIntervalo(trechos.get(a), deNum, ateConta) });
  });
  const motivosPor = (medida) => {
    const lista = [...capitulos.entries()].filter(([c]) => c !== 'nao' && c !== 'outro')
      .map(([c, v]) => ({
        capitulo: c, rotulo: CAPITULOS_CID11[c].curto, titulo: `${CAPITULOS_CID11[c].titulo} (capítulo ${c})`, n: v[medida],
      }))
      .filter((m) => m.n > 0)
      .sort((x, y) => y.n - x.n || x.capitulo.localeCompare(y.capitulo));
    const outros = lista.slice(MOTIVOS_MAX).reduce((s, m) => s + m.n, 0) + ((capitulos.get('outro') || {})[medida] || 0);
    const nao = (capitulos.get('nao') || {})[medida] || 0;
    return [
      ...lista.slice(0, MOTIVOS_MAX),
      ...(outros > 0 ? [{
        capitulo: '', rotulo: 'Outros capítulos', titulo: 'Outros capítulos', n: outros, neutra: true,
      }] : []),
      ...(nao > 0 ? [{
        capitulo: '', rotulo: 'Não informado', titulo: 'Sem CID no atestado', n: nao, neutra: true,
      }] : []),
    ];
  };
  const tabelaMotivos = [...capitulos.entries()].map(([c, v]) => ({
    rotulo: { nao: 'Não informado', outro: 'Código não reconhecido' }[c] || `${c} · ${CAPITULOS_CID11[c].titulo}`, ...v,
  })).sort((x, y) => y.atestados - x.atestados);

  /* Dia da semana e segundas semana a semana. */
  const diaSemana = SEMANA.map((rotulo, i) => ({ rotulo, n: noPeriodo.filter((a) => diaDaSemana(a.refNum) === i).length }));
  const segundas = [];
  for (let s = deNum - diaDaSemana(deNum); s <= ateNum; s += 7) {
    segundas.push({
      semana: isoDoDia(s), n: noPeriodo.filter((a) => a.refNum >= s && a.refNum <= s + 6 && diaDaSemana(a.refNum) === 0).length,
    });
  }

  /* Linha de base × operação, por unidade. */
  const linhaBase = [...chavesUnidades].filter(naUnidade).map((chave) => {
    const [empresaId, nomeUnidade] = chave.split('|');
    const empresa = dados.empresas.find((e) => e.id === empresaId);
    const itens = empresa ? empresa.linhaBase.filter((i) => i.unidade === nomeUnidade) : [];
    const configUnidade = empresa ? empresa.unidades.find((u) => u.nome === nomeUnidade) : null;
    const inicioIso = configUnidade && isoValido(configUnidade.inicio) ? configUnidade.inicio : '';
    const daUnidade = pessoas.filter((p) => unidadeDaPessoa(p) === chave);
    const ats = atestados.filter((a) => a.unidade === chave);
    const tipos = ['mes', 'semana'].map((tipo) => {
      const resumo = resumoLinhaBase(itens.filter((i) => i.tipo === tipo));
      const base = resumo.pontos.slice(-LINHA_BASE_PONTOS).map((p) => ({
        rotulo: tipo === 'mes' ? rotuloDoMes(p.periodo, true) : dataBr(p.periodo).slice(0, 5),
        titulo: tipo === 'mes' ? `linha de base, ${rotuloDoMes(p.periodo, true)}` : `linha de base, semana de ${dataBr(p.periodo)}`,
        valor: p.valor,
        atestados: p.atestados,
        serie: 'base',
        parcial: false,
      }));
      const operacao = pontosDeOperacao({
        tipo, inicio: inicioIso ? diaNum(inicioIso) : -Infinity, ateNum: ateConta, deNum, atestados: ats, pessoas: daUnidade, por100: resumo.por100, ref: resumo, comAno: true,
      });
      return {
        tipo, por100: resumo.por100, media: resumo.media, mediana: resumo.mediana, periodos: resumo.pontos.length, base, operacao,
      };
    });
    return {
      chave, rotulo: rotuloUnidade(chave), inicio: inicioIso, ativos: daUnidade.filter((p) => diasAtivos(p, ateConta, ateConta) > 0).length, mes: tipos[0], semana: tipos[1],
    };
  }).filter((u) => u.mes.periodos > 0 || u.semana.periodos > 0 || u.mes.operacao.some((p) => p.atestados > 0) || u.ativos > 0);

  const dias = diasNoPeriodo(atestados);
  return {
    periodo: { de, ate, ateConta: isoDoDia(ateConta) },
    cobertura: { atestados: noPeriodo.length, comDias: comDias.length, naoConferidos: noPeriodo.filter((a) => !a.conferido).length, semInicio: noPeriodo.filter((a) => a.fonte !== 'inicio').length },
    kpis: {
      atestados: noPeriodo.length,
      dias,
      taxa: diasPessoa > 0 ? dias / diasPessoa : null,
      afastadosHoje: afastados.length,
      voltam7: afastados.filter((a) => a.voltaEm <= 7).length,
      mediaDias: media(comDias.map((a) => /** @type {number} */ (a.dias))),
      declaracoes: porMes.reduce((s, m) => s + m.declaracoes, 0),
    },
    porMes,
    afastados,
    faixas,
    unidades,
    funil,
    pendencias,
    recorrencia,
    inss,
    motivos: { atestados: motivosPor('atestados'), dias: motivosPor('dias'), tabela: tabelaMotivos },
    diaSemana,
    segundas,
    linhaBase,
  };
};

/* ───────────────────────── Formatação ───────────────────────── */

/**
 * Número no formato brasileiro, com `casas` decimais.
 * @param {number|null} n
 * @param {number} [casas]
 * @returns {string}
 */
export const numeroBr = (n, casas = 0) => (n === null || !Number.isFinite(n) ? '–' : n.toLocaleString('pt-BR', { minimumFractionDigits: casas, maximumFractionDigits: casas }));

/**
 * Proporção como porcentagem ("2,3%").
 * @param {number|null} p
 * @param {number} [casas]
 * @returns {string}
 */
export const porcento = (p, casas = 1) => (p === null || !Number.isFinite(p) ? '–' : `${numeroBr(p * 100, casas)}%`);

/**
 * Variação com sinal ("−18%", "+10%", "0%").
 * @param {number|null} v
 * @returns {string}
 */
export const variacaoTexto = (v) => {
  if (v === null || !Number.isFinite(v)) return '–';
  const pct = Math.round(v * 100);
  if (pct === 0) return '0%';
  return `${pct > 0 ? '+' : '−'}${Math.abs(pct)}%`;
};

/**
 * Duração para o funil ("45 min", "3 h", "2 dias").
 * @param {number|null} ms
 * @returns {string}
 */
export const duracaoTexto = (ms) => {
  if (ms === null || !Number.isFinite(ms)) return '–';
  const minutos = Math.round(ms / 60000);
  if (minutos < 60) return `${minutos} min`;
  const horas = Math.round(ms / 3600000);
  if (horas < 48) return `${horas} h`;
  const dias = Math.round(ms / DIA_MS);
  return `${dias} dias`;
};
