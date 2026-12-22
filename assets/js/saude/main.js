/**
 * @file Entrada de `/saude/` (médica): sempre MediQuo, sem endereço de empresa.
 *
 * Incremento 1: login com código de acesso, prazo de 12 h e "Sair". A fila de trabalho, os casos e
 * o parecer chegam no Incremento 6.
 */

import iniciarFrente from '../comum/frente.js';
import { porId } from '../ui/dom.js';

iniciarFrente({
  endereco: '',
  frentePedida: 'saude',
  nomeSessao: 'saude',
  temas: null,
  frenteLembrada: '',
  temaVersaoLembrada: '',
  login: () => ({ titulo: 'Entrar', apoio: 'Acesso da equipe MediQuo.', comCodigo: true }),
  credencial: (_frente, c) => ({ acao: 'equipe.login', dados: { frente: 'saude', ...c } }),
  apps: { saude: porId('telaSaude') },
  abrirApp: (_frente, estado) => {
    porId('saudeNome').textContent = `${estado.nome} · Medicina do trabalho`;
  },
  botoesSair: { saude: porId('saudeSair') },
});
