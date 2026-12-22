/**
 * @file Abas no padrão ARIA (RH, médica e admin): clique troca o painel; setas trocam de aba.
 *
 * Marcação do frontend de referência: `.abas[role=tablist]` com `.aba[role=tab][aria-controls]`, e
 * os painéis `.painel-aba[role=tabpanel]` com os ids correspondentes.
 */

/**
 * @typedef {Object} Abas
 * @property {(id: string) => void} mostrar  Abre o painel pelo id.
 * @property {(tratador: (id: string) => void) => void} aoTrocar
 */

/**
 * Liga uma lista de abas.
 * @param {HTMLElement} lista Elemento `[role=tablist]`.
 * @returns {Abas}
 */
const ligarAbas = (lista) => {
  const abas = /** @type {HTMLButtonElement[]} */ ([...lista.querySelectorAll('[role=tab]')]);
  /** @type {(id: string) => void} */
  let aoTrocar = () => {};

  const mostrar = (id) => {
    abas.forEach((aba) => {
      const alvo = aba.getAttribute('aria-controls') ?? '';
      const ativa = alvo === id;
      aba.setAttribute('aria-selected', String(ativa));
      aba.setAttribute('tabindex', ativa ? '0' : '-1');
      const painel = document.getElementById(alvo);
      if (painel) painel.hidden = !ativa;
    });
    aoTrocar(id);
  };

  abas.forEach((aba, n) => {
    aba.addEventListener('click', () => mostrar(aba.getAttribute('aria-controls') ?? ''));
    aba.addEventListener('keydown', (evento) => {
      const passo = { ArrowRight: 1, ArrowLeft: -1 }[evento.key];
      if (!passo) return;
      evento.preventDefault();
      const proxima = abas[(n + passo + abas.length) % abas.length];
      proxima.focus();
      mostrar(proxima.getAttribute('aria-controls') ?? '');
    });
  });

  return Object.freeze({
    mostrar,
    aoTrocar: (tratador) => { aoTrocar = tratador; },
  });
};

export default ligarAbas;
