/**
 * @file Login das quatro frentes, abertura da página e sessão nas ações (prompt, seção 4; D3, D12, D22, D28).
 *
 * Origem: nf-mediquo/apps-script/11_Auth.gs. Mudou: credencial em campos próprios (CPF, nascimento e,
 * só na equipe, código de acesso), sem "Quem está acessando?", papel e empresa na sessão, bloqueio
 * por escopo e a sessão presa ao endereço: o token do colaborador ou do RH de uma empresa, usado no
 * endereço da outra, recebe o mesmo erro de sessão inválida.
 *
 * Colaborador: CPF + nascimento, no endereço de colaborador da própria empresa.
 * RH: CPF + nascimento + código (se tiver), no endereço de RH da própria empresa.
 * Médica (`/saude/`) e admin (`/admin/`): CPF + nascimento + código (se tiver), sem endereço.
 * CPF que não pertence à tela: mesma mensagem de credencial errada, sem contar tentativa.
 * CPF da tela: tentativa contada sob lock; 3 falhas seguidas bloqueiam (12_Bloqueio.gs).
 *
 * Incremento 3: o login e a abertura do colaborador já devolvem o estado da tela dele (histórico,
 * pendência, consulta marcada e relógio do servidor), numa chamada só (prompt 12).
 *
 * Papel, empresa e pessoa vêm sempre da sessão no servidor (13_Sessao.gs). A chamada não reconfere
 * o cadastro (D3); as sessões de equipe são conferidas com a aba Acessos já em memória (custo zero),
 * e mudanças lá também as encerram pelo gatilho da configuração.
 */

/**
 * Exigência de sessão de uma ação (03_Http.gs).
 * @readonly
 * @enum {string}
 */
const REQUISITOS = Object.freeze({
  QUALQUER: 'qualquer',
  COLABORADOR: 'colaborador',
  GESTAO: 'gestao',
  MEDICA: 'medica',
  MEDICA_ADMIN: 'medicaAdmin',
  ADMIN: 'admin',
  EQUIPE: 'equipe',
});

/**
 * Frentes da equipe → papel exigido (valores de PAPEIS, escritos aqui porque o Apps Script avalia
 * os arquivos em ordem e uma constante de outro arquivo pode ainda não existir no carregamento).
 * @type {Readonly<Record<string, string>>}
 */
const FRENTES_EQUIPE = Object.freeze({ rh: 'RH', saude: 'MEDICA', admin: 'ADMIN' });

/**
 * Página de cada papel (para conferir a sessão na abertura).
 * @type {Readonly<Record<string, string>>}
 */
const FRENTE_DO_PAPEL = Object.freeze({
  COLABORADOR: 'colaborador', RH: 'rh', MEDICA: 'saude', ADMIN: 'admin',
});

/**
 * @typedef {Object} CredencialColab
 * @property {string} cpf
 * @property {string} nascimento `aaaa-mm-dd`.
 */

/**
 * @typedef {Object} CredencialEquipe
 * @property {string} frente      'rh', 'saude' ou 'admin'.
 * @property {string} papel
 * @property {string} cpf
 * @property {string} nascimento
 * @property {string} codigo      Dígitos ou ''.
 */

/**
 * @typedef {ContextoAcao & {sessao: Sessao, config: ConfigSistema}} ContextoAutenticado
 */

/**
 * @typedef {Object} EstadoSessao
 * @property {string} papel
 * @property {string} nome          Colaborador: primeiro nome.
 * @property {number|null} expiraEm
 * @property {string} [aparencia]   RH.
 * @property {boolean} [temaEmpresa] RH: o tema da empresa está configurado.
 * @property {Array<{nome: string, ativa: boolean}>} [unidades] RH: unidades da empresa (cadastro e filtros).
 * @property {Array<Record<string, unknown>>} [empresas] Admin (cada uma com as unidades).
 * @property {EstadoColaborador} [colab]  Colaborador: o que a primeira tela precisa (sem dado de saúde).
 */

/* ───────────────────────── Regras (puras) ───────────────────────── */

/**
 * @param {Record<string, unknown>} dados
 * @returns {CredencialColab}
 * @throws {ErroApp} REQUISICAO_INVALIDA (formato; o navegador já confere antes).
 */
const lerCredencialColab = (dados) => {
  const cpf = typeof dados.cpf === 'string' ? dados.cpf : '';
  const nascimento = typeof dados.nascimento === 'string' ? dados.nascimento : '';
  if (!/^\d{11}$/.test(cpf) || !dataIsoValida(nascimento)) {
    throw new ErroApp(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'credencial do colaborador fora do formato');
  }
  return { cpf, nascimento };
};

