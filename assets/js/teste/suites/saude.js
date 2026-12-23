/**
 * @file Suítes do Incremento 6: tela da médica (fila de trabalho, etiquetas calculadas, filtros,
 * colaboradores, prévia do parecer) e a verificação da assinatura do PDF com o PKI.js.
 *
 * Testam os mesmos módulos da tela (`saude/painel-saude.js`, `saude/assinatura.js`). A assinatura usa
 * um PDF fictício assinado por uma AC raiz fictícia de teste (não ICP-Brasil), injetada como raiz
 * aceita; com as raízes reais do site, o mesmo PDF sai "fora da ICP-Brasil". Não chamam a API.
 * A parte do servidor (correção, parecer, consulta, lista do painel) está em `testarTudo`.
 */

import { suite, afirmarIgual } from '../runner.js';
import {
  combinarListas, diasDesde, etiquetaDoCaso, filaDeTrabalho, filtrarCasos, isoDeDataBr, linhasDaPrevia, parecerDisponivel,
  possivelDeclaracao, quandoDaConsulta, resumoDosColaboradores, textoCid, textoDias, tipoDoCaso,
} from '../../saude/painel-saude.js';
import {
  fonteAcsDoSite, localizarAssinatura, verificarAssinaturaPdf,
} from '../../saude/assinatura.js';
import {
  AGORA_SAUDE, LISTAS_FICTICIAS, PDF_ASSINADO, RAIZ_FICTICIA_B64, RAIZ_FICTICIA_SHA256, casoLista,
} from '../dados-saude.js';
import { PDFS } from '../dados-atestado.js';

/** Palavras que nenhuma tela ou PDF usa (prompt 0 e 9). */
const PALAVRAS_PROIBIDAS = /homolog|abon[ao]|\bapt[oa]\b|inapt|exame ocupacional|\bASO\b/i;

/**
 * Bytes de um arquivo do site.
 * @param {string} caminho
 * @returns {Promise<Uint8Array>}
 */
const baixar = async (caminho) => new Uint8Array(await (await fetch(caminho)).arrayBuffer());

/**
 * Fonte de ACs de teste: devolve a raiz fictícia para qualquer nome e aceita as raízes dadas.
 * @param {string[]} raizes
 * @returns {import('../../saude/assinatura.js').FonteAcs}
 */
const fonteFicticia = (raizes) => ({
  buscar: async () => [RAIZ_FICTICIA_B64],
  raizes: async () => raizes,
});

const dados = () => combinarListas(LISTAS_FICTICIAS.map((l) => JSON.parse(JSON.stringify(l))));

