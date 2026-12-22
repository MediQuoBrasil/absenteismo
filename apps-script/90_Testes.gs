/**
 * @file Testes executados no próprio Apps Script (prompt 13.2).
 *
 * Origem: nf-mediquo/apps-script/90_Testes.gs. Mudou: suítes deste produto e `executarTestes`, que
 * devolve o resultado sem lançar (usado por `atualizarSistema` e pelo menu).
 *
 * Como rodar: no editor, selecione `testarTudo` e clique em Executar. O registro mostra cada falha
 * e o resumo; se algo falhar, a execução termina com erro (vermelha em "Execuções").
 * Rápidos e isolados: não tocam nas planilhas reais, no AgendaZap, nas plataformas nem na OMS.
 * O cache só é usado com chaves próprias de teste, removidas no fim.
 */

/**
 * @typedef {Object} ResultadoCaso
 * @property {string} suite
 * @property {string} caso
 * @property {boolean} ok
 * @property {string} [erro]
 */

/**
 * @param {unknown} obtido
 * @param {unknown} esperado
 * @param {string} rotulo
 * @returns {void}
 * @throws {Error} Quando diferentes.
 */
const afirmarIgual = (obtido, esperado, rotulo) => {
  if (obtido !== esperado) throw new Error(`${rotulo}: esperado "${esperado}", obtido "${obtido}"`);
};

/**
 * @param {() => unknown} executar
 * @param {(erro: unknown) => boolean} conferir
 * @param {string} rotulo
 * @returns {void}
 * @throws {Error} Quando não lança ou lança outro erro.
 */
const afirmarLanca = (executar, conferir, rotulo) => {
  try {
    executar();
  } catch (erro) {
    if (conferir(erro)) return;
    throw new Error(`${rotulo}: lançou outro erro (${erro && erro.message})`);
  }
  throw new Error(`${rotulo}: deveria ter lançado erro`);
};

/**
 * Executa os casos de uma suíte, sem parar na primeira falha.
 * @param {string} suite
 * @param {Array<[string, () => void]>} casos
 * @returns {ResultadoCaso[]}
 */
const rodarSuite = (suite, casos) => casos.map(([caso, executar]) => {
  try {
    executar();
    return { suite, caso, ok: true };
  } catch (erro) {
    return {
      suite, caso, ok: false, erro: erro && erro.message ? erro.message : String(erro),
    };
  }
});

/** @param {unknown} erro @returns {boolean} */
const ehConfigError = (erro) => erro instanceof ConfigError;

/**
 * @param {string} codigo
 * @returns {(erro: unknown) => boolean}
 */
const ehCodigo = (codigo) => (erro) => erro instanceof ErroApp && erro.codigo === codigo;

/* ───────────────────────── Dados fictícios ───────────────────────── */

/** IDs no formato do Google (fictícios). */
const IDS_TESTE = Object.freeze({
  ESTADO: 'ESTADO_aaaaaaaaaaaaaaaaaaaa',
  ESTADO_TESTE: 'ESTADO_TESTE_aaaaaaaaaaaaaa',
  RAIZ: 'RAIZ_aaaaaaaaaaaaaaaaaaaaaa',
  RAIZ_TESTE: 'RAIZ_TESTE_aaaaaaaaaaaaaaaa',
  LOGS: 'LOGS_aaaaaaaaaaaaaaaaaaaaaa',
  LOGS_TESTE: 'LOGS_TESTE_aaaaaaaaaaaaaaaa',
});

/** Códigos de endereço fictícios: são o caminho da URL (D28). */
const CODIGOS_TESTE = Object.freeze({
  A_COLAB: 'portal-a',
  A_RH: 'gestao-a',
  B_COLAB: 'portal-b',
  INATIVA: 'inativa',
});

/**
 * Configuração bruta válida (como vem das abas).
 * @returns {ConfigBruta}
 */
const configBrutaTeste = () => {
  const ids = {
    [CHAVES_CONFIG.estadoId]: IDS_TESTE.ESTADO,
    [CHAVES_CONFIG.estadoTesteId]: IDS_TESTE.ESTADO_TESTE,
    [CHAVES_CONFIG.raizId]: IDS_TESTE.RAIZ,
    [CHAVES_CONFIG.raizTesteId]: IDS_TESTE.RAIZ_TESTE,
  };
  return {
    parametros: [
      ...parametrosPadrao().map(([chave, valor]) => [chave, ids[chave] || valor]),
      [`${CHAVES_CONFIG.prefixoLogs}2027`, IDS_TESTE.LOGS],
      [`${CHAVES_CONFIG.prefixoLogsTeste}2027`, IDS_TESTE.LOGS_TESTE],
    ],
    empresas: [
      ['empresa-a', 'Empresa A', CODIGOS_TESTE.A_COLAB, CODIGOS_TESTE.A_RH, 'mediquo', '', '1', '2', 'sim'],
      ['empresa-b', 'Empresa B', CODIGOS_TESTE.B_COLAB, '', 'mediquo', '', '3', '4', 'sim'],
      ['empresa-c', 'Empresa C', CODIGOS_TESTE.INATIVA, '', 'mediquo', '', '', '', 'nao'],
    ],
  };
};

/**
 * Troca o valor de uma chave da configuração bruta (inclui se faltar).
 * @param {ConfigBruta} bruta
 * @param {string} chave
 * @param {string} valor
 * @returns {ConfigBruta}
 */
