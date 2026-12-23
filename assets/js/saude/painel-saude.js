/**
 * @file Regras da tela da médica, puras (prompt 9; especificação 3.2; D9): combinar as listas das
 * empresas, situação e etiquetas de cada caso, fila de trabalho, filtros, colaboradores e o conteúdo
 * da prévia do parecer.
 *
 * Tudo roda na memória do navegador sobre a lista que o servidor mandou (`saude.painel`): os filtros
 * não chamam a API. "Aguardando parecer" e "Faltou" são etiquetas calculadas aqui (D9), não
 * situações. Testado na página /teste/ (suíte "Médica").
 */

/**
 * @typedef {Object} ValorEfetivo
 * @property {unknown} valor
 * @property {boolean} corrigido
 */

/**
 * @typedef {Object} CasoLista
 * @property {string} id
 * @property {string} colaborador
 * @property {string} situacao
 * @property {string} origem
 * @property {string} plataforma
 * @property {number} enviadoEm
 * @property {string} indicio
 * @property {string} tipoLido
 * @property {string} tipoConfirmado
 * @property {string} leitura
 * @property {ValorEfetivo} cid
 * @property {ValorEfetivo} dias
 * @property {ValorEfetivo} inicio
 * @property {ValorEfetivo} fim
 * @property {ValorEfetivo} emissao
 * @property {ValorEfetivo} emissor
 * @property {string} autenticidade
 * @property {string} motivoAutenticidade
 * @property {string} emitidoMediquo
 * @property {number|null} consultaRealizadaEm
 * @property {number} faltas
 * @property {number} cancelamentos
 * @property {boolean} conflito
 * @property {{dataHora: string, situacao: string}|null} consulta
 * @property {string} ultimoAgendamento
 * @property {number} lembretes
 * @property {{numero: string, versao: number, emitidoEm: number}|null} parecer
 * @property {string[]} alertas
 * @property {number} versao
 */

/**
 * @typedef {Object} ColaboradorLista
 * @property {string} id
 * @property {string} nome
 * @property {string} unidade
 * @property {boolean} ativo
 * @property {number|null} idade
 * @property {string} telefone
 */

/**
 * @typedef {CasoLista & {empresa: string, empresaNome: string, pessoa: ColaboradorLista|null}} CasoTela
 */

/**
 * @typedef {Object} Etiqueta
 * @property {string} texto
 * @property {''|'e-aviso'|'e-ok'|'e-erro'|'e-neutra'} variante
 * @property {string} icone
 * @property {string} chave   Para o filtro de situação.
 */

const DIA_MS = 24 * 60 * 60 * 1000;

/** Fuso das datas da tela (o do servidor). */
const FUSO = 'America/Sao_Paulo';

/**
 * `aaaa-mm-dd` local de um instante.
 * @param {number} instante
 * @returns {string}
 */
export const dataLocal = (instante) => new Intl.DateTimeFormat('en-CA', {
  timeZone: FUSO, year: 'numeric', month: '2-digit', day: '2-digit',
}).format(new Date(instante));

/**
 * `aaaa-mm-dd` → `dd/mm/aaaa`.
 * @param {unknown} iso
 * @returns {string}
 */
export const dataBr = (iso) => (typeof iso === 'string' && /^\d{4}-\d{2}-\d{2}/.test(iso) ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

/**
 * Instante → `dd/mm/aaaa`.
 * @param {number|null} instante
 * @returns {string}
 */
export const dataDoInstante = (instante) => (instante ? dataBr(dataLocal(instante)) : '');

/**
 * `aaaa-mm-dd hh:mm` (horário de São Paulo, sem horário de verão) → instante.
 * @param {string} dataHora
 * @returns {number|null}
 */
export const instanteDaDataHora = (dataHora) => {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(String(dataHora));
  return m ? Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 3, +m[5]) : null;
};

/**
 * Combina as listas das empresas (cada caso com a empresa e a pessoa).
 * @param {Array<{empresa: {id: string, nome: string}, unidades: string[], colaboradores: ColaboradorLista[], casos: CasoLista[]}>} listas
 * @returns {{empresas: Array<{id: string, nome: string, unidades: string[]}>, casos: CasoTela[],
 *   colaboradores: Array<ColaboradorLista & {empresa: string, empresaNome: string}>}}
 */
