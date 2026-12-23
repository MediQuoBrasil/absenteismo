/**
 * @file Regras de tela dos casos e dos colaboradores do RH e do admin (prompt 6.3 e 6.4), puras.
 *
 * O RH recebe a lista já sem a conferência da médica (`casoParaRh` no servidor): tipo só atestado ou
 * declaração e `EM_ANALISE` no lugar de `DIVERGENTE` sem parecer. O admin recebe a lista inteira.
 * As etiquetas de situação ("Faltou", "Aguardando parecer") são as mesmas da médica (D9).
 */

import {
  dataBr, diasDesde, etiquetaDoCaso, paraBusca, textoCid, tipoDoCaso,
} from '../saude/painel-saude.js';
import { atestadoDoCaso, trechosSemSobreposicao } from './indicadores.js';

const DIA_MS = 24 * 60 * 60 * 1000;

/**
 * @typedef {import('../saude/painel-saude.js').CasoTela} CasoTela
 */

/**
 * Tipo do documento para o RH e o admin: o RH vê atestado ou declaração; o admin vê também
 * "Indefinido" (a médica ainda não confirmou).
 * @param {CasoTela & {tipo?: string}} caso
 * @returns {'Atestado'|'Declaração'|'Indefinido'}
 */
export const tipoParaGestao = (caso) => {
  if (caso.tipo === 'declaracao') return 'Declaração';
  if (caso.tipo === 'atestado') return 'Atestado';
  return tipoDoCaso(caso);
};

/**
 * Autenticidade para a tela (prompt 6.3): divergente sem parecer aparece ao RH como "Em análise pela
 * médica" (o servidor manda `EM_ANALISE` ao RH; o admin recebe `DIVERGENTE`); "Não conferido" é
 * texto simples, nunca alerta.
 * @param {CasoTela} caso
 * @returns {{texto: string, alerta: boolean}}
 */
export const autenticidadeParaGestao = (caso) => {
  if (caso.situacao === 'DECLARACAO') return { texto: '–', alerta: false };
  return {
    CONFERIDO: { texto: 'Conferido', alerta: false },
    DIVERGENTE: { texto: 'Divergente', alerta: true },
    EM_ANALISE: { texto: 'Em análise pela médica', alerta: true },
  }[caso.autenticidade] || { texto: 'Não conferido', alerta: false };
};

/**
 * O CID e os dias foram conferidos pela médica? (corrigidos por ela, ou com parecer)
 * @param {CasoTela} caso
 * @returns {boolean}
 */
export const conferidoPelaMedica = (caso) => Boolean(caso.dias.corrigido || caso.cid.corrigido || caso.parecer);

/**
 * Afastamento para a tela ("12/03 a 19/03", "05/03", "Não lido"; declaração: "–").
 * @param {CasoTela} caso
 * @returns {string}
 */
export const afastamentoTexto = (caso) => {
  if (caso.situacao === 'DECLARACAO') return '–';
  const inicio = dataBr(caso.inicio.valor);
  const fim = dataBr(caso.fim.valor);
  if (!inicio) return 'Não lido';
  if (!fim || fim === inicio) return inicio.slice(0, 5);
  return `${inicio.slice(0, 5)} a ${fim.slice(0, 5)}`;
};

/**
 * CID para a tela do RH e do admin, com "conferido" ou "não conferido".
 * @param {CasoTela} caso
 * @returns {{texto: string, nota: string}}
 */
export const cidParaGestao = (caso) => {
  if (caso.situacao === 'DECLARACAO') return { texto: '–', nota: '' };
  const texto = textoCid(caso.cid);
  return { texto, nota: texto === 'Não lido' ? '' : (conferidoPelaMedica(caso) && 'conferido') || 'não conferido' };
};

/**
 * Quem enviou e não agendou (prompt 6.3), quem espera há mais tempo primeiro, com há quantos dias
 * está parado, os lembretes e o que aconteceu antes.
 * @param {CasoTela[]} casos
 * @param {number} agora
 * @returns {Array<CasoTela & {paradoHa: number, antes: string[]}>}
 */
