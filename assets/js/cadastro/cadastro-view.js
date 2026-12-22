/**
 * @file Aba "Cadastro" do RH e do admin (prompt 6.2): importar planilha com conferência antes de
 * gravar, e incluir ou editar uma pessoa à mão.
 *
 * Planilha: o navegador lê as colunas pelo nome do cabeçalho e manda as linhas como texto; o servidor
 * confere tudo e devolve novos, alterados, reativados, sem mudança e com erro, com linha e motivo.
 * "Gravar" manda as mesmas linhas de novo: o servidor refaz a conferência e grava as válidas.
 * Formulário: os mesmos cinco campos e as mesmas regras; o erro de cada campo aparece embaixo dele.
 * Nada do que é digitado ou lido vai para log ou storage.
 *
 * Marcação esperada: `#btnModelo`, `#arquivoPlanilha`, `#planilhaStatus`, `#conferencia` (com
 * `#conferenciaArquivo`, `#confNovos`, `#confAlterados`, `#confReativados`, `#confSemMudanca`,
 * `#confErros`, `#tabelaConferencia`, `#conferenciaStatus`, `#btnGravar`, `#btnCancelarConferencia`)
 * e o formulário `#formColaborador` (com `#formTitulo`, `#mNome`, `#mCpf`, `#mNasc`, `#mTel`,
 * `#mUnidade`, `#formStatus`, `#btnSalvarColaborador`, `#btnCancelarForm`).
 */

import {
  criar, etiqueta, nota, porId,
} from '../ui/dom.js';
import {
  dataIsoParaBr, formatarCpf, formatarData, formatarTelefone, somenteDigitos,
} from '../core/texto.js';
import { ErroPlanilha } from '../core/tabela-reader.js';
import { createLogger } from '../core/logger.js';
import { lerPlanilhaCadastro, modeloCsv } from './planilha.js';
import {
  CAMPOS_FORMULARIO, descreverGravacao, lerFormularioColaborador, linhasAGravar, ordenarConferencia, resultadoDaLinha,
  rotuloGravar,
} from './lista.js';
import { preencherSelect } from './colaboradores-view.js';

const log = createLogger('cadastro');

/** A gravação de muitas linhas pode passar do tempo padrão de uma chamada. */
const TIMEOUT_GRAVAR_MS = 90 * 1000;

/**
 * @typedef {import('../api/api-client.js').RespostaApi} RespostaApi
 * @typedef {import('./lista.js').Colaborador} Colaborador
 */

/**
 * @typedef {Object} AcoesCadastro
 * @property {(acao: string, dados: Record<string, unknown>, opcoes?: {timeoutMs?: number}) => Promise<RespostaApi|null>} chamar
 *   Com a empresa já incluída (admin). `null` = sessão terminou.
 * @property {(resposta: RespostaApi) => string} mensagemDaResposta
 * @property {(erro: unknown, etapa: string) => string} mensagemDaFalha
 * @property {() => void} aoGravar  O cadastro mudou (a lista recarrega).
 */

/**
 * @typedef {Object} CadastroView
 * @property {(unidades: Array<{nome: string, ativa: boolean}>) => void} unidades
 * @property {(colaborador: Colaborador) => void} editar
 * @property {() => void} incluir
 * @property {() => void} limpar   Troca de empresa: some a conferência e o formulário volta a "Incluir".
 */

/** Campo da API → id do campo na tela. */
const IDS_CAMPO = Object.freeze({
  nome: 'mNome', cpf: 'mCpf', nascimento: 'mNasc', telefone: 'mTel', unidade: 'mUnidade',
});

/**
 * Liga a aba Cadastro.
 * @param {AcoesCadastro} acoes
 * @returns {CadastroView}
 */
