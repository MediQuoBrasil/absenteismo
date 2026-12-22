/**
 * @file Suítes do Incremento 1: CPF e datas, formulário de login, tema, token no navegador, código
 * do endereço e mensagens da página (sem rede, sem DOM, só dados fictícios).
 */

import { suite, afirmarIgual } from '../runner.js';
import {
  cpfValido, formatarCpf, formatarData, dataBrParaIso,
} from '../../core/texto.js';
import { lerLogin } from '../../acesso/login-view.js';
import {
  TOKENS_TEMA, tokensValidos, temaValido, familiasDoTema, criarTemaStore,
} from '../../tema/tema.js';
import criarSessaoStore from '../../api/sessao-store.js';
import codigoDoCaminho from '../../api/endereco.js';
import { mensagemDoLogin, mensagemDaResposta, msAteVencer } from '../../comum/pagina.js';
import { compararVersoesNaTela } from '../../admin/sistema-view.js';
import { descreverAparencia } from '../../gestao/aparencia-view.js';

const CID = '3f2a9c1d-0000-4000-8000-000000000000';
const TOKEN = 'ab'.repeat(32);

/**
 * Storage em memória (o mesmo contrato do localStorage).
 * @param {{falhar?: boolean}} [opcoes]
 * @returns {Storage}
 */
const storageFalso = (opcoes = {}) => {
  const dados = new Map();
  const talvezFalhar = () => { if (opcoes.falhar) throw new Error('storage bloqueado'); };
  return /** @type {Storage} */ (/** @type {unknown} */ ({
    getItem: (k) => { talvezFalhar(); return dados.has(k) ? dados.get(k) : null; },
    setItem: (k, v) => { talvezFalhar(); dados.set(k, String(v)); },
    removeItem: (k) => { talvezFalhar(); dados.delete(k); },
  }));
};

/**
 * Tokens completos e válidos (fictícios).
 * @param {Record<string, string>} [troca]
 * @returns {Record<string, string>}
 */
const tokens = (troca = {}) => ({
  ...Object.fromEntries(TOKENS_TEMA.map((n) => [n, '#123456'])),
  '--esquema': 'light',
  '--fonte-titulo': "'Montserrat',sans-serif",
  '--fonte-texto': "'Work Sans',sans-serif",
  '--raio-cartao': '36px 0',
  ...troca,
});

const LOGO = 'data:image/png;base64,iVBORw0KGgo=';

export const suiteTexto = suite('CPF e datas digitados', [
  ['CPF: dígitos verificadores e sequência repetida', () => {
    afirmarIgual(cpfValido('12345678909'), true, 'válido');
    afirmarIgual(cpfValido('01234567890'), true, 'zero à esquerda');
    afirmarIgual(cpfValido('12345678900'), false, 'dígito errado');
    afirmarIgual(cpfValido('11111111111'), false, 'repetido');
  }],
  ['Máscaras progressivas', () => {
    afirmarIgual(formatarCpf('1234'), '123.4', 'CPF parcial');
    afirmarIgual(formatarCpf('123.456.789-0999'), '123.456.789-09', 'CPF cheio');
    afirmarIgual(formatarData('050319'), '05/03/19', 'data parcial');
    afirmarIgual(formatarData('05031990123'), '05/03/1990', 'data cheia');
  }],
  ['Data: dd/mm/aaaa → aaaa-mm-dd, no calendário', () => {
    afirmarIgual(dataBrParaIso('05/03/1990'), '1990-03-05', 'válida');
    afirmarIgual(dataBrParaIso('29/02/2024'), '2024-02-29', 'bissexto');
    afirmarIgual(dataBrParaIso('29/02/2023'), '', 'não bissexto');
    afirmarIgual(dataBrParaIso('31/04/1990'), '', '31 de abril');
    afirmarIgual(dataBrParaIso('05/03/90'), '', 'ano curto');
  }],
]);

