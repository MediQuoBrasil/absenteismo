#!/usr/bin/env node
/**
 * @file Hash CSP do import map inline das páginas que leem PDF (`index.html`, `saude/index.html`,
 * `admin/index.html` e `teste/index.html`).
 *
 * Origem: nf-mediquo/tools/import-map-hash.mjs. Mudou: confere as quatro páginas (o import map tem de
 * ser idêntico nelas, para um único hash no `vercel.json`; `admin/` entrou no Incremento 7) e, com `--conferir`, falha se o hash
 * do `vercel.json` estiver diferente.
 *
 * Uso: `node tools/import-map-hash.mjs` (imprime o hash) ou `node tools/import-map-hash.mjs --conferir`.
 * Rode sempre que alterar o bloco <script type="importmap"> e cole o valor na diretiva script-src do
 * vercel.json (substituindo o anterior).
 */

import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const raiz = (caminho) => fileURLToPath(new URL(`../${caminho}`, import.meta.url));
const hashDe = (pagina) => {
  const html = readFileSync(raiz(pagina), 'utf8');
  const achado = /<script type="importmap">([\s\S]*?)<\/script>/.exec(html);
  if (!achado) throw new Error(`import map não encontrado em ${pagina}`);
  return `'sha256-${createHash('sha256').update(achado[1], 'utf8').digest('base64')}'`;
};

const hashes = ['index.html', 'saude/index.html', 'admin/index.html', 'teste/index.html'].map(hashDe);
if (hashes.some((h) => h !== hashes[0])) {
  // eslint-disable-next-line no-console
  console.error('O import map de index.html, saude/index.html, admin/index.html e teste/index.html precisa ser o mesmo');
  process.exit(1);
}
if (process.argv.includes('--conferir')) {
  const vercel = readFileSync(raiz('vercel.json'), 'utf8');
  if (!vercel.includes(hashes[0])) {
    // eslint-disable-next-line no-console
    console.error(`vercel.json sem o hash ${hashes[0]}`);
    process.exit(1);
  }
}
// eslint-disable-next-line no-console
console.log(hashes[0]);
