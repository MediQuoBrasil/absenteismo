/**
 * @file Formulário de login das quatro frentes (prompt, seção 4).
 *
 * Origem: nf-mediquo/assets/js/portal/login-view.js. Mudou: campos próprios (CPF, data de nascimento
 * e, só na equipe, código de acesso), com máscara, e o erro dito embaixo do campo (`.campo-erro`) ou
 * na nota do formulário, com o código curto. O navegador só confere o formato; a credencial é
 * conferida no servidor. Nada do que é digitado vai para log ou storage.
 *
 * Marcação esperada (igual nas três páginas): `#telaLogin` com `form#formLogin`, `#loginTitulo`,
 * `#loginApoio`, campos `#cpf`, `#nasc`, `#cod` (dentro de `#campoCodigo`), `#erroLogin` e `#btnEntrar`.
 */

import { porId } from '../ui/dom.js';
import {
  cpfValido, dataBrParaIso, formatarCpf, formatarData, somenteDigitos,
} from '../core/texto.js';

/**
 * @typedef {Object} CredencialDigitada
 * @property {string} cpf         11 dígitos.
 * @property {string} nascimento  `aaaa-mm-dd`.
 * @property {string} codigo      Dígitos ou '' (sempre '' sem o campo de código).
 */

/**
 * @typedef {{ok: true, credencial: CredencialDigitada} | {ok: false, campo: 'cpf'|'nasc'|'cod', mensagem: string}} LeituraLogin
 */

/**
 * Confere o formato do que foi digitado (pura).
 * @param {{cpf: string, nascimento: string, codigo: string}} digitado
 * @param {boolean} comCodigo O campo de código existe nesta tela.
 * @returns {LeituraLogin}
 */
export const lerLogin = (digitado, comCodigo) => {
  const cpf = somenteDigitos(digitado.cpf);
  const nascimento = dataBrParaIso(formatarData(digitado.nascimento));
  const codigo = comCodigo ? somenteDigitos(digitado.codigo) : '';
  if (cpf.length !== 11) return { ok: false, campo: 'cpf', mensagem: 'Digite os 11 números do CPF.' };
  if (!cpfValido(cpf)) return { ok: false, campo: 'cpf', mensagem: 'CPF inválido. Confira os números.' };
  if (nascimento === '') return { ok: false, campo: 'nasc', mensagem: 'Digite a data de nascimento no formato dd/mm/aaaa.' };
  if (comCodigo && codigo !== '' && (codigo.length < 6 || codigo.length > 12)) {
    return { ok: false, campo: 'cod', mensagem: 'O código de acesso tem 6 números. Se não recebeu um, deixe em branco.' };
  }
  return { ok: true, credencial: { cpf, nascimento, codigo } };
};

/**
 * @typedef {Object} LoginView
 * @property {(tratador: (credencial: CredencialDigitada) => Promise<void>) => void} aoEnviar
 * @property {(opcoes: {titulo: string, apoio: string, comCodigo: boolean}) => void} configurar
 * @property {(mensagem: string) => void} erro   '' limpa.
 * @property {(ocupado: boolean) => void} ocupado
 * @property {() => void} focar
 * @property {() => void} limpar
 */

/**
 * Liga o formulário de login da página.
 * @returns {LoginView}
 */
const criarLoginView = () => {
  const form = /** @type {HTMLFormElement} */ (porId('formLogin'));
  const campos = {
    cpf: /** @type {HTMLInputElement} */ (porId('cpf')),
    nasc: /** @type {HTMLInputElement} */ (porId('nasc')),
    cod: /** @type {HTMLInputElement} */ (porId('cod')),
  };
  const blocoCodigo = porId('campoCodigo');
  const nota = porId('erroLogin');
  const textoNota = porId('erroLoginTexto');
  const botao = /** @type {HTMLButtonElement} */ (porId('btnEntrar'));
  let comCodigo = false;
  /** @type {(credencial: CredencialDigitada) => Promise<void>} */
  let tratador = async () => {};

  const erroDoCampo = (campo, mensagem) => {
    Object.entries(campos).forEach(([nome, input]) => {
      const ativo = nome === campo && mensagem !== '';
      const bloco = /** @type {HTMLElement} */ (input.closest('.campo'));
      const ajuda = /** @type {HTMLElement|null} */ (bloco.querySelector('small[data-erro]'));
      bloco.classList.toggle('campo-erro', ativo);
      input.setAttribute('aria-invalid', String(ativo));
      if (ajuda) {
        ajuda.textContent = ativo ? mensagem : '';
        ajuda.hidden = !ativo;
      }
    });
  };

  const erro = (mensagem) => {
    textoNota.textContent = mensagem;
    nota.hidden = mensagem === '';
  };

  campos.cpf.addEventListener('input', () => { campos.cpf.value = formatarCpf(campos.cpf.value); });
  campos.nasc.addEventListener('input', () => { campos.nasc.value = formatarData(campos.nasc.value); });
  campos.cod.addEventListener('input', () => { campos.cod.value = somenteDigitos(campos.cod.value).slice(0, 12); });

  form.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    if (botao.disabled) return;
    erro('');
    const leitura = lerLogin({ cpf: campos.cpf.value, nascimento: campos.nasc.value, codigo: campos.cod.value }, comCodigo);
    if (!leitura.ok) {
      erroDoCampo(leitura.campo, leitura.mensagem);
      campos[leitura.campo].focus();
      return;
    }
    erroDoCampo('', '');
    await tratador(leitura.credencial);
  });

  return Object.freeze({
    aoEnviar: (novo) => { tratador = novo; },
    configurar: (opcoes) => {
      porId('loginTitulo').textContent = opcoes.titulo;
      porId('loginApoio').textContent = opcoes.apoio;
      comCodigo = opcoes.comCodigo;
      blocoCodigo.hidden = !comCodigo;
    },
    erro,
    ocupado: (estado) => {
      botao.disabled = estado;
      botao.textContent = estado ? 'Entrando…' : 'Entrar';
    },
    focar: () => campos.cpf.focus(),
    limpar: () => {
      form.reset();
      erroDoCampo('', '');
      erro('');
    },
  });
};

export default criarLoginView;
