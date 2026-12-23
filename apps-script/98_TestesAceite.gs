/**
 * @file Testes do Incremento 8 no editor (prompt 14 e 15): critérios de aceite finais que dá para
 * conferir sem Google, rede nem AgendaZap. Rodam dentro de `testarTudo`.
 *
 * Isolamento, resposta do colaborador e do RH e logs são conferidos pelas próprias ações da API
 * (`obterAcoes()[acao].executar`), sobre uma planilha de Estado e uma de logs **em memória**
 * (`planilhaEmMemoria`), registradas no mapa de planilhas abertas da execução só durante o teste:
 * nada toca as planilhas reais nem o cache de configuração. O resto (horário dos lembretes,
 * retenção, linguagem) é conferido nas funções puras. Os critérios que dependem do Google, do
 * AgendaZap ou do navegador estão no roteiro do `TESTE.md` (Incremento 8).
 * Só dados fictícios.
 */

/** Quinta, 18/03/2027, 10:00 em São Paulo. */
const T_INC8 = Date.UTC(2027, 2, 18, 13, 0);

/** IDs fictícios das duas empresas nos testes de isolamento. */
const IDS_ACEITE = Object.freeze({
  COLAB_A: 'c00000000000000a1',
  COLAB_B: 'c00000000000000b1',
  CASO_A: 'k00000000000000a',
  CASO_B: 'k00000000000000b',
  CASO_INEXISTENTE: 'k0000000000000ff',
  AVISO_A: 'a0000000000000a1',
  AVISO_B: 'a0000000000000b1',
  AVISO_INEXISTENTE: 'a00000000000ffff',
  COLAB_INEXISTENTE: 'c0000000000000fff',
  ARQUIVO_A: 'ARQ_A_aaaaaaaaaaaaaaaaaaaa',
  ARQUIVO_B: 'ARQ_B_bbbbbbbbbbbbbbbbbbbb',
});

/** Dados da empresa B que nunca podem aparecer para quem é da empresa A. */
const MARCAS_EMPRESA_B = Object.freeze([
  'empresa-b', 'Empresa B', 'Bruno Bexiga', IDS_ACEITE.COLAB_B, IDS_ACEITE.CASO_B, IDS_ACEITE.AVISO_B, IDS_ACEITE.ARQUIVO_B,
  '98765432100', 'J11.1',
]);

/* ───────────────────────── Planilha em memória ───────────────────────── */

/**
 * Aba em memória com o necessário do `Sheet` que as camadas 08, 09 e 70 usam.
 * Como a planilha real, o apóstrofo do começo de um texto não fica no valor.
 * @param {string} nome
 * @param {unknown[][]} linhas Inclui o cabeçalho.
 * @returns {Record<string, Function>}
 */
const abaEmMemoria = (nome, linhas) => {
  const dados = linhas.map((l) => [...l]);
  const guardar = (v) => (typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v);
  const faixa = (linha, coluna, nLinhas = 1, nColunas = 1) => ({
    getValues: () => Array.from({ length: nLinhas }, (_, i) => Array.from({ length: nColunas }, (__, j) => {
      const l = dados[linha - 1 + i];
      return l && l[coluna - 1 + j] !== undefined ? l[coluna - 1 + j] : '';
    })),
    setValues: (valores) => {
      valores.forEach((vl, i) => {
        while (dados.length < linha + i) dados.push([]);
        vl.forEach((v, j) => { dados[linha - 1 + i][coluna - 1 + j] = guardar(v); });
      });
    },
    setNumberFormat: () => faixa(linha, coluna, nLinhas, nColunas),
    createTextFinder: (texto) => {
      const achados = () => {
        const r = [];
        for (let i = 0; i < nLinhas; i += 1) {
          for (let j = 0; j < nColunas; j += 1) {
            const l = dados[linha - 1 + i];
            if (l && String(l[coluna - 1 + j] ?? '') === String(texto)) r.push({ getRow: () => linha + i });
          }
        }
        return r;
      };
      const finder = {
        matchEntireCell: () => finder,
        findNext: () => achados()[0] || null,
        findAll: () => achados(),
      };
      return finder;
    },
  });
  return {
    getName: () => nome,
    getLastRow: () => dados.length,
    getRange: faixa,
    appendRow: (valores) => { dados.push(valores.map(guardar)); },
    setFrozenRows: () => {},
    linhas: () => dados.map((l) => [...l]),
  };
};

