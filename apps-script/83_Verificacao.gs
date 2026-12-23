/**
 * @file Verificação do sistema, só leitura (prompt 13.1).
 *
 * Um item por linha, com ✅, ⚠️ ou ❌: configuração (com acessos e, desde o Incremento 2, unidades
 * por empresa; desde o Incremento 3, serviço da consulta por empresa, médica da orientação e a última
 * reconciliação; desde o Incremento 4, o lembrete de cada empresa, o gatilho dos lembretes e a fila
 * de hoje), Script Properties, gatilhos, planilhas e
 * pastas, AgendaZap (só GET), fila, cancelamentos pendentes, avisos, pausas, modo teste, versão
 * publicada e funções de entrada (para achar um `.gs` que ficou de fora na colagem).
 */

/**
 * Funções que o runtime, o menu ou o editor chamam pelo nome.
 * @type {ReadonlyArray<string>}
 */
const FUNCOES_DE_ENTRADA = Object.freeze([
  'doGet', 'doPost', 'onOpen', 'instalarSistema', 'atualizarSistema', 'verificarSistema', 'testarTudo',
  'testarIntegracoes', 'diagnosticarIntegracoes', 'aoMudarConfiguracao', 'gatilhoDiario', 'gatilhoReconciliacao',
  'gatilhoLembretes', 'gatilhoAutenticidade', 'rastrearCaso', 'simularLembretesDeHoje',
  'menuAtualizarSistema', 'menuRecarregarConfiguracao', 'menuRodarTestes', 'menuVerificarSistema',
  'menuDiagnosticarIntegracoes', 'menuAlternarPausaLembretes', 'menuAlternarPausaReconciliacao',
  'menuDesbloquearCpf', 'menuEncerrarSessoes', 'conferirProducao', 'menuConferirProducao',
]);

/**
 * Uma função de cada arquivo `.gs`: se faltar, o arquivo ficou de fora na colagem.
 * `typeof` de um nome não declarado devolve 'undefined' sem lançar.
 * @type {ReadonlyArray<[string, () => string]>}
 */
const SENTINELAS_DE_ARQUIVO = Object.freeze([
  ['00_Config', () => typeof obterConfig],
  ['01_Cache', () => typeof cacheLerVarios],
  ['02_Lock', () => typeof comLockDoScript],
  ['03_Http', () => typeof tratarRequisicao],
  ['04_Erros', () => typeof ErroApp],
  ['05_Texto', () => typeof celularValido],
  ['06_Cripto', () => typeof sha256Hex],
  ['07_ModoTeste', () => typeof idsDoModo],
  ['08_Estado', () => typeof lerTabela],
  ['09_Escopo', () => typeof lerComEscopo],
  ['10_Acessos', () => typeof lerAcessosConfig],
  ['11_Auth', () => typeof exigirSessao],
  ['12_Bloqueio', () => typeof contarTentativa],
  ['13_Sessao', () => typeof lerSessao],
  ['14_Empresas', () => typeof temaDaEmpresa],
  ['20_Colaboradores', () => typeof buscarColaboradorParaLogin],
  ['21_Importacao', () => typeof classificarImportacao],
  ['30_Casos', () => typeof aplicarEvento],
  ['31_Envio', () => typeof acaoColabEnviarPdf],
  ['32_Leitura', () => typeof acaoColabRegistrarLeitura],
  ['33_Autenticidade', () => typeof combinarAutenticidade],
  ['34_MedicosMediQuo', () => typeof lerMedicosConfig],
  ['35_Plataformas', () => typeof reconhecerLink],
  ['36_RegrasAtestado', () => typeof REGRAS_ATESTADO],
  ['37_AcoesCaso', () => typeof acaoCasoTipo],
  ['38_ConferenciaMedica', () => typeof valoresEfetivosDoCaso],
  ['40_Drive', () => typeof salvarDocumentoDoCaso],
  ['41_Parecer', () => typeof htmlDoParecer],
  ['42_Abertura', () => typeof acaoGestaoArquivo],
  ['50_Fila', () => typeof lerFilaDoDia],
  ['51_AgendaZap', () => typeof chamarAgendaZap],
  ['52_Lembretes', () => typeof planejarLembretes],
  ['53_Agenda', () => typeof acaoColabAgendar],
  ['54_Reconciliacao', () => typeof planejarReconciliacao],
  ['60_Avisos', () => typeof gravarAvisos],
  ['61_Painel', () => typeof montarListaDaEmpresa],
  ['62_LinhaBase', () => typeof lerLinhaBaseConfig],
  ['70_LogNegocio', () => typeof registrarEvento],
  ['71_LogTecnico', () => typeof logTecnico],
  ['72_LogCliente', () => typeof acaoLogCliente],
  ['80_Gatilhos', () => typeof sincronizarGatilhos],
  ['81_Menu', () => typeof descreverErroMenu],
  ['82_Instalacao', () => typeof garantirPlanilhasDeLogs],
  ['83_Verificacao', () => typeof verificarSistemaComResultado],
  ['84_Versao', () => typeof compararVersoes],
  ['85_Producao', () => typeof conferenciaDeProducao],
  ['90_Testes', () => typeof executarTestes],
  ['91_TestesIntegracao', () => typeof testarAgendaEscrita],
  ['92_Suporte', () => typeof montarLinhaDoTempo],
  ['93_Diagnostico', () => typeof diagnosticarAgendaZap],
  ['94_Cid11', () => typeof chamarOms],
  ['95_TestesLeitura', () => typeof testesIncremento5],
  ['96_TestesMedica', () => typeof testesIncremento6],
  ['97_TestesPainel', () => typeof testesIncremento7],
  ['98_TestesAceite', () => typeof testesIncremento8],
]);

