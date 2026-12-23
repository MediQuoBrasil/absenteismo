/**
 * @file Camada única de acesso aos dados com escopo obrigatório (especificação 2 e prompt, seção 4).
 *
 * Toda leitura e escrita das regras de negócio passa por aqui. O escopo vem sempre da sessão no
 * servidor (Incremento 1), nunca do navegador: `{empresa: 'id'}` ou `{empresa: '*'}` (todas, para
 * médica, admin e rotinas do sistema). Não existe consulta sem escopo: sem ele, a chamada lança.
 * Escrita confere que toda linha pertence ao escopo antes de gravar.
 */

/** Escopo que alcança todas as empresas. */
const ESCOPO_TODAS = '*';

/**
 * @typedef {Object} Escopo
 * @property {string} empresa ID da empresa, ou '*' (todas).
 */

/**
 * Confere o escopo. Ausente ou mal formado é erro de programação, nunca fail open.
 * @param {unknown} escopo
 * @returns {Escopo}
 * @throws {ErroApp} ESCOPO_INVALIDO.
 */
const exigirEscopo = (escopo) => {
  const empresa = escopo && typeof escopo === 'object' ? escopo.empresa : undefined;
  const valido = typeof empresa === 'string'
    && (empresa === ESCOPO_TODAS || PADROES_CONFIG.ID_EMPRESA.test(empresa));
  if (!valido) throw new ErroApp(CODIGOS_ERRO.ESCOPO_INVALIDO, 'acesso a dados sem escopo válido');
  return /** @type {Escopo} */ (escopo);
};

/**
 * A empresa de uma linha está dentro do escopo?
 * @param {Escopo} escopo
 * @param {unknown} empresaDaLinha
 * @returns {boolean}
 */
const escopoAlcanca = (escopo, empresaDaLinha) => escopo.empresa === ESCOPO_TODAS
  || String(empresaDaLinha ?? '') === escopo.empresa;

/**
 * Filtra linhas pelo escopo. Aba global (sem empresa) só com escopo "todas".
 * @param {LinhaTabela[]} linhas
 * @param {string} nomeAba
 * @param {unknown} escopo
 * @returns {LinhaTabela[]}
 * @throws {ErroApp} ESCOPO_INVALIDO.
 */
const filtrarPorEscopo = (linhas, nomeAba, escopo) => {
  const valido = exigirEscopo(escopo);
  const coluna = COLUNA_EMPRESA[nomeAba];
  if (coluna === undefined) throw new ErroApp(CODIGOS_ERRO.ESCOPO_INVALIDO, `aba sem regra de escopo: ${nomeAba}`);
  if (coluna === null) {
    if (valido.empresa !== ESCOPO_TODAS) {
      throw new ErroApp(CODIGOS_ERRO.ESCOPO_INVALIDO, `aba global ${nomeAba} pedida com escopo de empresa`);
    }
    return linhas;
  }
  return linhas.filter((l) => escopoAlcanca(valido, l.valores[coluna]));
};

/**
 * Confere, antes de gravar, que todas as linhas estão no escopo.
 * @param {Array<unknown[]>} valores Linhas a gravar.
 * @param {string} nomeAba
 * @param {unknown} escopo
 * @returns {void}
 * @throws {ErroApp} ESCOPO_INVALIDO.
 */
const conferirEscritaNoEscopo = (valores, nomeAba, escopo) => {
  const linhas = valores.map((v, i) => ({ linha: i, valores: v }));
  if (filtrarPorEscopo(linhas, nomeAba, escopo).length !== linhas.length) {
    throw new ErroApp(CODIGOS_ERRO.ESCOPO_INVALIDO, `escrita fora do escopo em ${nomeAba}`);
  }
};

/**
 * Lê uma aba do Estado já filtrada pelo escopo.
 * @param {ConfigSistema} config
 * @param {string} nomeAba
 * @param {unknown} escopo
 * @returns {LinhaTabela[]}
 */
const lerComEscopo = (config, nomeAba, escopo) => {
  exigirEscopo(escopo);
  return filtrarPorEscopo(lerTabela(abaEstado(config, nomeAba), nomeAba), nomeAba, escopo);
};