/**
 * @param {Record<string, unknown>} dados
 * @returns {CredencialEquipe}
 * @throws {ErroApp} REQUISICAO_INVALIDA.
 */
const lerCredencialEquipe = (dados) => {
  const frente = typeof dados.frente === 'string' ? dados.frente : '';
  const codigo = typeof dados.codigo === 'string' ? dados.codigo : '';
  const { cpf, nascimento } = lerCredencialColab(dados);
  if (!Object.prototype.hasOwnProperty.call(FRENTES_EQUIPE, frente)
    || (codigo !== '' && !REGRAS_ACESSO.CODIGO_DIGITADO.test(codigo))) {
    throw new ErroApp(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'credencial da equipe fora do formato');
  }
  return {
    frente, papel: FRENTES_EQUIPE[frente], cpf, nascimento, codigo,
  };
};

/**
 * A sessão pode ser usada neste endereço? Colaborador e RH: só no endereço da própria empresa, da
 * mesma frente. Médica e admin: sem endereço.
 * @param {ConfigSistema} config
 * @param {Sessao} sessao
 * @param {string} endereco Código normalizado ou ''.
 * @returns {boolean}
 */
const sessaoValeNoEndereco = (config, sessao, endereco) => {
  if (sessao.papel === PAPEIS.MEDICA || sessao.papel === PAPEIS.ADMIN) return endereco === '' && sessao.empresa === ESCOPO_TODAS;
  const alvo = config.enderecos[endereco];
  const frente = sessao.papel === PAPEIS.COLABORADOR ? 'colaborador' : 'rh';
  return Boolean(alvo) && alvo.frente === frente && alvo.empresa === sessao.empresa;
};

/**
 * @param {Sessao} sessao
 * @param {string} requisito Um de REQUISITOS.
 * @returns {boolean}
 */
const sessaoAtende = (sessao, requisito) => {
  const R = REQUISITOS;
  const P = PAPEIS;
  if (requisito === R.QUALQUER) return true;
  if (requisito === R.COLABORADOR) return sessao.papel === P.COLABORADOR;
  if (requisito === R.GESTAO) return sessao.papel === P.RH || sessao.papel === P.ADMIN;
  if (requisito === R.MEDICA) return sessao.papel === P.MEDICA;
  if (requisito === R.MEDICA_ADMIN) return sessao.papel === P.MEDICA || sessao.papel === P.ADMIN;
  if (requisito === R.ADMIN) return sessao.papel === P.ADMIN;
  if (requisito === R.EQUIPE) return sessao.papel !== P.COLABORADOR;
  return false;
};

/**
 * Frente da página aberta: pelo endereço (colaborador ou RH; código desconhecido abre o login do
 * colaborador, sem dizer que o endereço está errado) ou, sem endereço, médica ou admin.
 * @param {ConfigSistema} config
 * @param {string} endereco
 * @param {unknown} frentePedida
 * @returns {{frente: string, empresa: string}} `empresa` '' quando não há.
 * @throws {ErroApp} REQUISICAO_INVALIDA sem endereço nem frente de equipe.
 */
const resolverFrente = (config, endereco, frentePedida) => {
  if (endereco !== '') {
    const alvo = config.enderecos[endereco];
    return alvo ? { frente: alvo.frente, empresa: alvo.empresa } : { frente: 'colaborador', empresa: '' };
  }
  if (frentePedida === 'saude' || frentePedida === 'admin') return { frente: frentePedida, empresa: '' };
  throw new ErroApp(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'abertura sem endereço nem frente');
};

/**
 * O que o navegador vê da sessão (sem CPF, sem token, sem IDs internos de outras empresas).
 * @param {ConfigSistema} config
 * @param {Sessao} sessao
 * @returns {EstadoSessao}
 */
const estadoDaSessao = (config, sessao) => {
  const base = {
    papel: sessao.papel,
    nome: sessao.papel === PAPEIS.COLABORADOR ? primeiroNome(sessao.nome) : sessao.nome,
    expiraEm: sessao.expiraEm,
  };
  if (sessao.papel === PAPEIS.RH) {
    const empresa = config.empresas[sessao.empresa];
    return {
      ...base,
      aparencia: empresa ? empresa.aparencia : 'mediquo',
      temaEmpresa: temaDaEmpresaValido(config, sessao.empresa),
      unidades: unidadesParaTela(config, sessao.empresa),
    };
  }
  if (sessao.papel === PAPEIS.ADMIN) return { ...base, empresas: empresasParaAdmin(config) };
  return base;
};

