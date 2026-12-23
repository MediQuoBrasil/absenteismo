#!/usr/bin/env node
/**
 * @file Gera `apps-script/36_RegrasAtestado.gs` a partir de `assets/js/atestado/regras.js`.
 *
 * As regras de leitura do atestado são as mesmas no navegador e no servidor (prompt 8.1: o servidor
 * lê o conteúdo dos links e barra a declaração). Para não haver duas cópias que se afastam, o
 * Apps Script recebe uma cópia gerada: o módulo inteiro dentro de uma função, exposto como o objeto
 * `REGRAS_ATESTADO` (os nomes não colidem com os dos outros `.gs`).
 *
 * Uso (quem desenvolve, no computador; a pessoa usuária só cola o `.gs` já gerado):
 *   node tools/gerar-regras-gs.mjs            grava o .gs
 *   node tools/gerar-regras-gs.mjs --conferir sai com erro se o .gs estiver desatualizado
 */

import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const origem = fileURLToPath(new URL('../assets/js/atestado/regras.js', import.meta.url));
const destino = fileURLToPath(new URL('../apps-script/36_RegrasAtestado.gs', import.meta.url));

const fonte = readFileSync(origem, 'utf8');
if (/^\s*import\s/m.test(fonte) || /export\s+default/.test(fonte)) {
  // eslint-disable-next-line no-console
  console.error('regras.js não pode ter import nem export default');
  process.exit(1);
}
const nomes = [...fonte.matchAll(/^export const ([A-Za-z0-9_]+)/gm)].map((m) => m[1]);
const corpo = fonte.replace(/^export const /gm, 'const ').trimEnd();
const recuado = corpo.split('\n').map((linha) => (linha ? `  ${linha}` : '')).join('\n');

const gerado = `/**
 * @file GERADO por tools/gerar-regras-gs.mjs a partir de assets/js/atestado/regras.js.
 * Não edite este arquivo: mude o regras.js e rode \`node tools/gerar-regras-gs.mjs\`.
 *
 * Regras de leitura do atestado (prompt 8.0 a 8.3), as mesmas do navegador, expostas ao Apps Script
 * como \`REGRAS_ATESTADO\`. O servidor usa para ler o conteúdo de um link (HTML ou JSON) e barrar a
 * declaração que ele mesmo leu (D1), e para comparar o emissor com a aba Médicos MediQuo (8.3).
 */

/* eslint-disable */
const REGRAS_ATESTADO = (() => {
${recuado}

  return Object.freeze({
${nomes.map((n) => `    ${n},`).join('\n')}
  });
})();
`;

if (process.argv.includes('--conferir')) {
  const atual = readFileSync(destino, 'utf8');
  if (atual !== gerado) {
    // eslint-disable-next-line no-console
    console.error('36_RegrasAtestado.gs desatualizado: rode node tools/gerar-regras-gs.mjs');
    process.exit(1);
  }
  // eslint-disable-next-line no-console
  console.log('36_RegrasAtestado.gs em dia');
} else {
  writeFileSync(destino, gerado);
  // eslint-disable-next-line no-console
  console.log(`36_RegrasAtestado.gs gerado (${nomes.length} exportações)`);
}
