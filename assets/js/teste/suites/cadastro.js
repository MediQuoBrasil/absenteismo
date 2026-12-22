/**
 * @file Suítes do Incremento 2: leitura de planilha (.xlsx e .csv), colunas pelo cabeçalho, modelo,
 * lista de colaboradores e formulário manual (sem rede, só dados fictícios).
 *
 * Aceite do incremento: coluna vazia no meio não perde o telefone; CPF com zero à esquerda; CSV do
 * Excel (`;` ou `,`, UTF-8 ou Windows-1252). Reenvio sem duplicar e unidade fora da lista são
 * conferidos no servidor (`testarTudo`).
 */

import { suite, afirmarIgual, afirmarLanca } from '../runner.js';
import lerTabela, { ErroPlanilha, decodificarCsv, separadorCsv } from '../../core/tabela-reader.js';
import { formatarTelefone, dataIsoParaBr } from '../../core/texto.js';
import {
  linhasDoCadastro, mapearCabecalho, modeloCsv, normalizarTitulo,
} from '../../cadastro/planilha.js';
import {
  descreverGravacao, filtrarColaboradores, lerFormularioColaborador, linhasAGravar, ordenarConferencia, resultadoDaLinha,
  rotuloGravar,
} from '../../cadastro/lista.js';
import { PLANILHA_XLSX_BASE64 } from '../dados-planilha.js';

/**
 * Texto → bytes UTF-8.
 * @param {string} texto
 * @returns {ArrayBuffer}
 */
const utf8 = (texto) => new TextEncoder().encode(texto).buffer;

/**
 * Texto com letras até U+00FF → bytes Windows-1252 (iguais aos do Latin-1 nessa faixa).
 * @param {string} texto
 * @returns {ArrayBuffer}
 */
const windows1252 = (texto) => Uint8Array.from([...texto].map((c) => c.charCodeAt(0))).buffer;

/**
 * Base64 → ArrayBuffer.
 * @param {string} base64
 * @returns {ArrayBuffer}
 */
const bytesDe = (base64) => Uint8Array.from(atob(base64), (c) => c.charCodeAt(0)).buffer;

/**
 * Lê um CSV fictício e devolve as linhas do cadastro.
 * @param {ArrayBuffer} buffer
 * @returns {Promise<import('../../cadastro/planilha.js').LeituraCadastro>}
 */
const cadastroDoCsv = async (buffer) => linhasDoCadastro(await lerTabela('colaboradores.csv', buffer));

