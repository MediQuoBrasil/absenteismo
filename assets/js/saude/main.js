/**
 * @file Entrada de `/saude/` (médica): sempre MediQuo, sem endereço de empresa (prompt 9).
 *
 * Incremento 1: login com código de acesso, prazo de 12 h e "Sair". Incremento 6: fila de trabalho,
 * casos e colaboradores das empresas (uma chamada, `saude.painel`, e filtros na memória) e o caso
 * aberto (`caso-view.js`). A lista é recarregada depois de cada ação e pelo botão "Atualizar".
 * Dado de saúde só em memória: nada em localStorage, IndexedDB ou cache.
 */

import iniciarFrente from '../comum/frente.js';
import { precarregarPdfJs } from '../core/pdf-reader.js';
import ligarAbas from '../ui/abas.js';
import { porId } from '../ui/dom.js';
import criarCasoView from './caso-view.js';
import {
  criarCasosView, criarColaboradoresView, desenharFila, statusDoPainel,
} from './listas-view.js';
import { combinarListas, dataDoInstante } from './painel-saude.js';
import criarVisualizador from './visualizador.js';

/** Tempo da primeira carga do painel (as duas empresas, cache frio). */
const PAINEL_TIMEOUT_MS = 60 * 1000;

/**
 * Liga a tela da médica uma vez (o contexto da página é o mesmo a cada login).
 * @param {import('../comum/frente.js').ContextoFrente} contexto
 * @returns {{abrir: (estado: Record<string, any>) => void, limpar: () => void}}
 */
const ligarTelaSaude = (contexto) => {
  /** @type {import('./listas-view.js').DadosTela|null} */
  let dados = null;
  let recebidoEm = 0;
  let todos = false;
  let abaAtual = 'saude-fila';
  let nome = '';

  const abas = ligarAbas(porId('abasSaude'));
  const casoPainel = porId('saude-caso');
  const telaDados = () => (dados ? { ...dados, agora: dados.agora + (Date.now() - recebidoEm) } : null);

  /* eslint-disable no-use-before-define -- as peças se chamam umas às outras. */
  const visualizador = criarVisualizador();
  const casoView = criarCasoView({
    contexto, visualizador, aoMudar: () => { carregar(); }, abrirOutro: (id) => { abrirCaso(id); }, medica: () => nome,
  });
  const casosView = criarCasosView(telaDados, (id) => abrirCaso(id));
  const colaboradoresView = criarColaboradoresView(telaDados, (id) => abrirCaso(id));
  /* eslint-enable no-use-before-define */

  const desenharTudo = () => {
    const d = telaDados();
    if (!d) return;
    desenharFila(d, abrirCaso); // eslint-disable-line no-use-before-define
    casosView.desenhar();
    colaboradoresView.desenhar();
    porId('saudeAtualizado').textContent = `Atualizado às ${new Date(recebidoEm).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
      + ` · casos enviados desde ${todos ? 'o início' : dataDoInstante(dados.desde)}, mais todos em andamento`;
  };

  const carregar = async () => {
    const botao = porId('btnAtualizarPainel');
    botao.toggleAttribute('disabled', true);
    if (!dados) statusDoPainel('Carregando a fila de trabalho…');
    try {
      const r = await contexto.chamar('saude.painel', todos ? { todos: true } : {}, { timeoutMs: PAINEL_TIMEOUT_MS });
      if (r === null) return;
      if (!r.ok) {
        statusDoPainel(contexto.mensagemDaResposta(r), 'nota-erro');
        return;
      }
      dados = { agora: r.dados.agora, desde: r.dados.desde, ...combinarListas(r.dados.listas) };
      recebidoEm = Date.now();
      statusDoPainel('');
      desenharTudo();
    } catch (erro) {
      statusDoPainel(contexto.mensagemDaFalha(erro, 'saude.painel'), 'nota-erro');
    } finally {
      botao.toggleAttribute('disabled', false);
    }
  };

  const mostrarLista = () => {
    casoView.fechar();
    casoPainel.hidden = true;
    porId('abasSaude').hidden = false;
    abas.mostrar(abaAtual);
    desenharTudo();
  };

  const abrirCaso = (id) => {
    porId('abasSaude').hidden = true;
    ['saude-fila', 'saude-casos', 'saude-colaboradores'].forEach((p) => { porId(p).hidden = true; });
    casoPainel.hidden = false;
    window.scrollTo(0, 0);
    casoView.abrir(id);
  };

  /** Tira da tela e da memória os dados de saúde (ao sair). */
  const limpar = () => {
    dados = null;
    todos = false;
    casoView.fechar();
    ['filaHoje', 'filaAguardando', 'filaPossiveis', 'filaNaoAgendou', 'tabelaCasos', 'tabelaColaboradores', 'casoNotas', 'historicoCasos',
      'historicoEventos', 'parecerVersoes', 'parecerPrevia', 'autCamadas', 'casoNome', 'casoApoio', 'historicoTitulo', 'tipoApoio',
      'autEtiqueta', 'autMotivo', 'consultaEtiqueta', 'consultaApoio', 'parecerCondicao', 'lCidInfo', 'lDiasInfo', 'lIniInfo', 'lFimInfo',
      'lEmissaoInfo', 'lEmissorInfo'].forEach((id) => porId(id).replaceChildren());
    /** @type {HTMLTextAreaElement} */ (porId('parecerTexto')).value = '';
    porId('formLeitura').querySelectorAll('input').forEach((i) => {
      const campo = /** @type {HTMLInputElement} */ (i);
      campo.value = '';
    });
    porId('btnAnteriores').hidden = false;
  };

  abas.aoTrocar((id) => { abaAtual = id; });
  porId('btnVoltar').addEventListener('click', mostrarLista);
  porId('btnAtualizarPainel').addEventListener('click', () => { carregar(); });
  porId('saudeSair').addEventListener('click', limpar);
  porId('btnAnteriores').addEventListener('click', () => {
    todos = true;
    porId('btnAnteriores').hidden = true;
    /** @type {HTMLSelectElement} */ (porId('sPeriodo')).value = '0';
    carregar();
  });
  // Atualiza as etiquetas de hora ("Hoje, 14:00", "Aguardando parecer") sem chamar a API.
  setInterval(() => { if (dados && casoPainel.hidden) desenharTudo(); }, 60 * 1000);

  return {
    abrir: (estado) => {
      nome = estado.nome;
      porId('saudeNome').textContent = `${estado.nome} · Medicina do trabalho`;
      limpar();
      abaAtual = 'saude-fila';
      mostrarLista();
      precarregarPdfJs();
      carregar();
    },
    limpar,
  };
};

/** @type {ReturnType<typeof ligarTelaSaude>|null} */
let tela = null;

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
  abrirApp: (_frente, estado, contexto) => {
    if (tela === null) tela = ligarTelaSaude(contexto);
    tela.abrir(estado);
  },
  botoesSair: { saude: porId('saudeSair') },
});
