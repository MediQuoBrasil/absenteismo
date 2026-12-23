/**
 * @file Fila de lembretes (aba `Fila` do Estado; prompt 7.4 e 7.5; especificação 2.2).
 *
 * Origem: nf-mediquo/apps-script/50_Fila.gs. Mudou: chave por dia, pessoa e tipo de destinatário
 * (`{aaaa-mm-dd}|{colaborador}|{destinatário}`, um lembrete por pessoa por dia, mesmo com
 * reprocessamento); sem ciclo, área, prioridade numérica nem validade (a ordem é "pendente desde",
 * quem espera há mais tempo sai antes); situações `RECUSADO` (o AgendaZap recusou, nova tentativa só
 * no dia seguinte) e `NAO_ENVIADO` (passou do horário-limite ou pausado); telefone e CPF nunca ficam
 * na fila (o enviador lê o cadastro na hora).
 *
 * Situações: `PENDENTE → ENVIANDO → ENVIADO` · `PENDENTE → DESCARTADO` (agendou, inativado, caso
 * encerrado) · `ENVIANDO → PENDENTE` (falha transitória, até 3 tentativas, espera 1/2/4 min) ·
 * `→ RECUSADO` · `PENDENTE → NAO_ENVIADO` (fechamento do dia). `ENVIANDO` parado há mais de 10 min
 * volta a `PENDENTE`: a mesma `Idempotency-Key` impede duplicar no AgendaZap.
 *
 * Leitura do dia: `TextFinder` pelo prefixo `{dia}|` na coluna A e um único `getValues` do bloco
 * achado (os itens de um dia são gravados juntos, no fim da aba). Gravação sempre dentro do lock.
 */

/**
 * @readonly
 * @enum {string}
 */
const SITUACOES_FILA = Object.freeze({
  PENDENTE: 'PENDENTE',
  ENVIANDO: 'ENVIANDO',
  ENVIADO: 'ENVIADO',
  DESCARTADO: 'DESCARTADO',
  RECUSADO: 'RECUSADO',
  NAO_ENVIADO: 'NAO_ENVIADO',
});

/** Situações em que o item ainda pode sair hoje. */
const SITUACOES_FILA_ABERTAS = Object.freeze([SITUACOES_FILA.PENDENTE, SITUACOES_FILA.ENVIANDO]);

/**
 * @readonly
 */
const FILA = Object.freeze({
  MAX_TENTATIVAS: 3,
  ESPERAS_MIN: Object.freeze([1, 2, 4]),
  ENVIANDO_PARADO_MS: 10 * 60 * 1000,
  INTERVALO_MS: 30 * 1000,
  ESPERA_MAX_MS: 30 * 1000,
  PROP_ULTIMO_ENVIO: 'LEMBRETES_ULTIMO_ENVIO',
  ERRO_MAX: 300,
});

/**
 * @typedef {Object} ItemFila
 * @property {number} linha            0 enquanto não gravado.
 * @property {string} chave            `{dia}|{colaborador}|{destinatário}`.
 * @property {string} dia              `aaaa-mm-dd`.
 * @property {string} colaborador      ID.
 * @property {string} destinatario     Tipo de destinatário (hoje só `COLABORADOR`, 7.5).
 * @property {string} empresa
 * @property {string} caso             Caso pendente mais antigo da pessoa.
 * @property {string} alerta           Tipo do alerta da aba Alertas (`LEMBRETE`).
 * @property {number} pendenteDesde    ms: prioridade (menor sai antes).
 * @property {string} situacao         Um de SITUACOES_FILA.
 * @property {number} tentativas
 * @property {number} proximaTentativa ms: não sai antes disto.
 * @property {string} ultimoErro       Motivo de descarte, recusa ou falha (sem dado de saúde).
 * @property {string} dataHora         Horário reservado no serviço de lembrete (`aaaa-mm-dd hh:mm`).
 * @property {string} idAz
 * @property {string} hashAz
 * @property {number} criadoEm         ms: entra na `Idempotency-Key`.
 */

/* ───────────────────────── Chave e linhas (puras) ───────────────────────── */

/**
 * Chave do item (pura).
 * @param {string} dia
 * @param {string} colaborador
 * @param {string} destinatario
 * @returns {string}
 */
const chaveDoItemFila = (dia, colaborador, destinatario) => `${dia}|${colaborador}|${destinatario}`;

/**
 * Linha da aba Fila → item (pura). Dia, colaborador e destinatário vêm da chave.
 * @param {LinhaTabela} l
 * @returns {ItemFila}
 */
const itemFilaDaLinha = (l) => {
  const v = l.valores;
  const texto = (i) => String(v[i] ?? '');
  const [dia = '', colaborador = '', destinatario = ''] = texto(0).split('|');
  return {
    linha: l.linha,
    chave: texto(0),
    dia,
    colaborador,
    destinatario,
    empresa: texto(1),
    caso: texto(2),
    alerta: texto(3),
    pendenteDesde: instanteDaCelula(v[4]) ?? 0,
    situacao: texto(5),
    tentativas: numeroDaCelula(v[6]),
    proximaTentativa: instanteDaCelula(v[7]) ?? 0,
    ultimoErro: texto(8),
    dataHora: texto(9),
    idAz: texto(10),
    hashAz: texto(11),
    criadoEm: instanteDaCelula(v[12]) ?? 0,
  };
};