/**
 * Estado da sessão com o que a primeira tela precisa: no colaborador, o estado da tela dele (lê o
 * cache `col:` ou a planilha); nas outras frentes, igual a `estadoDaSessao`.
 * @param {ConfigSistema} config
 * @param {Sessao} sessao
 * @param {number} instante
 * @returns {EstadoSessao}
 */
const estadoDaSessaoParaTela = (config, sessao, instante) => (sessao.papel === PAPEIS.COLABORADOR
  ? { ...estadoDaSessao(config, sessao), colab: estadoDoColaborador(config, sessao, instante) }
  : estadoDaSessao(config, sessao));

/* ───────────────────────── Sessão nas ações ───────────────────────── */

/**
 * Nome de uma sessão lida da planilha (o cache guarda depois).
 * @param {ConfigSistema} config
 * @param {Sessao} sessao
 * @returns {Sessao}
 */
const completarNomeDaSessao = (config, sessao) => {
  if (sessao.nome !== '') return sessao;
  const acesso = sessao.papel === PAPEIS.COLABORADOR ? undefined : acessoDaSessao(config, sessao);
  const nome = acesso ? acesso.nome : nomeDoColaborador(config, sessao.empresa, sessao.pessoa);
  const completa = { ...sessao, nome };
  if (nome !== '') lembrarNomeDaSessao(completa);
  return completa;
};

/**
 * Lê e confere a sessão com a configuração já carregada.
 * @param {ConfigSistema} config
 * @param {string} requisito
 * @param {string} token
 * @param {string} endereco
 * @param {number} instante
 * @returns {Sessao}
 * @throws {ErroApp} SESSAO_INVALIDA ou NAO_AUTORIZADO.
 */
const conferirSessao = (config, requisito, token, endereco, instante) => {
  const sessao = lerSessao(config, token, instante);
  if (!sessaoValeNoEndereco(config, sessao, endereco)) {
    throw new ErroApp(CODIGOS_ERRO.SESSAO_INVALIDA, `sessão de ${sessao.papel} usada em outro endereço`);
  }
  if (sessao.papel !== PAPEIS.COLABORADOR && acessoDaSessao(config, sessao) === undefined) {
    throw new ErroApp(CODIGOS_ERRO.SESSAO_INVALIDA, 'acesso da sessão mudou na configuração');
  }
  if (!sessaoAtende(sessao, requisito)) {
    throw new ErroApp(CODIGOS_ERRO.NAO_AUTORIZADO, `sessão de ${sessao.papel} sem acesso a ${requisito}`);
  }
  return completarNomeDaSessao(config, sessao);
};

/**
 * Lê e confere a sessão de uma ação. Chamado por 03_Http.gs. Token fora do formato é recusado
 * antes de qualquer leitura.
 * @param {string} requisito
 * @param {string} token
 * @param {string} endereco
 * @param {number} instante
 * @returns {{sessao: Sessao, config: ConfigSistema}}
 * @throws {ErroApp} SESSAO_INVALIDA ou NAO_AUTORIZADO.
 */
const exigirSessao = (requisito, token, endereco, instante) => {
  if (!SESSAO.PADRAO_TOKEN.test(token)) throw new ErroApp(CODIGOS_ERRO.SESSAO_INVALIDA, 'sem token de sessão');
  const config = obterConfig();
  return { sessao: conferirSessao(config, requisito, token, endereco, instante), config };
};

/* ───────────────────────── Login ───────────────────────── */

/**
 * Registra uma tentativa de login no log de Eventos.
 * @param {ConfigSistema} config
 * @param {ContextoAcao} contexto
 * @param {{empresa: string, papel: string, quem: string, cpf: string, resultado: string}} dados
 * @returns {void}
 */
const registrarLogin = (config, contexto, dados) => registrarEvento(config, {
  cid: contexto.cid,
  instante: contexto.instante,
  empresa: dados.empresa,
  papel: dados.papel,
  quem: dados.quem,
  cpfQuem: dados.cpf,
  evento: 'Login',
  resultado: dados.resultado,
});

/**
 * Texto do resultado da tentativa para o log.
 * @param {DecisaoTentativa} decisao
 * @returns {string}
 */
