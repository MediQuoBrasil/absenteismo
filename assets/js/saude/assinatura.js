/**
 * @file Verificação criptográfica da assinatura do PDF no navegador da médica (prompt 8.2; D2).
 *
 * O Apps Script não verifica assinatura: ele só lê a estrutura (`/ByteRange`). Aqui, com o PKI.js
 * (pacote local, carregado só quando a médica pede a verificação), a assinatura PAdES/CMS do PDF é
 * conferida de verdade:
 *   1. **Integridade**: o resumo (`messageDigest`) assinado é o do conteúdo coberto pelo `/ByteRange`, e
 *      a assinatura confere com a chave do certificado do signatário. Faixa que não cobre o arquivo
 *      inteiro é informada à parte (alterado depois de assinar).
 *   2. **Validade do certificado** na data da assinatura (`signingTime`). Sem ela (a Mevo não grava),
 *      a validade não é conferida e o motivo diz isso: um certificado vencido hoje não invalida um
 *      documento assinado quando ele valia.
 *   3. **Cadeia ICP-Brasil**: cada certificado é assinado pelo seguinte até uma raiz da ICP-Brasil. Os
 *      certificados das ACs (públicos, do ITI) ficam em `/assets/icp/` por resumo do nome (`{sha256 do
 *      nome}.json`, 16 hex); as raízes aceitas, em `/assets/icp/indice.json`. A revogação (LCR/OCSP)
 *      não é consultada na POC.
 * O resultado (`VALIDA`/`INVALIDA`, cadeia `ICP_BRASIL`/`INCOMPLETA`/`NAO_ICP`, motivo e nome da AC)
 * vai ao servidor em `saude.autenticidadeVerificar`, que recombina as camadas. Nada do certificado
 * (nome ou CPF do médico) vai para log nem para o servidor além do nome da AC emissora.
 */

import { createLogger } from '../core/logger.js';

const log = createLogger('assinatura');

/** Pacote local do PKI.js (gerado por tools/gerar-pkijs.mjs). */
const CAMINHO_PKIJS = '../../vendor/pkijs/pkijs-3.2.5.min.mjs';

/** Profundidade máxima da cadeia (signatário → ACs → raiz). */
const CADEIA_MAX = 6;

/** OID do atributo assinado `signingTime`. */
const OID_SIGNING_TIME = '1.2.840.113549.1.9.5';

/**
 * @typedef {Object} ResultadoAssinatura
 * @property {'VALIDA'|'INVALIDA'|'SEM_ASSINATURA'} resultado
 * @property {'ICP_BRASIL'|'INCOMPLETA'|'NAO_ICP'} cadeia
 * @property {string} motivo
 * @property {string} ac          Nome (CN) da AC emissora do certificado do signatário.
 * @property {boolean} cobreTudo  O `/ByteRange` vai do primeiro ao último byte.
 */

/**
 * @typedef {Object} FonteAcs
 * @property {(hashNome: string) => Promise<string[]>} buscar  Certificados (base64 DER) com esse nome; [] se não houver.
 * @property {() => Promise<string[]>} raizes                  Resumos SHA-256 (hex) dos certificados-raiz aceitos.
 */

/* ───────────────────────── Bytes e hex (puras) ───────────────────────── */

/**
 * @param {ArrayBuffer|Uint8Array} dados
 * @returns {string}
 */
const paraHex = (dados) => Array.from(dados instanceof Uint8Array ? dados : new Uint8Array(dados), (b) => b.toString(16).padStart(2, '0')).join('');

/**
 * @param {string} b64
 * @returns {Uint8Array}
 */
const deBase64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/**
 * SHA-256 em hexadecimal.
 * @param {ArrayBuffer|Uint8Array} dados
 * @returns {Promise<string>}
 */
const sha256 = async (dados) => paraHex(await crypto.subtle.digest('SHA-256', dados));

/**
 * Localiza a última assinatura do PDF: `/ByteRange` e o `/Contents` em hexadecimal no intervalo (pura).
 * @param {Uint8Array} bytes
 * @returns {{faixa: number[], conteudo: Uint8Array, assinatura: Uint8Array}|null}
 */
export const localizarAssinatura = (bytes) => {
  const texto = new TextDecoder('latin1').decode(bytes);
  const faixas = [...texto.matchAll(/\/ByteRange\s*\[\s*(\d+)\s+(\d+)\s+(\d+)\s+(\d+)\s*\]/g)];
  if (faixas.length === 0) return null;
  const [a, b, c, d] = faixas[faixas.length - 1].slice(1).map(Number);
  if (a + b > c || c + d > bytes.length) return null;
  const hex = texto.slice(a + b, c).replace(/[<>\s]/g, '').replace(/(00)+$/, '');
  if (!/^[0-9a-fA-F]+$/.test(hex) || hex.length % 2 !== 0) return null;
  const assinatura = Uint8Array.from(hex.match(/../g) || [], (h) => parseInt(h, 16));
  const conteudo = new Uint8Array(b + d);
  conteudo.set(bytes.subarray(a, a + b), 0);
  conteudo.set(bytes.subarray(c, c + d), b);
  return { faixa: [a, b, c, d], conteudo, assinatura };
};