export const naoAgendaram = (casos, agora) => casos
  .filter((c) => c.situacao === 'PENDENTE_AGENDAMENTO')
  .map((c) => {
    const desde = c.pendenteDesde || c.enviadoEm;
    const antes = [
      c.faltas > 0 ? `Faltou ${c.faltas} ${c.faltas === 1 ? 'vez' : 'vezes'}` : '',
      c.cancelamentos > 0 ? `Cancelou ${c.cancelamentos} ${c.cancelamentos === 1 ? 'vez' : 'vezes'}` : '',
      c.conflito ? 'Conflito de cadastro' : '',
    ].filter(Boolean);
    return {
      ...c, desde, paradoHa: diasDesde(desde, agora), antes,
    };
  })
  .sort((a, b) => a.desde - b.desde);

/**
 * @typedef {Object} FiltrosGestao
 * @property {string} empresa   '' = todas (admin).
 * @property {string} unidade   Chave `empresa|unidade`, ou ''.
 * @property {string} tipo      '', 'Atestado', 'Declaração', 'Indefinido'.
 * @property {string} situacao  '' ou a chave da etiqueta.
 * @property {number} dias      Período pelo envio, em dias (0 = todos).
 * @property {string} nome
 */

/**
 * Filtra os casos na memória.
 * @param {CasoTela[]} casos
 * @param {FiltrosGestao} f
 * @param {number} agora
 * @returns {CasoTela[]}
 */
export const filtrarCasosGestao = (casos, f, agora) => {
  const busca = paraBusca(f.nome);
  return casos.filter((c) => (!f.empresa || c.empresa === f.empresa)
    && (!f.unidade || `${c.empresa}|${c.pessoa ? c.pessoa.unidade : ''}` === f.unidade)
    && (!f.tipo || tipoParaGestao(c) === f.tipo)
    && (!f.situacao || etiquetaDoCaso(c, agora).chave === f.situacao)
    && (!f.dias || c.enviadoEm >= agora - (f.dias * DIA_MS))
    && (!busca || paraBusca(c.pessoa ? c.pessoa.nome : '').includes(busca)));
};

/**
 * @typedef {Object} ResumoColaborador
 * @property {number} atestados   Sem declarações e sem casos encerrados.
 * @property {number|null} dias   Dias somados, sobrepostos uma vez (`null` = nenhum atestado com dias).
 * @property {CasoTela|null} ultimo
 * @property {CasoTela|null} comParecer  O caso mais recente com parecer (atalho para abrir).
 */

/**
 * Resumo dos casos de cada colaborador (prompt 6.4), pela chave `empresa|id`.
 * @param {CasoTela[]} casos
 * @returns {Map<string, ResumoColaborador>}
 */
export const resumoPorColaborador = (casos) => {
  const validos = casos.filter((c) => c.situacao !== 'ENCERRADO');
  const trechos = trechosSemSobreposicao(validos.filter((c) => c.situacao !== 'DECLARACAO').map(atestadoDoCaso));
  const diasDe = new Map();
  trechos.forEach(([de, ate], a) => diasDe.set(a.pessoa, (diasDe.get(a.pessoa) || 0) + (ate - de + 1)));
  const mapa = new Map();
  [...validos].sort((a, b) => b.enviadoEm - a.enviadoEm).forEach((c) => {
    const chave = `${c.empresa}|${c.colaborador}`;
    const atual = mapa.get(chave) || {
      atestados: 0, dias: diasDe.has(chave) ? diasDe.get(chave) : null, ultimo: c, comParecer: null,
    };
    if (c.situacao !== 'DECLARACAO') atual.atestados += 1;
    if (!atual.comParecer && c.parecer) atual.comParecer = c;
    mapa.set(chave, atual);
  });
  return mapa;
};
