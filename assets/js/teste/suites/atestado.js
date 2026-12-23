/**
 * @file Suítes do Incremento 5: leitura do atestado (tipo por página, CID-10 e CID-11, dias e datas,
 * emissor, Médicos MediQuo), leitura do PDF com o pdf.js (texto digital, metadados e, com o OCR
 * trocado por um fictício, a página digitalizada) e o que o envio manda ao servidor.
 *
 * Testam os mesmos módulos das telas (`atestado/regras.js`, `atestado/leitor.js`,
 * `atestado/envio-leitura.js`). Só dados e PDFs fictícios; não chamam a API. O pdf.js vem do import
 * map da página (CDN), como no envio. O OCR real (Tesseract) não é baixado aqui: a página
 * digitalizada usa um OCR fictício, para conferir a escolha entre texto e OCR e a confiança.
 * A parte do servidor (barrar a declaração do link, autenticidade) está em `testarTudo`.
 */

import { suite, afirmarIgual } from '../runner.js';
import {
  classificarPagina, emitidoPorMedicoMediquo, extrairCids, lerAtestado, lerMetadadosIcp, textoDeHtml,
} from '../../atestado/regras.js';
import lerPdfDoAtestado from '../../atestado/leitor.js';
import {
  leituraRapida, lerERegistrar, montarRegistroLeitura, sha256Hex,
} from '../../atestado/envio-leitura.js';
import { registrarDestinoFalhas } from '../../core/logger.js';
import { AppError } from '../../core/errors.js';
import {
  FICTICIO, MEMED_ATESTADO, MEMED_DECLARACAO, META_MEVO, MEVO_ATUAL, MEVO_TELE, OCR_DIGITALIZADO, PDFS, paginasTexto,
} from '../dados-atestado.js';

/**
 * Bytes de um PDF fictício da página.
 * @param {string} caminho
 * @returns {Promise<Uint8Array>}
 */
const baixar = async (caminho) => new Uint8Array(await (await fetch(caminho)).arrayBuffer());

/** OCR fictício: devolve o texto do PDF digitalizado com confiança 61. */
const ocrFicticio = async () => ({ texto: OCR_DIGITALIZADO, confianca: 61 });

