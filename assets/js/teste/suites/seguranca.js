/**
 * @file Suíte do Incremento 8: conferência estática do código que o site publica (prompt 11 e 15).
 *
 * Parte das três páginas com login (`/`, `/saude/`, `/admin/`), segue todos os `import` relativos
 * (estáticos e `import()`) e lê o texto de cada módulo pelo próprio site, sem a API. Confere, sem os
 * comentários: nada de `innerHTML` e afins (todo texto entra por `textContent`), nada de `eval`, e
 * armazenamento no navegador só nos dois módulos permitidos (token da sessão e tema público).
 * Os pacotes de terceiros em `assets/vendor/` não são seguidos.
 */

import { suite, afirmarIgual } from '../runner.js';

/** Entradas das páginas com login. */
const ENTRADAS = Object.freeze(['/assets/js/inicio/main.js', '/assets/js/saude/main.js', '/assets/js/admin/main.js']);

/** Módulos que podem usar o armazenamento do navegador (D16 e seção 4 do prompt). */
const ARMAZENAMENTO_PERMITIDO = Object.freeze(['/assets/js/api/sessao-store.js', '/assets/js/tema/tema.js']);

/** Construções proibidas no código publicado. */
const PROIBIDOS = Object.freeze([
  ['HTML montado por texto', /\.(innerHTML|outerHTML)\b|insertAdjacentHTML|document\.write/],
  ['código executado de texto', /\beval\s*\(|new\s+Function\s*\(/],
]);

/** Armazenamento do navegador. */
const ARMAZENAMENTO = /\b(localStorage|sessionStorage|indexedDB)\b/;

/**
 * Tira comentários de bloco e de linha (aproximado: basta para a conferência).
 * @param {string} fonte
 * @returns {string}
 */
const semComentarios = (fonte) => fonte
  .replace(/\/\*[\s\S]*?\*\//g, '')
  .replace(/(^|[^:'"`\\])\/\/.*$/gm, '$1');

/**
 * Caminhos relativos importados por um módulo, já resolvidos.
 * @param {string} fonte
 * @param {string} caminho
 * @returns {string[]}
 */
const importsDe = (fonte, caminho) => {
  const achados = [
    ...fonte.matchAll(/(?:import|export)\s[^'";]*?from\s*['"](\.{1,2}\/[^'"]+)['"]/g),
    ...fonte.matchAll(/import\(\s*['"](\.{1,2}\/[^'"]+\.m?js)['"]\s*\)/g),
  ].map((m) => new URL(m[1], new URL(caminho, globalThis.location.origin)).pathname);
  return [...new Set(achados)].filter((p) => p.startsWith('/assets/js/'));
};

/**
 * Lê todos os módulos alcançados a partir das entradas.
 * @returns {Promise<Map<string, string>>} Caminho → texto sem comentários.
 */
const lerModulosDoSite = async () => {
  const fontes = new Map();
  const fila = [...ENTRADAS];
  while (fila.length > 0) {
    const caminho = fila.shift();
    if (!fontes.has(caminho)) {
      const resposta = await fetch(caminho, { cache: 'no-store' }); // eslint-disable-line no-await-in-loop -- um por vez, poucos módulos.
      if (!resposta.ok) throw new Error(`${caminho}: HTTP ${resposta.status}`);
      const texto = await resposta.text(); // eslint-disable-line no-await-in-loop
      fontes.set(caminho, semComentarios(texto));
      fila.push(...importsDe(texto, caminho));
    }
  }
  return fontes;
};

/** @type {Promise<Map<string, string>>|null} */
let modulos = null;

/** @returns {Promise<Map<string, string>>} */
const obterModulos = () => {
  if (modulos === null) modulos = lerModulosDoSite();
  return modulos;
};

export const suiteSegurancaSite = suite('Código publicado: DOM seguro e armazenamento (11, 15)', [
  ['As três páginas com login alcançam os módulos do site (inclusive os carregados depois do login)', async () => {
    const fontes = await obterModulos();
    afirmarIgual(fontes.size >= 50, true, `módulos lidos (${fontes.size})`);
    ['/assets/js/painel/gestao-painel.js', '/assets/js/saude/assinatura.js', '/assets/js/colaborador/tela-colaborador.js']
      .forEach((p) => afirmarIgual(fontes.has(p), true, p));
  }],
  ['Nenhum módulo monta HTML por texto nem executa texto como código', async () => {
    const fontes = await obterModulos();
    const achados = [...fontes].flatMap(([caminho, fonte]) => PROIBIDOS
      .filter(([, padrao]) => padrao.test(fonte)).map(([rotulo]) => `${caminho} (${rotulo})`));
    afirmarIgual(achados.join(', '), '', 'proibidos');
  }],
  ['Armazenamento do navegador só no token da sessão e no tema público', async () => {
    const fontes = await obterModulos();
    const usam = [...fontes].filter(([, fonte]) => ARMAZENAMENTO.test(fonte)).map(([caminho]) => caminho)
      .filter((caminho) => !ARMAZENAMENTO_PERMITIDO.includes(caminho));
    afirmarIgual(usam.join(', '), '', 'módulos fora dos permitidos');
  }],
]);