/* ───────────────────────── PKI.js ───────────────────────── */

/** @type {Promise<any>|null} */
let pkiPromise = null;

/**
 * Carrega o PKI.js uma vez.
 * @returns {Promise<any>}
 */
const carregarPki = () => {
  if (!pkiPromise) {
    pkiPromise = import(CAMINHO_PKIJS).then((pki) => {
      try {
        pki.getEngine();
      } catch (erro) {
        // Fora do navegador (testes em Node) o PKI.js não acha a WebCrypto sozinho.
        pki.setEngine('webcrypto', new pki.CryptoEngine({ name: 'webcrypto', crypto: globalThis.crypto }));
      }
      return pki;
    }).catch((erro) => {
      pkiPromise = null;
      throw erro;
    });
  }
  return pkiPromise;
};

/**
 * Nome comum (CN) de um nome X.509.
 * @param {any} nome
 * @returns {string}
 */
const nomeComum = (nome) => {
  const cn = (nome && nome.typesAndValues ? nome.typesAndValues : []).find((t) => t.type === '2.5.4.3');
  return cn ? String(cn.value.valueBlock.value).slice(0, 120) : '';
};

/**
 * Resumo do nome (16 hex do SHA-256 do DER do nome, como gravado no certificado).
 * @param {any} nome
 * @returns {Promise<string>}
 */
export const resumoDoNome = async (nome) => (await sha256(new Uint8Array(nome.valueBeforeDecode))).slice(0, 16);

/**
 * Data da assinatura (`signingTime`) ou `null`.
 * @param {any} signedData
 * @returns {Date|null}
 */
const dataDaAssinatura = (signedData) => {
  const atributos = signedData.signerInfos[0] && signedData.signerInfos[0].signedAttrs ? signedData.signerInfos[0].signedAttrs.attributes : [];
  const t = atributos.find((x) => x.type === OID_SIGNING_TIME);
  const valor = t && t.values[0] ? t.values[0].toDate() : null;
  return valor instanceof Date && !Number.isNaN(valor.getTime()) ? valor : null;
};

/**
 * Primeiro candidato cuja chave confere a assinatura do certificado (ou `null`).
 * @param {any} certificado
 * @param {any[]} candidatos
 * @returns {Promise<any|null>}
 */
const primeiroQueAssinou = async (certificado, candidatos) => {
  for (const c of candidatos) { // eslint-disable-line no-restricted-syntax -- para no primeiro que confere.
    // eslint-disable-next-line no-await-in-loop
    if (await certificado.verify(c).catch(() => false)) return c;
  }
  return null;
};

/**
 * Sobe a cadeia do signatário até uma raiz: cada elo tem de estar assinado pelo seguinte.
 * @param {any} pki
 * @param {any} folha
 * @param {any[]} embutidos  Certificados que vieram dentro da assinatura.
 * @param {FonteAcs} fonte
 * @returns {Promise<'ICP_BRASIL'|'INCOMPLETA'|'NAO_ICP'>}
 */
const conferirCadeia = async (pki, folha, embutidos, fonte) => {
  const raizes = new Set(await fonte.raizes());
  let atual = folha;
  for (let nivel = 0; nivel < CADEIA_MAX; nivel += 1) {
    // eslint-disable-next-line no-await-in-loop -- a cadeia é sequencial.
    const proprio = paraHex(atual.issuer.valueBeforeDecode) === paraHex(atual.subject.valueBeforeDecode);
    if (proprio) {
      // eslint-disable-next-line no-await-in-loop
      const fp = await sha256(atual.toSchema().toBER(false));
      // eslint-disable-next-line no-await-in-loop
      const autoassinado = await atual.verify().catch(() => false);
      return raizes.has(fp) && autoassinado ? 'ICP_BRASIL' : 'NAO_ICP';
    }
    const nomeEmissor = paraHex(atual.issuer.valueBeforeDecode);
    const mesmoNome = (c) => paraHex(c.subject.valueBeforeDecode) === nomeEmissor;
    // eslint-disable-next-line no-await-in-loop -- primeiro os que vieram na assinatura; só busca no site se faltar.
    let emissor = await primeiroQueAssinou(atual, embutidos.filter(mesmoNome));
    if (emissor === null) {
      // eslint-disable-next-line no-await-in-loop
      const externos = (await fonte.buscar(await resumoDoNome(atual.issuer))).map((b64) => pki.Certificate.fromBER(deBase64(b64))).filter(mesmoNome);
      if (externos.length === 0 && !embutidos.some(mesmoNome)) return 'INCOMPLETA';
      // eslint-disable-next-line no-await-in-loop
      emissor = await primeiroQueAssinou(atual, externos);
    }
    if (emissor === null) return 'NAO_ICP';
    atual = emissor;
  }
  return 'INCOMPLETA';
};

