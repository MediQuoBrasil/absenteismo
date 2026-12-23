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
 * não coube (admin). Incremento 7: a lista no topo do RH e do admin (`avisosParaTela`, devolvida pelo
 * `gestao.painel`, lida da aba a cada chamada, sem cache) e "Marcar como resolvido"
 * (`gestao.avisoResolver`), que guarda quem e quando. Nada é apagado.
 *
 * Quem vê: o RH, só os da própria empresa com destino `RH`; o admin, todos (com o seletor de empresa,
 * os da empresa escolhida mais os gerais, de empresa vazia, como "Fila de lembretes não coube").
 * Na tela: os abertos e os resolvidos nos últimos 30 dias.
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

/* ───────────────────────── Lista e "Marcar como resolvido" (Incremento 7) ───────────────────────── */

/**
 * @readonly
 */
const AVISOS_TELA = Object.freeze({
  DIAS_RESOLVIDOS: 30,
  MAX: 300,
  PADRAO_ID: /^a[0-9a-f]{15}$/,
});

/**
 * @typedef {Object} AvisoTela
 * @property {string} id
 * @property {string} empresa      '' = geral.
 * @property {string} destino      `RH` ou `ADMIN`.
 * @property {string} tipo
 * @property {string} colaborador  ID ('' se nenhum): a tela mostra o nome pela lista do painel.
 * @property {string} detalhe
 * @property {string} situacao     `ABERTO` ou `RESOLVIDO`.
 * @property {number|null} criadoEm
 * @property {string} resolvidoPor
 * @property {number|null} resolvidoEm
 */

/**
 * Linha da aba → aviso para a tela (pura).
 * @param {LinhaTabela} linha
 * @returns {AvisoTela}
 */
const avisoDaLinha = (linha) => {
  const v = linha.valores;
  return {
    id: String(v[0]),
    empresa: String(v[1] || ''),
    destino: String(v[2]),
    tipo: String(v[3]),
    colaborador: String(v[4] || ''),
    detalhe: String(v[6] || '').replace(/^'/, ''),
    situacao: String(v[8]) === AVISO.RESOLVIDO ? AVISO.RESOLVIDO : AVISO.ABERTO,
    criadoEm: instanteDaCelula(v[9]),
    resolvidoPor: String(v[10] || ''),
    resolvidoEm: instanteDaCelula(v[11]),
  };
};

/**
 * O aviso é visível para quem pede? (pura) RH: própria empresa e destino RH. Admin: todos, ou os da
 * empresa escolhida mais os gerais.
 * @param {AvisoTela} aviso
 * @param {{papel: string, empresa: string}} quem  `empresa`: a da sessão (RH) ou a escolhida ('*' = todas).
 * @returns {boolean}
 */
const avisoVisivel = (aviso, quem) => {
  if (quem.papel === PAPEIS.RH) return aviso.empresa === quem.empresa && aviso.destino === AVISO.DESTINO_RH;
  if (quem.papel !== PAPEIS.ADMIN) return false;
  return quem.empresa === ESCOPO_TODAS || aviso.empresa === quem.empresa || aviso.empresa === '';
};

/**
 * Avisos para a tela (pura): os abertos e os resolvidos nos últimos 30 dias, abertos primeiro e
 * depois do mais novo para o mais antigo.
 * @param {LinhaTabela[]} linhas Aba Avisos (já filtrada pelo escopo).
 * @param {{papel: string, empresa: string}} quem
 * @param {number} agora
 * @returns {AvisoTela[]}
 */
const avisosParaTela = (linhas, quem, agora) => {
  const limite = agora - (AVISOS_TELA.DIAS_RESOLVIDOS * 24 * 60 * 60 * 1000);
  const peso = (a) => (a.situacao === AVISO.ABERTO ? 0 : 1);
  return linhas.map(avisoDaLinha)
    .filter((a) => avisoVisivel(a, quem) && (a.situacao === AVISO.ABERTO || (a.resolvidoEm || 0) >= limite))
    .sort((a, b) => peso(a) - peso(b) || (b.criadoEm || 0) - (a.criadoEm || 0))
    .slice(0, AVISOS_TELA.MAX);
};

/**
 * `gestao.avisoResolver` {aviso}: marca como resolvido, com quem e quando. RH: só os da própria
 * empresa com destino RH (os outros recebem o mesmo `NAO_ENCONTRADO` de um ID inexistente). Já
 * resolvido: devolve como está.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {{aviso: AvisoTela}}
 * @throws {ErroApp} NAO_ENCONTRADO.
 */
const acaoGestaoAvisoResolver = (dados, contexto) => {
  const { config, sessao, instante } = contexto;
  const id = typeof dados.aviso === 'string' && AVISOS_TELA.PADRAO_ID.test(dados.aviso) ? dados.aviso : '';
  const escopo = sessao.papel === PAPEIS.RH ? { empresa: sessao.empresa } : { empresa: ESCOPO_TODAS };
  const quem = { papel: sessao.papel, empresa: escopo.empresa };
  const r = comLockDoScript('avisos.resolver', () => {
    const achada = id === '' ? null : buscarPorChaveComEscopo(config, ABAS_ESTADO.AVISOS, escopo, id);
    if (!achada || !avisoVisivel(avisoDaLinha(achada), quem)) throw new ErroApp(CODIGOS_ERRO.NAO_ENCONTRADO, 'aviso inexistente ou fora do escopo');
    if (avisoDaLinha(achada).situacao === AVISO.RESOLVIDO) return { linha: achada, mudou: false };
    const valores = [...achada.valores];
    valores[8] = AVISO.RESOLVIDO;
    valores[10] = celulaSegura(textoLog(sessao.nome));
    valores[11] = new Date(instante);
    const nova = { linha: achada.linha, valores };
    regravarComEscopo(config, ABAS_ESTADO.AVISOS, escopo, [nova]);
    return { linha: nova, mudou: true };
  });
  const aviso = avisoDaLinha(r.linha);
  if (r.mudou) {
    registrarEvento(config, {
      cid: contexto.cid,
      instante,
      empresa: aviso.empresa,
      papel: sessao.papel,
      quem: sessao.nome,
      cpfQuem: '',
      evento: 'Aviso resolvido',
      resultado: aviso.tipo,
      detalhe: aviso.id,
    });
  }
  return { aviso };
};