const resultadoDoLogin = (decisao) => ({
  [RESULTADOS_TENTATIVA.SUCESSO]: 'Sucesso',
  [RESULTADOS_TENTATIVA.FALHA]: 'Credencial não confere',
  [RESULTADOS_TENTATIVA.BLOQUEOU]: 'Bloqueou (3ª tentativa)',
  [RESULTADOS_TENTATIVA.BLOQUEADO]: 'Bloqueado',
})[decisao.resultado];

/**
 * Erro devolvido por uma tentativa recusada.
 * @param {DecisaoTentativa} decisao
 * @returns {ErroApp}
 */
const erroDaTentativa = (decisao) => (decisao.resultado === RESULTADOS_TENTATIVA.FALHA
  ? new ErroApp(CODIGOS_ERRO.CREDENCIAL_INVALIDA, 'credencial não confere')
  : new ErroApp(CODIGOS_ERRO.BLOQUEADO, `cpf bloqueado (${decisao.resultado})`));

/**
 * Resposta de login aceito.
 * @param {ConfigSistema} config
 * @param {{token: string, sessao: Sessao}} criada
 * @param {number} instante
 * @returns {{token: string, sessao: EstadoSessao, teste: boolean, agora: number}}
 */
const respostaDoLogin = (config, criada, instante) => ({
  token: criada.token, sessao: estadoDaSessaoParaTela(config, criada.sessao, instante), teste: config.teste.ativo, agora: instante,
});

/**
 * `colab.login` {cpf, nascimento}, no endereço de colaborador da empresa.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAcao} contexto
 * @returns {ReturnType<typeof respostaDoLogin>}
 * @throws {ErroApp} REQUISICAO_INVALIDA, CREDENCIAL_INVALIDA ou BLOQUEADO.
 */
const acaoColabLogin = (dados, contexto) => {
  const credencial = lerCredencialColab(dados);
  const config = obterConfig();
  const alvo = config.enderecos[contexto.endereco];
  if (!alvo || alvo.frente !== 'colaborador') {
    logTecnico('warn', 'auth', 'login de colaborador em endereço desconhecido', { cid: contexto.cid });
    throw new ErroApp(CODIGOS_ERRO.CREDENCIAL_INVALIDA, 'endereço desconhecido');
  }
  const base = {
    empresa: alvo.empresa, papel: PAPEIS.COLABORADOR, quem: '', cpf: credencial.cpf,
  };
  const colaborador = buscarColaboradorParaLogin(config, alvo.empresa, credencial.cpf);
  if (!colaborador || colaborador.id === '') {
    registrarLogin(config, contexto, { ...base, resultado: 'CPF fora do endereço ou inativo' });
    throw new ErroApp(CODIGOS_ERRO.CREDENCIAL_INVALIDA, 'cpf fora do endereço');
  }
  const decisao = contarTentativa(
    config,
    credencial.cpf,
    ESCOPOS_BLOQUEIO.COLAB,
    colaborador.nascimento === credencial.nascimento,
    contexto.instante,
  );
  registrarLogin(config, contexto, { ...base, quem: colaborador.nome, resultado: resultadoDoLogin(decisao) });
  if (decisao.resultado !== RESULTADOS_TENTATIVA.SUCESSO) throw erroDaTentativa(decisao);
  const criada = criarSessao(config, {
    empresa: alvo.empresa, papel: PAPEIS.COLABORADOR, pessoa: colaborador.id, nome: colaborador.nome,
  }, contexto.instante);
  return respostaDoLogin(config, criada, contexto.instante);
};

/**
 * `equipe.login` {frente, cpf, nascimento, codigo}. RH: no endereço de RH da empresa. Médica e admin:
 * sem endereço. Quem tem código só entra com ele; quem não tem não entra digitando um.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAcao} contexto
 * @returns {ReturnType<typeof respostaDoLogin>}
 * @throws {ErroApp} REQUISICAO_INVALIDA, CREDENCIAL_INVALIDA ou BLOQUEADO.
 */