export const combinarListas = (listas) => {
  const empresas = listas.map((l) => ({ id: l.empresa.id, nome: l.empresa.nome, unidades: l.unidades }));
  const colaboradores = listas.flatMap((l) => l.colaboradores.map((c) => ({ ...c, empresa: l.empresa.id, empresaNome: l.empresa.nome })));
  const pessoas = new Map(colaboradores.map((c) => [`${c.empresa}|${c.id}`, c]));
  const casos = listas.flatMap((l) => l.casos.map((c) => ({
    ...c, empresa: l.empresa.id, empresaNome: l.empresa.nome, pessoa: pessoas.get(`${l.empresa.id}|${c.colaborador}`) || null,
  }))).sort((a, b) => b.enviadoEm - a.enviadoEm);
  return { empresas, casos, colaboradores };
};

/**
 * Tipo do documento para a tela: o confirmado pela médica (ou a declaração barrada); senão o lido ou
 * o indício. Sem leitura nem indício, ou lido como declaração sem confirmação: "Indefinido" (segue
 * como atestado até a médica confirmar).
 * @param {CasoLista} caso
 * @returns {'Atestado'|'Declaração'|'Indefinido'}
 */
export const tipoDoCaso = (caso) => {
  if (caso.situacao === 'DECLARACAO' || caso.tipoConfirmado === 'declaracao') return 'Declaração';
  if (caso.tipoConfirmado === 'atestado') return 'Atestado';
  return (caso.tipoLido || caso.indicio) === 'atestado' ? 'Atestado' : 'Indefinido';
};

/**
 * O caso está na fila "Possível declaração"? (indício do navegador ou tipo lido, sem confirmação)
 * @param {CasoLista} caso
 * @returns {boolean}
 */
export const possivelDeclaracao = (caso) => ['PENDENTE_AGENDAMENTO', 'AGENDADO'].includes(caso.situacao)
  && caso.tipoConfirmado === '' && (caso.indicio === 'declaracao' || caso.tipoLido === 'declaracao');

/**
 * Início da consulta atual (ms) ou `null`.
 * @param {CasoLista} caso
 * @returns {number|null}
 */
export const inicioDaConsulta = (caso) => (caso.consulta ? instanteDaDataHora(caso.consulta.dataHora) : null);

/**
 * `aaaa-mm-dd hh:mm` → "Hoje, 14:00", "Amanhã, 09:30" ou "18/03, 09:30".
 * @param {string} dataHora
 * @param {number} agora
 * @returns {string}
 */
export const quandoDaConsulta = (dataHora, agora) => {
  const dia = dataHora.slice(0, 10);
  const hora = dataHora.slice(11, 16);
  if (dia === dataLocal(agora)) return `Hoje, ${hora}`;
  if (dia === dataLocal(agora + DIA_MS)) return `Amanhã, ${hora}`;
  return `${dataBr(dia).slice(0, 5)}, ${hora}`;
};

/**
 * Etiqueta da situação de um caso (D9: "Faltou" e "Aguardando parecer" são calculadas).
 * @param {CasoLista} caso
 * @param {number} agora
 * @returns {Etiqueta}
 */
export const etiquetaDoCaso = (caso, agora) => {
  switch (caso.situacao) {
    case 'PENDENTE_AGENDAMENTO':
      return caso.ultimoAgendamento === 'FALTOU'
        ? {
          texto: 'Faltou', variante: 'e-aviso', icone: 'relogio', chave: 'faltou',
        }
        : {
          texto: 'Não agendou', variante: 'e-aviso', icone: 'relogio', chave: 'nao_agendou',
        };
    case 'AGENDADO': {
      const inicio = inicioDaConsulta(caso);
      if (inicio !== null && inicio <= agora) {
        return {
          texto: 'Aguardando parecer', variante: '', icone: 'relogio', chave: 'aguardando',
        };
      }
      return {
        texto: caso.consulta ? quandoDaConsulta(caso.consulta.dataHora, agora) : 'Agendado', variante: '', icone: 'agenda', chave: 'agendado',
      };
    }
    case 'CONCLUIDO':
      return {
        texto: 'Parecer emitido', variante: 'e-ok', icone: 'ok', chave: 'parecer',
      };
    case 'DECLARACAO':
      return {
        texto: 'Declaração', variante: 'e-neutra', icone: 'doc', chave: 'declaracao',
      };
    default:
      return {
        texto: 'Encerrado', variante: 'e-neutra', icone: '', chave: 'encerrado',
      };
  }
};