export const suiteTelaMedica = suite('Médica: fila, etiquetas e filtros (9, 3.2, D9)', [
  ['Listas combinadas: cada caso com a pessoa da própria empresa (mesmo ID em empresas diferentes)', () => {
    const d = dados();
    afirmarIgual(`${d.empresas.length}|${d.casos.length}|${d.colaboradores.length}`, '2|5|4', 'contagens');
    afirmarIgual(d.casos.find((c) => c.id === 'k9').pessoa.nome, 'Sofia Kraus', 'pessoa da empresa B');
    afirmarIgual(d.casos.find((c) => c.id === 'k1').pessoa.nome, 'Marina Alves', 'pessoa da empresa A');
  }],
  ['Etiquetas calculadas: faltou, aguardando parecer, hoje, parecer emitido', () => {
    const d = dados();
    const e = (id) => etiquetaDoCaso(d.casos.find((c) => c.id === id), AGORA_SAUDE);
    afirmarIgual(
      `${e('k2').texto}|${e('k3').texto}|${e('k1').texto}|${e('k8').texto}|${e('k9').texto}`,
      'Faltou|Aguardando parecer|Hoje, 14:00|Parecer emitido|Aguardando parecer',
      'etiquetas',
    );
    afirmarIgual(etiquetaDoCaso(casoLista({ situacao: 'PENDENTE_AGENDAMENTO', consulta: null }), AGORA_SAUDE).texto, 'Não agendou', 'não agendou');
    afirmarIgual(quandoDaConsulta('2027-01-06 09:30', AGORA_SAUDE), 'Amanhã, 09:30', 'amanhã');
  }],
  ['Fila de trabalho na ordem da especificação: hoje por horário, aguardando, possíveis declarações, não agendou', () => {
    const f = filaDeTrabalho(dados().casos, AGORA_SAUDE);
    afirmarIgual(f.hoje.map((c) => c.id).join(), 'k9,k1', 'hoje por horário');
    afirmarIgual(f.aguardando.map((c) => c.id).join(), 'k3', 'aguardando (dia anterior)');
    afirmarIgual(f.possiveis.map((c) => c.id).join(), 'k9', 'possível declaração');
    afirmarIgual(f.naoAgendou.map((c) => c.id).join(), 'k2', 'não agendou');
    afirmarIgual(possivelDeclaracao(casoLista({ indicio: 'declaracao', tipoConfirmado: 'atestado' })), false, 'confirmado sai da fila');
  }],
  ['Filtros na memória: empresa, unidade, tipo, situação, período e nome sem acento', () => {
    const { casos } = dados();
    const f = (troca) => filtrarCasos(casos, {
      empresa: '', unidade: '', tipo: '', situacao: '', dias: 0, nome: '', ...troca,
    }, AGORA_SAUDE).map((c) => c.id).sort().join();
    afirmarIgual(f({ empresa: 'empresa-b' }), 'k8,k9', 'empresa');
    afirmarIgual(f({ situacao: 'faltou' }), 'k2', 'faltou');
    afirmarIgual(f({ tipo: 'Indefinido' }), 'k3,k9', 'indefinido');
    afirmarIgual(f({ nome: 'sofía' }), 'k8,k9', 'nome sem acento');
    afirmarIgual(f({ dias: 3 }), 'k1,k9', 'período');
    afirmarIgual(f({ unidade: 'Matriz' }), 'k8,k9', 'unidade');
  }],
  ['Textos que nunca viram zero: CID e dias não lidos, CID conferido sem código', () => {
    afirmarIgual(textoCid({ valor: null, corrigido: false }), 'Não lido', 'não lido');
    afirmarIgual(textoCid({ valor: null, corrigido: true }), 'Não informado', 'conferido sem CID');
    afirmarIgual(textoDias({ valor: null, corrigido: false }), 'Não lido', 'dias');
    afirmarIgual(tipoDoCaso(casoLista({ situacao: 'DECLARACAO' })), 'Declaração', 'declaração');
  }],
  ['Parecer disponível só depois do início e com dias; prévia sem "homologar" nem "apto"', () => {
    const antes = parecerDisponivel(casoLista({ consulta: { dataHora: '2027-01-05 14:00', situacao: 'ATIVO' } }), AGORA_SAUDE);
    afirmarIgual(antes.pode, false, 'antes');
    const semDias = parecerDisponivel(casoLista({ consulta: { dataHora: '2027-01-05 09:30', situacao: 'ATIVO' }, dias: { valor: null, corrigido: false } }), AGORA_SAUDE);
    afirmarIgual(`${semDias.pode}|${/Leitura do atestado/.test(semDias.motivo)}`, 'false|true', 'sem dias');
    afirmarIgual(parecerDisponivel(casoLista({ consulta: { dataHora: '2027-01-05 09:30', situacao: 'ATIVO' } }), AGORA_SAUDE).pode, true, 'pode');
    const linhas = linhasDaPrevia({
      empresa: 'Empresa A', colaborador: 'Marina Alves', documento: 'atestado', inicio: '2027-01-04', fim: '2027-01-06', dias: 3, emissao: '2027-01-04', consulta: '2027-01-05 09:30',
    });
    afirmarIgual(linhas[2][1], 'Atestado de 04/01/2027 a 06/01/2027 (3 dias)', 'documento');
    afirmarIgual(PALAVRAS_PROIBIDAS.test(JSON.stringify(linhas)), false, 'linguagem');
  }],
  ['Colaboradores: todos, com o último caso; datas dd/mm/aaaa; dias parado', () => {
    const d = dados();
    const r = resumoDosColaboradores(d.colaboradores, d.casos, AGORA_SAUDE);
    const carla = r.find((p) => p.nome === 'Carla Nunes');
    afirmarIgual(`${carla.atestados}|${carla.ultimo}`, '0|null', 'nunca enviou');
    afirmarIgual(r.find((p) => p.nome === 'Sofia Kraus').atestados, 2, 'contagem');
    afirmarIgual(`${isoDeDataBr('5/1/2027')}|${isoDeDataBr('31/02/2027')}`, '2027-01-05|', 'datas');
    afirmarIgual(diasDesde(Date.UTC(2026, 11, 30, 12), AGORA_SAUDE), 6, 'parado há');
  }],
  ['Linguagem das telas da médica: sem "homologar", "abonar", "apto", "ASO"', async () => {
    const paginas = await Promise.all(['/saude/', '/assets/js/saude/caso-view.js', '/assets/js/saude/listas-view.js', '/assets/js/saude/painel-saude.js']
      .map(async (u) => (await fetch(u)).text()));
    paginas.forEach((texto, i) => afirmarIgual(PALAVRAS_PROIBIDAS.test(texto), false, `arquivo ${i}`));
  }],
]);