const acaoEquipeLogin = (dados, contexto) => {
  const credencial = lerCredencialEquipe(dados);
  const config = obterConfig();
  const ehRh = credencial.papel === PAPEIS.RH;
  const alvo = ehRh ? config.enderecos[contexto.endereco] : undefined;
  const empresa = alvo && alvo.frente === 'rh' ? alvo.empresa : '';
  const base = {
    empresa, papel: credencial.papel, quem: '', cpf: credencial.cpf,
  };
  if ((ehRh && empresa === '') || (!ehRh && contexto.endereco !== '')) {
    logTecnico('warn', 'auth', 'login de equipe fora do endereço da frente', { cid: contexto.cid, frente: credencial.frente });
    throw new ErroApp(CODIGOS_ERRO.CREDENCIAL_INVALIDA, 'endereço da frente');
  }
  const acesso = config.acessos.find((a) => a.ativo && a.cpf === credencial.cpf && a.papel === credencial.papel
    && (!ehRh || a.empresa === empresa));
  if (!acesso) {
    registrarLogin(config, contexto, { ...base, resultado: 'CPF sem acesso a esta frente' });
    throw new ErroApp(CODIGOS_ERRO.CREDENCIAL_INVALIDA, 'cpf sem acesso à frente');
  }
  const confere = acesso.nascimento === credencial.nascimento
    && codigoAcessoConfere(acesso.codigo, credencial.codigo, credencial.cpf, lerPepper);
  const decisao = contarTentativa(config, credencial.cpf, ESCOPOS_BLOQUEIO.EQUIPE, confere, contexto.instante);
  registrarLogin(config, contexto, { ...base, quem: acesso.nome, resultado: resultadoDoLogin(decisao) });
  if (decisao.resultado !== RESULTADOS_TENTATIVA.SUCESSO) throw erroDaTentativa(decisao);
  const criada = criarSessao(config, {
    empresa: ehRh ? empresa : ESCOPO_TODAS, papel: acesso.papel, pessoa: acesso.id, nome: acesso.nome,
  }, contexto.instante);
  return respostaDoLogin(config, criada, contexto.instante);
};

/* ───────────────────────── Abertura e saída ───────────────────────── */

/**
 * `inicio.abrir` {frente?, temaVersao?}: a primeira chamada de toda página. Diz a frente do endereço,
 * entrega o tema (só se a versão do navegador for outra, D16) e, com token válido para este endereço,
 * o estado da sessão. Token inválido não é erro: `sessao: null` e a página mostra o login.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAcao} contexto
 * @returns {{frente: string, teste: boolean, agora: number, temaVersao: string, tema?: TemaPublico|null,
 *   sessao: EstadoSessao|null}}
 */
const acaoInicioAbrir = (dados, contexto) => {
  const config = obterConfig();
  const { frente, empresa } = resolverFrente(config, contexto.endereco, dados.frente);
  const tema = empresa === '' ? { versao: VERSAO_TEMA_MEDIQUO, tema: null } : temaDaEmpresa(config, empresa);
  let sessao = null;
  if (SESSAO.PADRAO_TOKEN.test(contexto.token)) {
    try {
      const lida = conferirSessao(config, REQUISITOS.QUALQUER, contexto.token, contexto.endereco, contexto.instante);
      sessao = FRENTE_DO_PAPEL[lida.papel] === frente ? estadoDaSessaoParaTela(config, lida, contexto.instante) : null;
    } catch (erro) {
      if (!(erro instanceof ErroApp) || erro.codigo !== CODIGOS_ERRO.SESSAO_INVALIDA) throw erro;
      logTecnico('info', 'auth', 'abertura com sessão inválida', { cid: contexto.cid, motivo: erro.message });
    }
  }
  return {
    frente, teste: config.teste.ativo, agora: contexto.instante, ...temaParaResposta(tema, dados.temaVersao), sessao,
  };
};

/**
 * `auth.sair`: encerra a sessão do token na hora. Aceita token já inválido (nada a fazer).
 * @param {Record<string, unknown>} _dados
 * @param {ContextoAcao} contexto
 * @returns {{saiu: true}}
 */
const acaoSair = (_dados, contexto) => {
  if (!SESSAO.PADRAO_TOKEN.test(contexto.token)) return { saiu: true };
  const config = obterConfig();
  const encerrada = encerrarSessaoDoToken(config, contexto.token, { por: 'a própria pessoa', motivo: 'Sair', instante: contexto.instante });
  if (encerrada) {
    registrarEvento(config, {
      cid: contexto.cid,
      instante: contexto.instante,
      empresa: encerrada.empresa === ESCOPO_TODAS ? '' : encerrada.empresa,
      papel: encerrada.papel,
      quem: encerrada.pessoa,
      cpfQuem: '',
      evento: 'Sair',
      resultado: 'Sessão encerrada',
    });
  }
  return { saiu: true };
};
