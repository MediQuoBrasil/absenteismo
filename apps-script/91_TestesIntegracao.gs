/**
 * @file Testes de integração que CRIAM e CANCELAM agendamentos de verdade (prompt 13.2).
 *
 * `testarIntegracoes()` só roda com o modo teste ligado e só com telefones de `teste.telefones`.
 * Ele ocupa a agenda real da médica por alguns segundos e manda WhatsApp para o telefone de teste;
 * no fim cancela tudo o que criou e relata o que não conseguiu cancelar. Depois roda as partes só de
 * leitura do diagnóstico (plataformas e OMS).
 *
 * Script Properties (temporárias, apague depois):
 *   DIAG_NOME, DIAG_CPF, DIAG_TELEFONE   pessoa de teste (o telefone precisa estar em teste.telefones)
 *   DIAG_TELEFONE_2                      outro telefone de teste, para o conflito CPF × telefone
 *   DIAG_CPF_2                           (opcional) outro CPF, para o conflito telefone × CPF
 *   DIAG_EMPRESA                         (opcional) ID da empresa cujos serviços usar; padrão: a primeira
 */

/**
 * @readonly
 */
const DIAG_ESCRITA = Object.freeze({
  NOME: 'DIAG_NOME',
  CPF: 'DIAG_CPF',
  TELEFONE: 'DIAG_TELEFONE',
  TELEFONE_2: 'DIAG_TELEFONE_2',
  CPF_2: 'DIAG_CPF_2',
  EMPRESA: 'DIAG_EMPRESA',
  NOTA: 'Teste de integração (MediQuo absenteísmo)',
});

const UM_MINUTO_MS = 60 * 1000;
const UM_DIA_MS = 24 * 60 * UM_MINUTO_MS;

/**
 * Instante de `aaaa-mm-dd` + `hh:mm` em São Paulo (UTC−3; sem horário de verão desde 2019).
 * @param {string} data
 * @param {string} hora
 * @returns {number}
 */
const instanteDeDataHoraLocal = (data, hora) => Date.parse(`${data}T${hora}:00-03:00`);

/**
 * Próximos horários livres de um serviço dentro de uma janela.
 * @param {number} servico
 * @param {number} atendente
 * @param {number} desde   ms.
 * @param {number} ate     ms.
 * @param {number} quantos
 * @returns {string[]} `aaaa-mm-dd hh:mm`.
 */
const proximosHorariosLivres = (servico, atendente, desde, ate, quantos) => {
  const meses = [...new Set([dataLocalIso(desde).slice(0, 7), dataLocalIso(ate).slice(0, 7)])];
  const datas = meses.flatMap((mes) => datasDisponiveisAz(servico, atendente, mes) || [])
    .filter((d) => d >= dataLocalIso(desde) && d <= dataLocalIso(ate));
  const achados = [];
  datas.some((data) => {
    (horariosAz(servico, atendente, data) || []).forEach((hora) => {
      const instante = instanteDeDataHoraLocal(data, hora);
      if (instante >= desde && instante <= ate && achados.length < quantos) achados.push(`${data} ${hora}`);
    });
    return achados.length >= quantos;
  });
  return achados;
};

/**
 * Pessoa e serviços do teste, validados.
 * @param {ConfigSistema} config
 * @returns {{nome: string, cpf: string, telefone: string, telefone2: string, cpf2: string,
 *   consulta: {servico: number, atendente: number}, lembrete: {servico: number, atendente: number}|null}}
 * @throws {ConfigError} Modo teste desligado, telefone fora da lista ou dados faltando.
 */
