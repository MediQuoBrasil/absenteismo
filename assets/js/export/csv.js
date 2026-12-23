/**
 * @file CSV para o Excel brasileiro (separador ";" e BOM UTF-8), protegido contra injeção de fórmula
 * (CSV/Formula Injection): célula que começa com `=`, `+`, `-`, `@`, tabulação ou retorno ganha um
 * apóstrofo na frente.
 *
 * Origem: nf-mediquo/assets/js/export/csv-export.js. Mudou: genérico (cabeçalho e linhas quaisquer),
 * sem as colunas do relatório da NF; nome do arquivo informado por quem chama.
 */

/**
 * Neutraliza fórmulas e escapa aspas de uma célula.
 * @param {unknown} valor
 * @returns {string}
 */
export const celulaCsv = (valor) => {
  const texto = String(valor ?? '').replace(/\r?\n/g, ' ');
  const seguro = /^[=+\-@\t\r]/.test(texto) ? `'${texto}` : texto;
  return `"${seguro.replace(/"/g, '""')}"`;
};

/**
 * Conteúdo do CSV.
 * @param {ReadonlyArray<string>} cabecalho
 * @param {ReadonlyArray<ReadonlyArray<unknown>>} linhas
 * @returns {string}
 */
export const montarCsv = (cabecalho, linhas) => `\uFEFF${[cabecalho, ...linhas].map((linha) => linha.map(celulaCsv).join(';')).join('\r\n')}`;

/**
 * Baixa o CSV (o endereço `blob:` é revogado logo depois).
 * @param {string} nome  Nome do arquivo, sem dado pessoal.
 * @param {string} conteudo
 * @returns {void}
 */
export const baixarCsv = (nome, conteudo) => {
  const url = URL.createObjectURL(new Blob([conteudo], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = nome;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
};
