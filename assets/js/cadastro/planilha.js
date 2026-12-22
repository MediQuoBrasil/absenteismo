/**
 * @file Planilha de colaboradores do cliente (prompt 6.2): colunas pelo nome do cabeçalho e modelo.
 *
 * As colunas são achadas pelo título, sem diferença de acento, maiúsculas ou espaços, e em qualquer
 * ordem: coluna vazia, extra ou fora de ordem não atrapalha. Os valores seguem como texto, do jeito
 * que vieram (CPF sem o zero que o Excel tirou, data como data ou `dd/mm/aaaa`): quem confere e
 * normaliza é o servidor, com as mesmas regras do cadastro manual.
 */

import lerTabela from '../core/tabela-reader.js';

/**
 * Campos e os títulos aceitos para cada um (já normalizados: minúsculas, sem acento, um espaço).
 * @type {ReadonlyArray<{campo: 'nome'|'cpf'|'nascimento'|'telefone'|'unidade', titulo: string, aceitos: ReadonlyArray<string>}>}
 */
export const COLUNAS_CADASTRO = Object.freeze([
  { campo: 'nome', titulo: 'Nome completo', aceitos: ['nome completo', 'nome', 'nome do colaborador', 'colaborador'] },
  { campo: 'cpf', titulo: 'CPF', aceitos: ['cpf', 'cpf do colaborador'] },
  {
    campo: 'nascimento',
    titulo: 'Data de nascimento',
    aceitos: ['data de nascimento', 'data nascimento', 'nascimento', 'dt nascimento', 'data de nasc', 'dt de nascimento'],
  },
  {
    campo: 'telefone',
    titulo: 'Telefone',
    aceitos: ['telefone', 'celular', 'whatsapp', 'telefone celular', 'telefone com ddd', 'celular com ddd', 'telefone ddd numero'],
  },
  { campo: 'unidade', titulo: 'Unidade', aceitos: ['unidade', 'filial'] },
].map((c) => Object.freeze({ ...c, aceitos: Object.freeze(c.aceitos) })));

/** Mais linhas que isto o servidor recusa (o mesmo limite de `21_Importacao.gs`). */
export const LINHAS_MAX = 3000;

/**
 * @typedef {Object} LinhaCadastro
 * @property {number} linha
 * @property {string} nome
 * @property {string} cpf
 * @property {string} nascimento
 * @property {string} telefone
 * @property {string} unidade
 */

/**
 * @typedef {{ok: true, linhas: LinhaCadastro[], ignoradas: string[]} | {ok: false, mensagem: string}} LeituraCadastro
 */

/**
 * Título de coluna na forma de comparação (pura).
 * @param {string} titulo
 * @returns {string}
 */
export const normalizarTitulo = (titulo) => String(titulo ?? '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .toLowerCase()
  .replace(/[^a-z0-9]+/g, ' ')
  .trim();

/**
 * Acha a posição de cada campo no cabeçalho (pura).
 * @param {string[]} cabecalho
 * @returns {{posicoes: Record<string, number>, faltando: string[], repetidos: string[], ignoradas: string[]}}
 *   `faltando` e `repetidos` com o título de cada campo; `ignoradas`, os títulos que não são de nenhum campo.
 */
export const mapearCabecalho = (cabecalho) => {
  const titulos = cabecalho.map(normalizarTitulo);
  const posicoes = {};
  const repetidos = [];
  COLUNAS_CADASTRO.forEach(({ campo, titulo, aceitos }) => {
    const achadas = titulos.map((t, i) => (aceitos.includes(t) ? i : -1)).filter((i) => i >= 0);
    if (achadas.length > 1) repetidos.push(titulo);
    if (achadas.length > 0) [posicoes[campo]] = achadas;
  });
  const usadas = new Set(Object.values(posicoes));
  return {
    posicoes,
    faltando: COLUNAS_CADASTRO.filter((c) => posicoes[c.campo] === undefined).map((c) => c.titulo),
    repetidos,
    ignoradas: cabecalho.filter((t, i) => t !== '' && !usadas.has(i)),
  };
};

/**
 * Tabela lida → linhas do cadastro, ou a mensagem do que está errado no cabeçalho (pura).
 * @param {import('../core/tabela-reader.js').Tabela} tabela
 * @returns {LeituraCadastro}
 */
export const linhasDoCadastro = (tabela) => {
  const { posicoes, faltando, repetidos, ignoradas } = mapearCabecalho(tabela.cabecalho);
  if (faltando.length > 0) {
    return { ok: false, mensagem: `Faltam colunas na primeira linha: ${faltando.join(', ')}. Use o modelo.` };
  }
  if (repetidos.length > 0) {
    return { ok: false, mensagem: `Há mais de uma coluna de: ${repetidos.join(', ')}. Deixe uma só.` };
  }
  if (tabela.linhas.length === 0) return { ok: false, mensagem: 'A planilha não tem nenhuma pessoa abaixo dos títulos.' };
  if (tabela.linhas.length > LINHAS_MAX) return { ok: false, mensagem: `A planilha tem mais de ${LINHAS_MAX} pessoas. Divida em partes.` };
  const linhas = tabela.linhas.map((l) => ({
    linha: l.linha,
    ...Object.fromEntries(COLUNAS_CADASTRO.map(({ campo }) => [campo, l.valores[posicoes[campo]] ?? ''])),
  }));
  return { ok: true, linhas: /** @type {LinhaCadastro[]} */ (linhas), ignoradas };
};

/**
 * Lê o arquivo escolhido e devolve as linhas do cadastro.
 * @param {File} arquivo
 * @returns {Promise<LeituraCadastro>}
 * @throws {import('../core/tabela-reader.js').ErroPlanilha} Arquivo ilegível (mensagem exibível).
 */
export const lerPlanilhaCadastro = async (arquivo) => linhasDoCadastro(await lerTabela(arquivo.name, await arquivo.arrayBuffer()));

/**
 * Modelo para baixar: CSV com `;` e BOM (o Excel brasileiro abre direto), só com os títulos.
 * @returns {string}
 */
export const modeloCsv = () => `\uFEFF${COLUNAS_CADASTRO.map((c) => c.titulo).join(';')}\r\n`;