export const suiteLogin = suite('Formulário de login', [
  ['Colaborador: CPF e nascimento; o campo de código é ignorado', () => {
    const r = lerLogin({ cpf: '012.345.678-90', nascimento: '05/03/1990', codigo: '123456' }, false);
    afirmarIgual(r.ok && `${r.credencial.cpf}|${r.credencial.nascimento}|${r.credencial.codigo}`, '01234567890|1990-03-05|', 'credencial');
  }],
  ['Equipe: código opcional, de 6 a 12 números', () => {
    const base = { cpf: '12345678909', nascimento: '15031990' };
    afirmarIgual(lerLogin({ ...base, codigo: '' }, true).ok, true, 'sem código');
    const comCodigo = lerLogin({ ...base, codigo: '482913' }, true);
    afirmarIgual(comCodigo.ok && comCodigo.credencial.codigo, '482913', 'com código');
    const curto = lerLogin({ ...base, codigo: '123' }, true);
    afirmarIgual(!curto.ok && curto.campo, 'cod', 'código curto');
  }],
  ['Erro no campo certo, antes de chamar o servidor', () => {
    const campo = (d) => { const r = lerLogin({ codigo: '', ...d }, true); return r.ok ? 'ok' : r.campo; };
    afirmarIgual(campo({ cpf: '1234', nascimento: '05/03/1990' }), 'cpf', 'CPF curto');
    afirmarIgual(campo({ cpf: '12345678900', nascimento: '05/03/1990' }), 'cpf', 'CPF inválido');
    afirmarIgual(campo({ cpf: '12345678909', nascimento: '31/02/1990' }), 'nasc', 'data inválida');
  }],
]);

export const suiteTema = suite('Tema da empresa', [
  ['Tokens completos e no formato passam (mesmas regras do servidor)', () => {
    afirmarIgual(tokensValidos(tokens()), true, 'válidos');
    afirmarIgual(temaValido({ tokens: tokens(), logo: LOGO }), true, 'tema');
    afirmarIgual(temaValido(null), true, 'MediQuo');
  }],
  ['url(), token a mais ou a menos, fonte fora da lista e logo que não é imagem são recusados', () => {
    afirmarIgual(tokensValidos(tokens({ '--fundo': 'url(https://x.com/a.png)' })), false, 'url');
    afirmarIgual(tokensValidos({ ...tokens(), '--novo': '#fff' }), false, 'a mais');
    const menos = tokens();
    delete menos['--borda'];
    afirmarIgual(tokensValidos(menos), false, 'a menos');
    afirmarIgual(tokensValidos(tokens({ '--fonte-texto': "'Comic Sans',sans-serif" })), false, 'fonte');
    afirmarIgual(temaValido({ tokens: tokens(), logo: 'https://x.com/a.png' }), false, 'logo por URL');
    afirmarIgual(temaValido({ tokens: tokens(), logo: 'data:text/html;base64,PHNjcmlwdD4=' }), false, 'logo HTML');
  }],
  ['Só as famílias do tema são carregadas', () => {
    afirmarIgual(familiasDoTema(tokens()).join(), 'Montserrat,Work Sans', 'famílias');
  }],
  ['Tema lembrado por endereço; conteúdo estragado é ignorado', () => {
    const storage = storageFalso();
    const a = criarTemaStore('portal-a', storage);
    a.salvar({ frente: 'colaborador', temaVersao: 'v1', tema: { tokens: tokens(), logo: LOGO } });
    afirmarIgual(a.ler().temaVersao, 'v1', 'lembrado');
    afirmarIgual(criarTemaStore('portal-b', storage).ler(), null, 'outro endereço');
    storage.setItem('absenteismo.tema.portal-c', '{"frente":"colaborador","temaVersao":"x","tema":{"tokens":{},"logo":""}}');
    afirmarIgual(criarTemaStore('portal-c', storage).ler(), null, 'tema inválido');
    storage.setItem('absenteismo.tema.portal-d', '{');
    afirmarIgual(criarTemaStore('portal-d', storage).ler(), null, 'JSON quebrado');
    afirmarIgual(criarTemaStore('portal-e', storageFalso({ falhar: true })).ler(), null, 'sem storage');
  }],
]);

