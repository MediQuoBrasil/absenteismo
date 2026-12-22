/**
 * @file Leitura de planilhas em tabela (.xlsx ou .csv) → cabeçalho e linhas de texto, sem regra de
 * negócio: quem decide o que cada coluna significa é o módulo que usa a tabela.
 *
 * Origem: nf-mediquo/assets/js/relatorio/tabela-reader.js. Mudou (especificação 6.1):
 * - não para no primeiro cabeçalho vazio: lê até a última coluna com cabeçalho, para uma coluna vazia
 *   no meio não fazer as da direita sumirem sem erro;
 * - CSV com `;` ou `,` (o separador é o que mais aparece fora de aspas na 1ª linha) e em UTF-8 ou
 *   Windows-1252 (o Excel brasileiro salva CSV assim);
 * - devolve as células por posição, com o número da linha na planilha (o cabeçalho é a linha 1).
 *
 * XLSX: primeira aba, cabeçalho na linha 1 (leitor próprio, sem biblioteca: `xlsx-reader.js`).
 * Célula numérica vira o número em texto (CPF e telefone gravados como número continuam inteiros);
 * célula com formato de data vira `aaaa-mm-dd`. Tudo é texto sem espaços nas pontas.
 */

import { ErroPlanilha, lerXlsx, serieParaIso } from './xlsx-reader.js';

export { ErroPlanilha };

/** Maior arquivo aceito (bytes). */
const MAX_BYTES = 5 * 1024 * 1024;

/** Mais linhas que isto não é uma tabela para este sistema. */
const MAX_LINHAS = 5000;

/** Mais colunas que isto é planilha errada. */
const MAX_COLUNAS = 60;

/**
 * @typedef {Object} LinhaTabela
 * @property {number} linha      Linha na planilha (o cabeçalho é a 1).
 * @property {string[]} valores  Uma célula por coluna do cabeçalho.
 */

/**
 * @typedef {Object} Tabela
 * @property {string} nome          Nome do arquivo.
 * @property {string[]} cabecalho   Um por coluna, '' para coluna sem título.
 * @property {LinhaTabela[]} linhas Sem as linhas vazias.
 */

/**
 * Separador de um CSV: `;` ou `,`, o que mais aparece fora de aspas na 1ª linha (empate: `;`).
 * @param {string} texto
 * @returns {';'|','}
 */
export const separadorCsv = (texto) => {
  let aspas = false;
  const conta = { ';': 0, ',': 0 };
  for (let i = 0; i < texto.length; i += 1) {
    const c = texto[i];
    if (c === '"') aspas = !aspas;
    else if (!aspas && (c === '\n' || c === '\r')) break;
    else if (!aspas && (c === ';' || c === ',')) conta[c] += 1;
  }
  return conta[','] > conta[';'] ? ',' : ';';
};

/**
 * Quebra um CSV em células (máquina de estados: dentro/fora de aspas). Cada linha guarda o número
 * da linha do arquivo em que começou.
 * @param {string} texto
 * @param {';'|','} separador
 * @returns {Array<{linha: number, valores: string[]}>}
 * @throws {ErroPlanilha}
 */
const celulasCsv = (texto, separador) => {
  const registros = [];
  let valores = [];
  let celula = '';
  let aspas = false;
  let linhaArquivo = 1;
  let inicioRegistro = 1;
  for (let i = 0; i < texto.length; i += 1) {
    const c = texto[i];
    if (aspas) {
      if (c === '"' && texto[i + 1] === '"') {
        celula += '"';
        i += 1;
      } else if (c === '"') {
        aspas = false;
      } else {
        if (c === '\n') linhaArquivo += 1;
        celula += c;
      }
    } else if (c === '"' && celula === '') {
      aspas = true;
    } else if (c === separador) {
      valores.push(celula);
      celula = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && texto[i + 1] === '\n') i += 1;
      valores.push(celula);
      registros.push({ linha: inicioRegistro, valores });
      linhaArquivo += 1;
      inicioRegistro = linhaArquivo;
      valores = [];
      celula = '';
    } else {
      celula += c;
    }
  }
  if (aspas) throw new ErroPlanilha('CSV com aspas sem fechamento.');
  if (celula !== '' || valores.length > 0) {
    valores.push(celula);
    registros.push({ linha: inicioRegistro, valores });
  }
  return registros;
};

/**
 * Registros (o 1º é o cabeçalho) → tabela. Lê até a última coluna com cabeçalho; linhas vazias saem.
 * @param {string} nome
 * @param {Array<{linha: number, valores: string[]}>} registros
 * @returns {Tabela}
 * @throws {ErroPlanilha}
 */
