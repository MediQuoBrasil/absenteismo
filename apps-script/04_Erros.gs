/**
 * @file Erros de domínio (Apps Script).
 *
 * Origem: nf-mediquo/apps-script/04_Erros.gs. Mudou: classe `ErroApp` e só os códigos deste
 * produto (Incremento 0, mais login, bloqueio e registro inexistente a partir do Incremento 1, e
 * dados do cadastro e inativação recusada a partir do Incremento 2).
 *
 * As classes ficam todas neste arquivo porque `extends` exige a classe-base já avaliada no
 * carregamento, e o Apps Script avalia os arquivos em ordem.
 * `mensagemUsuario` é sempre segura para exibir; `message` é só para log.
 */

/**
 * Códigos de erro devolvidos ao navegador no campo `codigo`.
 * @readonly
 * @enum {string}
 */
const CODIGOS_ERRO = Object.freeze({
  CONFIG_INVALIDA: 'CONFIG_INVALIDA',
  REQUISICAO_INVALIDA: 'REQUISICAO_INVALIDA',
  ACAO_DESCONHECIDA: 'ACAO_DESCONHECIDA',
  NAO_AUTORIZADO: 'NAO_AUTORIZADO',
  SESSAO_INVALIDA: 'SESSAO_INVALIDA',
  CREDENCIAL_INVALIDA: 'CREDENCIAL_INVALIDA',
  BLOQUEADO: 'BLOQUEADO',
  NAO_ENCONTRADO: 'NAO_ENCONTRADO',
  LOCK_INDISPONIVEL: 'LOCK_INDISPONIVEL',
  LIMITE_REGISTROS: 'LIMITE_REGISTROS',
  ESCOPO_INVALIDO: 'ESCOPO_INVALIDO',
  DADOS_INVALIDOS: 'DADOS_INVALIDOS',
  INATIVACAO_RECUSADA: 'INATIVACAO_RECUSADA',
  ERRO_INTERNO: 'ERRO_INTERNO',
});

/** @type {Readonly<Record<string, string>>} */
const MENSAGENS_USUARIO = Object.freeze({
  [CODIGOS_ERRO.CONFIG_INVALIDA]: 'Sistema temporariamente indisponível.',
  [CODIGOS_ERRO.REQUISICAO_INVALIDA]: 'Requisição inválida.',
  [CODIGOS_ERRO.ACAO_DESCONHECIDA]: 'Requisição inválida.',
  [CODIGOS_ERRO.NAO_AUTORIZADO]: 'Requisição não autorizada.',
  [CODIGOS_ERRO.SESSAO_INVALIDA]: 'Sua sessão terminou. Entre novamente.',
  [CODIGOS_ERRO.CREDENCIAL_INVALIDA]: 'Não foi possível entrar. Confira os dados e tente de novo.',
  [CODIGOS_ERRO.BLOQUEADO]: 'Acesso bloqueado depois de 3 tentativas erradas.',
  [CODIGOS_ERRO.NAO_ENCONTRADO]: 'Registro não encontrado.',
  [CODIGOS_ERRO.LOCK_INDISPONIVEL]: 'Sistema ocupado. Tente novamente em instantes.',
  [CODIGOS_ERRO.LIMITE_REGISTROS]: 'Muitas tentativas seguidas. Aguarde alguns minutos.',
  [CODIGOS_ERRO.ESCOPO_INVALIDO]: 'Falha inesperada. Tente novamente.',
  [CODIGOS_ERRO.DADOS_INVALIDOS]: 'Confira os campos destacados.',
  [CODIGOS_ERRO.INATIVACAO_RECUSADA]: 'Não é possível inativar: há um atestado em andamento (falta agendar ou consulta marcada). Conclua o trâmite antes; se for indispensável, peça à MediQuo para encerrar o caso.',
  [CODIGOS_ERRO.ERRO_INTERNO]: 'Falha inesperada. Tente novamente.',
});

/**
 * Erro de domínio. Código desconhecido vira ERRO_INTERNO (nunca fail open).
 */
class ErroApp extends Error {
  /**
   * @param {string} codigo            Um dos CODIGOS_ERRO.
   * @param {string} [mensagemInterna] Detalhe técnico, só para log.
   * @param {unknown} [detalhes]       Dados seguros devolvidos ao navegador junto do erro.
   */
  constructor(codigo, mensagemInterna, detalhes) {
    super(mensagemInterna || codigo);
    this.name = 'ErroApp';
    const conhecido = Object.prototype.hasOwnProperty.call(MENSAGENS_USUARIO, codigo);
    /** @type {string} */
    this.codigo = conhecido ? codigo : CODIGOS_ERRO.ERRO_INTERNO;
    /** @type {string} */
    this.mensagemUsuario = MENSAGENS_USUARIO[this.codigo];
    /** @type {unknown} */
    this.detalhes = detalhes;
  }
}

/**
 * Configuração ausente ou inválida. A operação para; nunca há valor padrão silencioso.
 */
class ConfigError extends ErroApp {
  /**
   * @param {string} mensagemInterna Qual chave/valor está inválido (para log técnico).
   */
  constructor(mensagemInterna) {
    super(CODIGOS_ERRO.CONFIG_INVALIDA, mensagemInterna);
    this.name = 'ConfigError';
  }
}