const dadosDoTesteDeEscrita = (config) => {
  if (!config.teste.ativo) throw new ConfigError('testarIntegracoes só roda com teste.ativo = sim');
  const ler = (nome) => propriedadeDiag(nome);
  const pessoa = {
    nome: normalizarEspacos(ler(DIAG_ESCRITA.NOME)),
    cpf: somenteDigitos(ler(DIAG_ESCRITA.CPF)),
    telefone: somenteDigitos(ler(DIAG_ESCRITA.TELEFONE)),
    telefone2: somenteDigitos(ler(DIAG_ESCRITA.TELEFONE_2)),
    cpf2: somenteDigitos(ler(DIAG_ESCRITA.CPF_2)),
  };
  if (pessoa.nome === '' || !cpfValido(pessoa.cpf)) throw new ConfigError(`defina ${DIAG_ESCRITA.NOME} e um ${DIAG_ESCRITA.CPF} válido`);
  [pessoa.telefone, pessoa.telefone2].filter(Boolean).forEach((tel) => {
    if (!telefonePermitidoNoModo(config, tel)) throw new ConfigError(`telefone ${mascararTelefone(tel)} fora de teste.telefones`);
  });
  if (pessoa.telefone === '') throw new ConfigError(`defina ${DIAG_ESCRITA.TELEFONE}`);
  if (pessoa.cpf2 !== '' && !cpfValido(pessoa.cpf2)) throw new ConfigError(`${DIAG_ESCRITA.CPF_2} inválido`);
  const ss = planilhaConfiguracao();
  const numero = (v) => Number(somenteDigitos(v)) || 0;
  const empresaPedida = normalizarEspacos(ler(DIAG_ESCRITA.EMPRESA)).toLowerCase();
  const empresa = lerCorpoAbaConfig(ss, ABAS_CONFIG.EMPRESAS)
    .find((l) => numero(l[6]) > 0 && (empresaPedida === '' || normalizarEspacos(l[0]).toLowerCase() === empresaPedida));
  if (!empresa) throw new ConfigError('nenhuma empresa com serviço de consulta na aba Empresas');
  const idEmpresa = normalizarEspacos(empresa[0]).toLowerCase();
  const alerta = lerCorpoAbaConfig(ss, ABAS_CONFIG.ALERTAS)
    .find((l) => normalizarEspacos(l[1]).toLowerCase() === idEmpresa && numero(l[3]) > 0);
  return {
    ...pessoa,
    consulta: { servico: numero(empresa[6]), atendente: numero(empresa[7]) },
    lembrete: alerta ? { servico: numero(alerta[3]), atendente: numero(alerta[4]) } : null,
  };
};

/**
 * Cria, remarca e cancela agendamentos e testa conflitos de CPF × telefone. Cancela tudo no fim.
 * @param {RelatorioDiag} rel
 * @param {ConfigSistema} config
 * @param {string} cid
 * @returns {void}
 */