export const suiteRegrasAtestado = suite('Leitura do atestado: regras (8.0, 8.1, 8.3)', [
  ['Mevo (telemedicina): atestado de 1 dia, sem ser barrado pela declaração da página 2', () => {
    const r = lerAtestado(paginasTexto(MEVO_TELE), { metadados: lerMetadadosIcp(META_MEVO) });
    afirmarIgual(`${r.tipo}|${r.paginas.map((p) => p.tipo).join()}|${r.declaracaoSegura}`, 'atestado|atestado,declaracao|false', 'tipo');
    afirmarIgual(`${r.campos.dias.valor} ${r.campos.inicio.valor} ${r.campos.fim.valor}`, '1 2027-01-05 2027-01-05', 'período');
  }],
  ['Mevo (modelo atual): N dias a partir da data impressa; CRM e UF iguais nos metadados e no texto', () => {
    const r = lerAtestado(paginasTexto(MEVO_ATUAL), { metadados: lerMetadadosIcp(META_MEVO) });
    afirmarIgual(`${r.campos.dias.valor} ${r.campos.inicio.valor} ${r.campos.fim.valor}`, '3 2027-01-05 2027-01-07', 'período');
    const e = /** @type {{registro: string, uf: string, fonte: string}} */ (r.campos.emissor.valor);
    afirmarIgual(`${e.registro} ${e.uf} ${e.fonte} ${r.registroConfere}`, `${FICTICIO.CRM} ${FICTICIO.UF} metadados true`, 'registro');
  }],
  ['Declaração da Mevo sozinha: declaração mesmo com CID', () => {
    const r = lerAtestado(paginasTexto([MEVO_ATUAL[1]]));
    afirmarIgual(`${r.tipo}|${r.declaracaoSegura}|${/** @type {string[]} */ (r.campos.cid.valor).join()}`, 'declaracao|true|T18.5', 'declaração');
  }],
  ['Memed: atestado de 1 dia com CID Z00; declaração começa com "Declaro" e sai declaração', () => {
    const a = lerAtestado([{ texto: textoDeHtml(MEMED_ATESTADO), metodo: 'servidor', confianca: 100 }]);
    afirmarIgual(`${a.tipo} ${a.campos.dias.valor} ${/** @type {string[]} */ (a.campos.cid.valor).join()}`, 'atestado 1 Z00', 'atestado');
    const d = lerAtestado([{ texto: textoDeHtml(MEMED_DECLARACAO), metodo: 'servidor', confianca: 100 }]);
    afirmarIgual(`${d.tipo}|${d.declaracaoSegura}`, 'declaracao|true', 'declaração');
  }],
  ['Na dúvida, atestado: OCR ou sinais fracos nunca dão declaração segura; afastamento prevalece', () => {
    afirmarIgual(lerAtestado([{ texto: MEVO_ATUAL[1], metodo: 'ocr', confianca: 80 }]).declaracaoSegura, false, 'OCR');
    afirmarIgual(classificarPagina('Compareceu das 08:00 às 09:00 e deve ficar em repouso por 2 dias').tipo, 'atestado', 'afastamento');
  }],
  ['CID-10 e CID-11; sem falso positivo de CRM, CEP, token ou telefone', () => {
    afirmarIgual(extrairCids('CID: m545, J11.1 e 1A00 C.I.D.: CA40.Z').map((c) => c.codigo).join(), 'M54.5,J11.1,1A00,CA40.Z', 'códigos');
    afirmarIgual(extrairCids('CRM 123456 SP CEP 01000000 Token 9999000011112 (11) 3000-0000 o CID no atestado').length, 0, 'falsos positivos');
  }],
  ['Médicos MediQuo: Sim pelo CRM ou pelo nome; outro médico Não; não lido Não identificado', () => {
    const medicos = [{ nome: 'Paulo Ficticio Ramos', crm: '123456', uf: 'SP' }];
    const r = (e) => emitidoPorMedicoMediquo(e, medicos).resultado;
    afirmarIgual(r({ nome: '', registroTipo: 'CRM', registro: '123456', uf: 'SP', fonte: 'texto' }), 'SIM', 'CRM');
    afirmarIgual(r({ nome: 'Dr. Paulo Ficticio Ramos', registroTipo: '', registro: '', uf: '', fonte: '' }), 'SIM', 'nome');
    afirmarIgual(r({ nome: 'Outra Pessoa', registroTipo: '', registro: '', uf: '', fonte: '' }), 'NAO', 'outro');
    afirmarIgual(r(null), 'NAO_IDENTIFICADO', 'não lido');
  }],
]);