/**
 * @typedef {Object} ResultadoVerificacao
 * @property {string[]} linhas
 * @property {boolean} temErro
 */

/**
 * Funções e arquivos ausentes (pura sobre o ambiente).
 * @returns {{funcoes: string[], arquivos: string[]}}
 */
const conferirFuncoesEArquivos = () => ({
  funcoes: FUNCOES_DE_ENTRADA.filter((nome) => typeof globalThis[nome] !== 'function'),
  arquivos: SENTINELAS_DE_ARQUIVO.filter(([, sentinela]) => sentinela() === 'undefined').map(([arquivo]) => arquivo),
});

/**
 * Confere as abas de uma planilha de Estado (presença e cabeçalho).
 * @param {GoogleAppsScript.Spreadsheet.Spreadsheet} ss
 * @returns {string[]} Abas com problema.
 */
const conferirAbasEstado = (ss) => Object.keys(CABECALHOS_ESTADO).filter((nome) => {
  const aba = ss.getSheetByName(nome);
  if (!aba) return true;
  const cabecalho = CABECALHOS_ESTADO[nome];
  const atual = aba.getRange(1, 1, 1, cabecalho.length).getDisplayValues()[0];
  return atual.some((celula, i) => celula !== cabecalho[i]);
});

/**
 * Resumo dos acessos de equipe (pura): quantos por papel, falta de admin e quem da médica ou do
 * admin está sem código (pelo ID da linha, sem nome nem CPF).
 * @param {ConfigSistema} config
 * @returns {Array<[string, string]>}
 */
const linhasDosAcessos = (config) => {
  const ativos = config.acessos.filter((a) => a.ativo);
  const contar = (papel) => ativos.filter((a) => a.papel === papel).length;
  const semCodigo = ativos.filter((a) => a.papel !== PAPEIS.RH && a.codigo === '').map((a) => a.id);
  const linhas = [['✅', `Acessos ativos: ${contar(PAPEIS.RH)} RH, ${contar(PAPEIS.MEDICA)} médica, ${contar(PAPEIS.ADMIN)} admin`]];
  if (contar(PAPEIS.ADMIN) === 0) linhas.push(['⚠️', 'Nenhum admin ativo na aba Acessos: ninguém desbloqueia CPF pelo site']);
  if (semCodigo.length > 0) linhas.push(['⚠️', `Médica ou admin sem código de acesso (recomendado gerar): ${semCodigo.join(', ')}`]);
  return linhas;
};

/**
 * Unidades ativas por empresa ativa (pura). Empresa ativa sem unidade ativa é ⚠️: o cadastro recusa
 * todas as linhas dela.
 * @param {ConfigSistema} config
 * @returns {Array<[string, string]>}
 */
