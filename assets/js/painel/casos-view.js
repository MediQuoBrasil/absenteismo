/**
 * @file Casos e pareceres do RH e do admin (prompt 6.3): "Enviou e não agendou" em destaque, com há
 * quantos dias está parado, lembretes e o que houve antes; a relação de documentos enviados com
 * filtros na memória (período pelo envio, unidade, tipo, situação, nome) e os botões que abrem o
 * atestado e o parecer na tela. No admin, cada caso em andamento tem "Gerenciar" (encerrar ou mudar
 * o tipo). Texto só por `textContent`.
 */

import { criar, etiqueta, icone } from '../ui/dom.js';
import { preencherSelect } from '../cadastro/colaboradores-view.js';
import {
  dataDoInstante, etiquetaDoCaso, textoDias,
} from '../saude/painel-saude.js';
import {
  afastamentoTexto, autenticidadeParaGestao, cidParaGestao, filtrarCasosGestao, naoAgendaram, tipoParaGestao,
} from './casos-gestao.js';

/** Linhas da tabela de documentos de uma vez (o resto pelos filtros). */
const LINHAS_MAX = 300;
/** Quem não agendou, mostrados antes de "Ver todos". */
const NAO_AGENDOU_INICIO = 5;

/**
 * @typedef {import('../saude/painel-saude.js').CasoTela} CasoTela
 * @typedef {import('./indicadores.js').DadosPainel} DadosPainel
 */

/**
 * @typedef {Object} OpcoesCasos
 * @property {boolean} admin
 * @property {(caso: CasoTela, tipo: 'atestado'|'parecer') => void} abrirArquivo
 * @property {(caso: CasoTela) => void} [gerenciar]   Só admin.
 */

/**
 * Botão de ícone de PDF.
 * @param {string} rotulo
 * @param {() => void} acao
 * @returns {HTMLElement}
 */
const botaoPdf = (rotulo, acao) => {
  const b = criar('button', { classe: 'botao botao-icone', atributos: { type: 'button', 'aria-label': rotulo, title: rotulo }, filhos: [icone('pdf')] });
  b.addEventListener('click', acao);
  return b;
};

/**
 * Campo com rótulo.
 * @param {string} id
 * @param {string} rotulo
 * @param {HTMLElement} controle
 * @returns {HTMLElement}
 */
const campo = (id, rotulo, controle) => {
  controle.id = id;
  return criar('div', { classe: 'campo', filhos: [criar('label', { texto: rotulo, atributos: { for: id } }), controle] });
};

/**
 * Liga a aba de casos ao contêiner (uma vez por página).
 * @param {HTMLElement} destino
 * @param {OpcoesCasos} opcoes
 * @returns {{desenhar: (dados: DadosPainel|null) => void, limpar: () => void}}
 */
