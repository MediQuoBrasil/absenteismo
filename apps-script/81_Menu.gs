/**
 * @file Menu "Absenteísmo" na planilha de configuração (prompt 13.3).
 *
 * Origem: nf-mediquo/apps-script/81_Menu.gs. Mudou: itens deste produto; Desbloquear CPF (os dois
 * escopos, para quando o próprio admin está bloqueado) e Encerrar sessões (de uma empresa ou de uma
 * pessoa) desde o Incremento 1.
 *
 * Só quem edita a planilha vê o menu. Cada ação fica no log de Eventos com o e-mail de quem clicou.
 * Handlers são `function` porque o runtime os procura pelo nome.
 */

/**
 * Gatilho simples: monta o menu ao abrir a planilha.
 * @returns {void}
 */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('Absenteísmo')
    .addItem('Atualizar sistema', 'menuAtualizarSistema')
    .addItem('Recarregar configuração', 'menuRecarregarConfiguracao')
    .addItem('Rodar testes', 'menuRodarTestes')
    .addItem('Verificar sistema', 'menuVerificarSistema')
    .addItem('Diagnosticar integrações', 'menuDiagnosticarIntegracoes')
    .addItem('Conferir virada para produção', 'menuConferirProducao')
    .addSeparator()
    .addItem('Desbloquear CPF…', 'menuDesbloquearCpf')
    .addItem('Encerrar sessões…', 'menuEncerrarSessoes')
    .addSeparator()
    .addItem('Pausar ou retomar lembretes', 'menuAlternarPausaLembretes')
    .addItem('Pausar ou retomar reconciliação', 'menuAlternarPausaReconciliacao')
    .addToUi();
}

/**
 * Mensagem segura para a pessoa que editou a planilha.
 * @param {unknown} erro
 * @returns {string}
 */
const descreverErroMenu = (erro) => (erro instanceof ConfigError ? erro.message : 'falha inesperada (ver Execuções)');

/**
 * E-mail de quem clicou no menu.
 * @returns {string}
 */
const quemUsaOMenu = () => Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail() || 'menu da planilha';

/**
 * Registra o uso do menu no log de Eventos (se a configuração permitir).
 * @param {string} acao
 * @param {string} resultado
 * @param {string} [cpf] CPF de quem a ação atingiu (log em texto claro, decisão tomada).
 * @returns {void}
 */
const registrarUsoDoMenu = (acao, resultado, cpf = '') => {
  const quem = quemUsaOMenu();
  logTecnico('info', 'menu', acao, { resultado });
  try {
    registrarEvento(obterConfig(), {
      cid: Utilities.getUuid(),
      instante: Date.now(),
      empresa: '',
      papel: 'EDITOR',
      quem,
      cpfQuem: '',
      evento: `Menu: ${acao}`,
      cpfColaborador: cpf,
      resultado,
    });
  } catch (erro) {
    logErroTecnico('menu', 'uso do menu sem registro de evento', erro, { acao });
  }
};

/**
 * Mostra linhas longas num alerta (o Sheets corta textos muito grandes).
 * @param {string} titulo
 * @param {string[]} linhas
 * @returns {void}
 */
const alertarLinhas = (titulo, linhas) => {
  const texto = linhas.join('\n');
  SpreadsheetApp.getUi().alert(titulo, texto.length > 3500 ? `${texto.slice(0, 3500)}\n… (resto em Execuções)` : texto,
    SpreadsheetApp.getUi().ButtonSet.OK);
};

/** @returns {void} */
function menuAtualizarSistema() {
  const linhas = atualizarSistema();
  registrarUsoDoMenu('Atualizar sistema', linhas[linhas.length - 1]);
  alertarLinhas('Atualizar sistema', linhas);
}

