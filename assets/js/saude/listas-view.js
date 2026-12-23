/**
 * @file Fila de trabalho, casos e colaboradores da tela da médica (prompt 9; especificação 3.2).
 * Tudo sai da lista já carregada (`saude.painel`); os filtros rodam na memória, sem chamar a API.
 * Todo texto entra por `textContent` (ui/dom.js).
 */

import {
  criar, etiqueta, icone, nota, porId,
} from '../ui/dom.js';
import {
  dataDoInstante, diasDesde, etiquetaDoCaso, filaDeTrabalho, filtrarCasos, paraBusca, possivelDeclaracao,
  quandoDaConsulta, resumoDosColaboradores, textoAutenticidade, textoCid, textoDias, tipoDoCaso,
} from './painel-saude.js';

/**
 * @typedef {import('./painel-saude.js').CasoTela} CasoTela
 */

/**
 * @typedef {Object} DadosTela
 * @property {number} agora
 * @property {Array<{id: string, nome: string, unidades: string[]}>} empresas
 * @property {CasoTela[]} casos
 * @property {Array<Record<string, any>>} colaboradores
 */

/** Linhas mostradas por vez nas tabelas (o resto pelos filtros). */
const LINHAS_MAX = 300;

/**
 * Etiqueta da situação de um caso.
 * @param {CasoTela} caso
 * @param {number} agora
 * @returns {HTMLElement}
 */
export const etiquetaDaSituacao = (caso, agora) => {
  const e = etiquetaDoCaso(caso, agora);
  return etiqueta(e.texto, e.variante, e.icone);
};

/**
 * Descrição curta de um caso para a fila: empresa, unidade, tipo e dias, CID.
 * @param {CasoTela} caso
 * @returns {string}
 */
const descricaoCurta = (caso) => {
  const tipo = tipoDoCaso(caso);
  const dias = typeof caso.dias.valor === 'number' ? ` de ${caso.dias.valor} ${caso.dias.valor === 1 ? 'dia' : 'dias'}` : '';
  const partes = [caso.empresaNome, caso.pessoa ? caso.pessoa.unidade : '', `${tipo.toLowerCase()}${tipo === 'Atestado' ? dias : ''}`];
  if (caso.leitura !== 'OK') partes.push(caso.leitura === 'FALHA' ? 'falha na leitura' : 'leitura pendente');
  else if (Array.isArray(caso.cid.valor) && caso.cid.valor.length > 0) partes.push(caso.cid.valor.join(', '));
  return partes.filter(Boolean).join(' · ');
};

/**
 * Item de lista da fila com botão para abrir o caso.
 * @param {CasoTela} caso
 * @param {string} titulo
 * @param {string} apoio
 * @param {HTMLElement[]} etiquetas
 * @param {string} rotuloBotao
 * @param {(id: string) => void} abrir
 * @returns {HTMLElement}
 */
const itemDaFila = (caso, titulo, apoio, etiquetas, rotuloBotao, abrir) => {
  const botao = criar('button', { classe: 'botao botao-2', texto: rotuloBotao, atributos: { type: 'button' } });
  botao.addEventListener('click', () => abrir(caso.id));
  return criar('li', {
    filhos: [
      criar('span', {
        filhos: [criar('strong', { texto: titulo }), criar('br'), criar('span', { classe: 'apoio', texto: apoio }), ...etiquetas.flatMap((e) => [' ', e])],
      }),
      botao,
    ],
  });
};

/**
 * Lista vazia com uma frase.
 * @param {HTMLElement} lista
 * @param {string} texto
 * @returns {void}
 */
const vazia = (lista, texto) => lista.replaceChildren(criar('li', { filhos: [criar('span', { classe: 'apoio', texto })] }));

/**
 * Etiquetas de atenção de um caso (autenticidade divergente, conflito de cadastro, possível declaração).
 * @param {CasoTela} caso
 * @returns {HTMLElement[]}
 */
