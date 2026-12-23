/**
 * @file Dados fictícios do dashboard do RH e do admin (Incremento 7), no formato de `gestao.painel`.
 *
 * Cenário conferido à mão (ver a suíte "Dashboard"), com "hoje" em quarta, 17/03/2027:
 * - Centro: Ana (ativa desde 01/01/2027) e Bruno (ativo em dezembro e janeiro, inativado em 31/01 e
 *   reativado em 01/03). Norte: Carla (desde 01/01/2027) e Davi (cadastro antigo, sem data).
 * - Ana: 28/01 a 05/02 (9 dias, cruza o mês) e 03/02 a 06/02 (sobreposto: só 06/02 conta). 15/03 a
 *   19/03 (afastada hoje). Um caso encerrado (fora de tudo).
 * - Bruno: 11/01 e 12/01 (2 dias); um atestado sem dias nem início lido (emissão 20/02); uma
 *   declaração em 10/02.
 * - Carla: 04/01 a 13/01 (10 dias) e 01/02 a 08/02 (8 dias), M54.5 e M54.4: 18 dias em 60 → INSS
 *   "Provável".
 * - Davi: um dia em 20/12/2026, 25/01 e 14/02, sem CID: 3 atestados em 60 dias → recorrência.
 * - Linha de base de julho a dezembro de 2026: Centro 19, 16, 26, 18, 28, 17 (média 20,67, mediana
 *   18,5); Norte 14, 20, 12, 15, 22, 13 (média 16, mediana 14,5).
 */

/** Quarta, 17/03/2027, 10:00 em São Paulo. */
export const AGORA_PAINEL = Date.UTC(2027, 2, 17, 13, 0);

/**
 * Instante em São Paulo.
 * @param {string} dataHora `aaaa-mm-dd hh:mm`
 * @returns {number}
 */
export const sp = (dataHora) => {
  const m = /^(\d{4})-(\d{2})-(\d{2}) (\d{2}):(\d{2})$/.exec(dataHora);
  return Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4] + 3, +m[5]);
};

/**
 * @param {unknown} valor
 * @param {boolean} [corrigido]
 * @returns {{valor: unknown, corrigido: boolean}}
 */
const v = (valor, corrigido = false) => ({ valor, corrigido });

/**
 * Fim de um atestado (`inicio + dias - 1`).
 * @param {string} inicio
 * @param {number} dias
 * @returns {string}
 */
const fimDe = (inicio, dias) => new Date(Date.parse(`${inicio}T00:00:00Z`) + ((dias - 1) * 86400000)).toISOString().slice(0, 10);

/**
 * Atestado da lista (como o admin vê) com padrões.
 * @param {Record<string, any>} c  `inicio` e `dias` simples; `envio` `aaaa-mm-dd hh:mm`.
 * @returns {Record<string, unknown>}
 */
export const atestadoLista = (c) => ({
  id: c.id,
  colaborador: c.colaborador,
  situacao: c.situacao || 'CONCLUIDO',
  origem: 'PDF',
  plataforma: '',
  enviadoEm: sp(c.envio || `${c.inicio || c.emissao} 10:00`),
  indicio: 'atestado',
  tipoLido: 'atestado',
  tipoConfirmado: '',
  leitura: 'OK',
  cid: v(c.cid ? [c.cid] : null),
  dias: v(c.dias ?? null, Boolean(c.corrigido)),
  inicio: v(c.inicio || null),
  fim: v(c.inicio && c.dias ? fimDe(c.inicio, c.dias) : null),
  emissao: v(c.emissao || c.inicio || null),
  emissor: v(null),
  autenticidade: c.autenticidade || 'NAO_CONFERIDO',
  motivoAutenticidade: '',
  origemAutenticidade: 'AUTO',
  emitidoMediquo: c.emitido || 'Não',
  primeiroAgendamentoEm: c.agendou ? sp(c.agendou) : null,
  consultaRealizadaEm: c.consultou ? sp(c.consultou) : null,
  faltas: c.faltas || 0,
  cancelamentos: 0,
  conflito: false,
  consulta: null,
  ultimoAgendamento: c.ultimoAgendamento || '',
  lembretes: c.lembretes || 0,
  parecer: c.parecer ? { numero: '2027-0001', versao: 1, emitidoEm: sp(c.parecer) } : null,
  encerramento: null,
  alertas: [],
  pendenteDesde: c.pendenteDesde ? sp(c.pendenteDesde) : null,
  versao: 1,
});