/** @returns {void} */
function menuRecarregarConfiguracao() {
  try {
    const removidas = limparCachesDoSistema();
    const config = obterConfig();
    esquecerSessoesNoCache(config);
    esquecerEstadosDeColaboradorNoCache(config);
    registrarUsoDoMenu('Recarregar configuração', 'válida');
    const avisos = config.avisos.length > 0 ? `\n\n⚠️ ${config.avisos.join('\n⚠️ ')}` : '';
    SpreadsheetApp.getUi().alert(`Configuração válida. ${removidas} chave(s) de cache limpas${config.teste.ativo ? ' · modo teste ligado' : ''}.${avisos}`);
  } catch (erro) {
    logErroTecnico('menu', 'recarregar configuração', erro);
    registrarUsoDoMenu('Recarregar configuração', 'inválida');
    SpreadsheetApp.getUi().alert(`Configuração inválida: ${descreverErroMenu(erro)}`);
  }
}

/** @returns {void} */
function menuRodarTestes() {
  const r = executarTestes();
  registrarUsoDoMenu('Rodar testes', r.resumo);
  alertarLinhas('Testes', [`${r.falhas.length === 0 ? '✅' : '❌'} ${r.resumo}`,
    ...r.falhas.map((f) => `❌ [${f.suite}] ${f.caso} → ${f.erro}`)]);
}

/** @returns {void} */
function menuVerificarSistema() {
  const { linhas, temErro } = verificarSistemaComResultado();
  registrarUsoDoMenu('Verificar sistema', temErro ? 'com ❌' : 'sem ❌');
  alertarLinhas('Verificar sistema', linhas);
}

/** @returns {void} */
function menuConferirProducao() {
  const { linhas, pronto } = conferirProducaoComResultado();
  registrarUsoDoMenu('Conferir virada para produção', pronto ? 'Pronto' : 'Pendente');
  alertarLinhas('Virada para produção', linhas);
}

/** @returns {void} */
function menuDiagnosticarIntegracoes() {
  const linhas = diagnosticarIntegracoes();
  registrarUsoDoMenu('Diagnosticar integrações', `${linhas.length} linha(s)`);
  alertarLinhas('Diagnóstico das integrações', linhas);
}

/**
 * Alterna um parâmetro de pausa, com confirmação.
 * @param {string} chave
 * @param {string} rotulo
 * @returns {void}
 */
