/**
 * @file Entrada de `/admin/`: sempre MediQuo, todas as empresas.
 *
 * Incremento 1: login com código de acesso, prazo de 12 h, "Sair", CPFs bloqueados e desbloqueio,
 * acessos e códigos, encerrar sessões, aparência por empresa e a aba "Sistema" (versões e teste de
 * falha). Incremento 2: colaboradores e cadastro (planilha e manual), com seletor de empresa.
 * Painel, casos e linha de base chegam nos incrementos seguintes.
 */

import iniciarFrente from '../comum/frente.js';
import montarEscolhaAparencia from '../gestao/aparencia-view.js';
import ligarGestaoCadastro from '../cadastro/gestao-cadastro.js';
import ligarAbas from '../ui/abas.js';
import { criar, porId } from '../ui/dom.js';
import ligarBloqueados from './bloqueados-view.js';
import ligarAcessos from './acessos-view.js';
import ligarSessoes from './sessoes-view.js';
import ligarSistema from './sistema-view.js';

/**
 * Aparência de cada empresa (o admin escolhe por empresa).
 * @param {import('../comum/frente.js').ContextoFrente} contexto
 * @param {Array<Record<string, any>>} empresas
 * @returns {void}
 */
const montarAparencias = (contexto, empresas) => {
  const destino = porId('aparenciasEmpresas');
  destino.replaceChildren(...empresas.map((empresa) => {
    const bloco = criar('div', { classe: 'campo pilha' });
    montarEscolhaAparencia({
      destino: bloco,
      grupo: `aparencia-${empresa.id}`,
      rotuloEmpresa: `Cores e logo da ${empresa.nome}`,
      legenda: `${empresa.nome}${empresa.ativa ? '' : ' (inativa)'}`,
      legendaVisivel: true,
      atual: empresa.aparencia === 'empresa' ? 'empresa' : 'mediquo',
      temaEmpresa: empresa.temaEmpresa === true,
      aoEscolher: async (aparencia) => {
        try {
          const resposta = await contexto.chamar('gestao.aparencia', { aparencia, empresa: empresa.id });
          if (resposta === null) return { ok: false, mensagem: '' };
          return resposta.ok ? { ok: true, mensagem: '' } : { ok: false, mensagem: contexto.mensagemDaResposta(resposta) };
        } catch (erro) {
          return { ok: false, mensagem: contexto.mensagemDaFalha(erro, 'aparencia') };
        }
      },
    });
    return bloco;
  }));
};

const abas = ligarAbas(porId('telaAdmin').querySelector('[role=tablist]'));

/**
 * Views ligadas uma vez (o contexto da página é o mesmo a cada login).
 * @type {{bloqueados: {carregar: () => Promise<void>}, acessos: {carregar: () => Promise<void>},
 *   sessoes: {empresas: (lista: Array<{id: string, nome: string}>) => void}, sistema: {carregar: () => Promise<void>},
 *   cadastro: import('../cadastro/gestao-cadastro.js').GestaoCadastro}|null}
 */
let views = null;

iniciarFrente({
  endereco: '',
  frentePedida: 'admin',
  nomeSessao: 'admin',
  temas: null,
  frenteLembrada: '',
  temaVersaoLembrada: '',
  login: () => ({ titulo: 'Entrar', apoio: 'Administração do sistema.', comCodigo: true }),
  credencial: (_frente, c) => ({ acao: 'equipe.login', dados: { frente: 'admin', ...c } }),
  apps: { admin: porId('telaAdmin') },
  abrirApp: (_frente, estado, contexto) => {
    if (views === null) {
      views = {
        bloqueados: ligarBloqueados(contexto),
        acessos: ligarAcessos(contexto),
        sessoes: ligarSessoes(contexto),
        sistema: ligarSistema(contexto),
        cadastro: ligarGestaoCadastro({
          contexto, ehAdmin: true, abas, abaColaboradores: 'admin-colaboradores', abaCadastro: 'admin-cadastro',
        }),
      };
      const { sistema, cadastro } = views;
      abas.aoTrocar((id) => {
        if (id === 'admin-sistema') sistema.carregar();
        cadastro.aoMostrarAba(id);
      });
    }
    porId('adminNome').textContent = `Administração · ${estado.nome}`;
    const empresas = Array.isArray(estado.empresas) ? estado.empresas : [];
    views.sessoes.empresas(empresas);
    views.cadastro.abrir(estado);
    montarAparencias(contexto, empresas);
    abas.mostrar('admin-acessos');
    views.bloqueados.carregar();
    views.acessos.carregar();
  },
  botoesSair: { admin: porId('adminSair') },
});
