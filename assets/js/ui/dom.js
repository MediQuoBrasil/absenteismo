/**
 * @file Helpers de DOM seguros: todo texto entra por `textContent`, nunca por `innerHTML`.
 *
 * Origem: nf-mediquo/assets/js/ui/dom.js. Mudou: nomes em português, ícones pelo `<symbol>` da
 * página (`<use href="#i-…">`, como no frontend de referência) e `mostrarSo` para trocar de tela.
 */

const SVG_NS = 'http://www.w3.org/2000/svg';

/**
 * Elemento obrigatório por id.
 * @template {HTMLElement} T
 * @param {string} id
 * @returns {T}
 * @throws {Error} Quando não existe (erro de montagem da página).
 */
export const porId = (id) => {
  const elemento = document.getElementById(id);
  if (!elemento) throw new Error(`Elemento #${id} não encontrado`);
  return /** @type {T} */ (elemento);
};

/**
 * @typedef {Object} OpcoesElemento
 * @property {string} [classe]
 * @property {string} [texto]                      Inserido com textContent.
 * @property {Record<string, string>} [atributos]
 * @property {ReadonlyArray<Node|string|null|undefined|false>} [filhos]  Texto vira nó de texto.
 */

/**
 * Cria um elemento com classe, texto, atributos e filhos.
 * @param {string} tag
 * @param {OpcoesElemento} [opcoes]
 * @returns {HTMLElement}
 */
export const criar = (tag, opcoes = {}) => {
  const elemento = document.createElement(tag);
  if (opcoes.classe) elemento.className = opcoes.classe;
  if (opcoes.texto !== undefined) elemento.textContent = opcoes.texto;
  Object.entries(opcoes.atributos ?? {}).forEach(([nome, valor]) => elemento.setAttribute(nome, String(valor)));
  (opcoes.filhos ?? []).forEach((filho) => {
    if (filho) elemento.append(filho);
  });
  return elemento;
};

/**
 * Ícone do `<svg hidden>` da página (`#i-{nome}`), decorativo.
 * @param {string} nome
 * @returns {SVGSVGElement}
 */
export const icone = (nome) => {
  const svg = /** @type {SVGSVGElement} */ (document.createElementNS(SVG_NS, 'svg'));
  svg.setAttribute('class', 'ic');
  svg.setAttribute('aria-hidden', 'true');
  const uso = document.createElementNS(SVG_NS, 'use');
  uso.setAttribute('href', `#i-${nome}`);
  svg.append(uso);
  return svg;
};

/**
 * Etiqueta (`.etiqueta`) com ícone e texto.
 * @param {string} texto
 * @param {''|'e-aviso'|'e-ok'|'e-erro'|'e-neutra'} [variante]
 * @param {string} [nomeIcone]
 * @returns {HTMLElement}
 */
export const etiqueta = (texto, variante = '', nomeIcone = '') => criar('span', {
  classe: `etiqueta ${variante}`.trim(),
  filhos: [nomeIcone ? icone(nomeIcone) : null, texto],
});

/**
 * Nota (`.nota`) com ícone e texto.
 * @param {string} texto
 * @param {''|'nota-aviso'|'nota-erro'|'nota-ok'} [variante]
 * @param {string} [nomeIcone]
 * @returns {HTMLElement}
 */
export const nota = (texto, variante = '', nomeIcone = 'alerta') => criar('div', {
  classe: `nota ${variante}`.trim(),
  atributos: variante === 'nota-erro' ? { role: 'alert' } : { role: 'status' },
  filhos: [icone(nomeIcone), criar('span', { texto })],
});

/**
 * Mostra só um dos elementos (telas da página).
 * @param {ReadonlyArray<HTMLElement>} elementos
 * @param {HTMLElement|null} visivel
 * @returns {void}
 */
export const mostrarSo = (elementos, visivel) => {
  elementos.forEach((el) => el.toggleAttribute('hidden', el !== visivel));
};

/** Tempo para confirmar o segundo clique antes de o botão voltar ao normal. */
const CONFIRMAR_EM_MS = 6000;

/**
 * Ação que pede um segundo clique no mesmo botão ("Desbloquear" → "Confirmar desbloqueio").
 * Volta ao rótulo original se não houver o segundo clique em alguns segundos.
 * @param {HTMLButtonElement} botao
 * @param {string} rotuloConfirmar
 * @param {() => Promise<void>} acao
 * @returns {void}
 */
export const ligarConfirmacao = (botao, rotuloConfirmar, acao) => {
  const original = botao.textContent ?? '';
  let espera = 0;
  const voltar = () => {
    botao.removeAttribute('data-confirmar');
    botao.replaceChildren(original);
  };
  botao.addEventListener('click', async () => {
    if (!botao.hasAttribute('data-confirmar')) {
      botao.setAttribute('data-confirmar', 'sim');
      botao.replaceChildren(rotuloConfirmar);
      espera = setTimeout(voltar, CONFIRMAR_EM_MS);
      return;
    }
    clearTimeout(espera);
    botao.toggleAttribute('disabled', true);
    try {
      await acao();
    } finally {
      botao.toggleAttribute('disabled', false);
      voltar();
    }
  });
};
