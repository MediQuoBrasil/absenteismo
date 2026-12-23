/**
 * @file Normalização de texto, telefone e datas — funções sem estado.
 *
 * Origem: nf-mediquo/apps-script/05_Texto.gs. Mudou: celular com WhatsApp (D14), máscara de
 * telefone para relatórios e formatação de instantes no fuso de São Paulo. Incremento 1: CPF de
 * célula (zero à esquerda perdido), data de nascimento em `aaaa-mm-dd`, CPF mascarado e primeiro nome.
 * Incremento 3: data e hora local `aaaa-mm-dd hh:mm` (formato do AgendaZap) ↔ instante, e soma de dias.
 */

/**
 * DDDs existentes no Brasil (Anatel).
 * @type {ReadonlySet<string>}
 */
const DDDS_VALIDOS = new Set([
  '11', '12', '13', '14', '15', '16', '17', '18', '19', '21', '22', '24', '27', '28',
  '31', '32', '33', '34', '35', '37', '38', '41', '42', '43', '44', '45', '46', '47', '48', '49',
  '51', '53', '54', '55', '61', '62', '63', '64', '65', '66', '67', '68', '69',
  '71', '73', '74', '75', '77', '79', '81', '82', '83', '84', '85', '86', '87', '88', '89',
  '91', '92', '93', '94', '95', '96', '97', '98', '99',
]);

/**
 * Remove tudo que não for dígito.
 * @param {unknown} valor
 * @returns {string}
 */
const somenteDigitos = (valor) => (valor === null || valor === undefined ? '' : String(valor).replace(/\D/g, ''));

/**
 * `trim` + espaços internos simples.
 * @param {unknown} valor
 * @returns {string}
 */
const normalizarEspacos = (valor) => (
  valor === null || valor === undefined ? '' : String(valor).replace(/\s+/g, ' ').trim()
);

/**
 * Forma de comparação de nomes: espaços simples, maiúsculas, sem acento.
 * @param {unknown} valor
 * @returns {string}
 */
const normalizarNomeComparacao = (valor) => normalizarEspacos(valor)
  .normalize('NFD')
  .replace(/[\u0300-\u036f]/g, '')
  .toUpperCase();

/**
 * Celular com WhatsApp (D14): 11 dígitos, DDD existente e 9 depois do DDD.
 * @param {string} digitos Só dígitos, sem o 55.
 * @returns {boolean}
 */
const celularValido = (digitos) => /^\d{11}$/.test(digitos)
  && DDDS_VALIDOS.has(digitos.slice(0, 2))
  && digitos[2] === '9';

/**
 * CPF com dígitos verificadores corretos (e não uma sequência repetida).
 * @param {string} digitos 11 dígitos.
 * @returns {boolean}
 */
const cpfValido = (digitos) => {
  if (!/^\d{11}$/.test(digitos) || /^(\d)\1{10}$/.test(digitos)) return false;
  const dv = (base) => {
    const soma = [...base].reduce((acc, d, i) => acc + (Number(d) * (base.length + 1 - i)), 0);
    const resto = (soma * 10) % 11;
    return resto === 10 ? 0 : resto;
  };
  return dv(digitos.slice(0, 9)) === Number(digitos[9]) && dv(digitos.slice(0, 10)) === Number(digitos[10]);
};

/**
 * CPF de uma célula ou de um campo: só dígitos, com os zeros à esquerda que o Excel tira de um CPF
 * gravado como número (9 ou 10 dígitos viram 11). Não confere os dígitos verificadores.
 * @param {unknown} valor
 * @returns {string} 11 dígitos, ou '' fora do formato.
 */
const normalizarCpf = (valor) => {
  const digitos = somenteDigitos(valor);
  if (digitos.length < 9 || digitos.length > 11) return '';
  return digitos.padStart(11, '0');
};

/**
 * CPF para tela: `***.456.789-**` (só o meio, como no Portal de NF).
 * @param {string} cpf 11 dígitos.
 * @returns {string}
 */
const mascararCpf = (cpf) => (/^\d{11}$/.test(cpf) ? `***.${cpf.slice(3, 6)}.${cpf.slice(6, 9)}-**` : '***');

/**
 * Primeiro nome, para a saudação.
 * @param {unknown} nome
 * @returns {string}
 */
const primeiroNome = (nome) => normalizarEspacos(nome).split(' ')[0] || '';

/**
 * Confere se `aaaa-mm-dd` é uma data do calendário entre 1900 e 2100 (pura, sem fuso).
 * @param {string} iso
 * @returns {boolean}
 */
const dataIsoValida = (iso) => {
  const achado = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso));
  if (!achado) return false;
  const [ano, mes, dia] = achado.slice(1).map(Number);
  if (ano < 1900 || ano > 2100 || mes < 1 || mes > 12 || dia < 1) return false;
  return dia <= new Date(Date.UTC(ano, mes, 0)).getUTCDate();
};

/**
 * Data de uma célula ou de um campo, como `aaaa-mm-dd`. Aceita `dd/mm/aaaa`, `aaaa-mm-dd` e
 * `Date` (célula com formato de data, lida no fuso de São Paulo).
 * @param {unknown} valor
 * @returns {string} '' se vazia ou inválida.
 */