export const suiteAssinatura = suite('Médica: assinatura do PDF com PKI.js (8.2, D2)', [
  ['Localiza /ByteRange e /Contents; PDF sem assinatura não tem', async () => {
    const assinado = localizarAssinatura(await baixar(PDF_ASSINADO));
    afirmarIgual(assinado !== null && assinado.faixa[0] === 0 && assinado.assinatura.length > 1000, true, 'assinado');
    afirmarIgual(localizarAssinatura(await baixar(PDFS.DECLARACAO)), null, 'sem assinatura');
  }],
  ['Íntegra e com cadeia até a raiz aceita → válida', async () => {
    const r = await verificarAssinaturaPdf(await baixar(PDF_ASSINADO), { fonte: fonteFicticia([RAIZ_FICTICIA_SHA256]) });
    afirmarIgual(`${r.resultado}|${r.cadeia}|${r.cobreTudo}|${r.ac}`, 'VALIDA|ICP_BRASIL|true|AC Raiz Ficticia de Teste', 'válida');
  }],
  ['A mesma assinatura com as raízes reais da ICP-Brasil do site → fora da ICP-Brasil', async () => {
    const r = await verificarAssinaturaPdf(await baixar(PDF_ASSINADO), { fonte: fonteAcsDoSite() });
    afirmarIgual(`${r.resultado}|${r.cadeia}`, 'VALIDA|NAO_ICP', 'a cadeia fecha numa raiz que não é da ICP-Brasil');
    const raizes = await fonteAcsDoSite().raizes();
    afirmarIgual(raizes.length >= 6 && raizes.every((h) => /^[0-9a-f]{64}$/.test(h)), true, 'raízes da ICP-Brasil publicadas');
    afirmarIgual(raizes.includes(RAIZ_FICTICIA_SHA256), false, 'a raiz de teste não está entre as aceitas');
  }],
  ['Um byte alterado no conteúdo assinado → inválida (resumo não confere)', async () => {
    const bytes = await baixar(PDF_ASSINADO);
    bytes[300] ^= 1; // eslint-disable-line no-bitwise
    const r = await verificarAssinaturaPdf(bytes, { fonte: fonteFicticia([RAIZ_FICTICIA_SHA256]) });
    afirmarIgual(`${r.resultado}|${/alterado depois de assinar/.test(r.motivo)}`, 'INVALIDA|true', 'alterado');
  }],
  ['PDF sem assinatura → sem assinatura (nada a verificar)', async () => {
    const r = await verificarAssinaturaPdf(await baixar(PDFS.DECLARACAO), { fonte: fonteFicticia([]) });
    afirmarIgual(r.resultado, 'SEM_ASSINATURA', 'sem assinatura');
  }],
]);