const ligarCadastro = (acoes) => {
  const arquivo = /** @type {HTMLInputElement} */ (porId('arquivoPlanilha'));
  const planilhaStatus = porId('planilhaStatus');
  const conferencia = porId('conferencia');
  const conferenciaStatus = porId('conferenciaStatus');
  const btnGravar = /** @type {HTMLButtonElement} */ (porId('btnGravar'));
  const form = /** @type {HTMLFormElement} */ (porId('formColaborador'));
  const formStatus = porId('formStatus');
  const btnSalvar = /** @type {HTMLButtonElement} */ (porId('btnSalvarColaborador'));
  const entradas = Object.fromEntries(CAMPOS_FORMULARIO.map((c) => [c, /** @type {HTMLInputElement|HTMLSelectElement} */ (porId(IDS_CAMPO[c]))]));
  const estado = { linhas: /** @type {Array<Record<string, unknown>>} */ ([]), editando: '', unidadeEditada: '' };
  /** @type {Array<{nome: string, ativa: boolean}>} */
  let unidades = [];

  const mostrarNota = (alvo, mensagem, variante = '') => {
    alvo.replaceChildren(...(mensagem ? [nota(mensagem, variante, variante === 'nota-ok' ? 'ok' : 'alerta')] : []));
  };

  /* ── Planilha ── */

  const esconderConferencia = () => {
    conferencia.hidden = true;
    estado.linhas = [];
    mostrarNota(conferenciaStatus, '');
  };

  const mostrarConferencia = (nomeArquivo, dados) => {
    const r = dados.resumo;
    porId('conferenciaArquivo').textContent = `${nomeArquivo} · ${estado.linhas.length} linha(s) lida(s)`;
    [['confNovos', r.novos], ['confAlterados', r.alterados], ['confReativados', r.reativados], ['confSemMudanca', r.semMudanca], ['confErros', r.erros]]
      .forEach(([id, n]) => { porId(id).textContent = String(n); });
    const linhas = ordenarConferencia(dados.linhas);
    porId('tabelaConferencia').replaceChildren(...(linhas.length > 0 ? linhas.map((l) => {
      const resultado = resultadoDaLinha(l);
      return criar('tr', {
        filhos: [
          criar('td', { classe: 'num', texto: String(l.linha) }), criar('td', { texto: l.nome || '–' }),
          criar('td', { filhos: [etiqueta(resultado.texto, resultado.variante, resultado.icone)] }),
        ],
      });
    }) : [criar('tr', { filhos: [criar('td', { texto: 'Todas as linhas já estão cadastradas assim. Nada a gravar.', atributos: { colspan: '3' } })] })]));
    const n = linhasAGravar(r);
    btnGravar.textContent = rotuloGravar(n);
    btnGravar.disabled = n === 0;
    conferencia.hidden = false;
    conferencia.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  arquivo.addEventListener('change', async () => {
    const escolhido = arquivo.files && arquivo.files[0];
    arquivo.value = '';
    if (!escolhido) return;
    esconderConferencia();
    mostrarNota(planilhaStatus, `Lendo ${escolhido.name}…`);
    try {
      const leitura = await lerPlanilhaCadastro(escolhido);
      if (!leitura.ok) {
        mostrarNota(planilhaStatus, leitura.mensagem, 'nota-erro');
        return;
      }
      estado.linhas = leitura.linhas;
      mostrarNota(planilhaStatus, `Conferindo ${leitura.linhas.length} linha(s)…`);
      const resposta = await acoes.chamar('gestao.cadastroConferir', { linhas: leitura.linhas });
      if (resposta === null) return;
      if (!resposta.ok) {
        mostrarNota(planilhaStatus, acoes.mensagemDaResposta(resposta), 'nota-erro');
        return;
      }
      const ignoradas = leitura.ignoradas.length > 0 ? ` Colunas ignoradas: ${leitura.ignoradas.join(', ')}.` : '';
      mostrarNota(planilhaStatus, `Planilha lida.${ignoradas}`, 'nota-ok');
      mostrarConferencia(escolhido.name, resposta.dados);
    } catch (erro) {
      if (erro instanceof ErroPlanilha) {
        log.warn('planilha ilegível', { tipo: escolhido.name.split('.').pop() });
        mostrarNota(planilhaStatus, erro.message, 'nota-erro');
        return;
      }
      mostrarNota(planilhaStatus, acoes.mensagemDaFalha(erro, 'cadastro.conferir'), 'nota-erro');
    }
  });

  btnGravar.addEventListener('click', async () => {
    if (estado.linhas.length === 0 || btnGravar.disabled) return;
    btnGravar.disabled = true;
    const rotulo = btnGravar.textContent;
    btnGravar.textContent = 'Gravando…';
    try {
      const resposta = await acoes.chamar('gestao.cadastroGravar', { linhas: estado.linhas }, { timeoutMs: TIMEOUT_GRAVAR_MS });
      if (resposta === null) return;
      if (!resposta.ok) {
        mostrarNota(conferenciaStatus, acoes.mensagemDaResposta(resposta), 'nota-erro');
        btnGravar.disabled = false;
        btnGravar.textContent = rotulo;
        return;
      }
      esconderConferencia();
      mostrarNota(planilhaStatus, descreverGravacao(resposta.dados.resumo), resposta.dados.resumo.erros > 0 ? 'nota-aviso' : 'nota-ok');
      acoes.aoGravar();
    } catch (erro) {
      mostrarNota(conferenciaStatus, `${acoes.mensagemDaFalha(erro, 'cadastro.gravar')} Enviar de novo não duplica ninguém.`, 'nota-erro');
      btnGravar.disabled = false;
      btnGravar.textContent = rotulo;
    }
  });

  porId('btnCancelarConferencia').addEventListener('click', () => {
    esconderConferencia();
    mostrarNota(planilhaStatus, '');
  });

  porId('btnModelo').addEventListener('click', () => {
    const url = URL.createObjectURL(new Blob([modeloCsv()], { type: 'text/csv;charset=utf-8' }));
    const link = criar('a', { atributos: { href: url, download: 'modelo-cadastro-colaboradores.csv' } });
    document.body.append(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  });

  /* ── Formulário manual ── */

  const erroNoCampo = (campo, mensagem) => {
    const entrada = entradas[campo];
    const bloco = /** @type {HTMLElement} */ (entrada.closest('.campo'));
    const ajuda = /** @type {HTMLElement} */ (bloco.querySelector('small[data-erro]'));
    bloco.classList.toggle('campo-erro', mensagem !== '');
    entrada.setAttribute('aria-invalid', String(mensagem !== ''));
    ajuda.textContent = mensagem;
    ajuda.hidden = mensagem === '';
  };

  const limparErros = () => CAMPOS_FORMULARIO.forEach((c) => erroNoCampo(c, ''));

  const opcoesDeUnidade = () => {
    const ativas = unidades.filter((u) => u.ativa || u.nome === estado.unidadeEditada);
    preencherSelect(/** @type {HTMLSelectElement} */ (entradas.unidade), [
      { valor: '', texto: 'Escolha' },
      ...ativas.map((u) => ({ valor: u.nome, texto: u.ativa ? u.nome : `${u.nome} (inativa: escolha outra)` })),
    ]);
  };

  const modoIncluir = () => {
    form.reset();
    estado.editando = '';
    estado.unidadeEditada = '';
    opcoesDeUnidade();
    entradas.unidade.value = '';
    porId('formTitulo').textContent = 'Incluir colaborador';
    btnSalvar.textContent = 'Salvar';
    limparErros();
  };

  entradas.cpf.addEventListener('input', () => { entradas.cpf.value = formatarCpf(entradas.cpf.value); });
  entradas.nascimento.addEventListener('input', () => { entradas.nascimento.value = formatarData(entradas.nascimento.value); });
  entradas.telefone.addEventListener('input', () => { entradas.telefone.value = formatarTelefone(entradas.telefone.value); });

  form.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    if (btnSalvar.disabled) return;
    mostrarNota(formStatus, '');
    const leitura = lerFormularioColaborador(Object.fromEntries(CAMPOS_FORMULARIO.map((c) => [c, entradas[c].value])));
    limparErros();
    if (!leitura.ok) {
      Object.entries(leitura.erros).forEach(([campo, mensagem]) => erroNoCampo(campo, mensagem));
      entradas[CAMPOS_FORMULARIO.find((c) => leitura.erros[c])].focus();
      return;
    }
    btnSalvar.disabled = true;
    try {
      const dados = estado.editando ? { ...leitura.dados, id: estado.editando } : leitura.dados;
      const resposta = await acoes.chamar('gestao.colaboradorSalvar', dados);
      if (resposta === null) return;
      if (!resposta.ok) {
        const campos = resposta.dados && resposta.dados.campos ? resposta.dados.campos : {};
        Object.entries(campos).forEach(([campo, mensagem]) => { if (entradas[campo]) erroNoCampo(campo, `${mensagem}.`.replace(/\.\.$/, '.')); });
        mostrarNota(formStatus, acoes.mensagemDaResposta(resposta), 'nota-erro');
        return;
      }
      const { situacao, colaborador } = resposta.dados;
      const textos = {
        novo: `${colaborador.nome} incluído(a).`,
        alterado: `${colaborador.nome} atualizado(a).`,
        reativado: `${colaborador.nome} estava inativo(a) e foi reativado(a).`,
        sem_mudanca: 'Nada mudou: os dados já estavam assim.',
      };
      modoIncluir();
      mostrarNota(formStatus, textos[situacao] || 'Salvo.', 'nota-ok');
      acoes.aoGravar();
    } catch (erro) {
      mostrarNota(formStatus, acoes.mensagemDaFalha(erro, 'cadastro.manual'), 'nota-erro');
    } finally {
      btnSalvar.disabled = false;
    }
  });

  porId('btnCancelarForm').addEventListener('click', () => {
    modoIncluir();
    mostrarNota(formStatus, '');
  });

  return Object.freeze({
    unidades: (novas) => {
      unidades = novas;
      const atual = entradas.unidade.value;
      opcoesDeUnidade();
      entradas.unidade.value = atual;
    },
    editar: (c) => {
      modoIncluir();
      estado.editando = c.id;
      estado.unidadeEditada = c.unidade;
      opcoesDeUnidade();
      entradas.nome.value = c.nome;
      entradas.cpf.value = formatarCpf(c.cpf);
      entradas.nascimento.value = dataIsoParaBr(c.nascimento);
      entradas.telefone.value = formatarTelefone(somenteDigitos(c.telefone));
      entradas.unidade.value = c.unidade;
      porId('formTitulo').textContent = `Editar ${c.nome}`;
      btnSalvar.textContent = 'Salvar alterações';
      mostrarNota(formStatus, c.ativo ? '' : 'Esta pessoa está inativa. Salvar atualiza os dados sem reativar.', 'nota-aviso');
      form.scrollIntoView({ behavior: 'smooth', block: 'start' });
      entradas.nome.focus();
    },
    incluir: () => {
      modoIncluir();
      mostrarNota(formStatus, '');
      form.scrollIntoView({ behavior: 'smooth', block: 'start' });
      entradas.nome.focus();
    },
    limpar: () => {
      esconderConferencia();
      mostrarNota(planilhaStatus, '');
      modoIncluir();
      mostrarNota(formStatus, '');
    },
  });
};

export default ligarCadastro;