const testarAgendaEscrita = (rel, config, cid) => {
  rel.linhas.push('— AgendaZap: criar, remarcar, cancelar e conflitos (agenda real, telefone de teste)');
  const d = dadosDoTesteDeEscrita(config);
  rel.info(`pessoa de teste: CPF •••.•••.•••-${d.cpf.slice(-2)}, telefone ${mascararTelefone(d.telefone)}; serviço de consulta ${d.consulta.servico}`);
  /** @type {Array<{rotulo: string, hash: string, id: string, cancelado: boolean}>} */
  const criados = [];
  const prefixo = `diag-${Date.now()}`;
  const registrar = (rota, r, rotulo) => registrarIntegracao(config, {
    cid, instante: Date.now(), sistema: 'AgendaZap', rota, status: r.status, ms: 0, tentativas: 1,
    resultado: `${rotulo}: ${r.resultado}`, erro: r.motivo,
  });
  const criar = (rotulo, par, dataHora, pessoa, chave) => {
    const r = criarAgendamentoAz({
      servico: par.servico, atendente: par.atendente, dataHora, nome: pessoa.nome, telefone: pessoa.telefone, cpf: pessoa.cpf, chave,
    });
    registrar('POST /agendamentos', r, rotulo);
    if (r.resultado === RESULTADOS_AZ.SUCESSO && r.hash && !criados.some((c) => c.hash === r.hash)) {
      criados.push({
        rotulo, hash: r.hash, id: r.id, cancelado: false,
      });
    }
    return r;
  };
  const cancelar = (criado, status) => {
    const r = cancelarAgendamentoAz(criado.hash, status, DIAG_ESCRITA.NOTA);
    registrar('PATCH /editar_agendamento', r, `${criado.rotulo} (${status})`);
    if (r.resultado === RESULTADOS_AZ.SUCESSO) criado.cancelado = true;
    return r;
  };
  const agora = Date.now();
  const janela = [agora + (config.agenda.antecedenciaMinutos * UM_MINUTO_MS), agora + (config.agenda.janelaDias * UM_DIA_MS)];
  try {
    const horarios = proximosHorariosLivres(d.consulta.servico, d.consulta.atendente, janela[0], janela[1], 2);
    if (horarios.length < 2) {
      rel.item('❌', `menos de 2 horários livres na janela (${horarios.length}); nada foi criado`);
      return;
    }
    const pessoa = { nome: d.nome, cpf: d.cpf, telefone: d.telefone };
    const r1 = criar('criar', d.consulta, horarios[0], pessoa, `${prefixo}-1`);
    rel.item(r1.resultado === RESULTADOS_AZ.SUCESSO ? '✅' : '❌', `criar em ${horarios[0]}: ${r1.resultado} (HTTP ${r1.status}) ${r1.motivo}`);
    if (r1.resultado !== RESULTADOS_AZ.SUCESSO) return;
    const r1b = criar('mesma chave de idempotência', d.consulta, horarios[0], pessoa, `${prefixo}-1`);
    rel.item(r1b.id === r1.id ? '✅' : '⚠️', `repetir com a mesma Idempotency-Key: ${r1b.resultado}, ${r1b.id === r1.id ? 'mesmo agendamento' : `id ${r1b.id || '(nenhum)'} diferente`}`);
    const r1c = criar('mesmo horário, outra chave', d.consulta, horarios[0], pessoa, `${prefixo}-1c`);
    rel.item(r1c.resultado === RESULTADOS_AZ.HORARIO ? '✅' : '⚠️', `mesmo horário com outra chave (horário ocupado): ${r1c.resultado} (HTTP ${r1c.status}) ${r1c.motivo}`);
    const r2 = criar('remarcar (novo horário)', d.consulta, horarios[1], pessoa, `${prefixo}-2`);
    rel.item(r2.resultado === RESULTADOS_AZ.SUCESSO ? '✅' : '❌', `remarcar, criando ${horarios[1]} antes: ${r2.resultado} ${r2.motivo}`);
    const antigo = criados.find((c) => c.rotulo === 'criar');
    if (antigo) {
      const rR = cancelar(antigo, 'R');
      rel.item(rR.resultado === RESULTADOS_AZ.SUCESSO ? '✅' : '❌', `cancelar o antigo com R: ${rR.resultado} (HTTP ${rR.status}) ${rR.motivo}`);
    } else {
      rel.item('❌', 'o AgendaZap não devolveu o hash do agendamento criado: não dá para cancelar pela API');
    }
    const novo = criados.find((c) => c.rotulo === 'remarcar (novo horário)');
    if (novo) {
      const rA = cancelar(novo, 'A');
      rel.item(rA.resultado === RESULTADOS_AZ.SUCESSO ? '✅' : '❌', `cancelar com A (colaborador): ${rA.resultado} (HTTP ${rA.status}) ${rA.motivo}`);
    }
    const umLivre = () => proximosHorariosLivres(d.consulta.servico, d.consulta.atendente, janela[0], janela[1], 1);
    const livresA = d.telefone2 ? umLivre() : [];
    if (livresA.length > 0) {
      const livres = livresA;
      const rc = criar('mesmo CPF, outro telefone', d.consulta, livres[0], { ...pessoa, telefone: d.telefone2 }, `${prefixo}-3`);
      rel.item('ℹ️', `conflito: mesmo CPF com outro telefone (${mascararTelefone(d.telefone2)}): ${rc.resultado} (HTTP ${rc.status}) ${rc.motivo}`);
    } else {
      rel.item('⚠️', `conflito CPF × telefone não testado: defina ${DIAG_ESCRITA.TELEFONE_2} (ou não há horário livre)`);
    }
    const livresB = d.cpf2 ? umLivre() : [];
    if (livresB.length > 0) {
      const livres = livresB;
      const rc = criar('mesmo telefone, outro CPF', d.consulta, livres[0], { nome: `${d.nome} (teste 2)`, cpf: d.cpf2, telefone: d.telefone }, `${prefixo}-4`);
      rel.item('ℹ️', `conflito: mesmo telefone com outro CPF: ${rc.resultado} (HTTP ${rc.status}) ${rc.motivo}`);
    } else {
      rel.item('ℹ️', `conflito telefone × CPF não testado (opcional: ${DIAG_ESCRITA.CPF_2})`);
    }
    if (d.lembrete) {
      const livres = proximosHorariosLivres(d.lembrete.servico, d.lembrete.atendente, agora, agora + UM_DIA_MS, 1);
      if (livres.length === 0) {
        rel.item('⚠️', `lembrete: nenhum horário livre hoje no serviço ${d.lembrete.servico} (o serviço abre de manhã)`);
      } else {
        const rl = criar('lembrete', d.lembrete, livres[0], pessoa, `${prefixo}-5`);
        rel.item(rl.resultado === RESULTADOS_AZ.SUCESSO ? '✅' : '❌', `lembrete no serviço ${d.lembrete.servico} às ${livres[0].slice(11)}: ${rl.resultado} ${rl.motivo} (o WhatsApp do lembrete deve chegar)`);
      }
    } else {
      rel.item('⚠️', 'lembrete não testado: falta a linha da empresa na aba Alertas');
    }
  } finally {
    criados.filter((c) => !c.cancelado).forEach((c) => {
      const r = cancelar(c, 'N');
      rel.item(r.resultado === RESULTADOS_AZ.SUCESSO ? '✅' : '❌', `limpeza: cancelar "${c.rotulo}" com N: ${r.resultado} ${r.motivo}`);
    });
    const conferencia = listarAgendamentosAz({ criado_apos: formatarDataHoraAz(agora - (2 * UM_MINUTO_MS)), incluir_cancelados: 'S' });
    if (conferencia === null) {
      rel.item('⚠️', 'não foi possível conferir na lista do AgendaZap que tudo ficou cancelado');
    } else {
      const ativos = criados.filter((c) => conferencia.some((a) => String(a.hash) === c.hash && a.cancelado !== 'S'));
      rel.item(ativos.length === 0 ? '✅' : '❌', ativos.length === 0
        ? `${criados.length} agendamento(s) de teste conferidos como cancelados no AgendaZap`
        : `NÃO cancelados no AgendaZap: ${ativos.map((c) => `${c.rotulo} (id ${c.id})`).join(', ')}. Cancele à mão`);
    }
  }
};

