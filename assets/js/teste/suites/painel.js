/**
 * @file Suítes do Incremento 7: indicadores do dashboard (prompt 6.5 e 6.8), casos e colaboradores do
 * RH e do admin (6.3 e 6.4), capítulos da CID-11 e exportação CSV contra injeção.
 *
 * Os números esperados foram conferidos à mão sobre o cenário de `dados-painel.js` (veja o cabeçalho
 * de lá): períodos sobrepostos, atestado que cruza o mês, colaborador inativado e reativado, cadastro
 * antigo sem data, linha de base com média e mediana, recorrência e INSS. Testam os mesmos módulos
 * da tela (`painel/indicadores.js`, `painel/casos-gestao.js`, `export/csv.js`). Não chamam a API.
 */

import { suite, afirmarIgual } from '../runner.js';
import { combinarListas, etiquetaDoCaso } from '../../saude/painel-saude.js';
import {
  calcularPainel, duracaoTexto, maiorJanelaDeDias, maiorRecorrencia, nivelInss, periodoDoFiltro, porcento, resumoLinhaBase,
  trechosSemSobreposicao, atestadoDoCaso, variacaoTexto, diaNum, mediana,
} from '../../painel/indicadores.js';
import {
  afastamentoTexto, autenticidadeParaGestao, cidParaGestao, filtrarCasosGestao, naoAgendaram, resumoPorColaborador, tipoParaGestao,
} from '../../painel/casos-gestao.js';
import { capituloDoCid, raizDoCid } from '../../atestado/cid-capitulos.js';
import { celulaCsv, montarCsv } from '../../export/csv.js';
import { AGORA_PAINEL, EMPRESA_PAINEL, LISTA_PAINEL } from '../dados-painel.js';

/** Palavras que nenhuma tela usa (prompt 0). */
const PALAVRAS_PROIBIDAS = /homolog|abon[ao]|\bapt[oa]\b|inapt|exame ocupacional|\bASO\b|absente[ií]smo total/i;

/**
 * Dados do painel (cópia nova a cada caso).
 * @returns {import('../../painel/indicadores.js').DadosPainel}
 */
const dados = () => {
  const c = combinarListas([JSON.parse(JSON.stringify(LISTA_PAINEL))]);
  return {
    agora: AGORA_PAINEL, empresas: [JSON.parse(JSON.stringify(EMPRESA_PAINEL))], casos: c.casos, colaboradores: c.colaboradores,
  };
};

/** Janeiro e fevereiro de 2027 (meses fechados). */
const JAN_FEV = Object.freeze({
  periodo: 'personalizado', de: '2027-01-01', ate: '2027-02-28', unidade: '',
});