const trocarParametro = (bruta, chave, valor) => {
  const tem = bruta.parametros.some(([c]) => c === chave);
  return {
    ...bruta,
    parametros: tem ? bruta.parametros.map(([c, v]) => [c, c === chave ? valor : v]) : [...bruta.parametros, [chave, valor]],
  };
};

/**
 * Configuração validada fictícia.
 * @param {Partial<ConfigSistema>} [troca]
 * @returns {ConfigSistema}
 */
const configTeste = (troca = {}) => ({ ...validarConfig(configBrutaTeste()), ...troca });

/* ───────────────────────── Suítes ───────────────────────── */

/** @returns {ResultadoCaso[]} */
const testesTexto = () => rodarSuite('Texto e telefone', [
  ['Dígitos, espaços e nomes', () => {
    afirmarIgual(somenteDigitos('012.345.678-90'), '01234567890', 'dígitos');
    afirmarIgual(normalizarEspacos('  a \n b  '), 'a b', 'espaços');
    afirmarIgual(normalizarNomeComparacao(' José  da Silva '), 'JOSE DA SILVA', 'nome');
  }],
  ['Celular com WhatsApp (D14)', () => {
    afirmarIgual(celularValido('34997758727'), true, 'celular');
    afirmarIgual(celularValido('3433334444'), false, '10 dígitos (fixo)');
    afirmarIgual(celularValido('20997758727'), false, 'DDD 20 não existe');
    afirmarIgual(celularValido('34897758727'), false, 'sem 9 depois do DDD');
    afirmarIgual(telefoneE164('34997758727'), '5534997758727', 'E.164');
    afirmarIgual(mascararTelefone('34997758727'), '(34) •••••-8727', 'máscara');
  }],
  ['CPF', () => {
    afirmarIgual(cpfValido('12345678909'), true, 'válido');
    afirmarIgual(cpfValido('12345678900'), false, 'dígito errado');
    afirmarIgual(cpfValido('11111111111'), false, 'repetido');
    afirmarIgual(cpfValido('1234567890'), false, 'curto');
  }],
  ['Célula segura contra fórmula', () => {
    afirmarIgual(celulaSegura('=1+1'), "'=1+1", 'igual');
    afirmarIgual(celulaSegura('\t=1'), "'\t=1", 'tab');
    afirmarIgual(celulaSegura('Ana'), 'Ana', 'normal');
    afirmarIgual(celulaSegura(5), 5, 'número');
    afirmarIgual(celulaTextoDigitos('01234567890'), "'01234567890", 'CPF texto');
  }],
  ['Datas no fuso de São Paulo', () => {
    const instante = Date.UTC(2027, 0, 1, 2, 30);
    afirmarIgual(formatarInstante(instante), '31/12/2026 23:30', 'virada do ano em SP');
    afirmarIgual(dataLocalIso(instante), '2026-12-31', 'data local');
    afirmarIgual(partesLocais(Date.UTC(2026, 11, 21, 15)).diaSemana, 1, 'segunda-feira');
  }],
]);

/** @returns {ResultadoCaso[]} */
const testesErros = () => rodarSuite('Erros', [
  ['Código desconhecido vira ERRO_INTERNO', () => {
    afirmarIgual(new ErroApp('INEXISTENTE').codigo, CODIGOS_ERRO.ERRO_INTERNO, 'código');
    afirmarIgual(new ConfigError('x').codigo, CODIGOS_ERRO.CONFIG_INVALIDA, 'config');
  }],
  ['Resposta de erro segura, sem detalhe interno', () => {
    const r = respostaDeErro(new ConfigError('aba Parametros sumiu'), { cid: 't', acao: 't' });
    afirmarIgual(r.codigo, 'CONFIG_INVALIDA', 'código');
    afirmarIgual(r.mensagem, 'Sistema temporariamente indisponível.', 'mensagem');
    const inesperado = respostaDeErro(new TypeError('x is undefined'), { cid: 't', acao: 't' });
    afirmarIgual(inesperado.mensagem.includes('undefined'), false, 'sem pilha nem detalhe');
  }],
]);