/**
 * Testes de integração (modo teste). Selecione no editor e clique em Executar.
 * @returns {string[]} Relatório.
 */
function testarIntegracoes() {
  const inicio = Date.now();
  const cid = Utilities.getUuid();
  const rel = novoRelatorio();
  rel.linhas.push(`Testes de integração · versão ${VERSAO_BACKEND} · ${formatarInstante(inicio)}`);
  try {
    const config = obterConfig();
    testarAgendaEscrita(rel, config, cid);
  } catch (erro) {
    rel.item('❌', `AgendaZap: ${descreverErroMenu(erro)}`);
    logErroTecnico('testarIntegracoes', 'agenda', erro, { cid });
  }
  [() => diagnosticarValidacaoMevo(rel, diagnosticarPdfsDoDrive(rel)), () => diagnosticarLinkMevo(rel),
    () => diagnosticarLinkMemed(rel), () => diagnosticarOms(rel)].forEach((executar) => {
    try {
      executar();
    } catch (erro) {
      rel.item('❌', descreverErroMenu(erro));
      logErroTecnico('testarIntegracoes', 'leitura', erro, { cid });
    }
  });
  rel.linhas.push(`Concluído em ${Math.round((Date.now() - inicio) / 1000)} s`);
  rel.linhas.forEach((linha) => console.log(linha));
  return rel.linhas;
}
