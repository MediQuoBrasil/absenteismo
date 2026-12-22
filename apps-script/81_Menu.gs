/**
 * @file Menu "Absenteísmo" na planilha de configuração (prompt 13.3).
 *
 * Origem: nf-mediquo/apps-script/81_Menu.gs. Mudou: itens deste produto. Desbloquear CPF e
 * Encerrar sessões entram no Incremento 1, junto do login.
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
 * Registra o uso do menu no log de Eventos (se a configuração permitir).
 * @param {string} acao
 * @param {string} resultado
 * @returns {void}
 */
const registrarUsoDoMenu = (acao, resultado) => {
  const quem = Session.getActiveUser().getEmail() || Session.getEffectiveUser().getEmail() || 'menu da planilha';
  logTecnico('info', 'menu', acao, { resultado });
  try {
    registrarEvento(obterConfig(), {
      cid: Utilities.getUuid(), instante: Date.now(), empresa: '', papel: 'EDITOR', quem, cpfQuem: '',
      evento: `Menu: ${acao}`, resultado,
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
    registrarUsoDoMenu('Recarregar configuração', 'válida');
    SpreadsheetApp.getUi().alert(`Configuração válida. ${removidas} chave(s) de cache limpas${config.teste.ativo ? ' · modo teste ligado' : ''}.`);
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
