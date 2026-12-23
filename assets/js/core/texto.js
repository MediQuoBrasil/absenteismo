/**
 * @file CPF, datas e telefone digitados pelas pessoas: máscara, conferência e conversão (sem regra de
 * negócio). Incremento 2: máscara do celular e data ISO para a tela.
 *
 * As mesmas regras do servidor (05_Texto.gs): CPF com dígitos verificadores, data do calendário
 * entre 1900 e 2100. O navegador confere antes de enviar só para dar a mensagem certa na hora;
 * quem decide é o servidor.
 */

/**
 * @param {unknown} valor
 * @returns {string}
 */
export const somenteDigitos = (valor) => String(valor ?? '').replace(/\D/g, '');

/**
 * CPF com dígitos verificadores corretos (e não uma sequência repetida).
 * @param {string} digitos 11 dígitos.
 * @returns {boolean}
 */
export const cpfValido = (digitos) => {
  if (!/^\d{11}$/.test(digitos) || /^(\d)\1{10}$/.test(digitos)) return false;
  const dv = (base) => {
    const soma = [...base].reduce((acc, d, i) => acc + (Number(d) * (base.length + 1 - i)), 0);
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };
  return dv(digitos.slice(0, 9)) === Number(digitos[9]) && dv(digitos.slice(0, 10)) === Number(digitos[10]);
};

/**
 * Máscara progressiva do CPF enquanto a pessoa digita: `000.000.000-00`.
 * @param {string} texto
 * @returns {string}
 */
export const formatarCpf = (texto) => {
  const d = somenteDigitos(texto).slice(0, 11);
  if (d.length <= 3) return d;
  if (d.length <= 6) return `${d.slice(0, 3)}.${d.slice(3)}`;
  if (d.length <= 9) return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6)}`;
  return `${d.slice(0, 3)}.${d.slice(3, 6)}.${d.slice(6, 9)}-${d.slice(9)}`;
};

/**
 * Máscara progressiva da data: `dd/mm/aaaa`.
 * @param {string} texto
 * @returns {string}
 */
export const formatarData = (texto) => {
  const d = somenteDigitos(texto).slice(0, 8);
  if (d.length <= 2) return d;
  if (d.length <= 4) return `${d.slice(0, 2)}/${d.slice(2)}`;
  return `${d.slice(0, 2)}/${d.slice(2, 4)}/${d.slice(4)}`;
};

/**
 * `dd/mm/aaaa` → `aaaa-mm-dd`, conferindo o calendário (1900 a 2100).
 * @param {string} texto
 * @returns {string} '' se inválida.
 */
export const dataBrParaIso = (texto) => {
  const achado = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(String(texto ?? '').trim());
  if (!achado) return '';
  const [dia, mes, ano] = achado.slice(1).map(Number);
  if (ano < 1900 || ano > 2100 || mes < 1 || mes > 12 || dia < 1) return '';
  if (dia > new Date(Date.UTC(ano, mes, 0)).getUTCDate()) return '';
  return `${achado[3]}-${achado[2]}-${achado[1]}`;
};

/**
 * Máscara progressiva do celular com DDD: `(34) 90000-0001`.
 * @param {string} texto
 * @returns {string}
 */
export const formatarTelefone = (texto) => {
  const d = somenteDigitos(texto).slice(0, 11);
  if (d.length <= 2) return d.length === 0 ? '' : `(${d}`;
  if (d.length <= 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
};

/**
 * `aaaa-mm-dd` → `dd/mm/aaaa` (texto fora do formato volta como veio).
 * @param {string} iso
 * @returns {string}
 */
export const dataIsoParaBr = (iso) => {
  const achado = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso ?? ''));
  return achado ? `${achado[3]}/${achado[2]}/${achado[1]}` : String(iso ?? '');
};
