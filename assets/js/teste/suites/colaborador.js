/**
 * @file Suítes do Incremento 3: tela do colaborador (histórico, agenda, fase da consulta pelo relógio
 * do servidor, ordem dos blocos) e a conferência do PDF antes do envio (sem rede, só dados fictícios).
 *
 * Aceite do incremento: fechar a aba depois do envio deixa o caso pendente e a agenda volta primeiro;
 * cancelar traz a agenda de volta; dois cliques geram uma consulta. A parte do servidor está em
 * `testarTudo` (transições, idempotência, reconciliação) e nos cenários de ponta a ponta.
 */

import { suite, afirmarIgual, afirmarLanca } from '../runner.js';
import {
  blocosDaTela, consultaPorExtenso, dataCurta, diaDaSemana, faseDaConsulta, msAteMudarDeFase, partesDoDestaque,
  relogioDoServidor, rotuloDoBotao, textoDoHistorico,
} from '../../colaborador/tela-estado.js';
import {
  bytesParaBase64, conferirArquivo, lerPdfParaEnvio, temAssinaturaPdf,
} from '../../core/arquivo-pdf.js';
import { AppError } from '../../core/errors.js';
import { APP_CONFIG } from '../../config/app.js';

const MIN = 60 * 1000;
/** Consulta fictícia: início às 10:00 (ms arbitrários), destaque 10 min antes, fim 30 min depois. */
const CONSULTA = Object.freeze({
  dataHora: '2027-01-05 09:30',
  inicio: 1000 * MIN,
  fim: 1030 * MIN,
  destaqueDe: 990 * MIN,
  podeAlterar: true,
  orientacao: 'No dia 05/01, às 09:30, abra o aplicativo MediQuo e procure a médica Fulana.',
  agoraTexto: 'Sua consulta é agora. Abra o aplicativo MediQuo e envie uma mensagem para Fulana para começar.',
});

/**
 * Estado fictício da tela.
 * @param {Partial<import('../../colaborador/tela-estado.js').EstadoColaborador>} [troca]
 * @returns {import('../../colaborador/tela-estado.js').EstadoColaborador}
 */
const estadoTeste = (troca = {}) => ({
  agora: 0,
  pendente: false,
  conflito: false,
  consulta: null,
  historico: [],
  primeiroEnvio: true,
  agenda: { disponivel: true, antecedenciaMinutos: 60, janelaDias: 7 },
  textos: { privacidade: 'p', avisoCid: 'c' },
  ...troca,
});

/** @type {import('../runner.js').Suite} */
export const suiteTelaColaborador = suite('Tela do colaborador (5.1 a 5.5)', [
  ['Histórico: uma linha por envio, com "falta agendar", declaração e encerrado; sem detalhes', () => {
    afirmarIgual(textoDoHistorico({ data: '2026-12-21', tipo: 'atestado', marca: '' }).texto, 'Dia 21/12/2026 - Envio de atestado', 'atestado');
    const falta = textoDoHistorico({ data: '2026-12-21', tipo: 'atestado', marca: 'falta_agendar' });
    afirmarIgual(`${falta.texto}|${falta.faltaAgendar}`, 'Dia 21/12/2026 - Envio de atestado|true', 'falta agendar');
    afirmarIgual(textoDoHistorico({ data: '2026-12-21', tipo: 'declaracao', marca: '' }).texto, 'Dia 21/12/2026 - Declaração de comparecimento (não é atestado)', 'declaração');
    afirmarIgual(textoDoHistorico({ data: '2026-12-21', tipo: 'atestado', marca: 'encerrado' }).texto, 'Dia 21/12/2026 - Envio de atestado (encerrado)', 'encerrado');
  }],
  ['Agenda: dia da semana, data curta, consulta por extenso e rótulo do botão', () => {
    afirmarIgual(`${diaDaSemana('2027-03-19')}|${dataCurta('2027-03-19')}`, 'sex|19/03', 'dia');
    afirmarIgual(consultaPorExtenso('2027-03-19 09:30'), 'Sex, 19/03/2027, 09:30', 'extenso');
    afirmarIgual(rotuloDoBotao('agendar', '2027-03-19', '09:30'), 'Agendar para 19/03 às 09:30', 'agendar');
    afirmarIgual(rotuloDoBotao('remarcar', '2027-03-19', '14:00'), 'Remarcar para 19/03 às 14:00', 'remarcar');
    afirmarIgual(rotuloDoBotao('agendar', '2027-03-19', ''), 'Agendar: escolha o dia e o horário', 'incompleto');
  }],
  ['Hora da consulta pelo relógio do servidor: antes, agora (10 min antes até o fim) e terminou', () => {
    afirmarIgual(faseDaConsulta(null, 0), 'sem', 'sem consulta');
    afirmarIgual(faseDaConsulta(CONSULTA, 989 * MIN), 'antes', 'antes');
    afirmarIgual(faseDaConsulta(CONSULTA, 990 * MIN), 'agora', '10 min antes');
    afirmarIgual(faseDaConsulta(CONSULTA, 1029 * MIN), 'agora', 'durante');
    afirmarIgual(faseDaConsulta(CONSULTA, 1030 * MIN), 'terminou', 'fim');
    afirmarIgual(msAteMudarDeFase(CONSULTA, 980 * MIN), 10 * MIN, 'até o destaque');
    afirmarIgual(msAteMudarDeFase(CONSULTA, 1000 * MIN), 30 * MIN, 'até o fim');
    afirmarIgual(msAteMudarDeFase(CONSULTA, 1031 * MIN), null, 'nada a esperar');
    afirmarIgual(relogioDoServidor(5000, 100, 400), 5300, 'relógio');
  }],
  ['Destaque: a primeira frase do texto vira o título, sem repetir', () => {
    const p = partesDoDestaque(CONSULTA.agoraTexto);
    afirmarIgual(`${p.titulo}|${p.corpo}`, 'Sua consulta é agora|Abra o aplicativo MediQuo e envie uma mensagem para Fulana para começar.', 'dividido');
    afirmarIgual(partesDoDestaque('Abra o app agora').titulo, 'Sua consulta é agora', 'sem ponto');
  }],
  ['Blocos: com pendência a agenda vem primeiro e o envio some; sem pendência, envio e consulta', () => {
    const pendente = blocosDaTela(estadoTeste({ pendente: true }), 0);
    afirmarIgual(`${pendente.agenda}|${pendente.envio}`, 'true|false', 'pendente');
    const marcada = blocosDaTela(estadoTeste({ consulta: CONSULTA }), 980 * MIN);
    afirmarIgual(`${marcada.agenda}|${marcada.consulta}|${marcada.envio}|${marcada.destaque}`, 'false|true|true|false', 'marcada');
    afirmarIgual(blocosDaTela(estadoTeste({ consulta: CONSULTA }), 995 * MIN).destaque, true, 'na hora');
    afirmarIgual(blocosDaTela(estadoTeste({ consulta: CONSULTA }), 1031 * MIN).consulta, false, 'depois do fim');
    afirmarIgual(blocosDaTela(estadoTeste({ historico: [{ data: '2027-01-04', tipo: 'atestado', marca: '' }] }), 0).historico, true, 'histórico');
  }],
]);

