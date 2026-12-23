/**
 * @file Gráficos do dashboard em HTML e CSS (padrão visual do produto: `.grafico`, `.barra`, `.ref`,
 * `.marco`, `.hbarras`, `.empilhada`, `.legenda`, `.tabela-equivalente`).
 *
 * A CSP bloqueia `style=""`: alturas e larguras (`--v`, `--n`, `--total`) entram por
 * `style.setProperty`. Toda visualização tem `role="img"` com `aria-label` que diz os números, e cada
 * barra tem dica (`title`) com a série, o período e o valor. Texto só por `textContent`.
 */

import { criar } from '../ui/dom.js';

/**
 * @typedef {Object} Coluna
 * @property {string} rotulo         Rótulo do eixo.
 * @property {number} valor
 * @property {string} [classe]       '' (série 1), 'barra-2' ou 'barra-neutra'.
 * @property {boolean} [mostrarValor]
 * @property {string} [titulo]       Dica (série, período, valor).
 * @property {string} [texto]        Valor escrito (padrão: o número).
 */

/**
 * Define uma propriedade CSS (sem `style=""`, liberado pela CSP).
 * @param {HTMLElement} el
 * @param {string} nome
 * @param {string} valor
 * @returns {HTMLElement}
 */
export const comVar = (el, nome, valor) => {
  el.style.setProperty(nome, valor);
  return el;
};

/** Acima disso o gráfico fica denso (barras e espaços menores, rótulo de algumas colunas). */
const COLUNAS_NORMAIS = 12;

/**
 * Porcentagem de `valor` sobre `maximo` (mínimo visível de 0,5% para valor > 0).
 * @param {number} valor
 * @param {number} maximo
 * @returns {string}
 */
const pct = (valor, maximo) => {
  if (!(maximo > 0) || !(valor > 0)) return '0%';
  return `${Math.max(0.5, Math.min(100, (valor / maximo) * 100)).toFixed(1)}%`;
};

/**
 * Gráfico de colunas, com linhas de referência e marco opcionais.
 * @param {{colunas: Coluna[], aria: string, refs?: Array<{valor: number, nome: string, pontilhada?: boolean}>,
 *   marco?: {n: number, texto: string}|null}} g
 * @returns {HTMLElement[]} O gráfico e a linha de rótulos.
 */
export const graficoColunas = (g) => {
  const refs = (g.refs || []).filter((r) => Number.isFinite(r.valor));
  const maximo = Math.max(1, ...g.colunas.map((c) => c.valor), ...refs.map((r) => r.valor)) * 1.08;
  const denso = g.colunas.length > COLUNAS_NORMAIS;
  const passo = denso ? Math.ceil(g.colunas.length / COLUNAS_NORMAIS) : 1;
  const grafico = criar('div', { classe: `grafico${refs.length > 0 ? ' grafico-ref' : ''}${denso ? ' grafico-denso' : ''}`, atributos: { role: 'img', 'aria-label': g.aria } });
  g.colunas.forEach((c) => {
    const barra = comVar(criar('div', {
      classe: `barra ${c.classe || ''}`.trim(),
      atributos: { title: c.titulo || `${c.rotulo}: ${c.texto ?? c.valor}` },
      filhos: c.mostrarValor ? [criar('i', { texto: c.texto ?? String(c.valor) })] : [],
    }), '--v', pct(c.valor, maximo));
    grafico.append(criar('div', { classe: 'grupo', filhos: [barra] }));
  });
  const ordenadas = [...refs].sort((a, b) => b.valor - a.valor);
  ordenadas.forEach((r, i) => {
    const linha = comVar(criar('div', {
      classe: `ref${r.pontilhada ? ' ref-2' : ''}${i > 0 ? ' ref-abaixo' : ''}`,
      filhos: [criar('span', { texto: r.nome })],
    }), '--v', pct(r.valor, maximo));
    grafico.append(linha);
  });
  if (g.marco && g.marco.n > 0 && g.marco.n < g.colunas.length) {
    const marco = criar('div', { classe: 'marco', filhos: [criar('span', { texto: g.marco.texto })] });
    comVar(marco, '--n', String(g.marco.n));
    comVar(marco, '--total', String(g.colunas.length));
    grafico.append(marco);
  }
  const ultima = g.colunas.length - 1;
  const eixo = criar('div', {
    classe: 'meses',
    atributos: { 'aria-hidden': 'true' },
    filhos: g.colunas.map((c, i) => criar('span', { texto: (ultima - i) % passo === 0 ? c.rotulo : '' })),
  });
  return [grafico, eixo];
};

/**
 * @typedef {Object} BarraH
 * @property {string} rotulo
 * @property {number} valor
 * @property {string} [titulo]
 * @property {boolean} [neutra]
 * @property {string} [texto]  Valor escrito (padrão: o número).
 */

/**
 * Barras horizontais (faixas, funil, motivos).
 * @param {BarraH[]} itens
 * @param {number} [maximo]  Padrão: o maior valor.
 * @returns {HTMLElement}
 */
export const barrasHorizontais = (itens, maximo) => {
  const max = maximo ?? Math.max(1, ...itens.map((i) => i.valor));
  return criar('ul', {
    classe: 'hbarras',
    filhos: itens.map((i) => criar('li', {
      filhos: [
        criar('span', { texto: i.rotulo, atributos: i.titulo ? { title: i.titulo } : {} }),
        criar('span', {
          classe: 'trilha',
          atributos: { title: `${i.titulo || i.rotulo}: ${i.texto ?? i.valor}` },
          filhos: [comVar(criar('i', { classe: i.neutra ? 'neutra' : '' }), '--v', pct(i.valor, max))],
        }),
        criar('b', { texto: i.texto ?? String(i.valor) }),
      ],
    })),
  });
};