/**
 * Item → valores da linha (pura).
 * @param {ItemFila} i
 * @returns {unknown[]}
 */
const valoresDoItemFila = (i) => [
  i.chave, i.empresa, i.caso, i.alerta, celulaData(i.pendenteDesde || null), i.situacao, i.tentativas,
  celulaData(i.proximaTentativa || null), celulaSegura(textoLog(i.ultimoErro).slice(0, FILA.ERRO_MAX)),
  celulaTextoFixo(i.dataHora), celulaTextoFixo(i.idAz), celulaTextoFixo(i.hashAz), celulaData(i.criadoEm || null),
];

/**
 * `Idempotency-Key` do lembrete no AgendaZap (pura): chave do item + instante de criação. As novas
 * tentativas do mesmo item repetem a chave (sem duplicar); um item recriado depois de apagar a fila
 * nasce com outro instante e ganha chave nova.
 * @param {ItemFila} item
 * @returns {string}
 */
const chaveIdempotenciaDoLembrete = (item) => `lem-${item.chave.replace(/\|/g, '-')}-${item.criadoEm}`;

/**
 * Horários de envio desta execução (pura). Os envios ficam a `FILA.INTERVALO_MS` uns dos outros numa
 * escala global: o primeiro sai em `max(agora, último + intervalo)`. Um gatilho que dispara alguns
 * segundos antes espera a vez, em vez de perder o minuto. Se a vez estiver a mais de
 * `FILA.ESPERA_MAX_MS` (outra execução já reservou), não há vagas nesta.
 * @param {number} agora
 * @param {number} ultimo     Último envio reservado (0 = nenhum).
 * @param {number} porExecucao `lembrete.por_minuto`.
 * @returns {number[]}
 */
const horariosDeEnvio = (agora, ultimo, porExecucao) => {
  const primeiro = Math.max(agora, ultimo + FILA.INTERVALO_MS);
  if (primeiro - agora > FILA.ESPERA_MAX_MS) return [];
  return Array.from({ length: porExecucao }, (_, i) => primeiro + (i * FILA.INTERVALO_MS));
};

/**
 * Ordem de saída (pura): quem espera há mais tempo primeiro; empate pela ordem na aba.
 * @param {ItemFila} a
 * @param {ItemFila} b
 * @returns {number}
 */
const ordemDaFila = (a, b) => (a.pendenteDesde - b.pendenteDesde) || (a.linha - b.linha) || a.chave.localeCompare(b.chave);

/* ───────────────────────── Leitura e gravação ───────────────────────── */

/**
 * Itens de um dia (todas as empresas), sem ler a aba inteira.
 * @param {ConfigSistema} config
 * @param {string} dia `aaaa-mm-dd`.
 * @returns {ItemFila[]}
 */
const lerFilaDoDia = (config, dia) => {
  const todas = { empresa: ESCOPO_TODAS };
  exigirEscopo(todas);
  const aba = abaEstado(config, ABAS_ESTADO.FILA);
  const ultima = aba.getLastRow();
  if (ultima < 2) return [];
  const prefixo = `${dia}|`;
  const achados = aba.getRange(2, 1, ultima - 1, 1).createTextFinder(prefixo).matchEntireCell(false).findAll();
  if (achados.length === 0) return [];
  const linhas = achados.map((r) => r.getRow());
  const de = Math.min(...linhas);
  const ate = Math.max(...linhas);
  const largura = CABECALHOS_ESTADO[ABAS_ESTADO.FILA].length;
  const bloco = aba.getRange(de, 1, (ate - de) + 1, largura).getValues()
    .map((valores, i) => ({ linha: de + i, valores }))
    .filter((l) => String(l.valores[0] ?? '').startsWith(prefixo));
  return filtrarPorEscopo(bloco, ABAS_ESTADO.FILA, todas).map(itemFilaDaLinha);
};

/**
 * Inclui itens novos. Chamar dentro do lock.
 * @param {ConfigSistema} config
 * @param {ItemFila[]} itens
 * @returns {void}
 */
const incluirItensFila = (config, itens) => {
  if (itens.length > 0) anexarComEscopo(config, ABAS_ESTADO.FILA, { empresa: ESCOPO_TODAS }, itens.map(valoresDoItemFila));
};

/**
 * Regrava itens existentes. Chamar dentro do lock.
 * @param {ConfigSistema} config
 * @param {ItemFila[]} itens
 * @returns {void}
 */
const regravarItensFila = (config, itens) => {
  if (itens.length === 0) return;
  regravarComEscopo(config, ABAS_ESTADO.FILA, { empresa: ESCOPO_TODAS }, itens.map((i) => ({ linha: i.linha, valores: valoresDoItemFila(i) })));
};