const alternarPausa = (chave, rotulo) => {
  const ui = SpreadsheetApp.getUi();
  try {
    const pausado = normalizarEspacos(lerParametrosBrutos()[chave]).toLowerCase() === 'sim';
    const pergunta = pausado ? `${rotulo} estão PAUSADOS. Retomar agora?` : `${rotulo} estão ativos. Pausar agora?`;
    if (ui.alert(rotulo, pergunta, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
    gravarParametro(chave, pausado ? 'nao' : 'sim');
    registrarUsoDoMenu(`${pausado ? 'Retomar' : 'Pausar'} ${rotulo.toLowerCase()}`, 'feito');
    ui.alert(pausado ? `${rotulo} retomados.` : `${rotulo} pausados. Vale na hora.`);
  } catch (erro) {
    logErroTecnico('menu', `alternar ${chave}`, erro);
    ui.alert(`Não foi possível mudar: ${descreverErroMenu(erro)}`);
  }
};

/** @returns {void} */
function menuAlternarPausaLembretes() {
  alternarPausa(CHAVES_CONFIG.pausaLembretes, 'Lembretes');
}

/** @returns {void} */
function menuAlternarPausaReconciliacao() {
  alternarPausa(CHAVES_CONFIG.pausaReconciliacao, 'Reconciliação e cancelamentos');
}

/**
 * Pede um texto num prompt; `null` se cancelado.
 * @param {string} titulo
 * @param {string} pergunta
 * @returns {string|null}
 */
const perguntarNoMenu = (titulo, pergunta) => {
  const ui = SpreadsheetApp.getUi();
  const resposta = ui.prompt(titulo, pergunta, ui.ButtonSet.OK_CANCEL);
  return resposta.getSelectedButton() === ui.Button.OK ? resposta.getResponseText() : null;
};

/**
 * Pede um CPF e desbloqueia os dois escopos (colaborador e equipe). É o caminho quando o próprio
 * admin está bloqueado.
 * @returns {void}
 */
function menuDesbloquearCpf() {
  const ui = SpreadsheetApp.getUi();
  const texto = perguntarNoMenu('Desbloquear CPF', 'CPF (com ou sem pontuação):');
  if (texto === null) return;
  const cpf = normalizarCpf(texto);
  if (!cpfValido(cpf)) {
    ui.alert('CPF inválido.');
    return;
  }
  try {
    const feitos = desbloquear(obterConfig(), (r) => r.chave.startsWith(`${cpf}|`), quemUsaOMenu(), Date.now());
    const escopos = feitos.map((r) => (r.chave.endsWith(ESCOPOS_BLOQUEIO.COLAB) ? 'colaborador' : 'equipe'));
    registrarUsoDoMenu('Desbloquear CPF', feitos.length > 0 ? `desbloqueado (${escopos.join(', ')})` : 'não estava bloqueado', cpf);
    ui.alert(feitos.length > 0 ? `CPF desbloqueado (${escopos.join(' e ')}).` : 'Esse CPF não está bloqueado.');
  } catch (erro) {
    logErroTecnico('menu', 'desbloquear CPF', erro);
    ui.alert(`Não foi possível desbloquear: ${descreverErroMenu(erro)}`);
  }
}

/**
 * Filtro das sessões de uma pessoa pelo CPF: acessos de equipe com esse CPF e o colaborador dele.
 * @param {ConfigSistema} config
 * @param {string} cpf
 * @returns {(sessao: Sessao) => boolean}
 */
const filtroSessoesDoCpf = (config, cpf) => {
  const acessos = new Set(config.acessos.filter((a) => a.cpf === cpf).map((a) => `${a.papel}|${a.id}`));
  const colaboradores = new Set(lerComEscopo(config, ABAS_ESTADO.COLABORADORES, { empresa: ESCOPO_TODAS })
    .filter((l) => normalizarCpf(l.valores[2]) === cpf).map((l) => String(l.valores[0])));
  return (s) => (s.papel === PAPEIS.COLABORADOR ? colaboradores.has(s.pessoa) : acessos.has(`${s.papel}|${s.pessoa}`));
};

/**
 * Pede o ID de uma empresa (encerra colaboradores e RH dela) ou o CPF de uma pessoa e encerra as
 * sessões abertas na hora.
 * @returns {void}
 */
function menuEncerrarSessoes() {
  const ui = SpreadsheetApp.getUi();
  const texto = perguntarNoMenu('Encerrar sessões', 'ID da empresa (encerra colaboradores e RH dela) ou CPF de uma pessoa:');
  if (texto === null) return;
  try {
    const config = obterConfig();
    const id = normalizarEspacos(texto).toLowerCase();
    const cpf = normalizarCpf(texto);
    let filtro = null;
    let alvo = '';
    if (config.empresas[id]) {
      filtro = (s) => s.empresa === id;
      alvo = `empresa ${config.empresas[id].nome}`;
    } else if (cpfValido(cpf)) {
      filtro = filtroSessoesDoCpf(config, cpf);
      alvo = `CPF ${mascararCpf(cpf)}`;
    } else {
      ui.alert('Não é o ID de uma empresa da aba Empresas nem um CPF válido.');
      return;
    }
    if (ui.alert('Encerrar sessões', `Encerrar agora todas as sessões abertas de ${alvo}?`, ui.ButtonSet.YES_NO) !== ui.Button.YES) return;
    const encerradas = encerrarSessoes(config, filtro, { por: quemUsaOMenu(), motivo: 'Encerrada pelo menu', instante: Date.now() });
    registrarUsoDoMenu('Encerrar sessões', `${alvo}: ${encerradas.length} encerrada(s)`, cpfValido(cpf) ? cpf : '');
    ui.alert(`${encerradas.length} sessão(ões) encerrada(s).`);
  } catch (erro) {
    logErroTecnico('menu', 'encerrar sessões', erro);
    ui.alert(`Não foi possível encerrar: ${descreverErroMenu(erro)}`);
  }
}