export const suitePlanilha = suite('Planilha do cadastro (.xlsx e .csv)', [
  ['XLSX: coluna vazia no meio não perde o telefone; CPF numérico, data e telefone como número', async () => {
    const leitura = linhasDoCadastro(await lerTabela('colaboradores.xlsx', bytesDe(PLANILHA_XLSX_BASE64)));
    afirmarIgual(leitura.ok, true, 'leu');
    const [marina, jose, fulano] = leitura.linhas;
    afirmarIgual(`${marina.linha}|${marina.nome}|${marina.cpf}|${marina.nascimento}|${marina.telefone}|${marina.unidade}`,
      '2|Marina Alves|1234567890|1990-03-05|34997758727|Centro', 'linha 2');
    afirmarIgual(`${jose.linha}|${jose.nome}|${jose.cpf}|${jose.nascimento}|${jose.telefone}`,
      '3|José da Conceição|390.533.447-05|21/07/1988|(34) 99775-1111', 'linha 3');
    afirmarIgual(`${leitura.linhas.length}|${fulano.linha}|${fulano.telefone}`, '3|5|', 'linha vazia fora; número da linha mantido');
    afirmarIgual(leitura.ignoradas.join(), 'Observações', 'coluna extra');
  }],
  ['CSV do Excel brasileiro: `;`, Windows-1252 e coluna vazia no meio', async () => {
    const csv = 'Unidade;CPF;;Nome completo;Data de nascimento;Telefone\r\nCentro;1234567890;;Conceição Gonçalves;05/03/1990;34997758727\r\n';
    const leitura = await cadastroDoCsv(windows1252(csv));
    const [l] = leitura.linhas;
    afirmarIgual(`${l.nome}|${l.cpf}|${l.telefone}|${l.unidade}`, 'Conceição Gonçalves|1234567890|34997758727|Centro', 'linha');
  }],
  ['CSV com `,`, UTF-8 com BOM, aspas e vírgula dentro do nome', async () => {
    const csv = '\uFEFFNome completo,CPF,Data de nascimento,Telefone,Unidade\n"Silva, Ana ""Aninha""",012.345.678-90,05/03/1990,(34) 99775-8727,Norte\n\n';
    const leitura = await cadastroDoCsv(utf8(csv));
    afirmarIgual(leitura.linhas.length, 1, 'uma pessoa');
    afirmarIgual(`${leitura.linhas[0].nome}|${leitura.linhas[0].linha}`, 'Silva, Ana "Aninha"|2', 'aspas');
  }],
  ['Separador e codificação', () => {
    afirmarIgual(separadorCsv('a;b;c\n1,2;3'), ';', 'ponto e vírgula');
    afirmarIgual(separadorCsv('a,b,c\n1;2'), ',', 'vírgula');
    afirmarIgual(separadorCsv('"a;b",c,d'), ',', 'aspas');
    afirmarIgual(decodificarCsv(windows1252('São José')), 'São José', '1252');
    afirmarIgual(decodificarCsv(utf8('\uFEFFSão José')), 'São José', 'UTF-8 com BOM');
  }],
  ['Cabeçalho: sem acento, maiúsculas e sinônimos; faltando ou repetido dá a mensagem certa', () => {
    afirmarIgual(normalizarTitulo('  DATA DE NASCIMENTO '), 'data de nascimento', 'normalizado');
    const m = mapearCabecalho(['CELULAR', 'Nascimento', 'Filial', 'cpf', 'Nome', 'Setor']);
    afirmarIgual(`${m.posicoes.telefone}|${m.posicoes.nascimento}|${m.posicoes.unidade}|${m.posicoes.cpf}|${m.posicoes.nome}`, '0|1|2|3|4', 'posições');
    afirmarIgual(m.ignoradas.join(), 'Setor', 'ignoradas');
    const faltando = linhasDoCadastro({ nome: 'x.csv', cabecalho: ['Nome', 'CPF'], linhas: [{ linha: 2, valores: ['a', 'b'] }] });
    afirmarIgual(faltando.ok ? '' : faltando.mensagem, 'Faltam colunas na primeira linha: Data de nascimento, Telefone, Unidade. Use o modelo.', 'faltando');
    const repetido = linhasDoCadastro({
      nome: 'x.csv', cabecalho: ['Nome', 'CPF', 'Nascimento', 'Telefone', 'Celular', 'Unidade'], linhas: [{ linha: 2, valores: [] }],
    });
    afirmarIgual(repetido.ok ? '' : repetido.mensagem, 'Há mais de uma coluna de: Telefone. Deixe uma só.', 'repetido');
  }],
  ['Arquivo vazio, de outro tipo ou sem títulos é recusado com mensagem para a tela', async () => {
    const ehPlanilha = (erro) => erro instanceof ErroPlanilha;
    await afirmarLanca(() => lerTabela('a.csv', new ArrayBuffer(0)), ehPlanilha, 'vazio');
    await afirmarLanca(() => lerTabela('a.pdf', utf8('%PDF')), ehPlanilha, 'pdf');
    await afirmarLanca(() => lerTabela('a.xlsx', utf8('não é zip')), ehPlanilha, 'xlsx falso');
    await afirmarLanca(() => lerTabela('a.csv', utf8(';;\n1;2;3')), ehPlanilha, 'sem títulos');
    const semGente = linhasDoCadastro(await lerTabela('a.csv', utf8('Nome;CPF;Nascimento;Telefone;Unidade\n;;;;\n')));
    afirmarIgual(semGente.ok, false, 'sem pessoas');
  }],
  ['Modelo: CSV com `;`, BOM e os cinco títulos, lido de volta pelo próprio leitor', async () => {
    const modelo = modeloCsv();
    afirmarIgual(modelo.startsWith('\uFEFFNome completo;CPF;Data de nascimento;Telefone;Unidade'), true, 'títulos');
    const tabela = await lerTabela('modelo.csv', utf8(`${modelo}Ana;12345678909;01/01/1990;34997758727;Centro\r\n`));
    afirmarIgual(linhasDoCadastro(tabela).ok, true, 'relido');
  }],
]);

