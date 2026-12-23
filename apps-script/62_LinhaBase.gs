/**
 * @file Linha de base por unidade (prompt 6.8; especificação 2.1 e 3.1). Incremento 7.
 *
 * Aba `LinhaBase` da configuração: Empresa · Unidade · Tipo (`mes`/`semana`) · Período · Atestados ·
 * Colaboradores (opcional). Só o número de atestados de cada mês (ou semana, pela data de início)
 * antes da entrada no produto, já sem as declarações; sem dias, CID nem pessoas. O dashboard calcula
 * média e mediana no navegador (`assets/js/painel/indicadores.js`).
 *
 * Leitura: validada com a configuração (`cfg`, 6 h). Linha com empresa ou unidade desconhecida,
 * tipo, período ou número fora do formato, ou repetida (mesma empresa, unidade, tipo e período),
 * fica de fora e vira aviso em `config.avisos`: uma linha errada não derruba o dashboard.
 *
 * Escrita (`admin.linhaBase`, só o admin): inclui, altera ou remove uma linha, sob o lock, e limpa
 * `cfg`. Toda mudança vai ao log de Eventos com o valor anterior. O período é gravado como texto
 * (apóstrofo), para a planilha não convertê-lo em data.
 */

/**
 * @readonly
 */
const LINHA_BASE = Object.freeze({
  TIPOS: Object.freeze(['mes', 'semana']),
  OPERACOES: Object.freeze(['salvar', 'remover']),
  ATESTADOS_MAX: 100000,
  COLABORADORES_MAX: 1000000,
  ANO_MIN: 2000,
});

/**
 * @typedef {Object} LinhaBaseItem
 * @property {string} unidade        Nome como está na aba Unidades.
 * @property {'mes'|'semana'} tipo
 * @property {string} periodo        `aaaa-mm` (mês) ou `aaaa-mm-dd` (semana, pela data de início).
 * @property {number} atestados
 * @property {number|null} colaboradores
 */

/**
 * Período no formato do tipo ('' se inválido). Mês: `aaaa-mm`, `mm/aaaa` ou uma data (a planilha
 * costuma converter `2026-07` em `01/07/2026`: vale o mês dela). Semana: a data de início.
 * @param {'mes'|'semana'} tipo
 * @param {unknown} bruto
 * @returns {string}
 */