/**
 * Inclui linhas no fim de uma aba, conferindo o escopo. Chamar dentro do lock.
 * @param {ConfigSistema} config
 * @param {string} nomeAba
 * @param {unknown} escopo
 * @param {unknown[][]} valores
 * @returns {void}
 */
const anexarComEscopo = (config, nomeAba, escopo, valores) => {
  conferirEscritaNoEscopo(valores, nomeAba, escopo);
  anexarLinhas(abaEstado(config, nomeAba), valores);
};

/**
 * Regrava linhas existentes, conferindo o escopo. Chamar dentro do lock.
 * @param {ConfigSistema} config
 * @param {string} nomeAba
 * @param {unknown} escopo
 * @param {LinhaTabela[]} linhas
 * @returns {void}
 */
const regravarComEscopo = (config, nomeAba, escopo, linhas) => {
  conferirEscritaNoEscopo(linhas.map((l) => l.valores), nomeAba, escopo);
  regravarLinhas(abaEstado(config, nomeAba), linhas);
};

/**
 * Busca uma linha pela chave (coluna A, célula inteira) com `TextFinder`, sem ler a aba toda, e
 * confere o escopo. Usado onde a chave é conhecida e a aba cresce (sessões).
 * @param {ConfigSistema} config
 * @param {string} nomeAba
 * @param {unknown} escopo
 * @param {string} chave
 * @returns {LinhaTabela|null} `null` se não existir ou estiver fora do escopo.
 */
const buscarPorChaveComEscopo = (config, nomeAba, escopo, chave) => {
  exigirEscopo(escopo);
  const aba = abaEstado(config, nomeAba);
  if (aba.getLastRow() < 2 || chave === '') return null;
  const achado = aba.getRange(2, 1, aba.getLastRow() - 1, 1).createTextFinder(chave).matchEntireCell(true).findNext();
  if (!achado) return null;
  const linha = achado.getRow();
  const valores = aba.getRange(linha, 1, 1, CABECALHOS_ESTADO[nomeAba].length).getValues()[0];
  return filtrarPorEscopo([{ linha, valores }], nomeAba, escopo)[0] || null;
};

/**
 * Linhas cuja coluna `coluna` (0-based) é exatamente `valor`, achadas com `TextFinder` (sem ler a aba
 * toda), conferindo o escopo. Para as poucas linhas de uma pessoa (casos e agendamentos dela) numa aba
 * que cresce. Só leituras: dentro do lock, a leitura é a do momento da gravação.
 * @param {ConfigSistema} config
 * @param {string} nomeAba
 * @param {unknown} escopo
 * @param {number} coluna 0-based.
 * @param {string} valor  Não vazio.
 * @returns {LinhaTabela[]} Em ordem de linha.
 */
const buscarLinhasPorColunaComEscopo = (config, nomeAba, escopo, coluna, valor) => {
  exigirEscopo(escopo);
  const aba = abaEstado(config, nomeAba);
  const ultima = aba.getLastRow();
  if (ultima < 2 || valor === '') return [];
  const largura = CABECALHOS_ESTADO[nomeAba].length;
  const achados = aba.getRange(2, coluna + 1, ultima - 1, 1).createTextFinder(valor).matchEntireCell(true).findAll();
  const linhas = [...new Set(achados.map((r) => r.getRow()))].sort((a, b) => a - b)
    .map((linha) => ({ linha, valores: aba.getRange(linha, 1, 1, largura).getValues()[0] }));
  return filtrarPorEscopo(linhas, nomeAba, escopo);
};

/**
 * Inclui uma linha com `appendRow` (atômico entre execuções concorrentes: dispensa o lock),
 * conferindo o escopo. Para inclusões isoladas no caminho rápido (sessão nova).
 * @param {ConfigSistema} config
 * @param {string} nomeAba
 * @param {unknown} escopo
 * @param {unknown[]} valores
 * @returns {void}
 */
const anexarLinhaAtomicaComEscopo = (config, nomeAba, escopo, valores) => {
  conferirEscritaNoEscopo([valores], nomeAba, escopo);
  abaEstado(config, nomeAba).appendRow(valores);
};
