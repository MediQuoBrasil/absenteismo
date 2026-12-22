/**
 * @file Cadastro por planilha (prompt 6.2; especificação 5): conferência antes de gravar e gravação.
 *
 * O navegador lê o .xlsx ou o .csv pelo nome do cabeçalho e manda as linhas como texto, com o número
 * da linha na planilha. Nada do que ele decide vale: o servidor confere cada campo com as mesmas
 * regras do cadastro manual (`validarCamposColaborador`) e classifica as linhas em novos, alterados,
 * reativados, sem mudança e com erro. Linha com erro não impede as válidas.
 *
 * A chave é o CPF dentro da empresa. Reenviar a planilha atualiza, nunca duplica nem apaga: quem
 * ficou de fora continua como está (inativar é manual). CPF repetido na própria planilha é erro em
 * todas as linhas dele (não dá para saber qual vale). CPF de outra empresa: mensagem neutra, aviso
 * ao admin, nunca o motivo.
 *
 * `gestao.cadastroConferir` só lê. `gestao.cadastroGravar` refaz a conferência sob o lock, com a aba
 * lida dentro dele, e grava o que ela decidir (o que vale é o estado da planilha na hora de gravar).
 * Logs: um evento "Importação" com as contagens, mais um por reativação, CPF de outra empresa e
 * telefone trocado com consulta marcada (os casos que pedem atenção). Cada linha gravada guarda
 * quem e quando nas colunas "Atualizado em/por".
 */

/**
 * @readonly
 */
const LIMITES_IMPORTACAO = Object.freeze({
  LINHAS_MAX: 3000,
  LINHA_PLANILHA_MAX: 100000,
});

/**
 * @typedef {Object} EntradaImportacao
 * @property {number} linha   Linha na planilha do cliente (o cabeçalho é a 1).
 * @property {Record<string, unknown>} campos  {nome, cpf, nascimento, telefone, unidade} como texto.
 */

/**
 * @typedef {Object} LinhaConferida
 * @property {number} linha
 * @property {string} nome
 * @property {'novo'|'alterado'|'reativado'|'sem_mudanca'|'erro'} situacao
 * @property {string} motivo     Erro da linha ('' nas outras).
 * @property {string[]} campos   Campos que mudam (alterado e reativado).
 */

/**
 * @typedef {Object} ResumoImportacao
 * @property {number} novos
 * @property {number} alterados
 * @property {number} reativados
 * @property {number} semMudanca
 * @property {number} erros
 */

/**
 * @typedef {Object} Conferencia
 * @property {ResumoImportacao} resumo
 * @property {LinhaConferida[]} linhas  Sem as "sem mudança" (só a contagem delas importa).
 * @property {PlanoCadastro} plano
 */

/* ───────────────────────── Regras (puras) ───────────────────────── */

/**
 * Confere a forma das linhas vindas do navegador.
 * @param {Record<string, unknown>} dados `{linhas: [{linha, nome, cpf, nascimento, telefone, unidade}]}`.
 * @returns {EntradaImportacao[]}
 * @throws {ErroApp} REQUISICAO_INVALIDA.
 */
const lerEntradasImportacao = (dados) => {
  const { linhas } = dados;
  if (!Array.isArray(linhas) || linhas.length === 0 || linhas.length > LIMITES_IMPORTACAO.LINHAS_MAX) {
    throw new ErroApp(CODIGOS_ERRO.REQUISICAO_INVALIDA, `importação sem linhas ou com mais de ${LIMITES_IMPORTACAO.LINHAS_MAX}`);
  }
  const vistas = new Set();
  return linhas.map((item) => {
    const valido = item !== null && typeof item === 'object' && !Array.isArray(item)
      && Number.isInteger(item.linha) && item.linha >= 2 && item.linha <= LIMITES_IMPORTACAO.LINHA_PLANILHA_MAX
      && !vistas.has(item.linha);
    if (!valido) throw new ErroApp(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'linha da importação fora do formato');
    vistas.add(item.linha);
    return { linha: item.linha, campos: Object.fromEntries(CAMPOS_CADASTRO.map((c) => [c, textoDoCampo(item[c])])) };
  });
};

/**
 * Lista curta de linhas para a mensagem ("3 e 9", "3, 9 e 12").
 * @param {number[]} numeros
 * @returns {string}
 */
const listarLinhas = (numeros) => (numeros.length === 1
  ? String(numeros[0])
  : `${numeros.slice(0, -1).join(', ')} e ${numeros[numeros.length - 1]}`);

/**
 * Classifica as linhas da planilha contra o cadastro de todas as empresas (pura).
 * @param {EntradaImportacao[]} entradas
 * @param {RegistroColaborador[]} registros Todas as empresas.
 * @param {string} empresa
 * @param {UnidadeConfig[]} unidades       Da empresa.
 * @param {string} hoje                     `aaaa-mm-dd`.
 * @returns {Conferencia}
 */