const etiquetasDeAtencao = (caso) => [
  ...(caso.autenticidade === 'DIVERGENTE' ? [etiqueta('Divergente', 'e-aviso', 'alerta')] : []),
  ...(possivelDeclaracao(caso) ? [etiqueta('Possível declaração', 'e-aviso', 'doc')] : []),
  ...(caso.conflito ? [etiqueta('Conflito de cadastro', 'e-erro', 'alerta')] : []),
];

/**
 * Desenha a fila de trabalho.
 * @param {DadosTela} d
 * @param {(id: string) => void} abrir
 * @returns {void}
 */
export const desenharFila = (d, abrir) => {
  const f = filaDeTrabalho(d.casos, d.agora);
  const nome = (c) => (c.pessoa ? c.pessoa.nome : 'Colaborador não encontrado');
  porId('filaHojeTitulo').textContent = `Consultas de hoje · ${dataDoInstante(d.agora).slice(0, 5)}`;

  const hoje = porId('filaHoje');
  if (f.hoje.length === 0) vazia(hoje, 'Nenhuma consulta marcada para hoje.');
  else {
    hoje.replaceChildren(...f.hoje.map((c) => itemDaFila(c, `${c.consulta.dataHora.slice(11, 16)} · ${nome(c)}`, descricaoCurta(c), [
      ...(etiquetaDoCaso(c, d.agora).chave === 'aguardando' ? [etiqueta('Consulta já começou', '', 'relogio')] : []),
      ...etiquetasDeAtencao(c),
    ], 'Abrir caso', abrir)));
  }

  const aguardando = porId('filaAguardando');
  if (f.aguardando.length === 0) vazia(aguardando, 'Nenhum caso aguardando parecer.');
  else {
    aguardando.replaceChildren(...f.aguardando.map((c) => itemDaFila(
      c,
      nome(c),
      `${c.empresaNome}${c.pessoa ? ` · ${c.pessoa.unidade}` : ''} · consulta em ${quandoDaConsulta(c.consulta.dataHora, d.agora)}`,
      etiquetasDeAtencao(c),
      'Emitir parecer',
      abrir,
    )));
  }

  const possiveis = porId('filaPossiveis');
  if (f.possiveis.length === 0) vazia(possiveis, 'Nenhuma possível declaração para confirmar.');
  else {
    possiveis.replaceChildren(...f.possiveis.map((c) => itemDaFila(c, nome(c), `${c.empresaNome} · enviado em ${dataDoInstante(c.enviadoEm)}`
      + `${c.consulta ? ` · consulta ${quandoDaConsulta(c.consulta.dataHora, d.agora)}` : ' · não agendou'}`, [], 'Confirmar tipo', abrir)));
  }

  const naoAgendou = porId('filaNaoAgendou');
  if (f.naoAgendou.length === 0) vazia(naoAgendou, 'Todos os atestados enviados já têm consulta marcada.');
  else {
    naoAgendou.replaceChildren(...f.naoAgendou.map((c) => {
      const parado = diasDesde(c.enviadoEm, d.agora);
      const extras = [
        ...(c.faltas > 0 ? [etiqueta(`Faltou ${c.faltas} ${c.faltas === 1 ? 'vez' : 'vezes'}`, 'e-aviso', 'relogio')] : []),
        ...(c.cancelamentos > 0 ? [etiqueta(`Cancelou ${c.cancelamentos} ${c.cancelamentos === 1 ? 'vez' : 'vezes'}`, 'e-neutra', 'agenda')] : []),
        ...etiquetasDeAtencao(c),
      ];
      return itemDaFila(c, nome(c), `${c.empresaNome}${c.pessoa ? ` · ${c.pessoa.unidade}` : ''} · parado há ${parado} ${parado === 1 ? 'dia' : 'dias'}`
        + ` · ${c.lembretes} ${c.lembretes === 1 ? 'lembrete' : 'lembretes'}`, extras, 'Abrir caso', abrir);
    }));
  }
};

