#!/usr/bin/env node
/**
 * @file Gera o pacote local do PKI.js usado na verificação da assinatura no navegador da médica
 * (`assets/vendor/pkijs/pkijs-3.2.5.min.mjs`).
 *
 * Por que local e não pelo CDN: o PKI.js no CDN só existe como pacote montado na hora pelo jsDelivr
 * (`/+esm`), que não aceita SRI. Aqui as versões ficam fixas (npm), o pacote é montado uma vez com o
 * esbuild e servido pelo próprio site ('self' na CSP). Só a frente da médica o carrega, e só quando
 * ela pede a verificação.
 *
 * Uso (precisa de rede para o npm): `node tools/gerar-pkijs.mjs`. Confira a diferença no Git: com as
 * mesmas versões, o arquivo sai igual.
 */

import { execFileSync } from 'node:child_process';
import {
  mkdtempSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const VERSOES = Object.freeze({ pkijs: '3.2.5', asn1js: '3.0.5', esbuild: '0.24.2' });
const destino = fileURLToPath(new URL('../assets/vendor/pkijs/pkijs-3.2.5.min.mjs', import.meta.url));
const pasta = mkdtempSync(join(tmpdir(), 'pkijs-'));
try {
  writeFileSync(join(pasta, 'package.json'), '{"private":true}');
  execFileSync('npm', ['install', '--silent', ...Object.entries(VERSOES).map(([p, v]) => `${p}@${v}`)], { cwd: pasta, stdio: 'inherit' });
  writeFileSync(join(pasta, 'entrada.mjs'), [
    "export { ContentInfo, SignedData, Certificate, CryptoEngine, getEngine, setEngine } from 'pkijs';",
    "export { fromBER } from 'asn1js';",
  ].join('\n'));
  execFileSync(join(pasta, 'node_modules', '.bin', 'esbuild'), [
    'entrada.mjs', '--bundle', '--format=esm', '--minify', '--target=es2020', '--legal-comments=none', '--outfile=saida.mjs',
  ], { cwd: pasta, stdio: 'inherit' });
  const cabecalho = [
    '/*!',
    ` * PKI.js ${VERSOES.pkijs} (BSD-3-Clause, Copyright (c) 2014 GlobalSign; 2015-2019 Peculiar Ventures) e asn1js ${VERSOES.asn1js}`,
    ' * (BSD-3-Clause, Peculiar Ventures), com pvtsutils, pvutils, bytestreamjs (MIT/BSD) e @noble/hashes (MIT).',
    ' * Pacote único gerado por tools/gerar-pkijs.mjs a partir do npm (versões fixas). Não edite: gere de novo.',
    ' */',
    '',
  ].join('\n');
  writeFileSync(destino, cabecalho + readFileSync(join(pasta, 'saida.mjs'), 'utf8'));
  // eslint-disable-next-line no-console
  console.log(`pacote gravado em ${destino}`);
} finally {
  rmSync(pasta, { recursive: true, force: true });
}