/**
 * Dias corridos desde um instante (para "parado há").
 * @param {number} desde
 * @param {number} agora
 * @returns {number}
 */
export const diasDesde = (desde, agora) => Math.max(0, Math.round((Date.parse(`${dataLocal(agora)}T12:00:00Z`) - Date.parse(`${dataLocal(desde)}T12:00:00Z`)) / DIA_MS));

/**
 * Fila de trabalho (especificação 3.2): consultas de hoje, aguardando parecer, possíveis
 * declarações e quem enviou e não agendou (o que espera há mais tempo primeiro).
 * @param {CasoTela[]} casos
 * @param {number} agora
 * @returns {{hoje: CasoTela[], aguardando: CasoTela[], possiveis: CasoTela[], naoAgendou: CasoTela[]}}
 */
export const filaDeTrabalho = (casos, agora) => {
  const hojeIso = dataLocal(agora);
  const agendados = casos.filter((c) => c.situacao === 'AGENDADO' && c.consulta);
  const hoje = agendados.filter((c) => c.consulta.dataHora.slice(0, 10) === hojeIso)
    .sort((a, b) => a.consulta.dataHora.localeCompare(b.consulta.dataHora));
  const aguardando = agendados.filter((c) => c.consulta.dataHora.slice(0, 10) < hojeIso)
    .sort((a, b) => a.consulta.dataHora.localeCompare(b.consulta.dataHora));
  const possiveis = casos.filter(possivelDeclaracao).sort((a, b) => a.enviadoEm - b.enviadoEm);
  const naoAgendou = casos.filter((c) => c.situacao === 'PENDENTE_AGENDAMENTO').sort((a, b) => a.enviadoEm - b.enviadoEm);
  return {
    hoje, aguardando, possiveis, naoAgendou,
  };
};

/**
 * @typedef {Object} FiltrosCasos
 * @property {string} empresa   '' = todas.
 * @property {string} unidade
 * @property {string} tipo      '', 'Atestado', 'Declaração', 'Indefinido'.
 * @property {string} situacao  '' ou a chave da etiqueta.
 * @property {number} dias      Período pelo envio, em dias (0 = todos).
 * @property {string} nome
 */

/**
 * Nome sem acento e em minúsculas, para a busca.
 * @param {string} texto
 * @returns {string}
 */