/**
 * Preenche um select com as opções (mantém a escolhida, se ainda existir).
 * @param {HTMLSelectElement} select
 * @param {Array<[string, string]>} opcoes [valor, rótulo]
 * @param {string} rotuloTodas
 * @returns {void}
 */
const preencherSelect = (select, opcoes, rotuloTodas) => {
  const atual = select.value;
  select.replaceChildren(
    criar('option', { texto: rotuloTodas, atributos: { value: '' } }),
    ...opcoes.map(([valor, rotulo]) => criar('option', { texto: rotulo, atributos: { value: valor } })),
  );
  const campo = select;
  if (opcoes.some(([valor]) => valor === atual)) campo.value = atual;
};

/**
 * Unidades das empresas escolhidas.
 * @param {DadosTela} d
 * @param {string} empresa '' = todas.
 * @returns {Array<[string, string]>}
 */
const opcoesDeUnidade = (d, empresa) => [...new Set(d.empresas.filter((e) => !empresa || e.id === empresa).flatMap((e) => e.unidades))]
  .sort((a, b) => a.localeCompare(b, 'pt-BR')).map((u) => [u, u]);

/**
 * Célula com texto e, embaixo, um detalhe menor.
 * @param {string} texto
 * @param {string} [detalhe]
 * @param {string} [classe]
 * @returns {HTMLElement}
 */
const celula = (texto, detalhe = '', classe = '') => criar('td', {
  classe, filhos: [texto, detalhe ? criar('small', { texto: detalhe }) : null],
});

/**
 * Liga os filtros e desenha a tabela de casos.
 * @param {() => DadosTela|null} dados
 * @param {(id: string) => void} abrir
 * @returns {{desenhar: () => void}}
 */
export const criarCasosView = (dados, abrir) => {
  const ids = ['sEmpresa', 'sUnidade', 'sTipo', 'sSituacao', 'sPeriodo', 'sNome'];
  const desenhar = () => {
    const d = dados();
    if (!d) return;
    const empresa = /** @type {HTMLSelectElement} */ (porId('sEmpresa'));
    preencherSelect(empresa, d.empresas.map((e) => [e.id, e.nome]), 'Todas');
    preencherSelect(/** @type {HTMLSelectElement} */ (porId('sUnidade')), opcoesDeUnidade(d, empresa.value), 'Todas');
    const valor = (id) => /** @type {HTMLInputElement} */ (porId(id)).value;
    const filtrados = filtrarCasos(d.casos, {
      empresa: valor('sEmpresa'), unidade: valor('sUnidade'), tipo: valor('sTipo'), situacao: valor('sSituacao'), dias: Number(valor('sPeriodo')) || 0, nome: valor('sNome'),
    }, d.agora);
    porId('casosContagem').textContent = filtrados.length > LINHAS_MAX
      ? `${filtrados.length} casos · mostrando os ${LINHAS_MAX} mais recentes` : `${filtrados.length} ${filtrados.length === 1 ? 'caso' : 'casos'}`;
    porId('tabelaCasos').replaceChildren(...filtrados.slice(0, LINHAS_MAX).map((c) => {
      const aut = textoAutenticidade(c.autenticidade);
      const botao = criar('button', {
        classe: 'botao botao-icone', atributos: { type: 'button', 'aria-label': `Abrir caso de ${c.pessoa ? c.pessoa.nome : 'colaborador'}` }, filhos: [icone('pdf')],
      });
      botao.addEventListener('click', () => abrir(c.id));
      const mediquo = c.emitidoMediquo.startsWith('Sim (') ? celula('Sim', 'pelo nome') : celula(c.emitidoMediquo);
      return criar('tr', {
        filhos: [
          celula(c.pessoa ? c.pessoa.nome : '—'), celula(c.empresaNome), celula(c.pessoa ? c.pessoa.unidade : '—'),
          celula(c.pessoa && c.pessoa.idade !== null ? String(c.pessoa.idade) : '—', '', 'num'), celula(c.pessoa ? c.pessoa.telefone : '—'),
          celula(dataDoInstante(c.enviadoEm)),
          criar('td', { filhos: [etiquetaDaSituacao(c, d.agora)] }),
          celula(textoCid(c.cid), c.cid.corrigido ? 'conferido' : ''),
          celula(textoDias(c.dias), c.dias.corrigido ? 'conferido' : '', 'num'),
          celula(tipoDoCaso(c)),
          aut.alerta ? criar('td', { filhos: [etiqueta(aut.texto, 'e-aviso', 'alerta'), criar('small', { texto: c.motivoAutenticidade })] }) : celula(aut.texto, c.motivoAutenticidade),
          mediquo,
          celula(c.alertas.length > 0 ? c.alertas.join(' · ') : '–'),
          criar('td', { filhos: [botao] }),
        ],
      });
    }));
  };
  ids.forEach((id) => porId(id).addEventListener(id === 'sNome' ? 'input' : 'change', desenhar));
  return { desenhar };
};