/**
 * Planilha em memória (abas por nome).
 * @param {Record<string, unknown[][]>} abas
 * @returns {{getSheetByName: Function, insertSheet: Function, abas: Map<string, ReturnType<typeof abaEmMemoria>>}}
 */
const planilhaEmMemoria = (abas) => {
  const mapa = new Map(Object.entries(abas).map(([nome, linhas]) => [nome, abaEmMemoria(nome, linhas)]));
  return {
    abas: mapa,
    getSheetByName: (nome) => mapa.get(nome) || null,
    insertSheet: (nome) => {
      mapa.set(nome, abaEmMemoria(nome, []));
      return mapa.get(nome);
    },
    getId: () => 'MEMORIA',
  };
};

/**
 * Roda `executar` com as planilhas de Estado e de logs (2027) do modo da configuração trocadas por
 * planilhas em memória; no fim, devolve o mapa como estava e tira do cache as chaves que as ações
 * podem ter gravado para as empresas fictícias.
 * @template T
 * @param {ConfigSistema} config
 * @param {ReturnType<typeof planilhaEmMemoria>} estado
 * @param {ReturnType<typeof planilhaEmMemoria>} logs
 * @param {() => T} executar
 * @returns {T}
 */
const comPlanilhasEmMemoria = (config, estado, logs, executar) => {
  const ids = [idsDoModo(config).estadoId, idLogsDoAno(config, 2027)];
  const antes = ids.map((id) => PLANILHAS_ABERTAS.get(id));
  PLANILHAS_ABERTAS.set(ids[0], estado);
  PLANILHAS_ABERTAS.set(ids[1], logs);
  try {
    return executar();
  } finally {
    ids.forEach((id, i) => (antes[i] === undefined ? PLANILHAS_ABERTAS.delete(id) : PLANILHAS_ABERTAS.set(id, antes[i])));
    const empresas = ['empresa-a', 'empresa-b', 'empresa-c'];
    cacheRemover([
      ...empresas.flatMap((e) => [`cad:${e}`, `${PAINEL.PREFIXO_VERSAO}${e}`, ...Array.from({ length: 11 }, (_, n) => `${PAINEL.PREFIXO_LISTA}${e}:${n}`)]),
      chaveEstadoColaborador(IDS_ACEITE.COLAB_A), chaveEstadoColaborador(IDS_ACEITE.COLAB_B),
    ]);
  }
};

/* ───────────────────────── Dados das duas empresas ───────────────────────── */

/**
 * Linha da aba Colaboradores.
 * @param {string} id
 * @param {string} empresa
 * @param {string} cpf
 * @param {string} nome
 * @param {string} unidade
 * @returns {unknown[]}
 */
const linhaColaboradorAceite = (id, empresa, cpf, nome, unidade) => valoresDoColaborador({
  id,
  empresa,
  dados: {
    cpf, nome, nascimento: '1990-03-05', telefone: '34900000001', unidade,
  },
  ativo: true,
  periodos: [{ de: '2027-01-04', ate: '' }],
  criadoEm: new Date(Date.UTC(2027, 0, 4)),
  instante: Date.UTC(2027, 0, 4),
  autor: 'RH: teste',
});

/**
 * Caso pendente com leitura (CID e dias), arquivo e SHA-256.
 * @param {string} id
 * @param {string} empresa
 * @param {string} colaborador
 * @param {string} cid
 * @param {string} arquivoId
 * @returns {Caso}
 */
const casoAceite = (id, empresa, colaborador, cid, arquivoId) => ({
  ...casoEnviadoTeste({
    id, empresa, colaborador, arquivoId, sha256: (empresa === 'empresa-a' ? 'a' : 'b').repeat(64), enviadoEm: T_INC8 - (2 * 24 * HORA_MS),
  }),
  situacaoLeitura: 'OK',
  leitura: leituraGravadaTeste({ cid: [cid] }),
});

/**
 * Planilhas de Estado e de logs com uma pessoa, um caso e um aviso em cada empresa.
 * @returns {{estado: ReturnType<typeof planilhaEmMemoria>, logs: ReturnType<typeof planilhaEmMemoria>}}
 */
