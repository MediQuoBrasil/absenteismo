#!/usr/bin/env node
/**
 * @file Gera `assets/icp/` (certificados públicos das ACs da ICP-Brasil) para a verificação da
 * assinatura no navegador da médica (`assets/js/saude/assinatura.js`).
 *
 * Fonte: o pacote oficial do ITI com os certificados de todas as ACs da ICP-Brasil
 * (https://acraiz.icpbrasil.gov.br/credenciadas/CertificadosAC-ICP-Brasil/ACcompactado.zip),
 * descompactado numa pasta. Só certificados públicos de autoridades: nenhum dado pessoal.
 *
 * Saída:
 *   assets/icp/{h}.json   `{"c": ["base64 DER", ...]}`: as ACs cujo nome (DER) tem SHA-256 começando por `h` (16 hex)
 *   assets/icp/indice.json `{gerado, total, raizes: [SHA-256 do certificado das raízes]}`
 * Raiz = certificado autoassinado com "Autoridade Certificadora Raiz Brasileira" no nome.
 *
 * Uso: `node tools/gerar-icp.mjs <pasta com os .crt/.cer/.pem>` (rode de novo quando o ITI publicar ACs
 * novas e confira a diferença no Git).
 */

import { createHash } from 'node:crypto';
import {
  mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const raiz = (caminho) => fileURLToPath(new URL(`../${caminho}`, import.meta.url));
const pki = await import(raiz('assets/vendor/pkijs/pkijs-3.2.5.min.mjs'));

const pasta = process.argv[2];
if (!pasta) {
  // eslint-disable-next-line no-console
  console.error('Uso: node tools/gerar-icp.mjs <pasta com os certificados das ACs>');
  process.exit(1);
}

/**
 * DER de um arquivo PEM ou DER.
 * @param {Buffer} conteudo
 * @returns {Buffer[]}
 */
const ders = (conteudo) => {
  const texto = conteudo.toString('latin1');
  const pems = [...texto.matchAll(/-----BEGIN CERTIFICATE-----([\s\S]*?)-----END CERTIFICATE-----/g)];
  return pems.length > 0 ? pems.map((m) => Buffer.from(m[1].replace(/\s+/g, ''), 'base64')) : [conteudo];
};

const sha256 = (b) => createHash('sha256').update(b).digest('hex');
const porNome = new Map();
const raizes = new Set();
let total = 0;
readdirSync(pasta).filter((f) => /\.(crt|cer|pem|der)$/i.test(f)).sort().forEach((arquivo) => {
  ders(readFileSync(join(pasta, arquivo))).forEach((der) => {
    const cert = pki.Certificate.fromBER(new Uint8Array(der));
    const nome = Buffer.from(cert.subject.valueBeforeDecode);
    const h = sha256(nome).slice(0, 16);
    const b64 = der.toString('base64');
    const lista = porNome.get(h) || [];
    if (!lista.includes(b64)) lista.push(b64);
    porNome.set(h, lista);
    total += 1;
    const cn = cert.subject.typesAndValues.map((t) => String(t.value.valueBlock.value)).join(' ');
    const autoassinado = Buffer.compare(nome, Buffer.from(cert.issuer.valueBeforeDecode)) === 0;
    if (autoassinado && /Autoridade Certificadora Raiz Brasileira/.test(cn)) raizes.add(sha256(der));
  });
});

const destino = raiz('assets/icp');
rmSync(destino, { recursive: true, force: true });
mkdirSync(destino, { recursive: true });
[...porNome.keys()].sort().forEach((h) => writeFileSync(join(destino, `${h}.json`), `${JSON.stringify({ c: porNome.get(h) })}\n`));
writeFileSync(join(destino, 'indice.json'), `${JSON.stringify({
  gerado: new Date().toISOString().slice(0, 10), total, nomes: porNome.size, raizes: [...raizes].sort(),
}, null, 2)}\n`);
// eslint-disable-next-line no-console
console.log(`${total} certificado(s), ${porNome.size} nome(s), ${raizes.size} raiz(es) em assets/icp/`);