/**
 * Barras horizontais empilhadas (100% da linha), uma por período.
 * @param {Array<{rotulo: string, segmentos: number[]}>} linhas
 * @param {string[]} series        Nome de cada segmento, na ordem.
 * @param {string[]} classes       Classe de cada segmento ('' = série 1, 's2', 's3').
 * @returns {HTMLElement}
 */
export const barrasEmpilhadas = (linhas, series, classes) => criar('ul', {
  classe: 'hbarras',
  filhos: linhas.map((l) => {
    const total = l.segmentos.reduce((s, n) => s + n, 0);
    const descricao = l.segmentos.map((n, i) => `${n} ${series[i].toLowerCase()}`).join(', ');
    return criar('li', {
      filhos: [
        criar('span', { texto: l.rotulo }),
        criar('span', {
          classe: 'trilha empilhada',
          atributos: { role: 'img', 'aria-label': `${l.rotulo}: ${descricao}`, title: `${l.rotulo}: ${descricao}` },
          filhos: l.segmentos.map((n, i) => (n > 0 ? comVar(criar('i', { classe: classes[i] }), '--n', String(n)) : null)),
        }),
        criar('b', { texto: String(total) }),
      ],
    });
  }),
});

/**
 * Legenda: amostra de cor e texto (o texto nunca usa a cor da série).
 * @param {Array<{texto: string, classe: string}>} itens  Classe: '' (série 1), 'l2', 'ln', 'lr', 'lr2'.
 * @returns {HTMLElement}
 */
export const legenda = (itens) => criar('div', {
  classe: 'legenda',
  filhos: itens.map((i) => criar('span', { classe: i.classe, texto: i.texto })),
});

/**
 * Tabela simples.
 * @param {string[]} cabecalho     Colunas; as que começam com '#' são numéricas (o '#' sai).
 * @param {Array<Array<string|number|Node>>} linhas
 * @returns {HTMLElement}
 */
export const tabela = (cabecalho, linhas) => {
  const numerica = cabecalho.map((c) => c.startsWith('#'));
  const celula = (tag, valor, i) => criar(tag, {
    classe: numerica[i] ? 'num' : '',
    filhos: [valor instanceof Node ? valor : String(valor)],
  });
  return criar('div', {
    classe: 'rolagem',
    filhos: [criar('table', {
      filhos: [
        criar('thead', { filhos: [criar('tr', { filhos: cabecalho.map((c, i) => celula('th', c.replace(/^#/, ''), i)) })] }),
        criar('tbody', { filhos: linhas.map((l) => criar('tr', { filhos: l.map((v, i) => celula('td', v, i)) })) }),
      ],
    })],
  });
};

/**
 * "Ver tabela" (equivalente acessível de um gráfico).
 * @param {string[]} cabecalho
 * @param {Array<Array<string|number|Node>>} linhas
 * @returns {HTMLElement}
 */
export const tabelaEquivalente = (cabecalho, linhas) => criar('details', {
  classe: 'tabela-equivalente',
  filhos: [criar('summary', { texto: 'Ver tabela' }), tabela(cabecalho, linhas)],
});

/**
 * Cartão com título e subtítulo (a data de referência do indicador, D7).
 * @param {string} titulo
 * @param {string} subtitulo
 * @param {Array<Node|null>} conteudo
 * @param {{largo?: boolean, extra?: Node|null}} [opcoes]
 * @returns {HTMLElement}
 */
export const cartao = (titulo, subtitulo, conteudo, opcoes = {}) => {
  const cabeca = criar('div', { filhos: [criar('h2', { texto: titulo }), criar('p', { classe: 'subtitulo', texto: subtitulo })] });
  return criar('section', {
    classe: `cartao${opcoes.largo ? ' largo' : ''}`,
    filhos: [opcoes.extra ? criar('div', { classe: 'linha', filhos: [cabeca, opcoes.extra] }) : cabeca, ...conteudo],
  });
};

/**
 * Indicador (número grande com rótulo e nota).
 * @param {string} rotulo
 * @param {string} valor
 * @param {string} nota
 * @param {boolean} [plano]
 * @returns {HTMLElement}
 */
export const indicador = (rotulo, valor, nota, plano = false) => criar('div', {
  classe: `indicador${plano ? ' indicador-plano' : ''}`,
  filhos: [criar('span', { classe: 'apoio', texto: rotulo }), criar('b', { texto: valor }), criar('small', { texto: nota })],
});

/**
 * Seletor segmentado (rádios) que chama `aoMudar` com o valor escolhido.
 * @param {string} nome
 * @param {string} legendaTexto
 * @param {Array<{valor: string, texto: string}>} opcoes
 * @param {string} atual
 * @param {(valor: string) => void} aoMudar
 * @returns {HTMLElement}
 */
export const segmentado = (nome, legendaTexto, opcoes, atual, aoMudar) => {
  const campo = criar('fieldset', { classe: 'segmentado', filhos: [criar('legend', { classe: 'sr', texto: legendaTexto })] });
  opcoes.forEach((o) => {
    const entrada = /** @type {HTMLInputElement} */ (criar('input', { atributos: { type: 'radio', name: nome, value: o.valor } }));
    entrada.checked = o.valor === atual;
    entrada.addEventListener('change', () => { if (entrada.checked) aoMudar(o.valor); });
    campo.append(criar('label', { classe: 'opcao', filhos: [entrada, criar('span', { texto: o.texto })] }));
  });
  return campo;
};