const planilhasDasDuasEmpresas = () => {
  const aviso = (id, empresa, colaborador) => linhaAvisoTeste({
    id, empresa, colaborador, criadoEm: T_INC8 - 1000,
  }).valores;
  const abas = Object.fromEntries(Object.keys(CABECALHOS_ESTADO).map((nome) => [nome, [[...CABECALHOS_ESTADO[nome]]]]));
  abas[ABAS_ESTADO.COLABORADORES].push(
    linhaColaboradorAceite(IDS_ACEITE.COLAB_A, 'empresa-a', CPFS_TESTE.COLAB, 'Marina Alves', 'Centro'),
    linhaColaboradorAceite(IDS_ACEITE.COLAB_B, 'empresa-b', '98765432100', 'Bruno Bexiga', 'Matriz'),
  );
  abas[ABAS_ESTADO.CASOS].push(
    valoresDoCaso(casoAceite(IDS_ACEITE.CASO_A, 'empresa-a', IDS_ACEITE.COLAB_A, 'M54.5', IDS_ACEITE.ARQUIVO_A)),
    valoresDoCaso(casoAceite(IDS_ACEITE.CASO_B, 'empresa-b', IDS_ACEITE.COLAB_B, 'J11.1', IDS_ACEITE.ARQUIVO_B)),
  );
  abas[ABAS_ESTADO.PARECERES].push(
    ['2027-0001', 'empresa-b', IDS_ACEITE.CASO_B, 1, 'Orientação', IDS_ACEITE.ARQUIVO_B, 'Dra. Teste', '12345/SC', new Date(T_INC8 - 1000), true],
  );
  abas[ABAS_ESTADO.AVISOS].push(
    aviso(IDS_ACEITE.AVISO_A, 'empresa-a', IDS_ACEITE.COLAB_A),
    aviso(IDS_ACEITE.AVISO_B, 'empresa-b', IDS_ACEITE.COLAB_B),
  );
  const logs = planilhaEmMemoria(Object.fromEntries(Object.values(ABAS_LOG).map((nome) => [nome, [['cabeçalho']]])));
  return { estado: planilhaEmMemoria(abas), logs };
};

/**
 * Contexto autenticado de uma ação, sem passar por `obterConfig` (a configuração é a fictícia).
 * @param {ConfigSistema} config
 * @param {Partial<Sessao>} sessao
 * @returns {ContextoAutenticado}
 */
const contextoAceite = (config, sessao) => ({
  cid: '00000000-0000-4000-8000-000000000008',
  instante: T_INC8,
  token: '',
  endereco: '',
  config,
  sessao: sessaoTeste({ ...sessao, criadaEm: T_INC8 - 1000 }),
});

/**
 * Executa uma ação registrada e devolve a resposta como o HTTP a montaria (`{ok, codigo, mensagem}`).
 * @param {string} acao
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {{ok: boolean, codigo: string, mensagem?: string, dados?: unknown}}
 */
const executarAcaoAceite = (acao, dados, contexto) => {
  try {
    return { ok: true, codigo: 'OK', dados: obterAcoes()[acao].executar(dados, contexto) };
  } catch (erro) {
    if (!(erro instanceof ErroApp)) throw erro;
    return { ok: false, codigo: erro.codigo, mensagem: erro.mensagemUsuario };
  }
};

/**
 * O texto contém algum dado da empresa B?
 * @param {string} texto
 * @returns {string} A primeira marca achada, ou ''.
 */
const marcaDaEmpresaB = (texto) => MARCAS_EMPRESA_B.find((m) => texto.includes(m)) || '';

/* ───────────────────────── Suítes ───────────────────────── */