/**
 * Liga os filtros e desenha a tabela de colaboradores (todos, inclusive quem nunca enviou).
 * @param {() => DadosTela|null} dados
 * @param {(id: string) => void} abrir
 * @returns {{desenhar: () => void}}
 */
export const criarColaboradoresView = (dados, abrir) => {
  const desenhar = () => {
    const d = dados();
    if (!d) return;
    const empresa = /** @type {HTMLSelectElement} */ (porId('pEmpresa'));
    preencherSelect(empresa, d.empresas.map((e) => [e.id, e.nome]), 'Todas');
    const unidade = /** @type {HTMLSelectElement} */ (porId('pUnidade'));
    preencherSelect(unidade, opcoesDeUnidade(d, empresa.value), 'Todas');
    const busca = paraBusca(/** @type {HTMLInputElement} */ (porId('pBusca')).value);
    const lista = resumoDosColaboradores(d.colaboradores, d.casos, d.agora)
      .filter((p) => (!empresa.value || p.empresa === empresa.value) && (!unidade.value || p.unidade === unidade.value)
        && (!busca || paraBusca(p.nome).includes(busca)));
    porId('colabContagem').textContent = `${lista.length} ${lista.length === 1 ? 'colaborador' : 'colaboradores'}`;
    porId('tabelaColaboradores').replaceChildren(...lista.slice(0, LINHAS_MAX).map((p) => {
      let acao = criar('td', { texto: '' });
      if (p.ultimo) {
        const botao = criar('button', { classe: 'botao botao-texto', texto: 'Abrir último caso', atributos: { type: 'button' } });
        botao.addEventListener('click', () => abrir(p.ultimo.id));
        acao = criar('td', { filhos: [botao] });
      }
      return criar('tr', {
        filhos: [
          celula(p.nome, p.ativo ? '' : 'inativo'), celula(p.empresaNome), celula(p.unidade), celula(p.idade !== null ? String(p.idade) : '—', '', 'num'),
          celula(p.telefone), celula(String(p.atestados), '', 'num'),
          criar('td', { filhos: [p.etiqueta ? etiqueta(p.etiqueta.texto, p.etiqueta.variante, p.etiqueta.icone) : 'Nunca enviou'] }),
          acao,
        ],
      });
    }));
  };
  ['pEmpresa', 'pUnidade'].forEach((id) => porId(id).addEventListener('change', desenhar));
  porId('pBusca').addEventListener('input', desenhar);
  return { desenhar };
};

/**
 * Nota de estado do painel (carregando, falha).
 * @param {string} texto
 * @param {''|'nota-aviso'|'nota-erro'|'nota-ok'} [variante]
 * @returns {void}
 */
export const statusDoPainel = (texto, variante = '') => {
  porId('painelStatus').replaceChildren(...(texto ? [nota(texto, variante, variante === 'nota-erro' ? 'alerta' : 'relogio')] : []));
};