export const suiteDashboard = suite('Dashboard: indicadores conferidos à mão (6.5, 6.8)', [
  ['Períodos prontos terminam hoje; personalizado com datas trocadas é desfeito', () => {
    const p = (periodo) => periodoDoFiltro({ periodo, unidade: '' }, '2027-03-17');
    afirmarIgual(`${p('mes').de}|${p('3').de}|${p('6').de}|${p('12').de}|${p('3').ate}`, '2027-03-01|2027-01-01|2026-10-01|2026-04-01|2027-03-17', 'prontos');
    const x = periodoDoFiltro({
      periodo: 'personalizado', de: '2027-02-28', ate: '2027-01-01', unidade: '',
    }, '2027-03-17');
    afirmarIgual(`${x.de}|${x.ate}`, '2027-01-01|2027-02-28', 'trocadas');
  }],
  ['Atestados, dias sem sobreposição, taxa por colaboradores ativos a cada dia, média e cobertura', () => {
    const r = calcularPainel(dados(), JAN_FEV);
    afirmarIgual(`${r.kpis.atestados}|${r.kpis.dias}|${porcento(r.kpis.taxa)}|${r.kpis.mediaDias}|${r.kpis.declaracoes}`, '8|32|15,4%|5|1', 'kpis');
    afirmarIgual(`${r.cobertura.atestados}|${r.cobertura.comDias}|${r.cobertura.naoConferidos}|${r.cobertura.semInicio}`, '8|7|6|1', 'cobertura');
  }],
  ['Virada do mês: o atestado conta no mês de início e os dias vão para os dois meses', () => {
    const r = calcularPainel(dados(), JAN_FEV);
    afirmarIgual(r.porMes.map((m) => `${m.rotulo}:${m.atestados}:${m.dias}`).join(), 'jan:4:17,fev:4:15', 'por mês');
    const d = dados();
    const a1 = atestadoDoCaso(d.casos.find((c) => c.id === 'a1'));
    const a2 = atestadoDoCaso(d.casos.find((c) => c.id === 'a2'));
    const t = trechosSemSobreposicao([a1, a2]);
    afirmarIgual(`${t.get(a1)[1] - t.get(a1)[0] + 1}|${t.get(a2)[1] - t.get(a2)[0] + 1}`, '9|1', 'sobreposto conta uma vez');
  }],
  ['Inativado e reativado: os dias fora do período de atividade não entram na taxa da unidade', () => {
    const r = calcularPainel(dados(), JAN_FEV);
    afirmarIgual(r.unidades.map((u) => `${u.rotulo}:${u.ativos}:${u.atestados}:${u.dias}:${porcento(u.taxa)}:${u.declaracoes}`).join(),
      'Centro:1:4:12:13,3%:1,Norte:2:4:20:16,9%:0', 'unidades');
    const tres = calcularPainel(dados(), { periodo: '3', unidade: 'empresa-a|Centro' });
    afirmarIgual(`${tres.kpis.atestados}|${tres.kpis.dias}|${porcento(tres.kpis.taxa)}`, '5|15|12,1%', 'até hoje, só a unidade');
  }],
  ['Faixas de dias, afastados hoje e quem volta em 7 dias', () => {
    const r = calcularPainel(dados(), JAN_FEV);
    afirmarIgual(r.faixas.map((f) => f.n).join(), '2,1,1,3,0', 'faixas');
    afirmarIgual(`${r.afastados.length}|${r.afastados[0].nome}|${r.afastados[0].ultimoDia}|${r.afastados[0].volta}|${r.kpis.voltam7}`,
      '1|Ana Ruiz|2027-03-19|2027-03-20|1', 'afastados');
  }],
  ['Funil pelo envio, com o tempo mediano entre as etapas; pendências', () => {
    const r = calcularPainel(dados(), JAN_FEV);
    const f = r.funil;
    afirmarIgual(`${f.enviaram}|${f.agendaram}|${f.compareceram}|${f.parecer}`, '8|3|3|2', 'etapas');
    afirmarIgual(`${duracaoTexto(f.envioAgendamento)}|${duracaoTexto(f.agendamentoConsulta)}|${duracaoTexto(f.consultaParecer)}`, '3 h|43 h|13 h', 'medianas');
    const p = r.pendencias;
    afirmarIgual(`${p.semAgendar}|${p.depoisDeFaltar}|${p.faltaram}|${p.aguardando}`, '4|1|1|0', 'pendências');
  }],
  ['Declarações, emissor e autenticidade por mês, pelo envio', () => {
    const r = calcularPainel(dados(), JAN_FEV);
    afirmarIgual(r.porMes.map((m) => m.declaracoes).join(), '0,1', 'declarações');
    afirmarIgual(r.porMes.map((m) => m.emissor.join('/')).join(), '4/0/0,2/1/1', 'não/sim/não identificado');
    afirmarIgual(r.porMes.map((m) => m.autenticidade.join('/')).join(), '1/3/0,0/3/1', 'conferido/não/divergente');
  }],
  ['Recorrência: janela de 60 dias que termina no período e começa antes dele', () => {
    const r = calcularPainel(dados(), JAN_FEV);
    afirmarIgual(r.recorrencia.map((x) => `${x.nome}:${x.n}:${x.datas.join('/')}`).join(), 'Davi Lima:3:2026-12-20/2027-01-25/2027-02-14', 'Davi');
    const d = (iso) => diaNum(iso);
    afirmarIgual(maiorRecorrencia([d('2026-10-20'), d('2026-11-15'), d('2026-12-10')], d('2026-12-01'), d('2026-12-31')).n, 3, 'exemplo do prompt');
    afirmarIgual(maiorRecorrencia([d('2026-08-01'), d('2026-11-15'), d('2026-12-10')], d('2026-12-01'), d('2026-12-31')).n, 2, 'fora da janela');
  }],
  ['Atenção ao INSS: mais de 15 dias em 60; "Provável" com a mesma categoria-raiz, senão "Conferir"', () => {
    const r = calcularPainel(dados(), JAN_FEV);
    afirmarIgual(r.inss.map((x) => `${x.nome}:${x.dias}:${x.nivel}:${x.motivo}`).join(), 'Carla Nunes:18:Provável:Mesma categoria (M54)', 'Carla');
    afirmarIgual(nivelInss([['J11'], ['M54.5']]).nivel, 'Conferir', 'CIDs diferentes');
    afirmarIgual(nivelInss([['CA40.Z'], ['CA40.0', 'J11']]).motivo, 'Mesma categoria (CA40)', 'CID-11');
    afirmarIgual(nivelInss([['J11'], []]).nivel, 'Conferir', 'sem CID');
    const d = (iso) => diaNum(iso);
    afirmarIgual(maiorJanelaDeDias([[d('2027-01-01'), d('2027-01-15')]], d('2027-01-01'), d('2027-01-31')).dias, 15, '15 dias não basta');
  }],
  ['Principais motivos por capítulo da CID-11, em atestados e em dias; dia da semana', () => {
    const r = calcularPainel(dados(), JAN_FEV);
    afirmarIgual(r.motivos.atestados.map((m) => `${m.rotulo}:${m.n}`).join(), 'Musculoesquelético:3,Respiratório:2,Não informado:3', 'atestados');
    afirmarIgual(r.motivos.dias.map((m) => `${m.rotulo}:${m.n}`).join(), 'Musculoesquelético:20,Respiratório:10,Não informado:2', 'dias');
    afirmarIgual(r.diaSemana.map((x) => x.n).join(''), '4011011', 'seg a dom');
    afirmarIgual(r.segundas.map((x) => x.n).join(''), '011011000', 'segundas por semana');
  }],
  ['Linha de base × operação: média e mediana por unidade, variação em %, mês em andamento sem variação', () => {
    const r = calcularPainel(dados(), JAN_FEV);
    const centro = r.linhaBase.find((u) => u.rotulo === 'Centro');
    afirmarIgual(`${centro.mes.media.toFixed(2)}|${centro.mes.mediana}|${centro.mes.base.length}|${centro.inicio}`, '20.67|18.5|6|2027-01-04', 'Centro');
    afirmarIgual(centro.mes.operacao.map((p) => `${p.rotulo}:${p.valor}:${variacaoTexto(p.varMedia)}:${variacaoTexto(p.varMediana)}`).join(),
      'jan/27:2:−90%:−89%,fev/27:2:−90%:−89%', 'operação');
    const norte = r.linhaBase.find((u) => u.rotulo === 'Norte');
    afirmarIgual(`${norte.mes.media}|${norte.mes.mediana}`, '16|14.5', 'Norte');
    const tres = calcularPainel(dados(), { periodo: '3', unidade: 'empresa-a|Centro' });
    const mar = tres.linhaBase[0].mes.operacao[2];
    afirmarIgual(`${tres.linhaBase.length}|${mar.rotulo}|${mar.parcial}|${variacaoTexto(mar.varMedia)}`, '1|mar/27*|true|–', 'em andamento');
  }],
  ['Linha de base por 100 colaboradores só quando todos os períodos trazem o número', () => {
    const com = resumoLinhaBase([{
      unidade: 'X', tipo: 'mes', periodo: '2026-07', atestados: 10, colaboradores: 50,
    }, {
      unidade: 'X', tipo: 'mes', periodo: '2026-08', atestados: 12, colaboradores: 40,
    }]);
    afirmarIgual(`${com.por100}|${com.media}|${com.mediana}`, 'true|25|25', 'por 100');
    const sem = resumoLinhaBase([{
      unidade: 'X', tipo: 'mes', periodo: '2026-07', atestados: 10, colaboradores: 50,
    }, {
      unidade: 'X', tipo: 'mes', periodo: '2026-08', atestados: 12, colaboradores: null,
    }]);
    afirmarIgual(`${sem.por100}|${sem.media}|${mediana([3, 1, 2])}`, 'false|11|2', 'bruto');
  }],
  ['Encerrado fica fora de tudo; declaração não soma dias', () => {
    const d = dados();
    const sem = calcularPainel({ ...d, casos: d.casos.filter((c) => c.id !== 'e1' && c.id !== 'd1') }, JAN_FEV);
    const com = calcularPainel(d, JAN_FEV);
    afirmarIgual(`${sem.kpis.atestados}|${sem.kpis.dias}|${com.kpis.atestados}|${com.kpis.dias}`, '8|32|8|32', 'iguais');
  }],
]);