const classificarImportacao = (entradas, registros, empresa, unidades, hoje) => {
  const validadas = entradas.map((e) => ({ ...e, ...validarCamposColaborador(e.campos, unidades, hoje) }));
  const linhasPorCpf = validadas.filter((v) => v.dados).reduce((mapa, v) => {
    mapa.set(v.dados.cpf, [...(mapa.get(v.dados.cpf) || []), v.linha]);
    return mapa;
  }, new Map());
  const porCpf = new Map(registros.map((r) => [r.cpf, r]).reverse());
  const plano = planoVazio();
  const linhas = validadas.map((v) => {
    const nome = normalizarEspacos(v.campos.nome);
    const base = {
      linha: v.linha, nome, situacao: 'erro', motivo: '', campos: [],
    };
    if (!v.dados) return { ...base, motivo: CAMPOS_CADASTRO.filter((c) => v.erros[c]).map((c) => v.erros[c]).join('; ') };
    const repetidas = linhasPorCpf.get(v.dados.cpf);
    if (repetidas.length > 1) return { ...base, motivo: `CPF repetido na planilha (linhas ${listarLinhas(repetidas)})` };
    const existente = porCpf.get(v.dados.cpf);
    if (existente && existente.empresa !== empresa) {
      plano.outraEmpresa.push({ cpf: v.dados.cpf, nome: v.dados.nome, registro: existente });
      return { ...base, motivo: REGRAS_CADASTRO.CPF_OUTRA_EMPRESA };
    }
    if (!existente) {
      plano.novos.push(v.dados);
      return { ...base, situacao: 'novo' };
    }
    const campos = camposAlterados(existente, v.dados);
    if (!existente.ativo) {
      plano.reativados.push({ registro: existente, dados: v.dados, campos });
      return { ...base, situacao: 'reativado', campos };
    }
    if (campos.length === 0) return { ...base, situacao: 'sem_mudanca' };
    plano.alterados.push({ registro: existente, dados: v.dados, campos });
    return { ...base, situacao: 'alterado', campos };
  });
  const contar = (situacao) => linhas.filter((l) => l.situacao === situacao).length;
  return {
    resumo: {
      novos: contar('novo'),
      alterados: contar('alterado'),
      reativados: contar('reativado'),
      semMudanca: contar('sem_mudanca'),
      erros: contar('erro'),
    },
    linhas: linhas.filter((l) => l.situacao !== 'sem_mudanca'),
    plano,
  };
};

/**
 * Parte da conferência que vai ao navegador (sem o plano, que tem dados de outras empresas).
 * @param {Conferencia} conferencia
 * @returns {{resumo: ResumoImportacao, linhas: LinhaConferida[]}}
 */
const conferenciaParaTela = (conferencia) => ({
  resumo: conferencia.resumo,
  linhas: conferencia.linhas.map((l) => ({ ...l, campos: l.campos.map((c) => ROTULOS_CAMPO[c]) })),
});

/**
 * Texto das contagens para o log.
 * @param {ResumoImportacao} r
 * @returns {string}
 */
const descreverResumoImportacao = (r) => `${r.novos} novo(s), ${r.alterados} alterado(s), ${r.reativados} reativado(s), `
  + `${r.semMudanca} sem mudança, ${r.erros} com erro`;

/* ───────────────────────── Ações ───────────────────────── */

/**
 * Lê as linhas, a empresa e as unidades de uma ação de importação.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {{empresa: string, entradas: EntradaImportacao[], unidades: UnidadeConfig[], hoje: string}}
 */
const prepararImportacao = (dados, contexto) => {
  const empresa = empresaDaGestao(contexto, dados);
  return {
    empresa,
    entradas: lerEntradasImportacao(dados),
    unidades: unidadesDaEmpresa(contexto.config, empresa),
    hoje: dataLocalIso(contexto.instante),
  };
};

/**
 * `gestao.cadastroConferir` {linhas, empresa?}: o que a gravação faria, sem gravar nada.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {{resumo: ResumoImportacao, linhas: LinhaConferida[]}}
 */
const acaoGestaoCadastroConferir = (dados, contexto) => {
  const inicio = Date.now();
  const {
    empresa, entradas, unidades, hoje,
  } = prepararImportacao(dados, contexto);
  const registros = lerRegistrosColaboradores(contexto.config, { empresa: ESCOPO_TODAS });
  const conferencia = classificarImportacao(entradas, registros, empresa, unidades, hoje);
  logTecnico('info', 'importacao', 'conferência', {
    cid: contexto.cid, empresa, linhas: entradas.length, ...conferencia.resumo, ms: Date.now() - inicio,
  });
  return conferenciaParaTela(conferencia);
};

/**
 * `gestao.cadastroGravar` {linhas, empresa?}: refaz a conferência sob o lock e grava as linhas válidas.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {{resumo: ResumoImportacao, linhas: LinhaConferida[], avisos: number}}
 */
const acaoGestaoCadastroGravar = (dados, contexto) => {
  const inicio = Date.now();
  const { config, sessao } = contexto;
  const {
    empresa, entradas, unidades, hoje,
  } = prepararImportacao(dados, contexto);
  const quem = { instante: contexto.instante, autor: autorDaSessao(sessao) };
  const { conferencia, gravacao } = comLockDoScript('cadastro.importar', () => {
    const registros = lerRegistrosColaboradores(config, { empresa: ESCOPO_TODAS });
    const feita = classificarImportacao(entradas, registros, empresa, unidades, hoje);
    return { conferencia: feita, gravacao: gravarPlanoCadastro(config, empresa, feita.plano, registros, quem) };
  });
  registrarEvento(config, {
    cid: contexto.cid,
    instante: contexto.instante,
    empresa,
    papel: sessao.papel,
    quem: sessao.nome,
    cpfQuem: '',
    evento: 'Importação',
    resultado: descreverResumoImportacao(conferencia.resumo),
    detalhe: `${entradas.length} linha(s) recebida(s); ${gravacao.avisos} aviso(s)`,
  });
  registrarEventosDoCadastro(config, contexto, empresa, conferencia.plano, gravacao.telefoneComConsulta);
  logTecnico('info', 'importacao', 'gravação', {
    cid: contexto.cid, empresa, linhas: entradas.length, ...conferencia.resumo, avisos: gravacao.avisos, ms: Date.now() - inicio,
  });
  return { ...conferenciaParaTela(conferencia), avisos: gravacao.avisos };
};