export const suiteSessaoNavegador = suite('Token da sessão no navegador', [
  ['Salva, lê e limpa por página; token fora do formato não é salvo', () => {
    const storage = storageFalso();
    const colab = criarSessaoStore('end.portal-a', storage);
    const rh = criarSessaoStore('end.gestao-a', storage);
    colab.salvar(TOKEN);
    afirmarIgual(colab.ler(), TOKEN, 'lido');
    afirmarIgual(rh.ler(), '', 'outra página');
    colab.salvar('curto');
    afirmarIgual(colab.ler(), TOKEN, 'inválido ignorado');
    colab.limpar();
    afirmarIgual(colab.ler(), '', 'limpo');
  }],
  ['Sobrevive a fechar e reabrir (outra instância, mesmo storage)', () => {
    const storage = storageFalso();
    criarSessaoStore('saude', storage).salvar(TOKEN);
    afirmarIgual(criarSessaoStore('saude', storage).ler(), TOKEN, 'reaberto');
  }],
  ['Sem storage (modo privado): fica em memória', () => {
    const s = criarSessaoStore('admin', storageFalso({ falhar: true }));
    s.salvar(TOKEN);
    afirmarIgual(s.ler(), TOKEN, 'memória');
  }],
]);

export const suiteEndereco = suite('Endereço da página (D28)', [
  ['Caminho → código, como o servidor normaliza', () => {
    afirmarIgual(codigoDoCaminho('/'), '', 'página inicial');
    afirmarIgual(codigoDoCaminho('/Colaborador/'), 'colaborador', 'maiúscula e barra');
    afirmarIgual(codigoDoCaminho('/rh'), 'rh', 'rh');
    afirmarIgual(codigoDoCaminho('/a'), '', 'curto');
    afirmarIgual(codigoDoCaminho('/rh/dp'), '', 'com barra no meio');
  }],
]);

export const suitePagina = suite('Mensagens e prazo da sessão', [
  ['Toda recusa mostra o código curto; bloqueio diz o que fazer em cada frente', () => {
    const credencial = {
      ok: false, codigo: 'CREDENCIAL_INVALIDA', mensagem: 'Não foi possível entrar. Confira os dados e tente de novo.', cid: CID,
    };
    afirmarIgual(mensagemDaResposta(credencial), 'Não foi possível entrar. Confira os dados e tente de novo. (código 3F2A9C1D)', 'credencial');
    const bloqueado = { ...credencial, codigo: 'BLOQUEADO', mensagem: 'Acesso bloqueado depois de 3 tentativas erradas.' };
    afirmarIgual(mensagemDoLogin(bloqueado, 'colaborador').includes('RH da sua empresa'), true, 'colaborador');
    afirmarIgual(mensagemDoLogin(bloqueado, 'admin').includes('Desbloquear CPF'), true, 'admin');
    afirmarIgual(mensagemDoLogin(credencial, 'rh').includes('MediQuo'), false, 'credencial sem dica');
  }],
  ['Prazo pelo relógio do servidor: colaborador não expira; RH e equipe vencem na hora', () => {
    afirmarIgual(msAteVencer(null, 0, 0, 0), null, 'colaborador');
    afirmarIgual(msAteVencer(1000, 400, 50, 150), 500, 'faltam 500 ms');
    afirmarIgual(msAteVencer(1000, 400, 50, 9999), 0, 'venceu');
  }],
  ['Versões e aparência na tela', () => {
    afirmarIgual(compararVersoesNaTela('0.2.0', '0.2.0').ok, true, 'iguais');
    afirmarIgual(compararVersoesNaTela('0.2.0', '0.1.1').ok, false, 'diferentes');
    afirmarIgual(descreverAparencia('mediquo'), 'Aparência atual: MediQuo.', 'mediquo');
  }],
]);