const criarCasosGestao = (destino, opcoes) => {
  const p = opcoes.admin ? 'a' : 'r';
  const sel = (id, itens) => {
    const s = /** @type {HTMLSelectElement} */ (criar('select'));
    preencherSelect(s, itens);
    s.id = id;
    return s;
  };
  const filtros = {
    dias: sel(`${p}CasosPeriodo`, [{ valor: '30', texto: 'Últimos 30 dias' }, { valor: '90', texto: 'Últimos 3 meses' }, { valor: '180', texto: 'Últimos 6 meses' },
      { valor: '365', texto: 'Últimos 12 meses' }, { valor: '0', texto: 'Todos os carregados' }]),
    unidade: sel(`${p}CasosUnidade`, [{ valor: '', texto: 'Todas' }]),
    tipo: sel(`${p}CasosTipo`, [{ valor: '', texto: 'Todos' }, { valor: 'Atestado', texto: 'Atestado' }, { valor: 'Declaração', texto: 'Declaração' },
      ...(opcoes.admin ? [{ valor: 'Indefinido', texto: 'Indefinido' }] : [])]),
    situacao: sel(`${p}CasosSituacao`, [{ valor: '', texto: 'Todas' }, { valor: 'nao_agendou', texto: 'Não agendou' }, { valor: 'agendado', texto: 'Agendado' },
      { valor: 'faltou', texto: 'Faltou' }, { valor: 'aguardando', texto: 'Aguardando parecer' }, { valor: 'parecer', texto: 'Parecer emitido' },
      { valor: 'declaracao', texto: 'Declaração' }, { valor: 'encerrado', texto: 'Encerrado' }]),
    nome: /** @type {HTMLInputElement} */ (criar('input', { atributos: { type: 'search', autocomplete: 'off' } })),
  };
  filtros.dias.value = '90';
  const notaPendentes = criar('div');
  const corpoPendentes = criar('tbody');
  const verTodos = criar('button', { classe: 'botao botao-texto', atributos: { type: 'button' } });
  const contagem = criar('p', { classe: 'subtitulo', atributos: { role: 'status' } });
  const cabecalho = criar('tr');
  const corpo = criar('tbody');
  const secaoPendentes = criar('section', {
    classe: 'cartao',
    filhos: [notaPendentes, criar('div', {
      classe: 'rolagem',
      filhos: [criar('table', {
        filhos: [criar('thead', {
          filhos: [criar('tr', {
            filhos: [...['Colaborador', 'Unidade', 'Enviou em'].map((t) => criar('th', { texto: t })),
              criar('th', { classe: 'num', texto: 'Parado há' }), criar('th', { classe: 'num', texto: 'Lembretes' }), criar('th', { texto: 'Antes' })],
          })],
        }), corpoPendentes],
      })],
    }), verTodos],
  });
  filtros.nome.setAttribute('placeholder', 'Nome do colaborador');
  destino.replaceChildren(
    secaoPendentes,
    criar('section', {
      classe: 'cartao',
      filhos: [
        criar('h2', { texto: 'Documentos enviados' }),
        criar('div', {
          classe: 'filtros',
          filhos: [campo(filtros.dias.id, 'Período (envio)', filtros.dias), campo(filtros.unidade.id, 'Unidade', filtros.unidade), campo(filtros.tipo.id, 'Tipo', filtros.tipo),
            campo(filtros.situacao.id, 'Situação', filtros.situacao), campo(`${p}CasosNome`, 'Nome', filtros.nome)],
        }),
        contagem,
        criar('div', { classe: 'rolagem', filhos: [criar('table', { filhos: [criar('thead', { filhos: [cabecalho] }), corpo] })] }),
        criar('p', { classe: 'subtitulo', texto: 'Atestado e parecer abrem em PDF na tela, com download. Cada abertura fica no log. CID e dias "não conferidos" ainda não passaram pela médica.' }),
      ],
    }),
  );

  /** @type {DadosPainel|null} */
  let dados = null;
  let todosPendentes = false;

  const pessoaDe = (c) => (c.pessoa ? c.pessoa.nome : 'Colaborador não encontrado');
  const unidadeDe = (c) => (c.pessoa ? c.pessoa.unidade || '–' : '–');

  const desenharPendentes = () => {
    if (!dados) return;
    const lista = naoAgendaram(dados.casos, dados.agora);
    secaoPendentes.hidden = lista.length === 0;
    if (lista.length === 0) return;
    const mais = lista[0].paradoHa;
    notaPendentes.replaceChildren(criar('div', {
      classe: 'nota nota-aviso',
      filhos: [icone('alerta'), criar('span', {
        filhos: [criar('strong', { texto: `${lista.length} ${lista.length === 1 ? 'colaborador enviou atestado e não agendou.' : 'colaboradores enviaram atestado e não agendaram.'}` }),
          ` ${lista.length === 1 ? 'Espera' : 'O mais antigo espera'} há ${mais} ${mais === 1 ? 'dia' : 'dias'}.`],
      })],
    }));
    const visiveis = todosPendentes ? lista : lista.slice(0, NAO_AGENDOU_INICIO);
    corpoPendentes.replaceChildren(...visiveis.map((c) => criar('tr', {
      filhos: [
        criar('td', { texto: pessoaDe(c) }), criar('td', { texto: unidadeDe(c) }), criar('td', { texto: dataDoInstante(c.enviadoEm) }),
        criar('td', { classe: 'num', texto: `${c.paradoHa} ${c.paradoHa === 1 ? 'dia' : 'dias'}` }), criar('td', { classe: 'num', texto: String(c.lembretes) }),
        criar('td', {
          filhos: c.antes.length === 0 ? ['–'] : c.antes.flatMap((a, i) => [i > 0 ? ' ' : null, etiqueta(a, a.startsWith('Conflito') ? 'e-erro' : 'e-aviso', a.startsWith('Cancelou') ? 'agenda' : 'alerta')]),
        }),
      ],
    })));
    verTodos.hidden = lista.length <= NAO_AGENDOU_INICIO;
    verTodos.textContent = todosPendentes ? 'Mostrar menos' : `Ver os ${lista.length}`;
  };

  const desenharTabela = () => {
    if (!dados) return;
    const varias = dados.empresas.length > 1;
    cabecalho.replaceChildren(...['Colaborador', ...(varias ? ['Empresa'] : []), 'Unidade', 'Envio', 'Tipo', 'Afastamento'].map((t) => criar('th', { texto: t })),
      criar('th', { classe: 'num', texto: 'Dias' }),
      ...['CID', 'Autenticidade', 'Emitido por médico da MediQuo?', 'Situação', 'Atestado', 'Parecer', ...(opcoes.admin ? ['Ações'] : [])].map((t) => criar('th', { texto: t })));
    const filtrados = filtrarCasosGestao(dados.casos, {
      empresa: '', unidade: filtros.unidade.value, tipo: filtros.tipo.value, situacao: filtros.situacao.value, dias: Number(filtros.dias.value), nome: filtros.nome.value,
    }, dados.agora);
    const visiveis = filtrados.slice(0, LINHAS_MAX);
    contagem.textContent = filtrados.length > visiveis.length
      ? `Mostrando ${visiveis.length} de ${filtrados.length} documentos. Use os filtros para achar os outros.`
      : `${filtrados.length} documento(s) de ${dados.casos.length} carregado(s).`;
    corpo.replaceChildren(...(visiveis.length === 0
      ? [criar('tr', { filhos: [criar('td', { texto: dados.casos.length === 0 ? 'Nenhum documento enviado ainda.' : 'Nenhum documento com esses filtros.', atributos: { colspan: '14' } })] })]
      : visiveis.map((c) => {
        const declaracao = c.situacao === 'DECLARACAO';
        const e = etiquetaDoCaso(c, dados.agora);
        const aut = autenticidadeParaGestao(c);
        const cid = cidParaGestao(c);
        const nome = pessoaDe(c);
        const emitido = String(c.emitidoMediquo || 'Não identificado');
        const acoes = [];
        if (opcoes.admin && opcoes.gerenciar && ['PENDENTE_AGENDAMENTO', 'AGENDADO', 'DECLARACAO'].includes(c.situacao)) {
          const b = criar('button', { classe: 'botao botao-texto', texto: 'Gerenciar', atributos: { type: 'button', 'aria-label': `Gerenciar o caso de ${nome}` } });
          b.addEventListener('click', () => opcoes.gerenciar(c));
          acoes.push(b);
        }
        return criar('tr', {
          filhos: [
            criar('td', { texto: nome }), ...(varias ? [criar('td', { texto: c.empresaNome })] : []), criar('td', { texto: unidadeDe(c) }),
            criar('td', { texto: dataDoInstante(c.enviadoEm) }), criar('td', { texto: tipoParaGestao(c) }), criar('td', { texto: afastamentoTexto(c) }),
            criar('td', { classe: 'num', texto: declaracao ? '–' : textoDias(c.dias) }),
            criar('td', { filhos: [cid.texto, cid.nota ? criar('small', { texto: cid.nota }) : null] }),
            criar('td', { filhos: [aut.alerta ? etiqueta(aut.texto, 'e-aviso', 'alerta') : aut.texto] }),
            criar('td', {
              filhos: declaracao ? ['–'] : [emitido.startsWith('Sim') ? 'Sim' : emitido, emitido === 'Sim (pelo nome)' ? criar('small', { texto: 'pelo nome' }) : null],
            }),
            criar('td', { filhos: [etiqueta(e.texto, e.variante, e.icone)] }),
            criar('td', { filhos: [botaoPdf(`Abrir ${declaracao ? 'declaração' : 'atestado'} de ${nome}`, () => opcoes.abrirArquivo(c, 'atestado'))] }),
            criar('td', { filhos: [c.parecer ? botaoPdf(`Abrir parecer de ${nome}`, () => opcoes.abrirArquivo(c, 'parecer')) : '–'] }),
            ...(opcoes.admin ? [criar('td', { filhos: acoes.length > 0 ? acoes : ['–'] })] : []),
          ],
        });
      })));
  };

  Object.values(filtros).forEach((f) => f.addEventListener('input', desenharTabela));
  verTodos.addEventListener('click', () => {
    todosPendentes = !todosPendentes;
    desenharPendentes();
  });

  return {
    desenhar: (novos) => {
      dados = novos;
      if (!dados) return;
      const varias = dados.empresas.length > 1;
      preencherSelect(filtros.unidade, [{ valor: '', texto: 'Todas' }, ...dados.empresas.flatMap((e) => e.unidades.map((u) => ({
        valor: `${e.id}|${u.nome}`, texto: `${varias ? `${e.nome} · ` : ''}${u.nome}`,
      })))]);
      desenharPendentes();
      desenharTabela();
    },
    limpar: () => {
      dados = null;
      corpo.replaceChildren();
      corpoPendentes.replaceChildren();
      notaPendentes.replaceChildren();
      contagem.textContent = '';
      secaoPendentes.hidden = true;
    },
  };
};

export default criarCasosGestao;
