/**
 * @file Avisos do painel ao RH e ao admin (prompt 6.7; especificação 2.2).
 *
 * Aba Avisos (Estado): ID · Empresa · Destino (`RH`/`ADMIN`) · Tipo · Colaborador · Caso · Detalhe ·
 * Chave para não duplicar · Situação (`ABERTO`/`RESOLVIDO`) · Criado em · Resolvido por · Resolvido em.
 * Destino `RH`: o RH da empresa vê, e o admin também (o admin vê todos). Destino `ADMIN`: só o admin.
 * Detalhe sem dado de saúde.
 *
 * Incremento 2: só a gravação, usada pelo cadastro (reativação, CPF em outra empresa, telefone
 * alterado com consulta marcada). Incremento 3: conflito de cadastro no AgendaZap (RH e admin),
 * agendamento feito por fora e remarcação ambígua (admin), vindos da agenda e da reconciliação.
 * Incremento 4: lembrete recusado e resumo dos lembretes do dia (RH e admin), fila de lembretes que
 * não coube (admin). A lista no topo do RH e do admin e "Marcar como resolvido"
 * (`gestao.avisoResolver`) chegam com o painel (Incremento 7); até lá, os avisos ficam na aba e a
 * contagem de abertos aparece no "Verificar sistema".
 */

/**
 * @readonly
 */
const AVISO = Object.freeze({
  ABERTO: 'ABERTO',
  RESOLVIDO: 'RESOLVIDO',
  DESTINO_RH: 'RH',
  DESTINO_ADMIN: 'ADMIN',
});

/**
 * Tipos de aviso (o texto aparece na tela e no log).
 * @readonly
 */
const TIPOS_AVISO = Object.freeze({
  REATIVACAO: 'Reativação',
  CPF_OUTRA_EMPRESA: 'CPF em outra empresa',
  TELEFONE_COM_CONSULTA: 'Telefone alterado com consulta marcada',
  CONFLITO_CADASTRO: 'Conflito de cadastro',
  AGENDAMENTO_FORA: 'Agendamento feito por fora',
  REMARCACAO_AMBIGUA: 'Remarcação ambígua',
  LEMBRETE_RECUSADO: 'Lembrete recusado',
  RESUMO_LEMBRETES: 'Resumo dos lembretes',
  FILA_NAO_COUBE: 'Fila de lembretes não coube',
});

/**
 * @typedef {Object} AvisoNovo
 * @property {string} empresa
 * @property {'RH'|'ADMIN'} destino
 * @property {string} tipo        Um de TIPOS_AVISO.
 * @property {string} colaborador ID ('' se nenhum).
 * @property {string} [caso]
 * @property {string} detalhe     Sem dado de saúde.
 * @property {string} chave       Mesma chave com aviso aberto → não grava de novo.
 */

/**
 * Avisos que ainda não existem abertos com a mesma chave (pura). Repetidos na própria lista também
 * ficam de fora.
 * @param {AvisoNovo[]} novos
 * @param {LinhaTabela[]} existentes Linhas da aba Avisos.
 * @returns {AvisoNovo[]}
 */
const avisosQueFaltam = (novos, existentes) => {
  const abertas = new Set(existentes.filter((l) => l.valores[8] === AVISO.ABERTO).map((l) => String(l.valores[7])));
  return novos.filter((aviso) => {
    if (abertas.has(aviso.chave)) return false;
    abertas.add(aviso.chave);
    return true;
  });
};

/**
 * Grava avisos novos (sem repetir os abertos com a mesma chave), num único `setValues`.
 * Chamar dentro do lock: a leitura e a inclusão não podem se intercalar com outra gravação.
 * @param {ConfigSistema} config
 * @param {AvisoNovo[]} avisos
 * @param {number} instante
 * @returns {number} Avisos gravados.
 */
const gravarAvisos = (config, avisos, instante) => {
  if (avisos.length === 0) return 0;
  const todas = { empresa: ESCOPO_TODAS };
  const novos = avisosQueFaltam(avisos, lerComEscopo(config, ABAS_ESTADO.AVISOS, todas));
  anexarComEscopo(config, ABAS_ESTADO.AVISOS, todas, novos.map((a) => [
    `a${tokenAleatorioHex().slice(0, 15)}`, a.empresa, a.destino, a.tipo, a.colaborador, a.caso || '',
    celulaSegura(textoLog(a.detalhe)), a.chave, AVISO.ABERTO, new Date(instante), '', '',
  ]));
  return novos.length;
};