export const suiteCasosGestao = suite('RH e admin: casos, colaboradores, CID-11 e CSV (6.3, 6.4)', [
  ['Enviou e não agendou: quem espera há mais tempo primeiro, parado há, lembretes e o que houve antes', () => {
    const d = dados();
    const n = naoAgendaram(d.casos, AGORA_PAINEL);
    afirmarIgual(n.map((c) => `${c.id}:${c.paradoHa}`).join(), 'a5:44,a2:42,a7:23,a8:2', 'ordem e dias');
    afirmarIgual(`${n[0].lembretes}|${n[2].antes.join()}`, '4|Faltou 1 vez', 'lembretes e antes');
  }],
  ['Tipo, autenticidade (RH: "em análise pela médica"; admin: divergente), afastamento e CID conferido', () => {
    const d = dados();
    const c = (id) => d.casos.find((x) => x.id === id);
    afirmarIgual(`${tipoParaGestao({ ...c('a1'), tipo: 'atestado' })}|${tipoParaGestao({ ...c('d1'), tipo: 'declaracao' })}|${tipoParaGestao(c('a1'))}`, 'Atestado|Declaração|Atestado', 'tipo');
    afirmarIgual(`${autenticidadeParaGestao(c('a7')).texto}|${autenticidadeParaGestao({ ...c('a7'), autenticidade: 'EM_ANALISE' }).texto}|${autenticidadeParaGestao(c('a1')).texto}|${autenticidadeParaGestao(c('a2')).alerta}`,
      'Divergente|Em análise pela médica|Conferido|false', 'autenticidade');
    afirmarIgual(`${afastamentoTexto(c('a1'))}|${afastamentoTexto(c('a9'))}|${afastamentoTexto(c('a7'))}|${afastamentoTexto(c('d1'))}`, '28/01 a 05/02|25/01|Não lido|–', 'afastamento');
    afirmarIgual(`${cidParaGestao(c('a3')).nota}|${cidParaGestao(c('a5')).nota}|${cidParaGestao(c('a9')).texto}`, 'conferido|não conferido|Não lido', 'CID');
  }],
  ['Filtros na memória: unidade, tipo, situação, período e nome sem acento', () => {
    const d = dados();
    const f = (troca) => filtrarCasosGestao(d.casos, {
      empresa: '', unidade: '', tipo: '', situacao: '', dias: 0, nome: '', ...troca,
    }, AGORA_PAINEL).map((c) => c.id).sort().join();
    afirmarIgual(f({ unidade: 'empresa-a|Norte' }), 'a10,a4,a5,a6,a9', 'unidade');
    afirmarIgual(f({ situacao: 'faltou' }), 'a7', 'faltou');
    afirmarIgual(f({ nome: 'BRUNO' }), 'a3,a7,d1', 'nome');
    afirmarIgual(f({ dias: 30 }), 'a7,a8', 'últimos 30 dias');
    afirmarIgual(etiquetaDoCaso(d.casos.find((c) => c.id === 'd1'), AGORA_PAINEL).texto, 'Declaração', 'etiqueta');
  }],
  ['Colaboradores: atestados, dias somados (sobreposição uma vez), último caso e atalho para o parecer', () => {
    const r = resumoPorColaborador(dados().casos);
    const ana = r.get('empresa-a|p1');
    afirmarIgual(`${ana.atestados}|${ana.dias}|${ana.ultimo.id}|${ana.comParecer.id}`, '3|15|a8|a1', 'Ana');
    const bruno = r.get('empresa-a|p2');
    afirmarIgual(`${bruno.atestados}|${bruno.dias}|${bruno.ultimo.id}`, '2|2|a7', 'Bruno (declaração não conta)');
    afirmarIgual(r.has('empresa-a|p9'), false, 'sem caso');
  }],
  ['Capítulo da CID-11 de códigos CID-10 e CID-11; categoria-raiz', () => {
    const caps = ['J11', 'M54.5', 'A09', 'K29.7', 'Z00', 'CA40.Z', '1A00', 'MD12', 'F32', 'G47.0', 'xyz'].map(capituloDoCid).join();
    afirmarIgual(caps, '12,15,01,13,24,12,01,21,06,07,', 'capítulos');
    afirmarIgual(`${raizDoCid('ca40.z')}|${raizDoCid('M54.5')}|${raizDoCid('J11')}`, 'CA40|M54|J11', 'raiz');
  }],
  ['CSV: fórmula neutralizada, aspas escapadas, ";" e BOM', () => {
    afirmarIgual(celulaCsv('=HYPERLINK("x")'), '"\'=HYPERLINK(""x"")"', 'fórmula');
    afirmarIgual(`${celulaCsv('+1')}|${celulaCsv('-2')}|${celulaCsv('@a')}|${celulaCsv('a\nb')}`, '"\'+1"|"\'-2"|"\'@a"|"a b"', 'prefixos');
    const csv = montarCsv(['Nome', 'Dias'], [['Ana', 3]]);
    afirmarIgual(csv, '\uFEFF"Nome";"Dias"\r\n"Ana";"3"', 'conteúdo');
  }],
  ['Linguagem: nenhum texto do dashboard fala em homologar, aptidão ou absenteísmo total', () => {
    const r = calcularPainel(dados(), JAN_FEV);
    afirmarIgual(PALAVRAS_PROIBIDAS.test(JSON.stringify(r)), false, 'textos');
  }],
]);
