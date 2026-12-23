/**
 * @file Linha de base no admin (prompt 6.8): por empresa e unidade, o número de atestados de cada mês
 * (ou semana) antes da entrada no produto, já sem as declarações; colaboradores opcional. Incluir,
 * editar e remover vão ao servidor (`admin.linhaBase`), que confere e registra no log. Média e
 * mediana calculadas aqui, com a mesma regra do dashboard.
 */

import {
  criar, ligarConfirmacao, nota,
} from '../ui/dom.js';
import { preencherSelect } from '../cadastro/colaboradores-view.js';
import { dataBr, numeroBr, resumoLinhaBase } from '../painel/indicadores.js';

/**
 * @typedef {import('../painel/indicadores.js').LinhaBaseItem} LinhaBaseItem
 * @typedef {import('../painel/indicadores.js').EmpresaPainel} EmpresaPainel
 * @typedef {import('../comum/frente.js').ContextoFrente} ContextoFrente
 */

/**
 * Campo com rótulo e erro.
 * @param {string} id
 * @param {string} rotulo
 * @param {HTMLElement} controle
 * @param {string} [ajuda]
 * @returns {{bloco: HTMLElement, erro: HTMLElement}}
 */
const campo = (id, rotulo, controle, ajuda = '') => {
  controle.id = id;
  controle.setAttribute('aria-describedby', `${id}Erro`);
  const erro = criar('small', { atributos: { id: `${id}Erro` } });
  erro.hidden = true;
  return {
    bloco: criar('div', {
      classe: 'campo',
      filhos: [criar('label', { texto: rotulo, atributos: { for: id } }), controle, ajuda ? criar('small', { texto: ajuda }) : null, erro],
    }),
    erro,
  };
};

/**
 * Período para a tela (mês `aaaa-mm` → "07/2026"; semana → "semana de dd/mm/aaaa").
 * @param {LinhaBaseItem} i
 * @returns {string}
 */
const periodoTela = (i) => (i.tipo === 'mes' ? `${i.periodo.slice(5, 7)}/${i.periodo.slice(0, 4)}` : `semana de ${dataBr(i.periodo)}`);

/**
 * Liga a aba (uma vez por página).
 * @param {HTMLElement} destino
 * @param {ContextoFrente} contexto
 * @param {() => void} aoMudar  Recarrega o painel (o dashboard passa a usar o novo valor).
 * @returns {{mostrar: (empresas: EmpresaPainel[]) => void}}
 */