const lerDataIso = (valor) => {
  if (Object.prototype.toString.call(valor) === '[object Date]') {
    return Number.isNaN(valor.getTime()) ? '' : Utilities.formatDate(valor, FUSO, 'yyyy-MM-dd');
  }
  const texto = normalizarEspacos(valor);
  const br = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(texto);
  const iso = br ? `${br[3]}-${br[2].padStart(2, '0')}-${br[1].padStart(2, '0')}` : texto;
  return dataIsoValida(iso) ? iso : '';
};

/**
 * Telefone para o AgendaZap: `55` + DDD + número.
 * @param {string} digitos 11 dígitos.
 * @returns {string}
 */
const telefoneE164 = (digitos) => `55${digitos}`;

/**
 * Telefone mascarado para relatórios (`(34) •••••-8727`).
 * @param {string} digitos
 * @returns {string}
 */
const mascararTelefone = (digitos) => (
  digitos.length >= 6 ? `(${digitos.slice(0, 2)}) •••••-${digitos.slice(-4)}` : '••••'
);

/**
 * Neutraliza texto vindo de fora antes de ir para uma célula: valores que começam com
 * `= + - @`, tab ou CR (fórmula/injeção) ganham apóstrofo e ficam como texto.
 * Números e datas passam intactos.
 * @param {unknown} valor
 * @returns {unknown}
 */
const celulaSegura = (valor) => {
  if (typeof valor !== 'string') return valor;
  return /^[=+\-@\t\r]/.test(valor) ? `'${valor}` : valor;
};

/**
 * Dígitos que precisam continuar texto na planilha (CPF com zero à esquerda).
 * @param {string} digitos
 * @returns {string}
 */
const celulaTextoDigitos = (digitos) => (digitos ? `'${digitos}` : '');

/**
 * @param {number} n
 * @returns {string}
 */
const doisDigitos = (n) => String(n).padStart(2, '0');

/**
 * `dd/mm/aaaa hh:mm` no fuso de São Paulo.
 * @param {number} instante ms.
 * @returns {string}
 */
const formatarInstante = (instante) => Utilities.formatDate(new Date(instante), FUSO, 'dd/MM/yyyy HH:mm');

/**
 * @typedef {Object} PartesLocais
 * @property {number} ano
 * @property {number} mes     1–12.
 * @property {number} dia
 * @property {number} hora
 * @property {number} minuto
 * @property {number} diaSemana 1 = segunda … 7 = domingo.
 */

/**
 * Partes de data e hora de um instante no fuso de São Paulo.
 * @param {number} instante ms.
 * @returns {PartesLocais}
 */
const partesLocais = (instante) => {
  const [ano, mes, dia, hora, minuto, diaSemana] = Utilities
    .formatDate(new Date(instante), FUSO, 'yyyy-MM-dd-HH-mm-u')
    .split('-')
    .map(Number);
  return {
    ano, mes, dia, hora, minuto, diaSemana,
  };
};

/**
 * `aaaa-mm-dd` local de um instante.
 * @param {number} instante
 * @returns {string}
 */
const dataLocalIso = (instante) => {
  const p = partesLocais(instante);
  return `${p.ano}-${doisDigitos(p.mes)}-${doisDigitos(p.dia)}`;
};

/** Data e hora local, no formato do AgendaZap (`aaaa-mm-dd hh:mm`). */
const PADRAO_DATA_HORA = /^(\d{4})-(\d{2})-(\d{2}) ([01]\d|2[0-3]):([0-5]\d)$/;

/**
 * `aaaa-mm-dd hh:mm` local (São Paulo) de um instante.
 * @param {number} instante ms.
 * @returns {string}
 */
const dataHoraLocal = (instante) => {
  const p = partesLocais(instante);
  return `${p.ano}-${doisDigitos(p.mes)}-${doisDigitos(p.dia)} ${doisDigitos(p.hora)}:${doisDigitos(p.minuto)}`;
};

/**
 * Instante de uma data e hora local (São Paulo) `aaaa-mm-dd hh:mm`.
 * @param {string} texto
 * @returns {number|null} `null` fora do formato ou data inexistente.
 */
const instanteDaDataHora = (texto) => {
  const achado = PADRAO_DATA_HORA.exec(String(texto));
  if (!achado || !dataIsoValida(String(texto).slice(0, 10))) return null;
  return Utilities.parseDate(String(texto), FUSO, 'yyyy-MM-dd HH:mm').getTime();
};

/**
 * Soma dias a uma data `aaaa-mm-dd` (pura, calendário, sem fuso).
 * @param {string} iso
 * @param {number} dias
 * @returns {string}
 */
const somarDiasIso = (iso, dias) => {
  const [ano, mes, dia] = iso.split('-').map(Number);
  const d = new Date(Date.UTC(ano, mes - 1, dia + dias));
  return `${d.getUTCFullYear()}-${doisDigitos(d.getUTCMonth() + 1)}-${doisDigitos(d.getUTCDate())}`;
};