/**
 * Arquivo fictício.
 * @param {string|Uint8Array} conteudo
 * @param {string} nome
 * @param {string} [tipo]
 * @returns {File}
 */
const arquivo = (conteudo, nome, tipo = '') => new File([conteudo], nome, { type: tipo });

/** @type {import('../runner.js').Suite} */
export const suiteArquivoPdf = suite('PDF do atestado antes do envio (5.1)', [
  ['Nome .pdf ou tipo application/pdf; vazio e acima de 5 MB são recusados', () => {
    afirmarIgual(conferirArquivo({ name: 'a.PDF', type: '', size: 10 }), null, 'extensão');
    afirmarIgual(conferirArquivo({ name: 'documento', type: 'application/pdf', size: 10 }), null, 'tipo (celular)');
    afirmarIgual(conferirArquivo({ name: 'foto.jpg', type: 'image/jpeg', size: 10 }) instanceof AppError, true, 'foto');
    afirmarIgual(conferirArquivo({ name: 'a.pdf', type: '', size: 0 }) instanceof AppError, true, 'vazio');
    afirmarIgual(conferirArquivo({ name: 'a.pdf', type: '', size: APP_CONFIG.pdfMaxBytes + 1 }).code, 'FILE_TOO_LARGE', 'grande');
  }],
  ['Assinatura %PDF- nos primeiros 1024 bytes', () => {
    const t = (s) => new TextEncoder().encode(s);
    afirmarIgual(temAssinaturaPdf(t('%PDF-1.7 ...')), true, 'no começo');
    afirmarIgual(temAssinaturaPdf(t(`${'x'.repeat(500)}%PDF-1.4`)), true, 'depois de lixo');
    afirmarIgual(temAssinaturaPdf(t(`${'x'.repeat(1100)}%PDF-1.4`)), false, 'longe demais');
    afirmarIgual(temAssinaturaPdf(t('%PDF')), false, 'incompleta');
  }],
  ['Base64 em blocos igual ao base64 inteiro (inclusive na fronteira dos blocos)', () => {
    [0, 1, 2, 3, 24576, 24577, 50000].forEach((n) => {
      const bytes = Uint8Array.from({ length: n }, (_, i) => (i * 37) % 256);
      const volta = atob(bytesParaBase64(bytes));
      afirmarIgual(volta.length, n, `tamanho ${n}`);
      afirmarIgual([...volta].every((c, i) => c.charCodeAt(0) === bytes[i]), true, `conteúdo ${n}`);
    });
  }],
  ['Leitura do arquivo: PDF vira base64; imagem com nome .pdf é recusada', async () => {
    const r = await lerPdfParaEnvio(arquivo('%PDF-1.4 atestado fictício', 'atestado.pdf', 'application/pdf'));
    afirmarIgual(atob(r.base64).startsWith('%PDF-1.4'), true, 'base64');
    await afirmarLanca(() => lerPdfParaEnvio(arquivo('\u0089PNG imagem', 'foto.pdf')), (e) => e instanceof AppError && e.code === 'INVALID_FILE', 'imagem renomeada');
  }],
]);