const tabelaDosRegistros = (nome, registros) => {
  const [primeiro, ...corpo] = registros;
  const brutos = (primeiro ? primeiro.valores : []).map((c) => String(c ?? '').trim());
  const ultima = brutos.reduce((fim, c, i) => (c !== '' ? i : fim), -1);
  if (ultima < 0) throw new ErroPlanilha(`${nome}: a primeira linha precisa ter os títulos das colunas.`);
  if (ultima >= MAX_COLUNAS) throw new ErroPlanilha(`${nome}: colunas demais (mais de ${MAX_COLUNAS}).`);
  const cabecalho = brutos.slice(0, ultima + 1);
  const linhas = corpo
    .map((r) => ({ linha: r.linha, valores: cabecalho.map((_c, i) => String(r.valores[i] ?? '').trim()) }))
    .filter((r) => r.valores.some((v) => v !== ''));
  if (linhas.length > MAX_LINHAS) throw new ErroPlanilha(`${nome}: mais de ${MAX_LINHAS} linhas.`);
  return { nome, cabecalho, linhas };
};

/**
 * Coluna (0 = A) → letras.
 * @param {number} indice
 * @returns {string}
 */
const letrasDaColuna = (indice) => {
  let n = indice + 1;
  let letras = '';
  while (n > 0) {
    const resto = (n - 1) % 26;
    letras = String.fromCharCode(65 + resto) + letras;
    n = Math.floor((n - 1) / 26);
  }
  return letras;
};

/**
 * Primeira aba de um .xlsx → registros de texto (até a última coluna usada na linha 1).
 * @param {ArrayBuffer} buffer
 * @returns {Promise<Array<{linha: number, valores: string[]}>>}
 * @throws {ErroPlanilha}
 */
const registrosDoXlsx = async (buffer) => {
  const [aba] = await lerXlsx(buffer);
  if (!aba) throw new ErroPlanilha('Planilha sem abas.');
  const textoDe = (ref) => {
    const c = aba.celulas.get(ref);
    if (!c || c.v === null) return '';
    if (c.erro) throw new ErroPlanilha(`Célula ${ref} com erro de fórmula.`);
    if (c.data && typeof c.v === 'number') return serieParaIso(c.v);
    return String(c.v);
  };
  const colunasNaLinha1 = [...aba.celulas.keys()]
    .map((ref) => /^([A-Z]+)1$/.exec(ref))
    .filter(Boolean)
    .map((m) => [...m[1]].reduce((n, letra) => (n * 26) + (letra.charCodeAt(0) - 64), 0));
  const colunas = Math.min(MAX_COLUNAS + 1, colunasNaLinha1.length > 0 ? Math.max(...colunasNaLinha1) : 0);
  if (aba.ultimaLinha > MAX_LINHAS + 1) throw new ErroPlanilha(`Mais de ${MAX_LINHAS} linhas.`);
  const registros = [];
  for (let l = 1; l <= aba.ultimaLinha; l += 1) {
    registros.push({ linha: l, valores: Array.from({ length: colunas }, (_x, c) => textoDe(`${letrasDaColuna(c)}${l}`)) });
  }
  return registros;
};

/**
 * Texto de um CSV em UTF-8 (com ou sem BOM) ou, se não for UTF-8 válido, em Windows-1252.
 * @param {ArrayBuffer} buffer
 * @returns {string}
 */
export const decodificarCsv = (buffer) => {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(buffer).replace(/^\uFEFF/, '');
  } catch (erro) {
    return new TextDecoder('windows-1252').decode(buffer);
  }
};

/**
 * Lê uma planilha em tabela (.csv ou .xlsx).
 * @param {string} nome
 * @param {ArrayBuffer} buffer
 * @returns {Promise<Tabela>}
 * @throws {ErroPlanilha}
 */
const lerTabela = async (nome, buffer) => {
  if (buffer.byteLength === 0 || buffer.byteLength > MAX_BYTES) throw new ErroPlanilha(`${nome}: arquivo vazio ou maior que 5 MB.`);
  if (/\.xlsx$/i.test(nome)) return tabelaDosRegistros(nome, await registrosDoXlsx(buffer));
  if (!/\.csv$/i.test(nome)) throw new ErroPlanilha(`${nome}: envie a planilha em .xlsx ou .csv.`);
  const texto = decodificarCsv(buffer);
  return tabelaDosRegistros(nome, celulasCsv(texto, separadorCsv(texto)));
};

export default lerTabela;