/**
 * Fonte padrão das ACs: arquivos estáticos do próprio site (`/assets/icp/`).
 * @param {(url: string) => Promise<Response>} [buscarUrl]
 * @returns {FonteAcs}
 */
export const fonteAcsDoSite = (buscarUrl = (url) => fetch(url, { credentials: 'omit' })) => {
  /** @type {Promise<string[]>|null} */
  let raizes = null;
  return {
    buscar: async (hash) => {
      if (!/^[0-9a-f]{16}$/.test(hash)) return [];
      const r = await buscarUrl(`/assets/icp/${hash}.json`);
      if (!r.ok) return [];
      const dados = await r.json();
      return Array.isArray(dados.c) ? dados.c.filter((x) => typeof x === 'string') : [];
    },
    raizes: () => {
      if (!raizes) {
        raizes = buscarUrl('/assets/icp/indice.json').then((r) => (r.ok ? r.json() : { raizes: [] }))
          .then((d) => (Array.isArray(d.raizes) ? d.raizes : []));
      }
      return raizes;
    },
  };
};

/**
 * Verifica a assinatura de um PDF.
 * @param {Uint8Array} bytes
 * @param {{fonte?: FonteAcs}} [opcoes]
 * @returns {Promise<ResultadoAssinatura>}
 */
export const verificarAssinaturaPdf = async (bytes, opcoes = {}) => {
  const inicio = performance.now();
  const fim = (r) => {
    log.info('assinatura verificada', {
      resultado: r.resultado, cadeia: r.cadeia, cobreTudo: r.cobreTudo, ms: Math.round(performance.now() - inicio),
    });
    return r;
  };
  const achada = localizarAssinatura(bytes);
  if (!achada) {
    return fim({
      resultado: 'SEM_ASSINATURA', cadeia: 'INCOMPLETA', motivo: 'o PDF não tem assinatura digital', ac: '', cobreTudo: false,
    });
  }
  const cobreTudo = achada.faixa[0] === 0 && achada.faixa[2] + achada.faixa[3] === bytes.length;
  const base = { cobreTudo, ac: '' };
  const pki = await carregarPki();
  let signedData;
  try {
    const asn1 = pki.fromBER(achada.assinatura.buffer.slice(achada.assinatura.byteOffset, achada.assinatura.byteOffset + achada.assinatura.byteLength));
    if (asn1.offset === -1) throw new Error('DER ilegível');
    signedData = new pki.SignedData({ schema: new pki.ContentInfo({ schema: asn1.result }).content });
  } catch (erro) {
    return fim({
      ...base, resultado: 'INVALIDA', cadeia: 'INCOMPLETA', motivo: 'estrutura da assinatura ilegível',
    });
  }
  const embutidos = (signedData.certificates || []).filter((c) => c instanceof pki.Certificate);
  let verificacao;
  try {
    verificacao = await signedData.verify({
      signer: 0, data: achada.conteudo.buffer, checkChain: false, extendedMode: true,
    });
  } catch (erro) {
    const texto = erro && typeof erro === 'object' && 'message' in erro ? String(erro.message) : '';
    const motivo = /digest/i.test(texto) ? 'o conteúdo foi alterado depois de assinar (resumo não confere)' : 'a assinatura não confere com o certificado';
    return fim({
      ...base, resultado: 'INVALIDA', cadeia: 'INCOMPLETA', motivo,
    });
  }
  const certificado = verificacao.signerCertificate;
  if (!verificacao.signatureVerified || !certificado) {
    return fim({
      ...base, resultado: 'INVALIDA', cadeia: 'INCOMPLETA', motivo: 'a assinatura não confere com o certificado',
    });
  }
  const ac = nomeComum(certificado.issuer);
  const quando = dataDaAssinatura(signedData);
  if (quando && (quando < certificado.notBefore.value || quando > certificado.notAfter.value)) {
    return fim({
      cobreTudo, ac, resultado: 'INVALIDA', cadeia: 'INCOMPLETA', motivo: 'certificado fora da validade na data da assinatura',
    });
  }
  const cadeia = await conferirCadeia(pki, certificado, embutidos, opcoes.fonte || fonteAcsDoSite());
  const motivos = {
    ICP_BRASIL: 'assinatura íntegra; certificado ICP-Brasil',
    INCOMPLETA: 'assinatura íntegra; falta AC para fechar a cadeia até a raiz ICP-Brasil',
    NAO_ICP: 'assinatura íntegra; certificado fora da ICP-Brasil',
  };
  return fim({
    cobreTudo, ac, resultado: 'VALIDA', cadeia, motivo: `${motivos[cadeia]}${quando ? '' : ' (sem data da assinatura: validade do certificado não conferida)'}`,
  });
};