export const suiteLeituraPdf = suite('Leitura do PDF no navegador (pdf.js; 8.0, 8.2)', [
  ['PDF da Mevo fictício: atestado de 3 dias, metadados lidos, CRM igual no texto, plataforma e token', async () => {
    const { leitura, paginasComTexto } = await lerPdfDoAtestado(await baixar(PDFS.MEVO));
    afirmarIgual(`${leitura.tipo} ${leitura.plataforma} ${leitura.metodo} ${paginasComTexto}`, 'atestado mevo texto 2', 'leitura');
    afirmarIgual(`${leitura.campos.dias.valor} ${leitura.campos.inicio.valor}`, '3 2027-01-05', 'período');
    afirmarIgual(`${leitura.metadados?.tipoOid} ${leitura.metadados?.crm} ${leitura.registroConfere}`, `2.16.76.1.12.1.2 ${FICTICIO.CRM} true`, 'metadados');
    afirmarIgual(`${leitura.chaves.token}|${leitura.chaves.codigo}`, `${FICTICIO.TOKEN}|${FICTICIO.CODIGO}`, 'chaves');
  }],
  ['Leitura rápida antes do envio: indício e chaves de busca (sem o código de acesso)', async () => {
    const r = await leituraRapida(await baixar(PDFS.MEVO), { prazoMs: 15000 });
    afirmarIgual(`${r.tipoRapido}|${JSON.stringify(r.chaves)}`, `atestado|{"plataforma":"mevo","token":"${FICTICIO.TOKEN}"}`, 'indício');
    const d = await leituraRapida(await baixar(PDFS.DECLARACAO), { prazoMs: 15000 });
    afirmarIgual(d.tipoRapido, 'declaracao', 'possível declaração');
  }],
  ['Página digitalizada: sem texto, sem indício na leitura rápida; OCR na completa, com a confiança', async () => {
    const bytes = await baixar(PDFS.DIGITALIZADO);
    afirmarIgual((await leituraRapida(bytes, { prazoMs: 15000 })).tipoRapido, '', 'sem indício');
    const { leitura, paginasOcr } = await lerPdfDoAtestado(bytes, { ocr: ocrFicticio });
    afirmarIgual(`${paginasOcr} ${leitura.metodo} ${leitura.paginas[0].confianca}`, '1 ocr 61', 'OCR');
    afirmarIgual(`${leitura.tipo} ${leitura.campos.dias.valor} ${/** @type {string[]} */ (leitura.campos.cid.valor).join()} ${leitura.campos.dias.metodo} ${leitura.campos.dias.confianca}`, 'atestado 2 J11 ocr 61', 'campos');
  }],
  ['Manuscrito ilegível: OCR sem texto útil deixa os campos "não lidos" e o tipo indefinido', async () => {
    const { leitura } = await lerPdfDoAtestado(await baixar(PDFS.DIGITALIZADO), { ocr: async () => ({ texto: '~~ ,,; ilegível', confianca: 12 }) });
    afirmarIgual(`${leitura.tipo} ${leitura.campos.dias.valor} ${leitura.campos.cid.valor} ${leitura.campos.emissor.valor}`, 'indefinido null null null', 'não lido');
  }],
  ['Leitura rápida lenta ou com falha: o PDF segue sem indício, sem esperar', async () => {
    const lenta = await leituraRapida(new Uint8Array([37, 80, 68, 70]), { prazoMs: 30, ler: () => new Promise(() => {}) });
    afirmarIgual(`${lenta.tipoRapido}|${lenta.chaves}`, '|null', 'prazo');
    const falha = await leituraRapida(new Uint8Array([37]), { ler: async () => { throw new AppError('PDF_CORRUPT'); } });
    afirmarIgual(falha.tipoRapido, '', 'falha');
  }],
  ['O que vai ao servidor: CPF e nascimento lidos só como SHA-256; sem decisão de declaração', async () => {
    const leitura = lerAtestado(paginasTexto(MEVO_ATUAL), { metadados: lerMetadadosIcp(META_MEVO) });
    const corpo = await montarRegistroLeitura(leitura, 'f'.repeat(64));
    const json = JSON.stringify(corpo);
    afirmarIgual(json.includes(FICTICIO.CPF) || json.includes('1990-03-15') || json.includes('declaracaoSegura'), false, 'sem CPF, nascimento ou decisão');
    afirmarIgual(/** @type {{paciente: {cpfSha256: string}}} */ (corpo.leitura).paciente.cpfSha256, await sha256Hex(FICTICIO.CPF), 'hash do CPF');
  }],
  ['Falha da leitura no celular: vai ao servidor como "falha" e ao log.cliente sem valor lido', async () => {
    const falhas = [];
    const chamadas = [];
    registrarDestinoFalhas((f) => falhas.push(f));
    try {
      const r = await lerERegistrar(new Uint8Array([37, 80, 68, 70]), async (acao, dados) => { chamadas.push({ acao, dados }); return { ok: true }; }, {
        tempo: () => {}, ler: async () => { throw new AppError('PDF_CORRUPT', 'corrompido'); },
      });
      afirmarIgual(r, 'falha', 'resultado');
      afirmarIgual(`${chamadas[0].acao}|${Object.keys(chamadas[0].dados).sort().join()}|${chamadas[0].dados.falha}`, 'colab.registrarLeitura|falha,sha256|PDF_CORRUPT', 'corpo');
      afirmarIgual(`${falhas[0]?.etapa}|${falhas[0]?.codigo}|${Object.keys(falhas[0] ?? {}).sort().join()}`, 'leitura.pdf|PDF_CORRUPT|codigo,etapa,ms', 'log.cliente');
    } finally {
      registrarDestinoFalhas(null);
    }
  }],
]);