const criarLinhaBase = (destino, contexto, aoMudar) => {
  const empresa = /** @type {HTMLSelectElement} */ (criar('select'));
  const unidade = /** @type {HTMLSelectElement} */ (criar('select'));
  const tipo = /** @type {HTMLSelectElement} */ (criar('select'));
  preencherSelect(tipo, [{ valor: 'mes', texto: 'Mês' }, { valor: 'semana', texto: 'Semana' }]);
  const periodo = /** @type {HTMLInputElement} */ (criar('input', { atributos: { autocomplete: 'off', placeholder: 'aaaa-mm', maxlength: '10' } }));
  const atestados = /** @type {HTMLInputElement} */ (criar('input', { atributos: { autocomplete: 'off', inputmode: 'numeric', maxlength: '7' } }));
  const colaboradores = /** @type {HTMLInputElement} */ (criar('input', { atributos: { autocomplete: 'off', inputmode: 'numeric', maxlength: '7' } }));
  const campos = {
    tipo: campo('baseTipo', 'Tipo', tipo),
    periodo: campo('basePeriodo', 'Período', periodo, 'Mês: aaaa-mm (ex.: 2026-07). Semana: data de início, dd/mm/aaaa.'),
    atestados: campo('baseAtestados', 'Atestados', atestados, 'Já sem as declarações de comparecimento.'),
    colaboradores: campo('baseColaboradores', 'Colaboradores (opcional)', colaboradores, 'Com ele, a comparação é por 100 colaboradores.'),
  };
  const corpo = criar('tbody');
  const resumo = criar('dl', { classe: 'dados' });
  const status = criar('div');
  const salvar = criar('button', { classe: 'botao', texto: 'Salvar período', atributos: { type: 'button' } });
  const limparForm = criar('button', { classe: 'botao botao-texto', texto: 'Limpar', atributos: { type: 'button' } });
  destino.replaceChildren(
    criar('section', {
      classe: 'cartao',
      filhos: [
        criar('h2', { texto: 'Linha de base' }),
        criar('p', { classe: 'apoio', texto: 'Só o número de atestados de cada mês (ou semana) antes da entrada no produto, já sem as declarações. Sem dias, CID ou pessoas. Toda mudança fica no log.' }),
        criar('div', { classe: 'filtros', filhos: [campo('baseEmpresa', 'Empresa', empresa).bloco, campo('baseUnidade', 'Unidade', unidade).bloco] }),
        criar('div', {
          classe: 'rolagem',
          filhos: [criar('table', {
            filhos: [criar('thead', {
              filhos: [criar('tr', {
                filhos: [criar('th', { texto: 'Período' }), criar('th', { classe: 'num', texto: 'Atestados' }), criar('th', { classe: 'num', texto: 'Colaboradores' }),
                  criar('th', { filhos: [criar('span', { classe: 'sr', texto: 'Ações' })] })],
              })],
            }), corpo],
          })],
        }),
        resumo,
      ],
    }),
    criar('section', {
      classe: 'cartao',
      filhos: [criar('h2', { texto: 'Incluir ou alterar um período' }),
        criar('div', { classe: 'formulario', filhos: Object.values(campos).map((c) => c.bloco) }),
        criar('p', { classe: 'subtitulo', texto: 'O mesmo período da mesma unidade é alterado, nunca repetido.' }),
        status, criar('div', { classe: 'acoes', filhos: [salvar, limparForm] })],
    }),
  );

  /** @type {EmpresaPainel[]} */
  let empresas = [];

  const atual = () => empresas.find((e) => e.id === empresa.value) || null;
  const erros = (mapa) => Object.entries(campos).forEach(([nome, c]) => {
    const texto = mapa[nome] || '';
    c.erro.textContent = texto;
    c.erro.hidden = texto === '';
    c.bloco.classList.toggle('campo-erro', texto !== '');
  });

  /**
   * @param {Record<string, unknown>} dados
   * @param {string} sucesso
   * @returns {Promise<void>}
   */
  const enviar = async (dados, sucesso) => {
    erros({});
    status.replaceChildren();
    try {
      const r = await contexto.chamar('admin.linhaBase', { empresa: empresa.value, unidade: unidade.value, ...dados });
      if (r === null) return;
      if (!r.ok) {
        if (r.dados && r.dados.campos) erros(r.dados.campos);
        status.replaceChildren(nota(contexto.mensagemDaResposta(r), 'nota-erro'));
        return;
      }
      const e = atual();
      if (e) e.linhaBase = r.dados.linhaBase;
      // eslint-disable-next-line no-use-before-define
      desenhar();
      status.replaceChildren(nota(sucesso, 'nota-ok', 'ok'));
      aoMudar();
    } catch (erro) {
      status.replaceChildren(nota(contexto.mensagemDaFalha(erro, 'admin.linhaBase'), 'nota-erro'));
    }
  };

  const desenhar = () => {
    const e = atual();
    const itens = e ? e.linhaBase.filter((i) => i.unidade === unidade.value) : [];
    corpo.replaceChildren(...(itens.length === 0
      ? [criar('tr', { filhos: [criar('td', { texto: 'Nenhum período informado para esta unidade.', atributos: { colspan: '4' } })] })]
      : itens.map((i) => {
        const editar = criar('button', { classe: 'botao botao-texto', texto: 'Editar', atributos: { type: 'button', 'aria-label': `Editar ${periodoTela(i)}` } });
        editar.addEventListener('click', () => {
          tipo.value = i.tipo;
          periodo.value = i.tipo === 'mes' ? i.periodo : dataBr(i.periodo);
          atestados.value = String(i.atestados);
          colaboradores.value = i.colaboradores === null ? '' : String(i.colaboradores);
          atestados.focus();
        });
        const remover = /** @type {HTMLButtonElement} */ (criar('button', { classe: 'botao botao-texto', texto: 'Remover', atributos: { type: 'button', 'aria-label': `Remover ${periodoTela(i)}` } }));
        ligarConfirmacao(remover, 'Confirmar remoção', () => enviar({ operacao: 'remover', tipo: i.tipo, periodo: i.periodo }, `Período ${periodoTela(i)} removido.`));
        return criar('tr', {
          filhos: [criar('td', { texto: periodoTela(i) }), criar('td', { classe: 'num', texto: String(i.atestados) }),
            criar('td', { classe: 'num', texto: i.colaboradores === null ? '–' : String(i.colaboradores) }), criar('td', { filhos: [editar, remover] })],
        });
      })));
    const mes = resumoLinhaBase(itens.filter((i) => i.tipo === 'mes'));
    const semana = resumoLinhaBase(itens.filter((i) => i.tipo === 'semana'));
    const u = e ? e.unidades.find((x) => x.nome === unidade.value) : null;
    const item = (rotulo, valor) => criar('div', { filhos: [criar('dt', { texto: rotulo }), criar('dd', { texto: valor })] });
    const texto = (r) => (r.pontos.length === 0 ? 'Não informado' : `média ${numeroBr(r.media, 1)} · mediana ${numeroBr(r.mediana, 1)}${r.por100 ? ' (por 100 colab.)' : ''}`);
    resumo.replaceChildren(item('Por mês', texto(mes)), item('Por semana', texto(semana)), item('Entrada no produto', u && u.inicio ? dataBr(u.inicio) : 'Não informada (aba Unidades)'));
  };

  const trocarEmpresa = () => {
    const e = atual();
    preencherSelect(unidade, (e ? e.unidades : []).map((u) => ({ valor: u.nome, texto: u.ativa ? u.nome : `${u.nome} (inativa)` })));
    desenhar();
  };

  empresa.addEventListener('change', trocarEmpresa);
  unidade.addEventListener('change', desenhar);
  tipo.addEventListener('change', () => { periodo.placeholder = tipo.value === 'mes' ? 'aaaa-mm' : 'dd/mm/aaaa'; });
  salvar.addEventListener('click', () => {
    enviar({
      operacao: 'salvar', tipo: tipo.value, periodo: periodo.value, atestados: atestados.value, colaboradores: colaboradores.value,
    }, 'Período salvo.');
  });
  limparForm.addEventListener('click', () => {
    [periodo, atestados, colaboradores].forEach((c) => { c.value = ''; });
    erros({});
    status.replaceChildren();
  });

  return {
    mostrar: (novas) => {
      empresas = novas.map((e) => ({ ...e, linhaBase: [...e.linhaBase] }));
      preencherSelect(empresa, empresas.map((e) => ({ valor: e.id, texto: e.nome })));
      trocarEmpresa();
    },
  };
};

export default criarLinhaBase;