/** @returns {ResultadoCaso[]} */
const testesAceiteIsolamento = () => {
  const config = configTeste();
  const rhA = () => contextoAceite(config, { papel: PAPEIS.RH, empresa: 'empresa-a', pessoa: 'rh-a', nome: 'Ana RH' });
  const colabA = () => contextoAceite(config, { papel: PAPEIS.COLABORADOR, empresa: 'empresa-a', pessoa: IDS_ACEITE.COLAB_A });
  const medica = () => contextoAceite(config, {
    papel: PAPEIS.MEDICA, empresa: ESCOPO_TODAS, pessoa: 'medica', nome: 'Dra. Teste',
  });
  const camposColab = {
    nome: 'Marina Alves', cpf: CPFS_TESTE.COLAB, nascimento: '05/03/1990', telefone: '34900000001', unidade: 'Centro',
  };
  const mesmoErro = (acao, dadosOutra, dadosInexistente) => {
    const { estado, logs } = planilhasDasDuasEmpresas();
    const antes = JSON.stringify(estado.abas.get(ABAS_ESTADO.CASOS).linhas()) + JSON.stringify(estado.abas.get(ABAS_ESTADO.AVISOS).linhas());
    const [outra, inexistente] = comPlanilhasEmMemoria(config, estado, logs, () => [
      executarAcaoAceite(acao, dadosOutra, rhA()), executarAcaoAceite(acao, dadosInexistente, rhA()),
    ]);
    afirmarIgual(outra.ok, false, `${acao}: recusada`);
    afirmarIgual(`${outra.codigo}|${outra.mensagem}`, `${inexistente.codigo}|${inexistente.mensagem}`, `${acao}: mesmo erro`);
    const depois = JSON.stringify(estado.abas.get(ABAS_ESTADO.CASOS).linhas()) + JSON.stringify(estado.abas.get(ABAS_ESTADO.AVISOS).linhas());
    afirmarIgual(depois === antes, true, `${acao}: nada gravado`);
  };
  return rodarSuite('Incremento 8: isolamento entre empresas (15)', [
    ['RH: atestado e parecer de outra empresa recebem o mesmo erro de um caso inexistente', () => {
      mesmoErro('gestao.arquivo', { caso: IDS_ACEITE.CASO_B, tipo: 'atestado' }, { caso: IDS_ACEITE.CASO_INEXISTENTE, tipo: 'atestado' });
      mesmoErro('gestao.arquivo', { caso: IDS_ACEITE.CASO_B, tipo: 'parecer' }, { caso: IDS_ACEITE.CASO_INEXISTENTE, tipo: 'parecer' });
    }],
    ['RH: editar e inativar colaborador de outra empresa = colaborador inexistente', () => {
      mesmoErro('gestao.colaboradorInativar', { id: IDS_ACEITE.COLAB_B }, { id: IDS_ACEITE.COLAB_INEXISTENTE });
      mesmoErro('gestao.colaboradorSalvar', { ...camposColab, id: IDS_ACEITE.COLAB_B }, { ...camposColab, id: IDS_ACEITE.COLAB_INEXISTENTE });
    }],
    ['RH: resolver aviso de outra empresa = aviso inexistente', () => {
      mesmoErro('gestao.avisoResolver', { aviso: IDS_ACEITE.AVISO_B }, { aviso: IDS_ACEITE.AVISO_INEXISTENTE });
    }],
    ['RH: a empresa pedida no corpo é ignorada; painel e colaboradores só da própria, sem CPF, nascimento nem arquivo', () => {
      const { estado, logs } = planilhasDasDuasEmpresas();
      const [painel, colaboradores] = comPlanilhasEmMemoria(config, estado, logs, () => [
        executarAcaoAceite('gestao.painel', { empresa: 'empresa-b', todos: true }, rhA()),
        executarAcaoAceite('gestao.colaboradores', { empresa: 'empresa-b' }, rhA()),
      ]);
      afirmarIgual(`${painel.ok}|${colaboradores.ok}`, 'true|true', 'respondeu');
      const jsonPainel = JSON.stringify(painel.dados);
      afirmarIgual(marcaDaEmpresaB(jsonPainel), '', 'painel sem a empresa B');
      afirmarIgual(marcaDaEmpresaB(JSON.stringify(colaboradores.dados)), '', 'colaboradores sem a empresa B');
      afirmarIgual(jsonPainel.includes(IDS_ACEITE.CASO_A), true, 'painel com o caso da própria empresa');
      ['01234567890', '1990-03-05', '05/03/1990', IDS_ACEITE.ARQUIVO_A, 'a'.repeat(64), 'arquivoId'].forEach((proibido) => {
        afirmarIgual(jsonPainel.includes(proibido), false, `painel sem ${proibido}`);
      });
    }],
    ['Colaborador: nenhuma resposta traz CID, dias, leitura, ID de arquivo, SHA-256 ou parecer', () => {
      const { estado, logs } = planilhasDasDuasEmpresas();
      const [estadoTela, leituraOutra, leituraNenhuma] = comPlanilhasEmMemoria(config, estado, logs, () => [
        executarAcaoAceite('colab.estado', {}, colabA()),
        executarAcaoAceite('colab.registrarLeitura', { sha256: 'b'.repeat(64), falha: 'PDF_CORRUPT' }, colabA()),
        executarAcaoAceite('colab.registrarLeitura', { sha256: 'c'.repeat(64), falha: 'PDF_CORRUPT' }, colabA()),
      ]);
      const json = JSON.stringify(estadoTela.dados);
      ['M54.5', IDS_ACEITE.ARQUIVO_A, 'a'.repeat(64), '"cid"', '"dias"', '"leitura"', '"arquivoId"', '"sha256"', '"parecer"', '"correcao"', '"autenticidade"']
        .forEach((proibido) => afirmarIgual(json.includes(proibido), false, `estado sem ${proibido}`));
      afirmarIgual(marcaDaEmpresaB(json), '', 'estado sem a empresa B');
      afirmarIgual(JSON.stringify(leituraOutra), JSON.stringify(leituraNenhuma), 'arquivo de outra empresa = arquivo desconhecido');
    }],
    ['Médica: vê as duas empresas (escopo "todas")', () => {
      const { estado, logs } = planilhasDasDuasEmpresas();
      const r = comPlanilhasEmMemoria(config, estado, logs, () => executarAcaoAceite('saude.painel', { todos: true }, medica()));
      const json = JSON.stringify(r.dados);
      afirmarIgual(`${json.includes(IDS_ACEITE.CASO_A)}|${json.includes(IDS_ACEITE.CASO_B)}`, 'true|true', 'as duas');
    }],
    ['Logs das ações acima: sem CID, nascimento, token de sessão nem ID de arquivo', () => {
      const { estado, logs } = planilhasDasDuasEmpresas();
      comPlanilhasEmMemoria(config, estado, logs, () => {
        executarAcaoAceite('gestao.avisoResolver', { aviso: IDS_ACEITE.AVISO_A }, rhA());
        executarAcaoAceite('gestao.colaboradorSalvar', { ...camposColab, id: IDS_ACEITE.COLAB_A, telefone: '34900000002' }, rhA());
        executarAcaoAceite('colab.registrarLeitura', { sha256: 'a'.repeat(64), falha: 'PDF_CORRUPT' }, colabA());
      });
      const linhas = [...logs.abas.values()].flatMap((aba) => aba.linhas().slice(1));
      afirmarIgual(linhas.length >= 2, true, `eventos registrados (${linhas.length})`);
      const texto = JSON.stringify(linhas);
      ['M54.5', 'J11.1', '1990-03-05', '05/03/1990', 'a'.repeat(64), IDS_ACEITE.ARQUIVO_A].forEach((proibido) => {
        afirmarIgual(texto.includes(proibido), false, `log sem ${proibido}`);
      });
      afirmarIgual(estado.abas.get(ABAS_ESTADO.AVISOS).linhas()[1][8], AVISO.RESOLVIDO, 'aviso da própria empresa resolvido');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesAceiteHorario = () => {
  const config = configTeste();
  const em = (dataHora) => instanteDaDataHora(dataHora);
  const item = (dia) => ({ ...itemFilaTeste(), dia, chave: chaveDoItemFila(dia, 'c1', DESTINATARIOS_ALERTA.COLABORADOR) });
  return rodarSuite('Incremento 8: horário dos lembretes (15)', [
    ['Janela: 08:59 fora, 09:00 dentro, 11:59 dentro, 12:00 em ponto fora (sem vagas)', () => {
      const janela = janelaDoDia(config, em('2027-03-18 10:00'));
      const dentro = (dataHora) => em(dataHora) >= janela.inicio && em(dataHora) < janela.fim;
      afirmarIgual(['2027-03-18 08:59', '2027-03-18 09:00', '2027-03-18 11:59', '2027-03-18 12:00'].map(dentro).join(), 'false,true,true,false', 'janela');
      afirmarIgual(capacidadeRestante(em('2027-03-18 12:00'), janela, 2), 0, 'sem vaga às 12:00');
      afirmarIgual(capacidadeRestante(em('2027-03-18 11:59'), janela, 2), 2, 'último minuto');
    }],
    ['Item reservado antes das 12:00 e processado às 12:00 em ponto não sai; às 11:59:59 sai', () => {
      const hoje = item('2027-03-18');
      afirmarIgual(lembreteForaDoHorario(config, hoje, em('2027-03-18 12:00')), true, '12:00');
      afirmarIgual(lembreteForaDoHorario(config, hoje, em('2027-03-18 12:00') - 1000), false, '11:59:59');
    }],
    ['Virada do dia e gatilho atrasado: item de ontem nunca sai hoje; chave nova por dia, a mesma no mesmo dia', () => {
      afirmarIgual(lembreteForaDoHorario(config, item('2027-03-17'), em('2027-03-18 09:30')), true, 'ontem');
      afirmarIgual(janelaDoDia(config, em('2027-03-18 00:00')).dia, '2027-03-18', 'meia-noite já é o dia novo');
      afirmarIgual(janelaDoDia(config, em('2027-03-18 00:00') - 1).dia, '2027-03-17', '23:59:59 ainda é ontem');
      afirmarIgual(chaveDoItemFila('2027-03-18', 'c1', 'COLABORADOR'), item('2027-03-18').chave, 'reprocessar: mesma chave');
      afirmarIgual(chaveDoItemFila('2027-03-19', 'c1', 'COLABORADOR') === item('2027-03-18').chave, false, 'dia seguinte: outra');
    }],
    ['Fechamento: às 12:00 em ponto o dia de hoje fecha; gatilho que volta depois de dias fecha os esquecidos (até 7)', () => {
      const janela = janelaDoDia(config, em('2027-03-18 12:00'));
      afirmarIgual(diasParaFechar('2027-03-17', janela, em('2027-03-18 12:00')).join(), '2027-03-18', 'hoje às 12:00');
      afirmarIgual(diasParaFechar('2027-03-17', janela, em('2027-03-18 11:59')).join(), '', 'ainda não');
      afirmarIgual(diasParaFechar('2027-03-01', janela, em('2027-03-18 09:00')).length, 7, 'no máximo 7 para trás');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesAceiteAgenda = () => rodarSuite('Incremento 8: casos de borda da agenda (15)', [
  ['AgendaZap fora do ar ou com o token recusado: agenda indisponível (caso preservado), nunca conflito de cadastro', () => {
    [0, 429, 500, 503, 401, 403].forEach((status) => {
      afirmarIgual(classificarRespostaAz(status, { status: 'error', message: 'falha' }).resultado, RESULTADOS_AZ.TRANSITORIO, `HTTP ${status}`);
    });
  }],
  ['Mesmo horário pedido por dois: a recusa do segundo é "horário", que devolve os horários atualizados', () => {
    afirmarIgual(classificarRespostaAz(409, { status: 'error', message: 'x' }).resultado, RESULTADOS_AZ.HORARIO, '409');
    afirmarIgual(classificarRespostaAz(422, { status: 'error', message: 'Horário indisponível' }).resultado, RESULTADOS_AZ.HORARIO, 'mensagem');
  }],
  ['Recusa por cadastro continua conflito (nunca outro CPF)', () => {
    afirmarIgual(classificarRespostaAz(422, { status: 'error', message: 'CPF já cadastrado para outro cliente' }).resultado, RESULTADOS_AZ.CPF_REPETIDO, 'CPF');
    afirmarIgual(classificarRespostaAz(422, { status: 'error', message: 'telefone inválido' }).resultado, RESULTADOS_AZ.PERMANENTE, 'telefone');
  }],
]);

/** @returns {ResultadoCaso[]} */
const testesAceiteRetencaoELinguagem = () => rodarSuite('Incremento 8: retenção, linguagem e produção (15)', [
  ['Retenção: nenhuma ação da API apaga ou exclui (só encerrar, inativar e resolver)', () => {
    const acoes = Object.keys(obterAcoes());
    afirmarIgual(acoes.filter((a) => /exclu|apag|delet|remov|lixeira/i.test(a)).join(), '', 'ações');
    afirmarIgual(acoes.includes('admin.encerrarCaso') && acoes.includes('gestao.colaboradorInativar'), true, 'saídas sem apagar');
  }],
  ['Linguagem: mensagens ao usuário e textos padrão sem "homologar", "abonar", "apto" ou "ASO"', () => {
    const textos = [...Object.values(MENSAGENS_USUARIO), ...TEXTOS_PADRAO.map((l) => l[1])];
    afirmarIgual(textos.filter((t) => PALAVRAS_PROIBIDAS.test(t)).join(' | '), '', 'textos');
  }],
  ['Endereços reservados: as pastas publicadas do site não podem ser código de empresa', () => {
    ['assets', 'teste', 'saude', 'admin', 'demo'].forEach((reservado) => {
      afirmarIgual(ENDERECOS_RESERVADOS.includes(reservado), true, reservado);
    });
  }],
  ['Modo teste completo: reconciliação só com os telefones de teste; fechamento do dia por modo', () => {
    const producao = configTeste();
    const teste = { ...producao, teste: { ativo: true, telefones: ['34900000001'] } };
    const deles = [{ telefone: '5534900000001' }, { telefone: '5534999999999' }, { telefone: '' }];
    afirmarIgual(consultasDoModo(teste, deles).map((d) => d.telefone).join(), '5534900000001', 'teste: só os da lista');
    afirmarIgual(consultasDoModo(producao, deles).length, 3, 'produção: todos');
    afirmarIgual(`${propriedadeDoModo(producao, 'X')}|${propriedadeDoModo(teste, 'X')}`, 'X|X_TESTE', 'propriedade por modo');
  }],
  ['Sessão presa ao modo: a do cache lida em outro modo vale como ausente', () => {
    const config = configTeste();
    const sessao = sessaoDoCache(sessaoParaCache({ ...sessaoTeste(), modo: 't' }), 'a'.repeat(64));
    afirmarIgual(`${modoDaConfig(config)}|${sessao.modo}`, 'p|t', 'produção × teste');
    afirmarIgual(sessaoDoCache(sessaoParaCache(sessaoTeste()), 'a'.repeat(64)).modo, '', 'sessão antiga sem modo: lida de novo');
  }],
  ['Virada para produção: os itens que barram e os que só avisam', () => {
    const semCodigoAdmin = configTeste();
    const config = { ...semCodigoAdmin, acessos: semCodigoAdmin.acessos.map((a) => (a.papel === PAPEIS.ADMIN ? { ...a, codigo: 'f'.repeat(64) } : a)) };
    const base = {
      config, propriedades: { AGENDAZAP_TOKEN: 'x', PEPPER_CODIGO: 'y' }, gatilhosFaltando: [], versaoPublicada: VERSAO_BACKEND, falhasTestes: 0, agora: T_INC8,
    };
    const barram = (itens) => itens.filter((i) => i.nivel === '❌').map((i) => i.texto);
    afirmarIgual(barram(conferenciaDeProducao(base)).join(' | '), '', 'pronto');
    afirmarIgual(conferenciaDeProducao(base).some((i) => i.nivel === '⚠️' && /sem linha de base/.test(i.texto)), true, 'linha de base só avisa');
    afirmarIgual(conferenciaDeProducao(base).some((i) => i.nivel === '⚠️' && /privacidade/.test(i.texto)), true, 'privacidade padrão só avisa');
    const emTeste = conferenciaDeProducao({ ...base, config: { ...config, teste: { ativo: true, telefones: ['34900000001'] } } });
    afirmarIgual(barram(emTeste).some((t) => /modo teste/i.test(t)), true, 'modo teste ligado barra');
    afirmarIgual(barram(conferenciaDeProducao({ ...base, config: semCodigoAdmin })).some((t) => /sem código/i.test(t)), true, 'médica ou admin sem código barra');
    afirmarIgual(barram(conferenciaDeProducao({ ...base, agora: Date.UTC(2028, 5, 1) })).some((t) => /logs de produção de 2028/.test(t)), true, 'logs do ano');
    const versao = conferenciaDeProducao({ ...base, versaoPublicada: '0.0.1' });
    afirmarIgual(versao.some((i) => i.nivel === '❌' && /versão/i.test(i.texto)), true, 'versão publicada diferente barra');
  }],
]);

/**
 * Suítes do Incremento 8 (chamadas por `executarTestes`).
 * @returns {ResultadoCaso[]}
 */
const testesIncremento8 = () => [
  ...testesAceiteIsolamento(), ...testesAceiteHorario(), ...testesAceiteAgenda(), ...testesAceiteRetencaoELinguagem(),
];
