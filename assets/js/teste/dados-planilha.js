/**
 * @file Planilha .xlsx fictícia para a suíte do cadastro (gerada por script, dados inventados).
 *
 * Aba "Colaboradores": A Nome completo · B CPF · C (coluna sem título e vazia) · D Data de nascimento ·
 * E Telefone · F Unidade · G Observações (coluna extra).
 * Linha 2: CPF gravado como número (sem o zero à esquerda), data como célula de data (05/03/1990) e
 * telefone como número. Linha 3: tudo como texto. Linha 4: vazia. Linha 5: só o nome.
 */

/** Conteúdo do .xlsx em base64. */
// eslint-disable-next-line import/prefer-default-export -- padrão do projeto: exports nomeados.
export const PLANILHA_XLSX_BASE64 = [
  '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',
].join('');