const lerPeriodoLinhaBase = (tipo, bruto) => {
  const texto = normalizarEspacos(bruto).replace(/^'/, '');
  const data = lerDataIso(texto);
  if (tipo === 'semana') return data && Number(data.slice(0, 4)) >= LINHA_BASE.ANO_MIN ? data : '';
  let ano = '';
  let mes = '';
  const iso = /^(\d{4})-(\d{1,2})$/.exec(texto);
  const br = /^(\d{1,2})\/(\d{4})$/.exec(texto);
  if (iso) [, ano, mes] = iso;
  else if (br) [, mes, ano] = br;
  else if (data) [ano, mes] = data.split('-');
  const m = Number(mes);
  if (!ano || Number(ano) < LINHA_BASE.ANO_MIN || !(m >= 1 && m <= 12)) return '';
  return `${ano}-${String(m).padStart(2, '0')}`;
};

/**
 * Inteiro não negativo de uma célula ou campo (`null` se vazio, `NaN` se inválido).
 * @param {unknown} bruto
 * @returns {number|null}
 */
const lerInteiroLinhaBase = (bruto) => {
  const texto = normalizarEspacos(bruto).replace(/\./g, '');
  if (texto === '') return null;
  return /^\d{1,7}$/.test(texto) ? Number(texto) : Number.NaN;
};

/**
 * Confere um item da linha de base (pura): da aba ou da tela do admin.
 * @param {{unidade: unknown, tipo: unknown, periodo: unknown, atestados: unknown, colaboradores?: unknown}} bruto
 * @param {UnidadeConfig[]} unidades Da empresa.
 * @returns {{item: LinhaBaseItem|null, erros: Record<string, string>}}
 */
const lerItemLinhaBase = (bruto, unidades) => {
  const erros = {};
  const alvo = normalizarNomeComparacao(bruto.unidade);
  const unidade = unidades.find((u) => normalizarNomeComparacao(u.nome) === alvo);
  if (!unidade) erros.unidade = 'Unidade fora da aba Unidades da empresa.';
  const tipo = normalizarEspacos(bruto.tipo).toLowerCase().replace('ê', 'e');
  if (!LINHA_BASE.TIPOS.includes(tipo)) erros.tipo = 'Use mes ou semana.';
  const periodo = LINHA_BASE.TIPOS.includes(tipo) ? lerPeriodoLinhaBase(/** @type {'mes'|'semana'} */ (tipo), bruto.periodo) : '';
  if (!erros.tipo && periodo === '') {
    erros.periodo = tipo === 'mes' ? 'Mês no formato aaaa-mm (ex.: 2026-07).' : 'Data de início da semana em dd/mm/aaaa.';
  }
  const atestados = lerInteiroLinhaBase(bruto.atestados);
  if (atestados === null || Number.isNaN(atestados) || atestados > LINHA_BASE.ATESTADOS_MAX) {
    erros.atestados = 'Número de atestados (0 ou mais).';
  }
  const colaboradores = lerInteiroLinhaBase(bruto.colaboradores);
  if (colaboradores !== null && (Number.isNaN(colaboradores) || colaboradores < 1 || colaboradores > LINHA_BASE.COLABORADORES_MAX)) {
    erros.colaboradores = 'Número de colaboradores (1 ou mais) ou vazio.';
  }
  if (Object.keys(erros).length > 0) return { item: null, erros };
  return {
    item: {
      unidade: unidade.nome,
      tipo: /** @type {'mes'|'semana'} */ (tipo),
      periodo,
      atestados: /** @type {number} */ (atestados),
      colaboradores,
    },
    erros,
  };
};

/**
 * Chave de uma linha da linha de base (empresa, unidade, tipo e período).
 * @param {string} empresa
 * @param {LinhaBaseItem} item
 * @returns {string}
 */
const chaveLinhaBase = (empresa, item) => `${empresa}|${normalizarNomeComparacao(item.unidade)}|${item.tipo}|${item.periodo}`;

/**
 * Lê a aba LinhaBase (pura). Linha inválida ou repetida fica de fora e vira aviso.
 * @param {Array<Array<string>>} linhas Corpo da aba, como texto exibido.
 * @param {Record<string, EmpresaConfig>} empresas
 * @param {Record<string, UnidadeConfig[]>} unidades
 * @returns {{linhaBase: Record<string, LinhaBaseItem[]>, avisos: string[]}}
 */
const lerLinhaBaseConfig = (linhas, empresas, unidades) => {
  const linhaBase = {};
  const avisos = [];
  const vistas = new Set();
  linhas.forEach((linha, i) => {
    if (linha.every((c) => normalizarEspacos(c) === '')) return;
    const rotulo = `${ABAS_CONFIG.LINHA_BASE} linha ${i + 2}`;
    const empresa = normalizarEspacos(linha[0]).toLowerCase();
    if (!empresas[empresa]) {
      avisos.push(`${rotulo}: empresa não está na aba Empresas (linha ignorada)`);
      return;
    }
    const { item, erros } = lerItemLinhaBase({
      unidade: linha[1], tipo: linha[2], periodo: linha[3], atestados: linha[4], colaboradores: linha[5],
    }, unidades[empresa] || []);
    if (!item) {
      avisos.push(`${rotulo}: ${Object.values(erros).join(' ')} (linha ignorada)`);
      return;
    }
    const chave = chaveLinhaBase(empresa, item);
    if (vistas.has(chave)) {
      avisos.push(`${rotulo}: período repetido para a mesma unidade (linha ignorada)`);
      return;
    }
    vistas.add(chave);
    linhaBase[empresa] = [...(linhaBase[empresa] || []), item];
  });
  return { linhaBase, avisos };
};

/**
 * Linha de base de uma empresa, em ordem de unidade, tipo e período.
 * @param {ConfigSistema} config
 * @param {string} empresaId
 * @returns {LinhaBaseItem[]}
 */
const linhaBaseDaEmpresa = (config, empresaId) => [...((config.linhaBase && config.linhaBase[empresaId]) || [])]
  .sort((a, b) => a.unidade.localeCompare(b.unidade, 'pt-BR') || a.tipo.localeCompare(b.tipo) || a.periodo.localeCompare(b.periodo));

/**
 * Onde gravar (pura): a linha existente da mesma chave (índice no corpo da aba) ou nenhuma.
 * @param {Array<Array<string>>} corpo   Corpo da aba (texto exibido).
 * @param {string} empresa
 * @param {LinhaBaseItem} item
 * @param {UnidadeConfig[]} unidades
 * @returns {number} Índice no corpo, ou -1.
 */
const indiceNaLinhaBase = (corpo, empresa, item, unidades) => {
  const alvo = chaveLinhaBase(empresa, item);
  return corpo.findIndex((linha) => {
    if (normalizarEspacos(linha[0]).toLowerCase() !== empresa) return false;
    const lido = lerItemLinhaBase({
      unidade: linha[1], tipo: linha[2], periodo: linha[3], atestados: '0', colaboradores: '',
    }, unidades).item;
    return lido !== null && chaveLinhaBase(empresa, lido) === alvo;
  });
};

/**
 * Valores de uma linha da aba para gravar (pura). Período com apóstrofo: fica texto.
 * @param {string} empresa
 * @param {LinhaBaseItem} item
 * @returns {Array<string|number>}
 */
const valoresLinhaBase = (empresa, item) => [
  empresa, celulaSegura(item.unidade), item.tipo, `'${item.periodo}`, item.atestados, item.colaboradores === null ? '' : item.colaboradores,
];

/**
 * Grava uma mudança na aba LinhaBase, sob o lock, e limpa a configuração do cache.
 * @param {string} empresa
 * @param {LinhaBaseItem} item
 * @param {'salvar'|'remover'} operacao
 * @param {UnidadeConfig[]} unidades
 * @returns {{acao: 'incluido'|'alterado'|'removido', anterior: {atestados: string, colaboradores: string}|null}}
 * @throws {ErroApp} NAO_ENCONTRADO ao remover um período que não está na aba.
 */
const gravarLinhaBase = (empresa, item, operacao, unidades) => comLockDoScript('linhaBase.gravar', () => {
  const aba = planilhaConfiguracao().getSheetByName(ABAS_CONFIG.LINHA_BASE);
  if (!aba) throw new ConfigError(`aba ${ABAS_CONFIG.LINHA_BASE} não encontrada (rode instalarSistema)`);
  const largura = CABECALHOS_CONFIG[ABAS_CONFIG.LINHA_BASE].length;
  const ultima = aba.getLastRow();
  const corpo = ultima < 2 ? [] : aba.getRange(2, 1, ultima - 1, largura).getDisplayValues();
  const indice = indiceNaLinhaBase(corpo, empresa, item, unidades);
  const anterior = indice < 0 ? null : { atestados: corpo[indice][4], colaboradores: corpo[indice][5] };
  let acao = 'incluido';
  if (operacao === 'remover') {
    if (indice < 0) throw new ErroApp(CODIGOS_ERRO.NAO_ENCONTRADO, 'período da linha de base inexistente');
    aba.deleteRow(indice + 2);
    acao = 'removido';
  } else if (indice >= 0) {
    aba.getRange(indice + 2, 1, 1, largura).setValues([valoresLinhaBase(empresa, item)]);
    acao = 'alterado';
  } else {
    aba.appendRow(valoresLinhaBase(empresa, item));
  }
  cacheRemover([CACHE_CONFIG.CHAVE]);
  return { acao, anterior };
});

/**
 * `admin.linhaBase` {empresa, operacao: 'salvar'|'remover', unidade, tipo, periodo, atestados,
 * colaboradores?}: inclui, altera ou remove um período. Devolve a linha de base da empresa.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {{acao: string, linhaBase: LinhaBaseItem[]}}
 * @throws {ErroApp} REQUISICAO_INVALIDA, NAO_ENCONTRADO ou DADOS_INVALIDOS com `{campos}`.
 */
const acaoAdminLinhaBase = (dados, contexto) => {
  const { config, sessao } = contexto;
  const operacao = typeof dados.operacao === 'string' && LINHA_BASE.OPERACOES.includes(dados.operacao) ? dados.operacao : '';
  if (operacao === '') throw new ErroApp(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'operação da linha de base fora do formato');
  const empresa = empresaDaGestao(contexto, dados);
  const unidades = unidadesDaEmpresa(config, empresa);
  const { item, erros } = lerItemLinhaBase({
    unidade: dados.unidade,
    tipo: dados.tipo,
    periodo: dados.periodo,
    atestados: operacao === 'remover' ? '0' : dados.atestados,
    colaboradores: operacao === 'remover' ? '' : dados.colaboradores,
  }, unidades);
  if (!item) throw new ErroApp(CODIGOS_ERRO.DADOS_INVALIDOS, 'linha de base inválida', { campos: erros });
  const r = gravarLinhaBase(empresa, item, /** @type {'salvar'|'remover'} */ (operacao), unidades);
  const atual = obterConfig();
  const antes = r.anterior ? `${r.anterior.atestados}${r.anterior.colaboradores ? ` (${r.anterior.colaboradores} colab.)` : ''}` : '–';
  const depois = operacao === 'remover' ? '–' : `${item.atestados}${item.colaboradores ? ` (${item.colaboradores} colab.)` : ''}`;
  registrarEvento(atual, {
    cid: contexto.cid,
    instante: contexto.instante,
    empresa,
    papel: sessao.papel,
    quem: sessao.nome,
    cpfQuem: '',
    evento: 'Linha de base',
    resultado: { incluido: 'Período incluído', alterado: 'Período alterado', removido: 'Período removido' }[r.acao],
    detalhe: `${item.unidade} · ${item.tipo === 'mes' ? 'mês' : 'semana'} ${item.periodo}: ${antes} → ${depois}`,
  });
  return { acao: r.acao, linhaBase: linhaBaseDaEmpresa(atual, empresa) };
};