/** @returns {ResultadoCaso[]} */
const testesConfig = () => {
  const invalida = (bruta, rotulo) => afirmarLanca(() => validarConfig(bruta), ehConfigError, rotulo);
  const C = CHAVES_CONFIG;
  return rodarSuite('Configuração', [
    ['Configuração da instalação é válida', () => {
      const c = validarConfig(configBrutaTeste());
      afirmarIgual(c.teste.ativo, false, 'teste desligado');
      afirmarIgual(c.lembrete.inicio.hora, 9, 'lembrete 09:00');
      afirmarIgual(c.lembrete.porMinuto, 2, '2 por minuto');
      afirmarIgual(c.agenda.janelaDias, 7, 'janela');
      afirmarIgual(c.planilhas.logsPorAno['2027'], IDS_TESTE.LOGS, 'logs por ano');
      afirmarIgual(c.webAppUrl, '', 'URL vazia permitida');
    }],
    ['Endereços: só empresas ativas, com a frente certa', () => {
      const c = validarConfig(configBrutaTeste());
      afirmarIgual(c.enderecos[CODIGOS_TESTE.A_RH].frente, 'rh', 'rh');
      afirmarIgual(c.enderecos[CODIGOS_TESTE.B_COLAB].empresa, 'empresa-b', 'empresa');
      afirmarIgual(c.enderecos[CODIGOS_TESTE.INATIVA], undefined, 'inativa fora');
    }],
    ['Endereço legível: minúsculas e sem barras; reservado ou fora do formato → ConfigError', () => {
      const base = configBrutaTeste();
      const empresa = (colab, rh) => ({ ...base, empresas: [['empresa-a', 'A', colab, rh, '', '', '', '', 'sim']] });
      const c = validarConfig(empresa(' /Funcionarios/ ', 'GESTAO'));
      afirmarIgual(c.enderecos.funcionarios.frente, 'colaborador', 'barras e maiúsculas');
      afirmarIgual(c.enderecos.gestao.frente, 'rh', 'rh em minúsculas');
      ['teste', 'assets', 'saude', 'admin'].forEach((r) => invalida(empresa(r, ''), `reservado ${r}`));
      ['a', '-rh', 'rh dp', 'sáude', 'rh/dp'].forEach((r) => invalida(empresa('', r), `formato ${r}`));
      invalida(empresa('gestao', 'GESTAO'), 'colaborador e RH iguais');
    }],
    ['Valores inválidos → ConfigError (nunca padrão silencioso)', () => {
      [
        [C.testeAtivo, 'talvez'], [C.lembreteInicio, '9h'], [C.lembreteInicio, '12:00'], [C.lembretePorMinuto, '3'],
        [C.agendaAntecedencia, 'abc'], [C.agendaJanelaDias, '0'], [C.consultaDestaqueAntes, '500'],
        [C.webAppUrl, 'http://exemplo.com/exec'], [C.estadoId, ''], [C.raizTesteId, 'curto'],
        [C.testeTelefones, '3433334444'], [`${C.prefixoLogs}20xx`, IDS_TESTE.LOGS], [C.pausaLembretes, ''],
      ].forEach(([chave, valor]) => invalida(trocarParametro(configBrutaTeste(), chave, valor), `${chave}=${valor}`));
    }],
    ['Modo teste exige telefones', () => {
      invalida(trocarParametro(configBrutaTeste(), C.testeAtivo, 'sim'), 'sem telefones');
      const ok = trocarParametro(trocarParametro(configBrutaTeste(), C.testeAtivo, 'sim'), C.testeTelefones, '34997758727; 31 99999-0000');
      afirmarIgual(validarConfig(ok).teste.telefones.join(','), '34997758727,31999990000', 'telefones');
    }],
    ['Chave repetida e empresas inválidas → ConfigError', () => {
      const base = configBrutaTeste();
      invalida({ ...base, parametros: [...base.parametros, [C.testeAtivo, 'nao']] }, 'repetida');
      invalida({ ...base, empresas: [['empresa-a', 'A', 'x', '', '', '', '', '', 'sim']] }, 'código de 1 caractere');
      invalida({ ...base, empresas: [...base.empresas, ['empresa-d', 'D', CODIGOS_TESTE.A_COLAB, '', '', '', '', '', 'sim']] }, 'código repetido');
      invalida({ ...base, empresas: [['Empresa A', 'A', '', '', '', '', '', '', 'sim']] }, 'ID com maiúscula e espaço');
      invalida({ ...base, empresas: [['empresa-a', 'A', '', '', '', '', '', '', 'talvez']] }, 'ativa');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesModoTeste = () => rodarSuite('Modo teste', [
  ['Ligar o modo troca os IDs (D21)', () => {
    const producao = configTeste();
    const teste = configTeste({ teste: { ativo: true, telefones: ['34997758727'] } });
    afirmarIgual(idsDoModo(producao).estadoId, IDS_TESTE.ESTADO, 'estado produção');
    afirmarIgual(idsDoModo(teste).estadoId, IDS_TESTE.ESTADO_TESTE, 'estado teste');
    afirmarIgual(idsDoModo(teste).raizId, IDS_TESTE.RAIZ_TESTE, 'raiz teste');
    afirmarIgual(idLogsDoAno(teste, 2027), IDS_TESTE.LOGS_TESTE, 'logs teste');
    afirmarIgual(idLogsDoAno(producao, 2030), null, 'ano sem planilha');
  }],
  ['Telefones fora da lista não recebem nada no teste', () => {
    const teste = configTeste({ teste: { ativo: true, telefones: ['34997758727'] } });
    afirmarIgual(telefonePermitidoNoModo(teste, '34997758727'), true, 'da lista');
    afirmarIgual(telefonePermitidoNoModo(teste, '31999990000'), false, 'fora da lista');
    afirmarIgual(telefonePermitidoNoModo(configTeste(), '31999990000'), true, 'produção');
  }],
]);

/** @returns {ResultadoCaso[]} */
const testesEscopo = () => {
  const linhas = [
    { linha: 2, valores: ['c1', 'empresa-a'] }, { linha: 3, valores: ['c2', 'empresa-b'] }, { linha: 4, valores: ['c3', 'empresa-a'] },
  ];
  const ehEscopo = ehCodigo(CODIGOS_ERRO.ESCOPO_INVALIDO);
  return rodarSuite('Escopo e isolamento entre empresas', [
    ['Sem escopo, nenhuma leitura', () => {
      [undefined, null, {}, { empresa: '' }, { empresa: 'Empresa A' }, 'empresa-a'].forEach((escopo, i) => {
        afirmarLanca(() => filtrarPorEscopo(linhas, ABAS_ESTADO.CASOS, escopo), ehEscopo, `escopo ${i}`);
      });
    }],
    ['Empresa vê só as próprias linhas; "todas" vê tudo', () => {
      afirmarIgual(filtrarPorEscopo(linhas, ABAS_ESTADO.CASOS, { empresa: 'empresa-a' }).map((l) => l.valores[0]).join(), 'c1,c3', 'A');
      afirmarIgual(filtrarPorEscopo(linhas, ABAS_ESTADO.CASOS, { empresa: 'empresa-b' }).length, 1, 'B');
      afirmarIgual(filtrarPorEscopo(linhas, ABAS_ESTADO.CASOS, { empresa: ESCOPO_TODAS }).length, 3, 'todas');
    }],
    ['Aba global só com escopo "todas"', () => {
      afirmarLanca(() => filtrarPorEscopo(linhas, ABAS_ESTADO.BLOQUEIOS, { empresa: 'empresa-a' }), ehEscopo, 'bloqueios com empresa');
      afirmarIgual(filtrarPorEscopo(linhas, ABAS_ESTADO.BLOQUEIOS, { empresa: ESCOPO_TODAS }).length, 3, 'bloqueios todas');
      afirmarLanca(() => filtrarPorEscopo(linhas, 'AbaInventada', { empresa: ESCOPO_TODAS }), ehEscopo, 'aba desconhecida');
    }],
    ['Escrita de outra empresa é recusada', () => {
      afirmarLanca(() => conferirEscritaNoEscopo([['c9', 'empresa-b']], ABAS_ESTADO.CASOS, { empresa: 'empresa-a' }), ehEscopo, 'outra empresa');
      conferirEscritaNoEscopo([['c9', 'empresa-a']], ABAS_ESTADO.CASOS, { empresa: 'empresa-a' });
    }],
    ['Toda aba com empresa tem "Empresa" na coluna B', () => {
      Object.keys(CABECALHOS_ESTADO).forEach((aba) => {
        if (COLUNA_EMPRESA[aba] !== null) afirmarIgual(CABECALHOS_ESTADO[aba][1], 'Empresa', aba);
      });
    }],
  ]);
};

/**
 * JWT sintético (assinatura falsa) para os testes do `hash` da Mevo.
 * @param {Record<string, unknown>} payload
 * @returns {string}
 */
const jwtTeste = (payload) => {
  const parte = (obj) => Utilities.base64EncodeWebSafe(JSON.stringify(obj)).replace(/=+$/, '');
  return `${parte({ alg: 'HS256', typ: 'JWT' })}.${parte(payload)}.assinaturaFalsa`;
};

/** @returns {ResultadoCaso[]} */
const testesPlataformas = () => {
  const P = PLATAFORMAS_PADRAO;
  const agora = Date.UTC(2026, 11, 22, 12);
  return rodarSuite('Links de plataformas (D23, D25)', [
    ['Mevo com utm_* e s: código lido, parâmetros descartados', () => {
      const r = reconhecerLink(' https://re.mevosaude.com.br/AB12CD3?utm_source=whatsapp&s=w \n', P);
      afirmarIgual(`${r.ok}|${r.plataforma.id}|${r.codigo}`, 'true|mevo|AB12CD3', 'reconhecido');
      afirmarIgual(r.descartados.join(','), 'utm_source,s', 'descartados');
      afirmarIgual(montarUrlOficial(r.plataforma, r.codigo, r.parametros), 'https://re.mevosaude.com.br/AB12CD3', 'URL sem utm');
    }],
    ['Mevo com hash: só o hash é aceito', () => {
      const r = reconhecerLink('https://re.mevosaude.com.br/AB12CD3?hash=aaa.bbb.ccc&s=wpp', P);
      afirmarIgual(r.parametros.hash, 'aaa.bbb.ccc', 'hash');
      afirmarIgual(montarUrlOficial(r.plataforma, r.codigo, r.parametros), 'https://re.mevosaude.com.br/AB12CD3?hash=aaa.bbb.ccc', 'URL');
    }],
    ['Memed com /receita e utm', () => {
      const r = reconhecerLink('https://assistant.memed.com.br/p/a1B2c3/receita?utm_source=copylink', P);
      afirmarIgual(`${r.plataforma.id}|${r.codigo}`, 'memed|a1B2c3', 'memed');
      afirmarIgual(montarUrlOficial(r.plataforma, r.codigo, r.parametros), 'https://assistant.memed.com.br/p/a1B2c3', 'URL');
    }],
    ['Link quebrado em linhas é juntado', () => {
      afirmarIgual(reconhecerLink('https://assistant.memed.com.br/p/\na1B2c3', P).codigo, 'a1B2c3', 'junto');
    }],
    ['Recusados: http, outro domínio, domínio parecido, caminho errado, usuário no host', () => {
      afirmarIgual(reconhecerLink('http://re.mevosaude.com.br/AB12CD3', P).motivo, 'NAO_E_LINK', 'http');
      afirmarIgual(reconhecerLink('https://exemplo.com/AB12CD3', P).motivo, 'DOMINIO_DESCONHECIDO', 'outro domínio');
      afirmarIgual(reconhecerLink('https://re.mevosaude.com.br.exemplo.com/AB12CD3', P).motivo, 'DOMINIO_DESCONHECIDO', 'sufixo');
      afirmarIgual(reconhecerLink('https://assistant.memed.com.br/x/a1B2c3', P).motivo, 'CAMINHO_INVALIDO', 'caminho');
      afirmarIgual(reconhecerLink('https://user@re.mevosaude.com.br/AB12CD3', P).ok, false, 'usuário');
      afirmarIgual(reconhecerLink('texto qualquer', P).motivo, 'NAO_E_LINK', 'texto');
    }],
    ['Plataforma inativa não é reconhecida', () => {
      const inativas = P.map((p) => ({ ...p, ativa: false }));
      afirmarIgual(reconhecerLink('https://re.mevosaude.com.br/AB12CD3', inativas).motivo, 'DOMINIO_DESCONHECIDO', 'inativa');
    }],
    ['Endereço de validação pelo token', () => {
      afirmarIgual(montarUrlValidacao(P[0], '123456'), 'https://emr.nexodata.com.br/api/prescricao/atestado/validar/123456', 'mevo');
      afirmarIgual(montarUrlValidacao(P[0], '12/../x'), null, 'token inválido');
      afirmarIgual(montarUrlValidacao(P[1], '123456'), null, 'memed sem validação');
    }],
    ['hash da Mevo: código, validade e formato', () => {
      const exp = Math.floor(agora / 1000) + 3600;
      afirmarIgual(analisarHashMevo(jwtTeste({ prescriptionToken: 'AB12CD3', exp }), 'AB12CD3', agora).valido, true, 'válido');
      afirmarIgual(analisarHashMevo(jwtTeste({ prescriptionToken: 'OUTRO12', exp }), 'AB12CD3', agora).motivo, 'CODIGO_DIFERENTE', 'outro código');
      afirmarIgual(analisarHashMevo(jwtTeste({ prescriptionToken: 'AB12CD3', exp: exp - 7200 }), 'AB12CD3', agora).motivo, 'VENCIDO', 'vencido');
      afirmarIgual(analisarHashMevo('nao-e-jwt', 'AB12CD3', agora).motivo, 'FORMATO', 'formato');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesAgendaZap = () => rodarSuite('AgendaZap (sem rede)', [
  ['Máscara do CPF', () => afirmarIgual(aplicarMascara('01234567890', '000.000.000-00'), '012.345.678-90', 'máscara')],
  ['Classificação das respostas', () => {
    const c = (status, json) => classificarRespostaAz(status, json).resultado;
    afirmarIgual(c(200, { status: 'success' }), RESULTADOS_AZ.SUCESSO, 'sucesso');
    afirmarIgual(c(0, null), RESULTADOS_AZ.TRANSITORIO, 'rede');
    afirmarIgual(c(429, null), RESULTADOS_AZ.TRANSITORIO, '429');
    afirmarIgual(c(503, null), RESULTADOS_AZ.TRANSITORIO, '5xx');
    afirmarIgual(c(400, { message: 'CPF já cadastrado para outro cliente' }), RESULTADOS_AZ.CPF_REPETIDO, 'CPF');
    afirmarIgual(c(409, { message: 'x' }), RESULTADOS_AZ.HORARIO, '409');
    afirmarIgual(c(422, { message: 'Horário indisponível' }), RESULTADOS_AZ.HORARIO, 'horário');
    afirmarIgual(c(400, { message: 'telefone inválido' }), RESULTADOS_AZ.PERMANENTE, 'permanente');
    afirmarIgual(c(200, { status: 'error', message: 'x' }), RESULTADOS_AZ.PERMANENTE, '200 sem sucesso');
  }],
  ['Query codificada', () => afirmarIgual(montarQuery({ periodo_inicio: '01/03/2026 00:00', id: 5 }), 'periodo_inicio=01%2F03%2F2026%2000%3A00&id=5', 'query')],
  ['Cancelamento só com A, R ou N', () => {
    afirmarLanca(() => cancelarAgendamentoAz('h', 'F', ''), (e) => /status de cancelamento/.test(e.message), 'F');
  }],
]);

/** @returns {ResultadoCaso[]} */
const testesLogCliente = () => {
  const valido = () => ({
    frente: 'colaborador', codigoEndereco: CODIGOS_TESTE.A_COLAB, tipo: 'falha', etapa: 'leitura.pdf', codigo: 'PDF_CORRUPT',
    ms: 1200, metodo: 'texto', navegador: 'Chrome 131', sistema: 'Android 14', versaoFrontend: '0.1.0',
  });
  const ehInvalida = ehCodigo(CODIGOS_ERRO.REQUISICAO_INVALIDA);
  const ehNaoAutorizado = ehCodigo(CODIGOS_ERRO.NAO_AUTORIZADO);
  return rodarSuite('log.cliente', [
    ['Registro válido passa', () => afirmarIgual(validarLogCliente(valido()).etapa, 'leitura.pdf', 'etapa')],
    ['Só campos fixos, nos formatos esperados', () => {
      [
        { ...valido(), cid: 'x' }, { ...valido(), texto: 'M54.5' }, { ...valido(), codigo: '' }, { ...valido(), ms: -1 },
        { ...valido(), ms: 1.5 }, { ...valido(), frente: 'outra' }, { ...valido(), etapa: 'Leitura PDF' },
        { ...valido(), versaoFrontend: 'v1' }, { ...valido(), navegador: '<script>' }, { ...valido(), metodo: 'foto' },
        { ...valido(), codigoEndereco: 'x' }, { ...valido(), codigoEndereco: 'rh dp' },
      ].forEach((dados, i) => afirmarLanca(() => validarLogCliente(dados), ehInvalida, `caso ${i}`));
      afirmarIgual(validarLogCliente({ ...valido(), codigoEndereco: '/Portal-A/' }).codigoEndereco, 'portal-a', 'normaliza');
      afirmarIgual(validarLogCliente({ ...valido(), tipo: 'tempo', codigo: '' }).tipo, 'tempo', 'tempo sem código');
    }],
    ['Sem sessão: só código de endereço válido da mesma frente', () => {
      const config = configTeste();
      afirmarIgual(autorizarLogCliente(config, validarLogCliente(valido())).empresa, 'empresa-a', 'colaborador A');
      afirmarLanca(() => autorizarLogCliente(config, validarLogCliente({ ...valido(), codigoEndereco: CODIGOS_TESTE.A_RH })), ehNaoAutorizado, 'código de RH na frente do colaborador');
      afirmarLanca(() => autorizarLogCliente(config, validarLogCliente({ ...valido(), codigoEndereco: CODIGOS_TESTE.INATIVA })), ehNaoAutorizado, 'empresa inativa');
      afirmarLanca(() => autorizarLogCliente(config, validarLogCliente({ ...valido(), codigoEndereco: '' })), ehNaoAutorizado, 'sem código');
      afirmarLanca(() => autorizarLogCliente(config, validarLogCliente({ ...valido(), codigoEndereco: 'XXXXXXXXXXXXXXXXXXXX' })), ehNaoAutorizado, 'inexistente');
    }],
    ['Contador do limite não leva o código em claro', () => {
      const chave = autorizarLogCliente(configTeste(), validarLogCliente(valido())).chaveLimite;
      afirmarIgual(chave.includes(CODIGOS_TESTE.A_COLAB), false, 'sem código');
    }],
  ]);
};

/**
 * Simula o evento do Web App.
 * @param {unknown} corpo Objeto (vira JSON) ou string crua.
 * @returns {{postData: {contents: string}}}
 */
const eventoPost = (corpo) => ({
  postData: { contents: typeof corpo === 'string' ? corpo : JSON.stringify(corpo) },
});

/** @returns {ResultadoCaso[]} */
const testesHttp = () => {
  const cid = Utilities.getUuid().toLowerCase();
  return rodarSuite('HTTP', [
    ['sistema.ping devolve versão, hora de São Paulo e fuso', () => {
      const r = tratarRequisicao(eventoPost({ acao: 'sistema.ping', dados: {}, cid }));
      afirmarIgual(r.ok, true, 'ok');
      afirmarIgual(r.dados.versao, VERSAO_BACKEND, 'versão');
      afirmarIgual(r.dados.fuso, 'America/Sao_Paulo', 'fuso');
      afirmarIgual(/^\d{2}\/\d{2}\/\d{4} \d{2}:\d{2}$/.test(r.dados.horaServidor), true, 'formato da hora');
    }],
    ['doPost e doGet devolvem JSON', () => {
      afirmarIgual(JSON.parse(doPost(eventoPost({ acao: 'sistema.ping', cid })).getContent()).codigo, 'OK', 'post');
      afirmarIgual(JSON.parse(doGet().getContent()).dados.versao, VERSAO_BACKEND, 'get');
    }],
    ['Ação não registrada → ACAO_DESCONHECIDA', () => {
      afirmarIgual(tratarRequisicao(eventoPost({ acao: 'sistema.inexistente', cid })).codigo, 'ACAO_DESCONHECIDA', 'código');
    }],
    ['Requisições malformadas → REQUISICAO_INVALIDA com mensagem genérica', () => {
      [
        {}, { postData: { contents: 'não-json' } }, eventoPost({ acao: 'sistema.ping', cid: 'x' }),
        eventoPost({ acao: 'constructor', cid }), eventoPost({ acao: 'sistema.ping', cid, dados: [1] }),
        eventoPost({ acao: 'sistema.ping', cid, sessao: 'curta' }),
      ].forEach((evento, i) => {
        const r = tratarRequisicao(evento);
        afirmarIgual(r.codigo, 'REQUISICAO_INVALIDA', `caso ${i}`);
        afirmarIgual(r.mensagem, 'Requisição inválida.', `mensagem ${i}`);
      });
    }],
    ['log.cliente com campo livre é recusado antes de ler a configuração', () => {
      const r = tratarRequisicao(eventoPost({ acao: 'log.cliente', cid, dados: { frente: 'colaborador', texto: 'CID J11' } }));
      afirmarIgual(r.codigo, 'REQUISICAO_INVALIDA', 'código');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesCache = () => {
  const prefixo = `teste:${Utilities.getUuid()}`;
  const usadas = [];
  const chave = (sufixo) => {
    const c = `${prefixo}:${sufixo}`;
    usadas.push(c);
    return c;
  };
  const casos = rodarSuite('Cache', [
    ['JSON grava, lê e remove', () => {
      const c = chave('json');
      afirmarIgual(cacheGravarJson(c, { a: 1 }, 60), true, 'gravou');
      afirmarIgual(cacheLerJson(c).a, 1, 'leu');
      cacheRemover([c]);
      afirmarIgual(cacheLerJson(c), null, 'null é caminho esperado');
    }],
    ['Várias chaves numa chamada', () => {
      const [a, b] = [chave('a'), chave('b')];
      cacheGravarVarios({ [a]: '1', [b]: '2' }, 60);
      const lidos = cacheLerVarios([a, b, chave('ausente')]);
      afirmarIgual(`${lidos[a]}${lidos[b]}${Object.keys(lidos).length}`, '122', 'getAll');
    }],
    ['Comprimido em partes: lê, e versão nova invalida sem apagar', () => {
      const base = chave('lista');
      const versao = chave('ver');
      const v1 = cacheNovaVersao(versao, 60);
      const valor = { casos: Array.from({ length: 500 }, (_, i) => [`k${i}`, 'CONCLUIDO', i]) };
      afirmarIgual(cacheGravarComprimido(base, valor, v1, 60), true, 'gravou');
      chavesComprimido(base).partes.forEach((p) => usadas.push(p));
      usadas.push(chavesComprimido(base).meta);
      afirmarIgual(cacheLerComprimido(base, versao).casos.length, 500, 'leu');
      cacheNovaVersao(versao, 60);
      afirmarIgual(cacheLerComprimido(base, versao), null, 'versão nova invalida');
    }],
    ['Dividir em partes', () => {
      afirmarIgual(dividirEmPartes('abcdefg', 3).join('|'), 'abc|def|g', 'partes');
      afirmarIgual(dividirEmPartes('', 3).length, 1, 'vazio');
    }],
    ['Limite por janela conta e barra', () => {
      const c = chave('lim');
      afirmarIgual([1, 2, 3].map(() => consumirLimite(c, 2, 60)).join(','), 'true,true,false', 'limite');
    }],
    ['Chave longa demais é erro de programação', () => {
      afirmarLanca(() => cacheLerJson('x'.repeat(251)), (e) => /Chave de cache/.test(e.message), 'chave');
    }],
  ]);
  cacheRemover(usadas.filter((c) => c.length <= CACHE_LIMITES.CHAVE_MAX_CHARS));
  return casos;
};

/** @returns {ResultadoCaso[]} */
const testesGatilhos = () => {
  const cfg = 'CONFIG_aaaaaaaaaaaaaaaaaaaa';
  const g = (id, handler, tipo, origemId = '') => ({
    id, handler, tipo, origemId,
  });
  return rodarSuite('Gatilhos', [
    ['Sem gatilhos: cria todos os esperados', () => {
      const p = planejarGatilhos([], GATILHOS_ESPERADOS, cfg);
      afirmarIgual(p.criar.map((e) => e.handler).join(), GATILHOS_ESPERADOS.map((e) => e.handler).join(), 'criar');
      afirmarIgual(p.remover.length, 0, 'remover');
    }],
    ['Tudo certo: nada a fazer', () => {
      const p = planejarGatilhos([g('1', 'aoMudarConfiguracao', 'onChange', cfg), g('2', 'gatilhoDiario', 'tempo')], GATILHOS_ESPERADOS, cfg);
      afirmarIgual(p.criar.length + p.remover.length, 0, 'nada');
    }],
    ['Repetido, de outra planilha e de função que não existe mais: remove', () => {
      const p = planejarGatilhos([
        g('1', 'aoMudarConfiguracao', 'onChange', 'OUTRA'), g('2', 'gatilhoDiario', 'tempo'), g('3', 'gatilhoDiario', 'tempo'),
        g('4', 'funcaoAntiga', 'tempo'),
      ], GATILHOS_ESPERADOS, cfg);
      afirmarIgual(p.remover.sort().join(), '1,3,4', 'remover');
      afirmarIgual(p.criar.map((e) => e.handler).join(), 'aoMudarConfiguracao', 'recriar');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesVersaoECripto = () => rodarSuite('Versão e criptografia', [
  ['Versão do backend em semver e comparação', () => {
    afirmarIgual(/^\d+\.\d+\.\d+$/.test(VERSAO_BACKEND), true, 'semver');
    afirmarIgual(compararVersoes('0.1.0', null).simbolo, '⚠️', 'sem URL');
    afirmarIgual(compararVersoes('0.1.0', { versao: '0.1.0', status: 200, motivo: '' }).simbolo, '✅', 'iguais');
    afirmarIgual(compararVersoes('0.1.0', { versao: '0.0.9', status: 200, motivo: '' }).simbolo, '❌', 'diferentes');
    afirmarIgual(compararVersoes('0.1.0', { versao: null, status: 0, motivo: 'x' }).simbolo, '❌', 'ilegível');
  }],
  ['SHA-256 e HMAC (vetores FIPS 180-2 e RFC 4231)', () => {
    afirmarIgual(sha256Hex('abc'), 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad', 'sha256');
    afirmarIgual(hmacSha256Hex('what do ya want for nothing?', 'Jefe'), '5bdcc146bf60754e6a042426089575c75a003f089d2739839dec58b964ec3843', 'hmac');
    afirmarIgual(bytesParaHex([-1, 0, 127, -128]), 'ff007f80', 'bytes com sinal');
  }],
  ['Token aleatório e comparação', () => {
    const [a, b] = [tokenAleatorioHex(), tokenAleatorioHex()];
    afirmarIgual(/^[0-9a-f]{64}$/.test(a) && a !== b, true, 'token');
    afirmarIgual(iguaisEmTempoConstante('abc', 'abc'), true, 'iguais');
    afirmarIgual(iguaisEmTempoConstante('abc', 'abd'), false, 'diferentes');
    afirmarIgual(iguaisEmTempoConstante('abc', 'ab'), false, 'tamanho');
  }],
]);

/** @returns {ResultadoCaso[]} */
const testesDiagnostico = () => rodarSuite('Diagnóstico (análises sem rede)', [
  ['PDF assinado cobrindo o arquivo inteiro', () => {
    const corpo = '%PDF-1.7\n1 0 obj<</Type /Page>>endobj\n<</Filter /Adobe.PPKLite /SubFilter /PBAD_PAdES /ByteRange [0 100 200 ';
    const fim = `]>>\n2.16.76.1.12.1.2 2.16.76.1.4.2.2.1 Documento emitido via Mevo\n${'x'.repeat(300)}\n%%EOF`;
    const semTamanho = `${corpo}XXX${fim}`;
    const tamanho = semTamanho.length;
    const bruto = `${corpo}${String(tamanho - 200).padStart(3, '0')}${fim}`;
    const a = analisarPdfBruto(bruto);
    afirmarIgual(`${a.assinaturas}|${a.cobreTudo}|${a.paginas}|${a.marcaMevo}`, '1|true|1|true', 'análise');
    afirmarIgual(a.filtros.includes('/PBAD_PAdES'), true, 'PAdES');
    afirmarIgual(a.oids.join(), '2.16.76.1.12.1.2,2.16.76.1.4.2.2.1', 'OIDs');
  }],
  ['PDF sem assinatura e assinatura que não cobre tudo', () => {
    afirmarIgual(analisarPdfBruto('%PDF-1.4\n%%EOF').cobreTudo, null, 'sem assinatura');
    afirmarIgual(analisarPdfBruto('%PDF-1.4 /ByteRange [0 10 20 5] muito mais bytes depois').cobreTudo, false, 'não cobre');
  }],
  ['HTML: palavras, dados embutidos e APIs sem o código', () => {
    const html = '<html><script src="https://cdn.exemplo.com/a.js"></script><script>fetch("/api/v1/p/XYZ123")</script>'
      + '<div>Receita Digital</div><script id="__NEXT_DATA__"></script>https://api.exemplo.com/docs/XYZ123</html>';
    const h = analisarHtml(html, 'XYZ123');
    afirmarIgual(h.palavras.join(), 'Receita Digital', 'palavras');
    afirmarIgual(h.dadosEmbutidos.join(), '__NEXT_DATA__', 'embutidos');
    afirmarIgual(h.candidatosApi.some((u) => u.includes('XYZ123')), false, 'código fora do relatório');
    afirmarIgual(h.candidatosApi.includes('/api/v1/p/{codigo}'), true, 'API relativa');
    afirmarIgual(h.hostsDeScript.join(), 'cdn.exemplo.com', 'hosts');
  }],
  ['Forma do JSON sem valores', () => {
    afirmarIgual(formaDoJson({ version: '1.0.0', prescription: { signatureFiles: [{ url: 'x' }] } }).join(), 'version,prescription,prescription.signatureFiles', 'forma');
  }],
]);

/** @returns {ResultadoCaso[]} */
const testesInstalacao = () => rodarSuite('Instalação e estrutura', [
  ['Parâmetros padrão: chaves únicas e completas', () => {
    const chaves = parametrosPadrao().map(([c]) => c);
    afirmarIgual(new Set(chaves).size, chaves.length, 'únicas');
    Object.entries(CHAVES_CONFIG).filter(([nome]) => !nome.startsWith('prefixo')).forEach(([, chave]) => {
      afirmarIgual(chaves.includes(chave), true, chave);
    });
  }],
  ['Caches do sistema: config, temas, índices, listas, horários e formulários', () => {
    const chaves = chavesDeCacheDoSistema(['empresa-a'], [1234], ['2027-01-04']);
    ['cfg', 'med', 'tema:empresa-a', 'cad:empresa-a', 'lista:ver:empresa-a', 'hor:empresa-a:2027-01-04', 'az:form:1234']
      .forEach((c) => afirmarIgual(chaves.includes(c), true, c));
  }],
  ['Plataformas iniciais viram linhas completas da aba', () => {
    linhasPlataformasPadrao().forEach((linha) => afirmarIgual(linha.length, CABECALHOS_CONFIG[ABAS_CONFIG.PLATAFORMAS].length, linha[0]));
  }],
  ['Todos os arquivos .gs e funções de entrada presentes', () => {
    const ausentes = conferirFuncoesEArquivos();
    afirmarIgual([...ausentes.arquivos, ...ausentes.funcoes].join(', '), '', 'ausentes');
  }],
]);

/* ───────────────────────── Entrada ───────────────────────── */

/**
 * Roda todas as suítes e devolve o resultado, sem lançar.
 * @returns {{resultados: ResultadoCaso[], falhas: ResultadoCaso[], resumo: string}}
 */
const executarTestes = () => {
  const resultados = [
    ...testesTexto(), ...testesErros(), ...testesConfig(), ...testesModoTeste(), ...testesEscopo(),
    ...testesPlataformas(), ...testesAgendaZap(), ...testesLogCliente(), ...testesHttp(), ...testesCache(),
    ...testesGatilhos(), ...testesVersaoECripto(), ...testesDiagnostico(), ...testesInstalacao(),
  ];
  const falhas = resultados.filter((r) => !r.ok);
  return { resultados, falhas, resumo: `${resultados.length - falhas.length}/${resultados.length} testes passaram` };
};

/**
 * Roda todas as suítes. Selecione esta função no editor e clique em Executar.
 * @returns {void}
 * @throws {Error} Se algum caso falhar (a execução fica marcada como falha).
 */
function testarTudo() {
  const { falhas, resumo } = executarTestes();
  falhas.forEach((f) => console.error(`❌ [${f.suite}] ${f.caso} → ${f.erro}`));
  if (falhas.length > 0) throw new Error(`❌ ${resumo}`);
  console.log(`✅ ${resumo}`);
}