const linhasDasUnidades = (config) => {
  const ativas = Object.values(config.empresas).filter((e) => e.ativa);
  const contagem = ativas.map((e) => [e, unidadesDaEmpresa(config, e.id).filter((u) => u.ativa).length]);
  const semUnidade = contagem.filter(([, n]) => n === 0).map(([e]) => e.id);
  const linhas = [['✅', `Unidades ativas: ${contagem.map(([e, n]) => `${e.id} ${n}`).join(', ') || 'nenhuma empresa ativa'}`]];
  if (semUnidade.length > 0) linhas.push(['⚠️', `Empresa sem unidade ativa na aba Unidades (o cadastro recusa todas as linhas): ${semUnidade.join(', ')}`]);
  return linhas;
};

/**
 * Agenda (pura): médica para a orientação da consulta e última reconciliação.
 * @param {ConfigSistema} config
 * @param {number|null} ultimaReconciliacao ms, ou `null` se nunca rodou.
 * @param {number} agora
 * @returns {Array<[string, string]>}
 */
const linhasDaAgenda = (config, ultimaReconciliacao, agora) => {
  const linhas = [];
  const medica = nomeDaMedica(config);
  linhas.push(medica ? ['✅', 'Médica da orientação da consulta: primeiro acesso de médica ativo'] : ['⚠️', 'Nenhum acesso de médica ativo: a orientação da consulta sai sem o nome dela']);
  if (config.pausas.reconciliacao) return linhas;
  if (ultimaReconciliacao === null) linhas.push(['⚠️', 'Reconciliação com o AgendaZap ainda não rodou (gatilho de 10 min)']);
  else if (agora - ultimaReconciliacao > RECONCILIACAO.ATRASO_AVISO_MS) {
    linhas.push(['⚠️', `Reconciliação com o AgendaZap parada há ${Math.round((agora - ultimaReconciliacao) / 60000)} min`]);
  } else linhas.push(['✅', `Reconciliação com o AgendaZap: última há ${Math.round((agora - ultimaReconciliacao) / 60000)} min`]);
  return linhas;
};

/**
 * Executa a verificação e devolve as linhas.
 * @returns {ResultadoVerificacao}
 */