export const paraBusca = (texto) => String(texto || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  .trim();

/**
 * Filtra os casos na memória.
 * @param {CasoTela[]} casos
 * @param {FiltrosCasos} f
 * @param {number} agora
 * @returns {CasoTela[]}
 */
export const filtrarCasos = (casos, f, agora) => {
  const busca = paraBusca(f.nome);
  return casos.filter((c) => (!f.empresa || c.empresa === f.empresa)
    && (!f.unidade || (c.pessoa && c.pessoa.unidade === f.unidade))
    && (!f.tipo || tipoDoCaso(c) === f.tipo)
    && (!f.situacao || etiquetaDoCaso(c, agora).chave === f.situacao)
    && (!f.dias || c.enviadoEm >= agora - (f.dias * DIA_MS))
    && (!busca || paraBusca(c.pessoa ? c.pessoa.nome : '').includes(busca)));
};

/**
 * Colaboradores com o resumo dos casos (todos, inclusive os que nunca enviaram).
 * @param {Array<ColaboradorLista & {empresa: string, empresaNome: string}>} colaboradores
 * @param {CasoTela[]} casos
 * @param {number} agora
 * @returns {Array<ColaboradorLista & {empresa: string, empresaNome: string, atestados: number, ultimo: CasoTela|null, etiqueta: Etiqueta|null}>}
 */
export const resumoDosColaboradores = (colaboradores, casos, agora) => colaboradores.map((p) => {
  const dela = casos.filter((c) => c.empresa === p.empresa && c.colaborador === p.id && c.situacao !== 'ENCERRADO');
  const ultimo = dela[0] || null;
  return {
    ...p,
    atestados: dela.filter((c) => c.situacao !== 'DECLARACAO').length,
    ultimo,
    etiqueta: ultimo ? etiquetaDoCaso(ultimo, agora) : null,
  };
});

/**
 * CID para a tela: os códigos ou "Não lido" / "Não informado".
 * @param {ValorEfetivo} v
 * @returns {string}
 */
export const textoCid = (v) => {
  if (Array.isArray(v.valor) && v.valor.length > 0) return v.valor.join(', ');
  return v.corrigido ? 'Não informado' : 'Não lido';
};

/**
 * Dias para a tela ("Não lido" nunca vira zero).
 * @param {ValorEfetivo} v
 * @returns {string}
 */
export const textoDias = (v) => (typeof v.valor === 'number' ? String(v.valor) : 'Não lido');

/**
 * Autenticidade para a tela.
 * @param {string} autenticidade
 * @returns {{texto: string, alerta: boolean}}
 */
export const textoAutenticidade = (autenticidade) => ({
  CONFERIDO: { texto: 'Conferido', alerta: false },
  NAO_CONFERIDO: { texto: 'Não conferido', alerta: false },
  DIVERGENTE: { texto: 'Divergente', alerta: true },
}[autenticidade] || { texto: 'Não conferido', alerta: false });

/**
 * O parecer pode ser emitido agora? (mesmas regras do servidor; o servidor confere de novo)
 * @param {CasoLista} caso
 * @param {number} agora
 * @returns {{pode: boolean, motivo: string}}
 */
export const parecerDisponivel = (caso, agora) => {
  if (caso.situacao === 'CONCLUIDO' || caso.situacao === 'DECLARACAO') return { pode: true, motivo: '' };
  if (caso.situacao !== 'AGENDADO') return { pode: false, motivo: 'O parecer é emitido depois da consulta de acompanhamento.' };
  const inicio = inicioDaConsulta(caso);
  if (inicio === null || inicio > agora) return { pode: false, motivo: 'O parecer fica disponível a partir do horário da consulta.' };
  const comDias = [caso.dias, caso.inicio, caso.fim].every((v) => v.valor !== null && v.valor !== undefined);
  if (!comDias) return { pode: false, motivo: 'Preencha dias, início e fim em "Leitura do atestado" antes de emitir.' };
  return { pode: true, motivo: '' };
};

/**
 * Linhas de identificação da prévia do parecer (as mesmas do PDF gerado no servidor).
 * @param {{empresa: string, colaborador: string, documento: 'atestado'|'declaracao', inicio: string|null, fim: string|null,
 *   dias: number|null, emissao: string|null, consulta: string}} c
 * @returns {Array<[string, string]>}
 */
export const linhasDaPrevia = (c) => {
  let documento = 'Declaração de comparecimento';
  if (c.documento === 'atestado') {
    const periodo = c.inicio && c.fim ? `${dataBr(c.inicio)} a ${dataBr(c.fim)}` : '';
    documento = `Atestado${periodo ? ` de ${periodo}` : ''}${c.dias ? ` (${c.dias} ${c.dias === 1 ? 'dia' : 'dias'})` : ''}`;
  }
  return [
    ['Empresa', c.empresa],
    ['Colaborador', c.colaborador],
    ['Documento', documento],
    ['Emissão do documento', c.emissao ? dataBr(c.emissao) : 'não informada'],
    ['Consulta de acompanhamento', c.consulta ? `${dataBr(c.consulta.slice(0, 10))} às ${c.consulta.slice(11, 16)}` : 'sem consulta'],
  ];
};

/**
 * `dd/mm/aaaa` → `aaaa-mm-dd` ('' se inválida).
 * @param {string} texto
 * @returns {string}
 */
export const isoDeDataBr = (texto) => {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(texto).trim());
  if (!m) return '';
  const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`;
  const d = new Date(`${iso}T12:00:00Z`);
  return Number.isNaN(d.getTime()) || d.toISOString().slice(0, 10) !== iso ? '' : iso;
};
