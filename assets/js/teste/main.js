/**
 * @file Página /teste/: roda as suítes do navegador e mostra "✅ N/N", cada falha com o caso e a
 * versão do frontend (prompt 13.2). Sem login, sem chamada à API, só dados fictícios.
 * Todo texto entra no DOM por `textContent`.
 */

import { APP_CONFIG } from '../config/app.js';
import { rodarSuites } from './runner.js';
import { SUITES } from './suites/index.js';

/**
 * @param {string} id
 * @returns {HTMLElement}
 */
const el = (id) => /** @type {HTMLElement} */ (document.getElementById(id));

/**
 * Cria um elemento com texto.
 * @param {string} tag
 * @param {string} texto
 * @param {string} [classe]
 * @returns {HTMLElement}
 */
const criar = (tag, texto, classe) => {
  const elemento = document.createElement(tag);
  elemento.textContent = texto;
  if (classe) elemento.className = classe;
  return elemento;
};

/**
 * Roda e mostra o resultado.
 * @returns {Promise<void>}
 */
const iniciar = async () => {
  el('versao').textContent = `Frontend ${APP_CONFIG.versaoFrontend}`;
  const inicio = performance.now();
  const resultados = await rodarSuites([...SUITES]);
  const falhas = resultados.filter((r) => !r.ok);
  const ms = Math.round(performance.now() - inicio);
  const resumo = el('resumo');
  resumo.textContent = `${falhas.length === 0 ? '✅' : '❌'} ${resultados.length - falhas.length}/${resultados.length}`;
  resumo.parentElement?.classList.add(falhas.length === 0 ? 'nota-ok' : 'nota-erro');
  el('tempo').textContent = `${SUITES.length} suítes em ${ms} ms`;
  const lista = el('falhas');
  falhas.forEach((f) => {
    const item = document.createElement('li');
    item.append(criar('strong', `[${f.suite}] ${f.caso}`), criar('span', f.erro ?? '', 'apoio'));
    lista.append(item);
  });
  lista.hidden = falhas.length === 0;
  const porSuite = el('suites');
  SUITES.forEach((s) => {
    const daSuite = resultados.filter((r) => r.suite === s.nome);
    const ok = daSuite.filter((r) => r.ok).length;
    const item = document.createElement('li');
    item.append(criar('span', s.nome), criar('span', `${ok}/${daSuite.length}`, `etiqueta ${ok === daSuite.length ? 'e-ok' : 'e-erro'}`));
    porSuite.append(item);
  });
};

iniciar().catch(() => {
  el('resumo').textContent = '❌ A página de testes não conseguiu rodar.';
});