/** Lista de uma empresa, como vem de `gestao.painel` (visão do admin). */
export const LISTA_PAINEL = Object.freeze({
  v: 2,
  empresa: { id: 'empresa-a', nome: 'Empresa A' },
  unidades: ['Centro', 'Norte'],
  desde: sp('2026-03-01 00:00'),
  colaboradores: [
    {
      id: 'p1', nome: 'Ana Ruiz', unidade: 'Centro', ativo: true, idade: 30, telefone: '', periodos: [{ de: '2027-01-01', ate: null }],
    },
    {
      id: 'p2',
      nome: 'Bruno Teles',
      unidade: 'Centro',
      ativo: true,
      idade: 41,
      telefone: '',
      periodos: [{ de: '2026-12-01', ate: '2027-01-31' }, { de: '2027-03-01', ate: null }],
    },
    {
      id: 'p3', nome: 'Carla Nunes', unidade: 'Norte', ativo: true, idade: 29, telefone: '', periodos: [{ de: '2027-01-01', ate: null }],
    },
    {
      id: 'p4', nome: 'Davi Lima', unidade: 'Norte', ativo: true, idade: 50, telefone: '', periodos: [{ de: '', ate: null }],
    },
  ],
  casos: [
    atestadoLista({
      id: 'a1', colaborador: 'p1', inicio: '2027-01-28', dias: 9, cid: 'J11', agendou: '2027-01-28 13:00', consultou: '2027-01-30 09:30', parecer: '2027-01-31 09:30', autenticidade: 'CONFERIDO',
    }),
    atestadoLista({
      id: 'a2', colaborador: 'p1', inicio: '2027-02-03', dias: 4, cid: 'J06', situacao: 'PENDENTE_AGENDAMENTO', pendenteDesde: '2027-02-03 10:00', emitido: 'Sim (pelo nome)',
    }),
    atestadoLista({
      id: 'a8', colaborador: 'p1', inicio: '2027-03-15', dias: 5, cid: 'J11', situacao: 'PENDENTE_AGENDAMENTO', pendenteDesde: '2027-03-15 10:00',
    }),
    {
      ...atestadoLista({
        id: 'e1', colaborador: 'p1', inicio: '2027-02-11', dias: 5,
      }),
      situacao: 'ENCERRADO',
    },
    atestadoLista({
      id: 'a3', colaborador: 'p2', inicio: '2027-01-11', dias: 2, cid: 'M54.5', agendou: '2027-01-11 11:00', consultou: '2027-01-12 10:00', parecer: '2027-01-12 12:00', corrigido: true,
    }),
    atestadoLista({
      id: 'a7', colaborador: 'p2', emissao: '2027-02-20', envio: '2027-02-21 10:00', situacao: 'PENDENTE_AGENDAMENTO', ultimoAgendamento: 'FALTOU', faltas: 1, pendenteDesde: '2027-02-22 10:00', autenticidade: 'DIVERGENTE', emitido: 'Não identificado',
    }),
    {
      ...atestadoLista({
        id: 'd1', colaborador: 'p2', inicio: '2027-02-10', envio: '2027-02-10 10:00',
      }),
      situacao: 'DECLARACAO',
      dias: v(null),
    },
    atestadoLista({
      id: 'a4', colaborador: 'p3', inicio: '2027-01-04', dias: 10, cid: 'M54.5', agendou: '2027-01-04 15:00', consultou: '2027-01-06 10:00', situacao: 'AGENDADO',
    }),
    atestadoLista({
      id: 'a5', colaborador: 'p3', inicio: '2027-02-01', dias: 8, cid: 'M54.4', situacao: 'PENDENTE_AGENDAMENTO', pendenteDesde: '2027-02-01 10:00', lembretes: 4,
    }),
    atestadoLista({
      id: 'a6', colaborador: 'p4', inicio: '2026-12-20', dias: 1,
    }),
    atestadoLista({
      id: 'a9', colaborador: 'p4', inicio: '2027-01-25', dias: 1,
    }),
    atestadoLista({
      id: 'a10', colaborador: 'p4', inicio: '2027-02-14', dias: 1,
    }),
  ],
});

/** Empresa do `gestao.painel`: unidades com início no produto e linha de base. */
export const EMPRESA_PAINEL = Object.freeze({
  id: 'empresa-a',
  nome: 'Empresa A',
  unidades: [{ nome: 'Centro', ativa: true, inicio: '2027-01-04' }, { nome: 'Norte', ativa: true, inicio: '2027-01-04' }],
  linhaBase: [
    ...[19, 16, 26, 18, 28, 17].map((n, i) => ({
      unidade: 'Centro', tipo: 'mes', periodo: `2026-${String(7 + i).padStart(2, '0')}`, atestados: n, colaboradores: null,
    })),
    ...[14, 20, 12, 15, 22, 13].map((n, i) => ({
      unidade: 'Norte', tipo: 'mes', periodo: `2026-${String(7 + i).padStart(2, '0')}`, atestados: n, colaboradores: null,
    })),
  ],
});