/** Lista fictícia. */
const LISTA = [
  {
    id: 'c1', nome: 'Marina Álves', cpf: '01234567890', nascimento: '1990-03-05', telefone: '34997758727', unidade: 'Centro', ativo: true, inativoDesde: '',
  },
  {
    id: 'c2', nome: 'Paulo Reis', cpf: '39053344705', nascimento: '1988-07-21', telefone: '34997751111', unidade: 'Norte', ativo: false, inativoDesde: '2027-02-28',
  },
];

export const suiteCadastroTela = suite('Colaboradores e cadastro manual', [
  ['Filtro: nome sem acento, dígitos do CPF, unidade e situação do cadastro', () => {
    const f = (busca, unidade = '', cadastro = 'todos') => filtrarColaboradores(LISTA, { busca, unidade, cadastro }).map((c) => c.id).join();
    afirmarIgual(f('marina alves'), 'c1', 'acento');
    afirmarIgual(f('390.533'), 'c2', 'CPF');
    afirmarIgual(f('', 'Norte'), 'c2', 'unidade');
    afirmarIgual(filtrarColaboradores(LISTA, { busca: '', unidade: '', cadastro: 'ativos' }).length, 1, 'ativos');
    afirmarIgual(f('12'), '', 'dois dígitos não buscam no CPF');
  }],
  ['Formulário: confere antes de enviar e manda CPF e telefone só com dígitos e a data em ISO', () => {
    const ok = lerFormularioColaborador({
      nome: ' Marina  Alves ', cpf: '012.345.678-90', nascimento: '05/03/1990', telefone: '(34) 99775-8727', unidade: 'Centro',
    });
    afirmarIgual(ok.ok ? JSON.stringify(ok.dados) : '', '{"nome":"Marina Alves","cpf":"01234567890","nascimento":"1990-03-05","telefone":"34997758727","unidade":"Centro"}', 'dados');
    const ruim = lerFormularioColaborador({
      nome: '', cpf: '123.456.789-00', nascimento: '31/02/1990', telefone: '(34) 3222-1111', unidade: '',
    });
    afirmarIgual(ruim.ok ? '' : Object.keys(ruim.erros).join(), 'nome,cpf,nascimento,telefone,unidade', 'erros');
    afirmarIgual(ruim.ok ? '' : /telefone fixo/.test(ruim.erros.telefone), true, 'fixo');
  }],
  ['Conferência: erros primeiro, rótulo do botão e textos do resultado', () => {
    const linhas = ordenarConferencia([
      { linha: 3, situacao: 'novo' }, { linha: 9, situacao: 'erro' }, { linha: 2, situacao: 'alterado' }, { linha: 5, situacao: 'erro' },
    ]);
    afirmarIgual(linhas.map((l) => l.linha).join(), '5,9,2,3', 'ordem');
    afirmarIgual(linhasAGravar({ novos: 12, alterados: 3, reativados: 1 }), 16, 'contagem');
    afirmarIgual(`${rotuloGravar(16)}|${rotuloGravar(1)}`, 'Gravar 16 linhas válidas|Gravar 1 linha válida', 'rótulo');
    afirmarIgual(resultadoDaLinha({ situacao: 'alterado', motivo: '', campos: ['telefone', 'unidade'] }).texto, 'Alterado · telefone, unidade', 'alterado');
    afirmarIgual(resultadoDaLinha({ situacao: 'erro', motivo: 'CPF inválido', campos: [] }).variante, 'e-erro', 'erro');
    afirmarIgual(/ficaram de fora/.test(descreverGravacao({
      novos: 1, alterados: 0, reativados: 0, erros: 2,
    })), true, 'resumo');
  }],
  ['Máscara do celular e data para a tela', () => {
    afirmarIgual(formatarTelefone('34997758727'), '(34) 99775-8727', 'completo');
    afirmarIgual(formatarTelefone('349'), '(34) 9', 'parcial');
    afirmarIgual(formatarTelefone(''), '', 'vazio');
    afirmarIgual(dataIsoParaBr('2027-02-28'), '28/02/2027', 'data');
  }],
]);