const verificarSistemaComResultado = () => {
  const linhas = [];
  const item = (simbolo, texto) => linhas.push(`${simbolo} ${texto}`);
  const tentar = (rotulo, executar) => {
    try {
      executar();
    } catch (erro) {
      item('❌', `${rotulo}: ${erro instanceof ConfigError ? erro.message : 'falha inesperada (ver Execuções)'}`);
      logErroTecnico('verificar', rotulo, erro);
    }
  };

  const ausentes = conferirFuncoesEArquivos();
  if (ausentes.arquivos.length === 0 && ausentes.funcoes.length === 0) {
    item('✅', `Funções de entrada e os ${SENTINELAS_DE_ARQUIVO.length} arquivos .gs presentes`);
  } else {
    if (ausentes.arquivos.length > 0) item('❌', `Arquivo(s) .gs faltando: ${ausentes.arquivos.join(', ')}`);
    if (ausentes.funcoes.length > 0) item('❌', `Função(ões) de entrada faltando: ${ausentes.funcoes.join(', ')}`);
  }

  const props = PropertiesService.getScriptProperties();
  item(props.getProperty(PROPRIEDADES.AGENDAZAP) ? '✅' : '❌', `Propriedade ${PROPRIEDADES.AGENDAZAP}`);
  item(props.getProperty(PROPRIEDADES.PEPPER) ? '✅' : '❌', `Propriedade ${PROPRIEDADES.PEPPER}`);
  item(props.getProperty(PROPRIEDADES.OMS_ID) && props.getProperty(PROPRIEDADES.OMS_SEGREDO) ? '✅' : '⚠️',
    `Propriedades ${PROPRIEDADES.OMS_ID} e ${PROPRIEDADES.OMS_SEGREDO} (tabela CID-11)`);

  tentar('Gatilhos', () => {
    const plano = planejarGatilhos(lerGatilhosExistentes(), GATILHOS_ESPERADOS, planilhaConfiguracao().getId());
    if (plano.criar.length > 0) item('❌', `Gatilhos faltando: ${plano.criar.map((g) => g.handler).join(', ')} (rode instalarSistema)`);
    else if (plano.remover.length > 0) item('⚠️', `${plano.remover.length} gatilho(s) a mais (rode instalarSistema para remover)`);
    else item('✅', `Gatilhos: ${GATILHOS_ESPERADOS.map((g) => g.handler).join(', ')}`);
  });

  let config = null;
  tentar('Configuração', () => {
    config = obterConfig();
    item('✅', `Configuração válida · ${Object.keys(config.enderecos).length} endereço(s) de empresa ativa`);
  });

  if (config !== null) {
    const cfg = config;
    if (cfg.teste.ativo) item('⚠️', `Modo teste ligado (telefones: ${cfg.teste.telefones.map(mascararTelefone).join(', ')})`);
    if (cfg.pausas.lembretes) item('⚠️', 'Lembretes pausados');
    if (cfg.pausas.reconciliacao) item('⚠️', 'Reconciliação pausada');
    cfg.avisos.forEach((aviso) => item('⚠️', aviso));
    linhasDosAcessos(cfg).forEach(([simbolo, texto]) => item(simbolo, texto));
    linhasDasUnidades(cfg).forEach(([simbolo, texto]) => item(simbolo, texto));
    const medicos = (cfg.medicos || []).length;
    item(medicos > 0 ? '✅' : '⚠️', medicos > 0 ? `Médicos MediQuo: ${medicos} na aba` : 'Aba Médicos MediQuo vazia: todo atestado sai "Não" ou "Não identificado"');
    const tentativas = lerTentativasPendentes().length;
    item(tentativas > 0 ? '⚠️' : '✅', `Validações na plataforma esperando nova tentativa: ${tentativas}`);
    const ultima = Number(props.getProperty(RECONCILIACAO.PROP_ULTIMA)) || null;
    linhasDaAgenda(cfg, ultima, Date.now()).forEach(([simbolo, texto]) => item(simbolo, texto));

    tentar('Planilha de Estado', () => {
      const problemas = conferirAbasEstado(planilhaEstado(cfg));
      if (problemas.length > 0) item('⚠️', `Estado: abas a preparar (${problemas.join(', ')}); rode instalarSistema`);
      else item('✅', `Planilha de Estado do modo ${cfg.teste.ativo ? 'teste' : 'produção'} com as ${Object.keys(CABECALHOS_ESTADO).length} abas`);
    });
    tentar('Planilha de logs', () => {
      const ano = partesLocais(Date.now()).ano;
      const id = idLogsDoAno(cfg, ano);
      if (id === null) {
        item('❌', `Planilha de logs de ${ano} não existe (rode instalarSistema)`);
        return;
      }
      abrirPlanilhaConfigurada(id, `logs ${ano}`);
      item('✅', `Planilha de logs de ${ano} acessível`);
    });
    tentar('Fila e agendamentos', () => {
      const agora = Date.now();
      const todas = { empresa: ESCOPO_TODAS };
      const fila = lerComEscopo(cfg, ABAS_ESTADO.FILA, todas).map(itemFilaDaLinha);
      const ultima = Number(props.getProperty(LEMBRETES.PROP_ULTIMA_EXECUCAO)) || null;
      linhasDosLembretes(cfg, fila, ultima, agora).forEach(([simbolo, texto]) => item(simbolo, texto));
      const pendentes = lerComEscopo(cfg, ABAS_ESTADO.AGENDAMENTOS, todas).filter((l) => String(l.valores[11] ?? '') !== '');
      item(pendentes.length > 0 ? '⚠️' : '✅', `Cancelamentos pendentes no AgendaZap: ${pendentes.length}`);
      const avisos = lerComEscopo(cfg, ABAS_ESTADO.AVISOS, todas).filter((l) => l.valores[8] === 'ABERTO');
      item(avisos.length > 0 ? '⚠️' : '✅', `Avisos abertos: ${avisos.length}`);
    });
    tentar('Versão', () => {
      const r = compararVersoes(VERSAO_BACKEND, cfg.webAppUrl ? consultarVersaoPublicada(cfg.webAppUrl) : null);
      item(r.simbolo, r.texto);
    });
  }

  if (props.getProperty(PROPRIEDADES.AGENDAZAP)) {
    tentar('AgendaZap', () => {
      const r = chamarAgendaZap('get', '/lista_servicos');
      item(r.status === 200 ? '✅' : '❌', `AgendaZap respondendo (GET /lista_servicos: HTTP ${r.status}, ${r.ms} ms)`);
    });
  }
  return { linhas, temErro: linhas.some((l) => l.startsWith('❌')) };
};

/**
 * Verificação pelo editor ou pelo menu. Selecione no editor e clique em Executar.
 * @returns {string[]}
 */
function verificarSistema() {
  const { linhas } = verificarSistemaComResultado();
  linhas.forEach((linha) => console.log(linha));
  return linhas;
}
