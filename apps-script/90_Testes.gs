/**
 * @file Testes executados no próprio Apps Script (prompt 13.2).
 *
 * Origem: nf-mediquo/apps-script/90_Testes.gs. Mudou: suítes deste produto e `executarTestes`, que
 * devolve o resultado sem lançar (usado por `atualizarSistema` e pelo menu). Incremento 1: acessos e
 * código, temas, bloqueio, sessão por papel, login e abertura das quatro frentes, índice do login.
 * Incremento 2: unidades, regras do cadastro, importação por planilha, cadastro manual e avisos.
 * Incremento 3: transições do caso, envio (PDF e link), janela e horários da agenda, estado da tela do
 * colaborador, reconciliação, configuração da agenda, suporte e as ações do colaborador no HTTP.
 * Incremento 4: aba Alertas, plano dos lembretes (quem recebe, ordem, quem fica de fora), fila (linha,
 * escala de envios, horário, resultado do envio, idempotência), fechamento do dia, simulação e
 * verificação. Incremento 5: leitura do atestado, tipo, autenticidade e Médicos MediQuo, em
 * 95_TestesLeitura.gs (chamadas daqui). Incremento 6: frente da médica e parecer, em 96_TestesMedica.gs.
 * Incremento 7: painel do RH e do admin, avisos e linha de base, em 97_TestesPainel.gs.
 * Incremento 8: critérios de aceite da seção 15 (isolamento pelas próprias ações, sobre planilhas em
 * memória; horário dos lembretes; retenção; modo teste; virada para produção), em 98_TestesAceite.gs.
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

/** CPFs fictícios com dígitos verificadores válidos. */
const CPFS_TESTE = Object.freeze({
  RH_A: '12345678909',
  MEDICA: '11144477735',
  ADMIN: '52998224725',
  COLAB: '01234567890',
});

/** Segredo fictício para os HMACs dos testes (o real fica nas Script Properties). */
const PEPPER_TESTE = 'segredo-de-teste';

/**
 * Tokens de tema completos e válidos.
 * @param {Record<string, string>} [troca]
 * @returns {Record<string, string>}
 */
const tokensTeste = (troca = {}) => ({
  ...Object.fromEntries(TOKENS_TEMA.map((nome) => [nome, '#123456'])),
  '--esquema': 'light',
  '--fonte-titulo': "'Roboto',sans-serif",
  '--fonte-texto': "'Work Sans', sans-serif",
  '--login-fundo': 'linear-gradient(115deg,#1b2470 0 64%,#b8242f 64% 100%)',
  ...troca,
});

/**
 * Linha da aba Acessos.
 * @param {Partial<Record<'id'|'nome'|'cpf'|'nascimento'|'codigo'|'papel'|'empresa'|'crm'|'ativo', string>>} [c]
 * @returns {string[]}
 */
const linhaAcessoTeste = (c = {}) => [
  c.id ?? 'rh-a', c.nome ?? 'Ana RH', c.cpf ?? CPFS_TESTE.RH_A, c.nascimento ?? '15/03/1990', c.codigo ?? '',
  c.papel ?? 'RH', c.empresa ?? 'empresa-a', c.crm ?? '', c.ativo ?? 'sim',
];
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
      ['empresa-a', 'Empresa A', CODIGOS_TESTE.A_COLAB, CODIGOS_TESTE.A_RH, 'empresa', 'tema-a', '1', '2', 'sim'],
      ['empresa-b', 'Empresa B', CODIGOS_TESTE.B_COLAB, '', 'mediquo', '', '3', '4', 'sim'],
      ['empresa-c', 'Empresa C', CODIGOS_TESTE.INATIVA, '', 'mediquo', '', '', '', 'nao'],
    ],
    alertas: [
      ['LEMBRETE', 'empresa-a', 'COLABORADOR', '1945', '140812', '', 'sim'],
      ['LEMBRETE', 'empresa-b', 'COLABORADOR', '1952', '140812', '10:00', 'sim'],
    ],
    temas: [['tema-a', 'Tema A', JSON.stringify(tokensTeste()), 'LOGO_aaaaaaaaaaaaaaaaaaaa']],
    acessos: [
      linhaAcessoTeste(),
      linhaAcessoTeste({
        id: 'medica',
        nome: 'Dra. Teste',
        cpf: CPFS_TESTE.MEDICA,
        nascimento: '1985-01-02',
        papel: 'MEDICA',
        empresa: '',
        codigo: hmacCodigoAcesso(CPFS_TESTE.MEDICA, '123456', PEPPER_TESTE),
        crm: '12345/SC',
      }),
      linhaAcessoTeste({
        id: 'admin', nome: 'Admin Teste', cpf: CPFS_TESTE.ADMIN, nascimento: '01/01/1980', papel: 'ADMIN', empresa: '',
      }),
    ],
    unidades: [
      ['empresa-a', 'Centro', 'sim', '04/01/2027'], ['empresa-a', 'Norte', 'sim', ''], ['empresa-a', 'Sul', 'nao', ''],
      ['empresa-b', 'Matriz', 'sim', ''],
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
    afirmarIgual(celularValido('34900000001'), true, 'celular');
    afirmarIgual(celularValido('3433334444'), false, '10 dígitos (fixo)');
    afirmarIgual(celularValido('20900000001'), false, 'DDD 20 não existe');
    afirmarIgual(celularValido('34800000001'), false, 'sem 9 depois do DDD');
    afirmarIgual(telefoneE164('34900000001'), '5534900000001', 'E.164');
    afirmarIgual(mascararTelefone('34900000001'), '(34) •••••-0001', 'máscara');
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
      const ok = trocarParametro(trocarParametro(configBrutaTeste(), C.testeAtivo, 'sim'), C.testeTelefones, '34900000001; 31 99999-0000');
      afirmarIgual(validarConfig(ok).teste.telefones.join(','), '34900000001,31999990000', 'telefones');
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
    const teste = configTeste({ teste: { ativo: true, telefones: ['34900000001'] } });
    afirmarIgual(idsDoModo(producao).estadoId, IDS_TESTE.ESTADO, 'estado produção');
    afirmarIgual(idsDoModo(teste).estadoId, IDS_TESTE.ESTADO_TESTE, 'estado teste');
    afirmarIgual(idsDoModo(teste).raizId, IDS_TESTE.RAIZ_TESTE, 'raiz teste');
    afirmarIgual(idLogsDoAno(teste, 2027), IDS_TESTE.LOGS_TESTE, 'logs teste');
    afirmarIgual(idLogsDoAno(producao, 2030), null, 'ano sem planilha');
  }],
  ['Telefones fora da lista não recebem nada no teste', () => {
    const teste = configTeste({ teste: { ativo: true, telefones: ['34900000001'] } });
    afirmarIgual(telefonePermitidoNoModo(teste, '34900000001'), true, 'da lista');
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
      const p = planejarGatilhos([
        g('1', 'aoMudarConfiguracao', 'onChange', cfg), g('2', 'gatilhoDiario', 'tempo'), g('5', 'gatilhoReconciliacao', 'tempo'),
        g('6', 'gatilhoLembretes', 'tempo'), g('7', 'gatilhoAutenticidade', 'tempo'),
      ], GATILHOS_ESPERADOS, cfg);
      afirmarIgual(p.criar.length + p.remover.length, 0, 'nada');
    }],
    ['Repetido, de outra planilha e de função que não existe mais: remove', () => {
      const p = planejarGatilhos([
        g('1', 'aoMudarConfiguracao', 'onChange', 'OUTRA'), g('2', 'gatilhoDiario', 'tempo'), g('3', 'gatilhoDiario', 'tempo'),
        g('4', 'funcaoAntiga', 'tempo'), g('5', 'gatilhoReconciliacao', 'tempo'), g('6', 'gatilhoLembretes', 'tempo'),
        g('7', 'gatilhoAutenticidade', 'tempo'),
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
    ['cfg', 'med', 'tema:empresa-a', 'cad:empresa-a', 'lista:ver:empresa-a', 'hor:empresa-a:2027-01-04', 'az:form:1234',
      'lem:montada:2027-01-04', 'lem:vazia:2027-01-04']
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

/** @returns {ResultadoCaso[]} */
const testesTextoIncremento1 = () => rodarSuite('CPF de célula, datas e nomes', [
  ['CPF de célula recupera o zero à esquerda e recusa fora do tamanho', () => {
    afirmarIgual(normalizarCpf(1234567890), '01234567890', 'número sem zero');
    afirmarIgual(normalizarCpf('012.345.678-90'), '01234567890', 'pontuação');
    afirmarIgual(normalizarCpf('12345678'), '', 'curto');
    afirmarIgual(normalizarCpf('123456789012'), '', 'longo');
  }],
  ['Datas: dd/mm/aaaa, aaaa-mm-dd e calendário real', () => {
    afirmarIgual(lerDataIso('5/3/1990'), '1990-03-05', 'dd/mm curto');
    afirmarIgual(lerDataIso(' 15/03/1990 '), '1990-03-15', 'espaços');
    afirmarIgual(lerDataIso('1990-03-15'), '1990-03-15', 'ISO');
    afirmarIgual(lerDataIso('31/02/1990'), '', '31 de fevereiro');
    afirmarIgual(lerDataIso('29/02/2024'), '2024-02-29', 'bissexto');
    afirmarIgual(lerDataIso('29/02/2023'), '', 'não bissexto');
    afirmarIgual(lerDataIso('15/03/1890'), '', 'antes de 1900');
    afirmarIgual(lerDataIso(''), '', 'vazia');
    afirmarIgual(lerDataIso(new Date(Date.UTC(1990, 2, 15, 12))), '1990-03-15', 'Date');
  }],
  ['CPF mascarado e primeiro nome', () => {
    afirmarIgual(mascararCpf('12345678909'), '***.456.789-**', 'máscara');
    afirmarIgual(mascararCpf('x'), '***', 'inválido');
    afirmarIgual(primeiroNome('  Marina   Alves '), 'Marina', 'primeiro nome');
  }],
]);

/** @returns {ResultadoCaso[]} */
const testesAcessos = () => {
  const { empresas } = configTeste();
  const ler = (linhas) => lerAcessosConfig(linhas, empresas);
  return rodarSuite('Acessos e código de acesso (D4)', [
    ['Linhas válidas: papel, empresa só no RH, nascimento em dd/mm/aaaa ou ISO', () => {
      const { acessos, avisos } = ler(configBrutaTeste().acessos);
      afirmarIgual(
        acessos.map((a) => `${a.id}:${a.papel}:${a.empresa}:${a.nascimento}`).join(),
        'rh-a:RH:empresa-a:1990-03-15,medica:MEDICA::1985-01-02,admin:ADMIN::1980-01-01',
        'acessos',
      );
      afirmarIgual(avisos.length, 0, 'sem avisos');
      afirmarIgual(ler([linhaAcessoTeste({ papel: 'Médica', empresa: '' })]).acessos[0].papel, 'MEDICA', 'acento no papel');
    }],
    ['Linha inválida fica de fora com aviso sem CPF nem nome', () => {
      const casos = [
        linhaAcessoTeste({ cpf: '12345678900' }), linhaAcessoTeste({ nascimento: '31/02/1990' }),
        linhaAcessoTeste({ papel: 'GESTOR' }), linhaAcessoTeste({ empresa: 'empresa-x' }),
        linhaAcessoTeste({ codigo: 'abc' }), linhaAcessoTeste({ ativo: 'talvez' }), linhaAcessoTeste({ id: 'com espaço' }),
        linhaAcessoTeste({ nome: '' }),
      ];
      casos.forEach((linha, i) => {
        const r = ler([linha]);
        afirmarIgual(r.acessos.length, 0, `caso ${i}`);
        afirmarIgual(r.avisos.length, 1, `aviso ${i}`);
        afirmarIgual(/\d{11}|Ana RH/.test(r.avisos[0]), false, `sem dado pessoal ${i}`);
      });
    }],
    ['ID repetido e mesmo CPF, papel e empresa: só a primeira vale', () => {
      const r = ler([linhaAcessoTeste(), linhaAcessoTeste({ nome: 'Outra' }), linhaAcessoTeste({ id: 'rh-a2' })]);
      afirmarIgual(r.acessos.length, 1, 'uma linha');
      afirmarIgual(r.avisos.length, 2, 'dois avisos');
      const doisPapeis = ler([linhaAcessoTeste(), linhaAcessoTeste({ id: 'x', papel: 'ADMIN', empresa: '' })]);
      afirmarIgual(doisPapeis.acessos.length, 2, 'mesmo CPF como RH e admin');
    }],
    ['Código: quem tem só entra com ele; quem não tem não entra digitando um', () => {
      const registrado = hmacCodigoAcesso(CPFS_TESTE.MEDICA, '123456', PEPPER_TESTE);
      let lidas = 0;
      const pepper = () => { lidas += 1; return PEPPER_TESTE; };
      afirmarIgual(codigoAcessoConfere(registrado, '123456', CPFS_TESTE.MEDICA, pepper), true, 'certo');
      afirmarIgual(codigoAcessoConfere(registrado, '654321', CPFS_TESTE.MEDICA, pepper), false, 'errado');
      afirmarIgual(codigoAcessoConfere(registrado, '', CPFS_TESTE.MEDICA, pepper), false, 'ausente');
      afirmarIgual(codigoAcessoConfere(registrado, '123456', CPFS_TESTE.RH_A, pepper), false, 'outro CPF');
      afirmarIgual(codigoAcessoConfere('', '123456', CPFS_TESTE.RH_A, pepper), false, 'sem código, digitou');
      const antes = lidas;
      afirmarIgual(codigoAcessoConfere('', '', CPFS_TESTE.RH_A, pepper), true, 'sem código, vazio');
      afirmarIgual(lidas, antes, 'segredo não lido à toa');
    }],
    ['Código gerado: 6 dígitos, diferente a cada vez', () => {
      const codigos = Array.from({ length: 5 }, gerarCodigoAcesso);
      afirmarIgual(codigos.every((c) => /^\d{6}$/.test(c)), true, 'formato');
      afirmarIgual(new Set(codigos).size > 1, true, 'aleatório');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesTemas = () => {
  const recusa = (tokens) => validarTokensTema(tokens).ok === false;
  return rodarSuite('Empresas, temas e aparência (6.6)', [
    ['Tokens completos e no formato passam', () => {
      afirmarIgual(validarTokensTema(tokensTeste()).ok, true, 'válido');
      afirmarIgual(validarTokensTema(tokensTeste({ '--sombra': '0 2px 2px #00000024,0 3px 1px -2px #00000033' })).ok, true, 'sombra composta');
    }],
    ['url(), aspas duplas, token desconhecido ou faltando e fonte fora da lista são recusados', () => {
      afirmarIgual(recusa(tokensTeste({ '--fundo': 'url(https://exemplo.com/x.png)' })), true, 'url');
      afirmarIgual(recusa(tokensTeste({ '--fundo': 'red;background:blue' })), true, 'ponto e vírgula');
      afirmarIgual(recusa(tokensTeste({ '--fundo': '"x"' })), true, 'aspas duplas');
      afirmarIgual(recusa({ ...tokensTeste(), '--novo': '#fff' }), true, 'desconhecido');
      const semUm = tokensTeste();
      delete semUm['--borda'];
      afirmarIgual(recusa(semUm), true, 'faltando');
      afirmarIgual(recusa(tokensTeste({ '--fonte-texto': "'Comic Sans',sans-serif" })), true, 'fonte');
      afirmarIgual(recusa(tokensTeste({ '--esquema': 'azul' })), true, 'esquema');
      afirmarIgual(recusa(null) && recusa([]) && recusa('x'), true, 'não objeto');
    }],
    ['Tema inválido vale MediQuo, com aviso, sem derrubar a configuração', () => {
      const bruta = { ...configBrutaTeste(), temas: [['tema-a', 'A', '{"--fundo":"url(x)"}', 'LOGO_aaaaaaaaaaaaaaaaaaaa']] };
      const c = validarConfig(bruta);
      afirmarIgual(c.temas['tema-a'].tokens, null, 'tokens nulos');
      afirmarIgual(temaDaEmpresaValido(c, 'empresa-a'), false, 'sem tema válido');
      afirmarIgual(c.avisos.length >= 2, true, 'avisos do tema e da empresa');
      afirmarIgual(temaDaEmpresaValido(configTeste(), 'empresa-a'), true, 'tema válido');
      afirmarIgual(validarConfig({ ...configBrutaTeste(), temas: [['tema-a', 'A', JSON.stringify(tokensTeste()), 'curto']] })
        .temas['tema-a'].logoId, '', 'logo inválida');
    }],
    ['Aparência: vazia vale MediQuo; fora das opções vale MediQuo com aviso', () => {
      const linhas = (ap) => [['empresa-a', 'A', '', '', ap, 'tema-a', '', '', 'sim']];
      const { temas } = configTeste();
      afirmarIgual(lerEmpresasConfig(linhas(''), temas).empresas['empresa-a'].aparencia, 'mediquo', 'vazia');
      afirmarIgual(lerEmpresasConfig(linhas('EMPRESA'), temas).empresas['empresa-a'].aparencia, 'empresa', 'maiúscula');
      const fora = lerEmpresasConfig(linhas('outra-marca'), temas);
      afirmarIgual(`${fora.empresas['empresa-a'].aparencia}|${fora.avisos.length}`, 'mediquo|1', 'fora');
      afirmarIgual(APARENCIAS.join(), 'empresa,mediquo', 'só duas opções');
    }],
    ['Resposta do tema só traz tokens e logo quando a versão do navegador é outra (D16)', () => {
      const tema = { versao: 'abc', tema: { tokens: tokensTeste(), logo: 'data:image/png;base64,AA==' } };
      afirmarIgual(Object.keys(temaParaResposta(tema, 'abc')).join(), 'temaVersao', 'mesma versão');
      afirmarIgual(temaParaResposta(tema, 'velha').tema.logo, 'data:image/png;base64,AA==', 'versão nova');
      afirmarIgual(versaoDoTema(tema.tema).length, 16, 'versão curta');
      afirmarIgual(versaoDoTema(tema.tema), versaoDoTema({ ...tema.tema }), 'estável');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesBloqueio = () => {
  const t0 = Date.UTC(2027, 0, 4, 12);
  const chave = chaveBloqueio(CPFS_TESTE.COLAB, ESCOPOS_BLOQUEIO.COLAB);
  const errar = (registro, n, inicio = t0) => Array.from({ length: n })
    .reduce((r, _, i) => decidirTentativa(r.registro, false, inicio + i), { registro });
  return rodarSuite('Bloqueio por CPF e escopo (D12)', [
    ['3 falhas seguidas bloqueiam; sucesso antes disso zera o contador', () => {
      const vazio = registroBloqueioVazio(chave);
      afirmarIgual(errar(vazio, 2).registro.tentativas, 2, 'duas falhas');
      afirmarIgual(decidirTentativa(errar(vazio, 2).registro, false, t0).resultado, RESULTADOS_TENTATIVA.BLOQUEOU, 'terceira bloqueia');
      const zerado = decidirTentativa(errar(vazio, 2).registro, true, t0);
      afirmarIgual(`${zerado.resultado}|${zerado.registro.tentativas}|${zerado.gravar}`, 'SUCESSO|0|true', 'sucesso zera');
      afirmarIgual(decidirTentativa(vazio, true, t0).gravar, false, 'sucesso sem falhas não grava');
    }],
    ['Bloqueado não entra nem com a credencial certa; só o desbloqueio libera', () => {
      const bloqueado = errar(registroBloqueioVazio(chave), 3).registro;
      afirmarIgual(estaBloqueado(bloqueado), true, 'bloqueado');
      afirmarIgual(decidirTentativa(bloqueado, true, t0 + 10).resultado, RESULTADOS_TENTATIVA.BLOQUEADO, 'certa não entra');
      const liberado = aplicarDesbloqueio(bloqueado, t0 + 20, 'Admin');
      afirmarIgual(`${estaBloqueado(liberado)}|${liberado.tentativas}`, 'false|0', 'desbloqueado');
      afirmarIgual(decidirTentativa(liberado, true, t0 + 30).resultado, RESULTADOS_TENTATIVA.SUCESSO, 'entra');
      afirmarIgual(estaBloqueado(errar(liberado, 3, t0 + 40).registro), true, 'bloqueia de novo');
      afirmarIgual(estaBloqueado(errar(liberado, 3, t0 + 20).registro), true, 'bloqueia de novo no mesmo instante do desbloqueio');
    }],
    ['Escopos separados: três erros no do colaborador não trancam o da equipe', () => {
      afirmarIgual(chaveBloqueio('1', 'COLAB') === chaveBloqueio('1', 'EQUIPE'), false, 'chaves diferentes');
      afirmarIgual(Object.values(ESCOPOS_BLOQUEIO).join(), 'COLAB,EQUIPE', 'escopos');
    }],
    ['ID opaco do desbloqueio: sem o CPF, estável e diferente por escopo', () => {
      const id = idDoBloqueio(chave, PEPPER_TESTE);
      afirmarIgual(/^[0-9a-f]{24}$/.test(id) && !id.includes(CPFS_TESTE.COLAB), true, 'formato');
      afirmarIgual(idDoBloqueio(chave, PEPPER_TESTE), id, 'estável');
      afirmarIgual(idDoBloqueio(chaveBloqueio(CPFS_TESTE.COLAB, 'EQUIPE'), PEPPER_TESTE) === id, false, 'por escopo');
    }],
    ['Linha da aba ida e volta; linha estranha é ignorada', () => {
      const bloqueado = { ...errar(registroBloqueioVazio(chave), 3).registro, linha: 5 };
      const lido = registroDaLinha({ linha: 5, valores: valoresDoRegistro(bloqueado) });
      afirmarIgual(`${lido.chave}|${lido.tentativas}|${lido.bloqueadoEm}|${lido.linha}`, `${chave}|3|${bloqueado.bloqueadoEm}|5`, 'ida e volta');
      afirmarIgual(registroDaLinha({ linha: 2, valores: ['x|COLAB', 1, '', '', ''] }), null, 'CPF inválido');
      afirmarIgual(registroDaLinha({ linha: 2, valores: [`${CPFS_TESTE.COLAB}|OUTRO`, 1, '', '', ''] }), null, 'escopo inválido');
    }],
  ]);
};

/**
 * Sessão fictícia.
 * @param {Partial<Sessao>} [troca]
 * @returns {Sessao}
 */
const sessaoTeste = (troca = {}) => ({
  hash: 'a'.repeat(64),
  empresa: 'empresa-a',
  papel: PAPEIS.COLABORADOR,
  pessoa: 'c1',
  nome: 'Marina Alves',
  criadaEm: Date.UTC(2027, 0, 4, 12),
  expiraEm: null,
  ...troca,
});

/** @returns {ResultadoCaso[]} */
const testesSessao = () => {
  const t0 = Date.UTC(2027, 0, 4, 12);
  const config = configTeste();
  const rh = sessaoTeste({
    papel: PAPEIS.RH, pessoa: 'rh-a', nome: 'Ana RH', expiraEm: expiracaoDaSessao(PAPEIS.RH, t0),
  });
  const medica = sessaoTeste({
    papel: PAPEIS.MEDICA, empresa: ESCOPO_TODAS, pessoa: 'medica', expiraEm: expiracaoDaSessao(PAPEIS.MEDICA, t0),
  });
  const admin = sessaoTeste({
    papel: PAPEIS.ADMIN, empresa: ESCOPO_TODAS, pessoa: 'admin', expiraEm: expiracaoDaSessao(PAPEIS.ADMIN, t0),
  });
  const colab = sessaoTeste();
  return rodarSuite('Sessão por papel (seção 4, D3)', [
    ['Duração: colaborador sem expiração, RH 48 h, médica e admin 12 h, a partir do login', () => {
      afirmarIgual(expiracaoDaSessao(PAPEIS.COLABORADOR, t0), null, 'colaborador');
      afirmarIgual(expiracaoDaSessao(PAPEIS.RH, t0) - t0, 48 * HORA_MS, 'RH');
      afirmarIgual(expiracaoDaSessao(PAPEIS.MEDICA, t0) - t0, 12 * HORA_MS, 'médica');
      afirmarIgual(expiracaoDaSessao(PAPEIS.ADMIN, t0) - t0, 12 * HORA_MS, 'admin');
      afirmarLanca(() => expiracaoDaSessao('OUTRO', t0), ehCodigo(CODIGOS_ERRO.ERRO_INTERNO), 'papel desconhecido');
      afirmarIgual(sessaoNoPrazo(colab, t0 + (3650 * 24 * HORA_MS)), true, 'colaborador 10 anos depois');
      afirmarIgual(sessaoNoPrazo(rh, t0 + (48 * HORA_MS) - 1), true, 'RH antes das 48 h');
      afirmarIgual(sessaoNoPrazo(rh, t0 + (48 * HORA_MS)), false, 'RH com 48 h');
      afirmarIgual(sessaoNoPrazo(admin, t0 + (12 * HORA_MS)), false, 'admin com 12 h');
    }],
    ['Cache compacto, ida e volta', () => {
      const volta = sessaoDoCache(sessaoParaCache({ ...rh, modo: 'p' }), rh.hash);
      afirmarIgual(JSON.stringify(volta), JSON.stringify({ ...rh, modo: 'p' }), 'igual');
      afirmarIgual(sessaoDoCache('{', rh.hash), null, 'ilegível');
      afirmarIgual(SESSAO.TTL_S < SESSAO.TTL_ENCERRADA_S, true, 'marca de encerrada dura mais');
    }],
    ['Encerrada e vencida ficam de fora das ativas', () => {
      const linha = (sessao, encerradaEm) => ({ sessao, encerradaEm, linha: { linha: 2, valores: [] } });
      const ativas = sessoesAtivas([linha(colab, null), linha(rh, t0 + 1), linha(admin, null)], () => true, t0 + (13 * HORA_MS));
      afirmarIgual(ativas.map((a) => a.sessao.papel).join(), 'COLABORADOR', 'só a do colaborador');
      const daLinha = sessaoDaLinha({ linha: 7, valores: ['h', 'empresa-a', 'RH', 'rh-a', new Date(t0), new Date(t0 + 5), '', '', ''] });
      afirmarIgual(`${daLinha.sessao.expiraEm - daLinha.sessao.criadaEm}|${daLinha.encerradaEm}`, '5|null', 'linha da aba');
      const semPrazo = sessaoDaLinha({ linha: 7, valores: ['h', 'empresa-a', 'COLABORADOR', 'c1', new Date(t0), '', '', '', ''] });
      afirmarIgual(semPrazo.sessao.expiraEm, null, 'sem expiração');
    }],
    ['Endereço: colaborador e RH só no da própria empresa e frente; médica e admin sem endereço', () => {
      afirmarIgual(sessaoValeNoEndereco(config, colab, CODIGOS_TESTE.A_COLAB), true, 'colaborador A no A');
      afirmarIgual(sessaoValeNoEndereco(config, colab, CODIGOS_TESTE.B_COLAB), false, 'colaborador A no B');
      afirmarIgual(sessaoValeNoEndereco(config, colab, CODIGOS_TESTE.A_RH), false, 'colaborador no RH');
      afirmarIgual(sessaoValeNoEndereco(config, colab, ''), false, 'colaborador sem endereço');
      afirmarIgual(sessaoValeNoEndereco(config, rh, CODIGOS_TESTE.A_RH), true, 'RH A no RH A');
      afirmarIgual(sessaoValeNoEndereco(config, rh, CODIGOS_TESTE.A_COLAB), false, 'RH no do colaborador');
      afirmarIgual(sessaoValeNoEndereco(config, medica, ''), true, 'médica');
      afirmarIgual(sessaoValeNoEndereco(config, medica, CODIGOS_TESTE.A_RH), false, 'médica com endereço');
      afirmarIgual(sessaoValeNoEndereco(config, { ...medica, empresa: 'empresa-a' }, ''), false, 'médica presa a empresa');
    }],
    ['Requisitos por papel', () => {
      const R = REQUISITOS;
      const pode = (s) => [R.QUALQUER, R.COLABORADOR, R.GESTAO, R.MEDICA, R.ADMIN, R.EQUIPE].map((r) => (sessaoAtende(s, r) ? 1 : 0)).join('');
      afirmarIgual(pode(colab), '110000', 'colaborador');
      afirmarIgual(pode(rh), '101001', 'RH');
      afirmarIgual(pode(medica), '100101', 'médica');
      afirmarIgual(pode(admin), '101011', 'admin');
      afirmarIgual(sessaoAtende(admin, 'inventado'), false, 'requisito desconhecido');
    }],
    ['Sessão de equipe vale só enquanto bate com a aba Acessos', () => {
      afirmarIgual(acessoDaSessao(config, rh).id, 'rh-a', 'RH');
      afirmarIgual(acessoDaSessao(config, admin).id, 'admin', 'admin');
      afirmarIgual(acessoDaSessao(config, { ...rh, empresa: 'empresa-b' }), undefined, 'empresa mudou');
      afirmarIgual(acessoDaSessao(config, { ...rh, papel: PAPEIS.ADMIN }), undefined, 'papel mudou');
      const inativo = { ...config, acessos: config.acessos.map((a) => ({ ...a, ativo: false })) };
      afirmarIgual(acessoDaSessao(inativo, rh), undefined, 'inativado');
      const revogaveis = [colab, rh, medica].filter((s) => s.papel !== PAPEIS.COLABORADOR && acessoDaSessao(inativo, s) === undefined);
      afirmarIgual(revogaveis.map((s) => s.papel).join(), 'RH,MEDICA', 'revogação não atinge colaborador');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesAuth = () => {
  const config = configTeste();
  const ehInvalida = ehCodigo(CODIGOS_ERRO.REQUISICAO_INVALIDA);
  const cid = Utilities.getUuid().toLowerCase();
  return rodarSuite('Login e abertura das quatro frentes', [
    ['Credencial fora do formato → REQUISICAO_INVALIDA (antes de ler qualquer planilha)', () => {
      const ok = { cpf: CPFS_TESTE.RH_A, nascimento: '1990-03-15' };
      afirmarIgual(lerCredencialColab(ok).cpf, CPFS_TESTE.RH_A, 'válida');
      [{ ...ok, cpf: '123' }, { ...ok, nascimento: '15/03/1990' }, { ...ok, nascimento: '1990-02-30' }, { cpf: 1, nascimento: 2 }]
        .forEach((d, i) => afirmarLanca(() => lerCredencialColab(d), ehInvalida, `colaborador ${i}`));
      afirmarIgual(lerCredencialEquipe({ ...ok, frente: 'saude', codigo: '' }).papel, PAPEIS.MEDICA, 'saúde → médica');
      afirmarIgual(lerCredencialEquipe({ ...ok, frente: 'rh', codigo: '1234567' }).codigo, '1234567', 'código longo');
      [{ ...ok, frente: 'colaborador' }, { ...ok, frente: 'admin', codigo: '12a456' }, { ...ok, frente: 'admin', codigo: '123' }]
        .forEach((d, i) => afirmarLanca(() => lerCredencialEquipe(d), ehInvalida, `equipe ${i}`));
    }],
    ['Frente da página: código desconhecido abre o login do colaborador, sem dizer que está errado', () => {
      afirmarIgual(JSON.stringify(resolverFrente(config, CODIGOS_TESTE.A_RH, '')), '{"frente":"rh","empresa":"empresa-a"}', 'RH');
      afirmarIgual(JSON.stringify(resolverFrente(config, 'nao-existe', '')), '{"frente":"colaborador","empresa":""}', 'desconhecido');
      afirmarIgual(resolverFrente(config, CODIGOS_TESTE.INATIVA, '').empresa, '', 'empresa inativa');
      afirmarIgual(resolverFrente(config, '', 'admin').frente, 'admin', 'admin');
      afirmarLanca(() => resolverFrente(config, '', 'rh'), ehInvalida, 'RH sem endereço');
    }],
    ['Estado da sessão: sem CPF; colaborador com o primeiro nome; RH com a aparência; admin com as empresas', () => {
      const colab = estadoDaSessao(config, sessaoTeste());
      afirmarIgual(`${colab.nome}|${colab.expiraEm}`, 'Marina|null', 'colaborador');
      const rh = estadoDaSessao(config, sessaoTeste({ papel: PAPEIS.RH, nome: 'Ana RH', expiraEm: 5 }));
      afirmarIgual(`${rh.aparencia}|${rh.temaEmpresa}`, 'empresa|true', 'RH');
      const admin = estadoDaSessao(config, sessaoTeste({ papel: PAPEIS.ADMIN, empresa: ESCOPO_TODAS, nome: 'Admin' }));
      afirmarIgual(admin.empresas.map((e) => e.id).join(), 'empresa-a,empresa-b,empresa-c', 'empresas');
      afirmarIgual(/\d{11}/.test(JSON.stringify([colab, rh, admin])), false, 'nenhum CPF');
    }],
    ['HTTP: login malformado é recusado; endereço malformado também', () => {
      const r = tratarRequisicao(eventoPost({
        acao: 'colab.login', cid, dados: { cpf: 'x' }, endereco: CODIGOS_TESTE.A_COLAB,
      }));
      afirmarIgual(r.codigo, 'REQUISICAO_INVALIDA', 'colaborador');
      const e = tratarRequisicao(eventoPost({
        acao: 'equipe.login',
        cid,
        dados: {
          frente: 'admin', cpf: CPFS_TESTE.ADMIN, nascimento: '1980-01-01', codigo: 'x',
        },
      }));
      afirmarIgual(e.codigo, 'REQUISICAO_INVALIDA', 'equipe');
      ['a', 'rh dp', '../x', 5].forEach((endereco, i) => {
        afirmarIgual(tratarRequisicao(eventoPost({ acao: 'sistema.ping', cid, endereco })).codigo, 'REQUISICAO_INVALIDA', `endereço ${i}`);
      });
      afirmarIgual(tratarRequisicao(eventoPost({ acao: 'sistema.ping', cid, endereco: '/Portal-A/' })).codigo, 'OK', 'endereço normalizado');
    }],
    ['HTTP: ação com sessão sem token válido → SESSAO_INVALIDA, com a mensagem de sessão', () => {
      ['gestao.aparencia', 'admin.acessos', 'admin.desbloquear', 'admin.testarFalha'].forEach((acao) => {
        const r = tratarRequisicao(eventoPost({ acao, cid, dados: {} }));
        afirmarIgual(`${r.codigo}|${r.mensagem}`, 'SESSAO_INVALIDA|Sua sessão terminou. Entre novamente.', acao);
      });
    }],
    ['Toda ação registrada tem função e requisito conhecido; o colaborador não tem ação de dado de saúde', () => {
      const acoes = obterAcoes();
      Object.keys(acoes).forEach((nome) => {
        afirmarIgual(typeof acoes[nome].executar, 'function', `${nome}: função`);
        afirmarIgual(acoes[nome].sessao === null || Object.values(REQUISITOS).includes(acoes[nome].sessao), true, `${nome}: requisito`);
      });
      afirmarIgual(Object.keys(acoes).filter((n) => n.startsWith('admin.')).every((n) => acoes[n].sessao === REQUISITOS.ADMIN), true, 'admin.* só admin');
    }],
    ['Falha de sistema vai também para a aba Falhas; recusa de negócio não', () => {
      afirmarIgual(ehFalhaDeSistema(new TypeError('x')), true, 'inesperada');
      afirmarIgual(ehFalhaDeSistema(new ErroApp(CODIGOS_ERRO.LOCK_INDISPONIVEL)), true, 'lock');
      afirmarIgual(ehFalhaDeSistema(new ErroApp(CODIGOS_ERRO.CREDENCIAL_INVALIDA)), false, 'credencial');
      afirmarIgual(ehFalhaDeSistema(new ErroApp(CODIGOS_ERRO.SESSAO_INVALIDA)), false, 'sessão');
      afirmarLanca(() => acaoAdminTestarFalha(), (e) => !(e instanceof ErroApp), 'falha provocada');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesColaboradoresIndice = () => rodarSuite('Índice de colaboradores para o login (2.4)', [
  ['Índice CPF → linha, com zero à esquerda e sem linha sem CPF', () => {
    const indice = montarIndiceColaboradores([
      { linha: 2, valores: ['c1', 'empresa-a', 1234567890] }, { linha: 3, valores: ['c2', 'empresa-a', ''] },
      { linha: 4, valores: ['c3', 'empresa-a', CPFS_TESTE.RH_A] },
    ]);
    afirmarIgual(JSON.stringify(indice), `{"01234567890":2,"${CPFS_TESTE.RH_A}":4}`, 'índice');
  }],
  ['Linha → colaborador para o login (nascimento em ISO, ativo sim/nao)', () => {
    const c = colaboradorDaLinha(['c1', 'empresa-a', '01234567890', ' Marina  Alves ', '05/03/1990', '34900000001', 'Centro', 'sim']);
    afirmarIgual(`${c.id}|${c.cpf}|${c.nome}|${c.nascimento}|${c.ativo}`, 'c1|01234567890|Marina Alves|1990-03-05|true', 'colaborador');
    afirmarIgual(colaboradorDaLinha(['c1', 'empresa-a', '01234567890', 'X', '05/03/1990', '', '', 'nao']).ativo, false, 'inativo');
  }],
  ['Índice de 1.000 pessoas cabe numa chave de cache', () => {
    const linhas = Array.from({ length: 1000 }, (_, i) => ({ linha: i + 2, valores: ['', '', String(10000000000 + (i * 7919))] }));
    afirmarIgual(JSON.stringify(montarIndiceColaboradores(linhas)).length < CACHE_LIMITES.VALOR_MAX_BYTES / 4, true, 'tamanho');
  }],
]);

/** @returns {ResultadoCaso[]} */
const testesLogClienteIncremento1 = () => {
  const base = {
    frente: 'colaborador',
    codigoEndereco: CODIGOS_TESTE.A_COLAB,
    tipo: 'falha',
    etapa: 'api-client',
    codigo: 'API_INDISPONIVEL',
    ms: 0,
    metodo: '',
    navegador: 'Chrome 131',
    sistema: 'Android 14',
    versaoFrontend: '0.2.0',
  };
  return rodarSuite('log.cliente com sessão e ID da ação que falhou', [
    ['cidOrigem: UUID aceito, outro formato recusado', () => {
      const cid = Utilities.getUuid().toLowerCase();
      afirmarIgual(validarLogCliente({ ...base, cidOrigem: cid }).cidOrigem, cid, 'aceito');
      afirmarLanca(() => validarLogCliente({ ...base, cidOrigem: 'ABC' }), ehCodigo(CODIGOS_ERRO.REQUISICAO_INVALIDA), 'recusado');
    }],
    ['Com sessão: vale sem código de endereço; o limite é por sessão', () => {
      const origem = autorizarLogCliente(
        configTeste(),
        validarLogCliente({ ...base, frente: 'admin', codigoEndereco: '' }),
        sessaoTeste({ papel: PAPEIS.ADMIN, empresa: ESCOPO_TODAS }),
      );
      afirmarIgual(`${origem.empresa}|${origem.chaveLimite.startsWith(`${LOG_CLIENTE.PREFIXO_LIMITE}s`)}`, '|true', 'admin');
    }],
  ]);
};

/* ───────────────────────── Incremento 2: cadastro ───────────────────────── */

/** Data "de hoje" fixa dos testes do cadastro. */
const HOJE_TESTE = '2027-01-04';

/**
 * Linha da planilha do cliente, como o navegador manda.
 * @param {number} linha
 * @param {Partial<Record<'nome'|'cpf'|'nascimento'|'telefone'|'unidade', string>>} [c]
 * @returns {Record<string, unknown>}
 */
const entradaTeste = (linha, c = {}) => ({
  linha,
  nome: c.nome ?? 'Marina Alves',
  cpf: c.cpf ?? CPFS_TESTE.COLAB,
  nascimento: c.nascimento ?? '05/03/1990',
  telefone: c.telefone ?? '34900000001',
  unidade: c.unidade ?? 'Centro',
});

/**
 * Registro da aba Colaboradores (como `registroColaboradorDaLinha` devolve).
 * @param {Partial<RegistroColaborador>} [c]
 * @returns {RegistroColaborador}
 */
const registroTeste = (c = {}) => registroColaboradorDaLinha({
  linha: c.linha ?? 2,
  valores: [
    c.id ?? 'c1', c.empresa ?? 'empresa-a', c.cpf ?? CPFS_TESTE.COLAB, c.nome ?? 'Marina Alves', c.nascimento ?? '05/03/1990',
    c.telefone ?? '34900000001', c.unidade ?? 'Centro', c.ativo === false ? 'nao' : 'sim',
    JSON.stringify(c.periodos ?? [{ de: '2026-12-01', ate: c.ativo === false ? '2026-12-20' : null }]), '', '', '',
  ],
});

/** @returns {ResultadoCaso[]} */
const testesUnidades = () => {
  const config = configTeste();
  return rodarSuite('Unidades e empresa da ação de gestão', [
    ['Unidades por empresa, com início em ISO; inválidas ficam de fora com aviso', () => {
      afirmarIgual(config.unidades['empresa-a'].map((u) => `${u.nome}:${u.ativa}:${u.inicio}`).join(), 'Centro:true:2027-01-04,Norte:true:,Sul:false:', 'empresa-a');
      const r = lerUnidadesConfig([
        ['empresa-a', 'Centro', 'sim', ''], ['empresa-a', ' centro ', 'sim', ''], ['nao-existe', 'X', 'sim', ''],
        ['empresa-a', '', 'sim', ''], ['empresa-a', 'Leste', 'talvez', ''], ['empresa-a', 'Oeste', 'sim', '31/02/2027'], ['', '', '', ''],
      ], config.empresas);
      afirmarIgual(r.unidades['empresa-a'].map((u) => `${u.nome}:${u.inicio}`).join(), 'Centro:,Oeste:', 'aceitas');
      afirmarIgual(r.avisos.length, 5, 'avisos');
    }],
    ['Empresa da ação: RH sempre a da sessão; admin precisa informar uma que existe', () => {
      const rh = { config, sessao: sessaoTeste({ papel: PAPEIS.RH, empresa: 'empresa-a' }) };
      afirmarIgual(empresaDaGestao(rh, { empresa: 'empresa-b' }), 'empresa-a', 'RH ignora o navegador');
      const admin = { config, sessao: sessaoTeste({ papel: PAPEIS.ADMIN, empresa: ESCOPO_TODAS }) };
      afirmarIgual(empresaDaGestao(admin, { empresa: 'empresa-b' }), 'empresa-b', 'admin');
      [{}, { empresa: 'nao-existe' }, { empresa: '__proto__' }].forEach((d, i) => afirmarLanca(
        () => empresaDaGestao(admin, d), ehCodigo(CODIGOS_ERRO.NAO_ENCONTRADO), `admin ${i}`,
      ));
    }],
    ['Estado da sessão: RH e admin recebem as unidades', () => {
      const rh = estadoDaSessao(config, sessaoTeste({ papel: PAPEIS.RH, nome: 'Ana RH', expiraEm: 5 }));
      afirmarIgual(rh.unidades.map((u) => u.nome).join(), 'Centro,Norte,Sul', 'RH');
      const admin = estadoDaSessao(config, sessaoTeste({ papel: PAPEIS.ADMIN, empresa: ESCOPO_TODAS }));
      afirmarIgual(admin.empresas.find((e) => e.id === 'empresa-b').unidades[0].nome, 'Matriz', 'admin');
    }],
    ['Verificação: empresa ativa sem unidade ativa é ⚠️', () => {
      const linhas = linhasDasUnidades(config);
      afirmarIgual(linhas[0][1], 'Unidades ativas: empresa-a 2, empresa-b 1', 'contagem');
      afirmarIgual(linhasDasUnidades({ ...config, unidades: {} })[1][0], '⚠️', 'sem unidade');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesCadastroRegras = () => {
  const unidades = configTeste().unidades['empresa-a'];
  const validar = (c) => validarCamposColaborador(entradaTeste(2, c), unidades, HOJE_TESTE);
  const erro = (c, campo) => validar(c).erros[campo] || '';
  return rodarSuite('Regras do cadastro (6.2)', [
    ['CPF numérico do Excel recupera o zero à esquerda; formatado também vale', () => {
      afirmarIgual(validar({ cpf: '1234567890' }).dados.cpf, '01234567890', 'número sem zero');
      afirmarIgual(validarCamposColaborador({ ...entradaTeste(2), cpf: 1234567890 }, unidades, HOJE_TESTE).dados.cpf, '01234567890', 'tipo número');
      afirmarIgual(validar({ cpf: '012.345.678-90' }).dados.cpf, '01234567890', 'pontuado');
      afirmarIgual(erro({ cpf: '12345678900' }, 'cpf'), 'CPF inválido', 'dígito');
      afirmarIgual(/notação científica/.test(erro({ cpf: '1,23457E+10' }, 'cpf')), true, 'científico');
      afirmarIgual(erro({ cpf: '' }, 'cpf'), 'CPF vazio', 'vazio');
    }],
    ['Telefone: celular com WhatsApp; fixo, 55 na frente, DDD e 9 com mensagem própria', () => {
      afirmarIgual(validar({ telefone: '(34) 90000-0001' }).dados.telefone, '34900000001', 'formatado');
      afirmarIgual(validarCamposColaborador({ ...entradaTeste(2), telefone: 34900000001 }, unidades, HOJE_TESTE).dados.telefone, '34900000001', 'número');
      afirmarIgual(/telefone fixo/.test(erro({ telefone: '3432221111' }, 'telefone')), true, 'fixo');
      afirmarIgual(/55 do começo/.test(erro({ telefone: '5534900000001' }, 'telefone')), true, '55');
      afirmarIgual(erro({ telefone: '20900000001' }, 'telefone'), 'DDD 20 não existe', 'DDD');
      afirmarIgual(/9 depois do DDD/.test(erro({ telefone: '34800000001' }, 'telefone')), true, '9');
      afirmarIgual(/11 números/.test(erro({ telefone: '349000000' }, 'telefone')), true, 'curto');
    }],
    ['Data: dd/mm/aaaa, aaaa-mm-dd (célula de data do .xlsx) e idade plausível', () => {
      afirmarIgual(validar({ nascimento: '5/3/1990' }).dados.nascimento, '1990-03-05', 'sem zero');
      afirmarIgual(validar({ nascimento: '1990-03-05' }).dados.nascimento, '1990-03-05', 'ISO');
      afirmarIgual(/inválida/.test(erro({ nascimento: '31/02/1990' }, 'nascimento')), true, 'calendário');
      afirmarIgual(/inválida/.test(erro({ nascimento: '05/03/90' }, 'nascimento')), true, 'ano com 2 dígitos');
      afirmarIgual(/fora do esperado/.test(erro({ nascimento: '05/01/2013' }, 'nascimento')), true, 'menos de 14 anos');
      afirmarIgual(erro({ nascimento: '04/01/2013' }, 'nascimento'), '', '14 anos hoje');
      afirmarIgual(/fora do esperado/.test(erro({ nascimento: '01/01/1926' }, 'nascimento')), true, 'mais de 100');
    }],
    ['Unidade: da lista da empresa, sem diferença de acento ou maiúsculas; fora ou inativa é erro', () => {
      afirmarIgual(validar({ unidade: '  centro ' }).dados.unidade, 'Centro', 'nome da configuração');
      afirmarIgual(erro({ unidade: 'Sul' }, 'unidade'), 'Unidade "Sul" está inativa', 'inativa');
      afirmarIgual(erro({ unidade: 'Leste' }, 'unidade'), 'Unidade "Leste" não está entre as unidades da empresa', 'fora');
      afirmarIgual(erro({ unidade: '' }, 'unidade'), 'Unidade vazia', 'vazia');
    }],
    ['Nome: espaços normalizados; vazio ou longo demais é erro; campo de outro tipo vira vazio', () => {
      afirmarIgual(validar({ nome: '  Marina   Alves ' }).dados.nome, 'Marina Alves', 'espaços');
      afirmarIgual(erro({ nome: 'x'.repeat(121) }, 'nome'), 'Nome com mais de 120 letras', 'longo');
      afirmarIgual(validarCamposColaborador({ ...entradaTeste(2), nome: { a: 1 } }, unidades, HOJE_TESTE).erros.nome, 'Nome vazio', 'objeto');
    }],
    ['Períodos: novo abre, inativar fecha, reativar abre outro; célula inválida vira lista vazia', () => {
      const aberto = abrirPeriodo([], HOJE_TESTE);
      afirmarIgual(JSON.stringify(aberto), '[{"de":"2027-01-04","ate":null}]', 'abre');
      afirmarIgual(abrirPeriodo(aberto, '2027-02-01'), aberto, 'já aberto');
      const fechado = fecharPeriodo(aberto, '2027-02-01', '');
      afirmarIgual(JSON.stringify(fechado), '[{"de":"2027-01-04","ate":"2027-02-01"}]', 'fecha');
      afirmarIgual(abrirPeriodo(fechado, '2027-03-01').length, 2, 'reabre');
      afirmarIgual(JSON.stringify(fecharPeriodo([], '2027-02-01', '2026-12-01')), '[{"de":"2026-12-01","ate":"2027-02-01"}]', 'cadastro antigo');
      afirmarIgual(lerPeriodos('x').length, 0, 'inválida');
      afirmarIgual(lerPeriodos('[{"de":"2027-01-01","ate":null},{"de":"x"}]').length, 1, 'item inválido');
    }],
    ['Linha gravada: CPF, data e telefone como texto fixo; nome que parece fórmula neutralizado', () => {
      const v = valoresDoColaborador({
        id: 'c1',
        empresa: 'empresa-a',
        dados: {
          nome: '=HYPERLINK("x")', cpf: '01234567890', nascimento: '1990-03-05', telefone: '34900000001', unidade: 'Centro',
        },
        ativo: true,
        periodos: [],
        criadoEm: '',
        instante: Date.UTC(2027, 0, 4),
        autor: 'RH: Ana',
      });
      afirmarIgual(`${v[2]}|${v[4]}|${v[5]}|${v[7]}`, "'01234567890|'05/03/1990|'34900000001|sim", 'texto');
      afirmarIgual(v[3], '\'=HYPERLINK("x")', 'fórmula');
    }],
    ['Lido da aba: CPF como número e data como texto; tela sem dados de outra coluna', () => {
      const r = registroTeste({ cpf: 1234567890, ativo: false });
      afirmarIgual(`${r.cpf}|${r.nascimento}|${r.ativo}`, '01234567890|1990-03-05|false', 'registro');
      const t = colaboradorParaTela(r);
      afirmarIgual(t.inativoDesde, '2026-12-20', 'inativo desde');
      afirmarIgual(Object.keys(t).join(), 'id,nome,cpf,nascimento,telefone,unidade,ativo,inativoDesde', 'campos');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesImportacao = () => {
  const unidades = configTeste().unidades['empresa-a'];
  const classificar = (linhas, registros) => classificarImportacao(lerEntradasImportacao({ linhas }), registros, 'empresa-a', unidades, HOJE_TESTE);
  const ehInvalida = ehCodigo(CODIGOS_ERRO.REQUISICAO_INVALIDA);
  return rodarSuite('Importação por planilha (6.2)', [
    ['Novos, alterados, reativados, sem mudança e com erro, com linha e motivo', () => {
      const registros = [
        registroTeste({ id: 'c1' }),
        registroTeste({ id: 'c2', linha: 3, cpf: CPFS_TESTE.RH_A, nome: 'Paulo Reis' }),
        registroTeste({ id: 'c3', linha: 4, cpf: CPFS_TESTE.MEDICA, nome: 'Carla Nunes', ativo: false }),
      ];
      const r = classificar([
        entradaTeste(2),
        entradaTeste(3, { cpf: CPFS_TESTE.RH_A, nome: 'Paulo Reis', telefone: '34999990000' }),
        entradaTeste(4, { cpf: CPFS_TESTE.MEDICA, nome: 'Carla Nunes' }),
        entradaTeste(5, { cpf: CPFS_TESTE.ADMIN, nome: 'Nova Pessoa' }),
        entradaTeste(7, { cpf: '11122233396', unidade: 'Leste' }),
      ], registros);
      afirmarIgual(JSON.stringify(r.resumo), '{"novos":1,"alterados":1,"reativados":1,"semMudanca":1,"erros":1}', 'resumo');
      afirmarIgual(r.linhas.map((l) => `${l.linha}:${l.situacao}`).join(), '3:alterado,4:reativado,5:novo,7:erro', 'linhas');
      afirmarIgual(r.linhas[0].campos.join(), 'telefone', 'campos');
      afirmarIgual(r.linhas[3].motivo, 'Unidade "Leste" não está entre as unidades da empresa', 'motivo');
      afirmarIgual(`${r.plano.novos.length}|${r.plano.alterados.length}|${r.plano.reativados.length}`, '1|1|1', 'plano');
    }],
    ['Reenviar a mesma planilha não duplica; quem ficou de fora não é apagado nem inativado', () => {
      const registros = [registroTeste({ id: 'c1' }), registroTeste({ id: 'c2', linha: 3, cpf: CPFS_TESTE.RH_A })];
      const r = classificar([entradaTeste(2)], registros);
      afirmarIgual(JSON.stringify(r.resumo), '{"novos":0,"alterados":0,"reativados":0,"semMudanca":1,"erros":0}', 'resumo');
      afirmarIgual(r.plano.novos.length + r.plano.alterados.length + r.plano.reativados.length, 0, 'nada a gravar');
    }],
    ['CPF repetido na planilha: erro em todas as linhas dele', () => {
      const r = classificar([entradaTeste(3), entradaTeste(9, { nome: 'Outra' }), entradaTeste(12, { nome: 'Mais uma' })], []);
      afirmarIgual(r.linhas.every((l) => l.motivo === 'CPF repetido na planilha (linhas 3, 9 e 12)'), true, 'motivo');
      afirmarIgual(r.plano.novos.length, 0, 'nenhum');
    }],
    ['CPF de outra empresa: mensagem neutra, sem dizer qual, e vai para o plano de avisos', () => {
      const r = classificar([entradaTeste(2)], [registroTeste({ empresa: 'empresa-b' })]);
      afirmarIgual(r.linhas[0].motivo, 'Não foi possível cadastrar este CPF. Fale com a MediQuo.', 'neutra');
      afirmarIgual(r.plano.outraEmpresa[0].registro.empresa, 'empresa-b', 'aviso');
      afirmarIgual(JSON.stringify(conferenciaParaTela(r)).includes('empresa-b'), false, 'a tela não sabe da outra');
    }],
    ['Forma das linhas: vazia, repetida, fora da faixa ou acima de 3.000 é recusada', () => {
      [{}, { linhas: [] }, { linhas: 'x' }, { linhas: [{ linha: 1 }] }, { linhas: [{ linha: 2 }, { linha: 2 }] },
        { linhas: [{ linha: '2' }] }, { linhas: [null] }, { linhas: Array.from({ length: 3001 }, (_, i) => ({ linha: i + 2 })) }]
        .forEach((d, i) => afirmarLanca(() => lerEntradasImportacao(d), ehInvalida, `forma ${i}`));
      afirmarIgual(lerEntradasImportacao({ linhas: [{ linha: 2, cpf: 1234567890, extra: 'x' }] })[0].campos.cpf, '1234567890', 'número vira texto');
    }],
    ['Resumo para o log', () => {
      afirmarIgual(descreverResumoImportacao({
        novos: 1, alterados: 2, reativados: 0, semMudanca: 5, erros: 1,
      }), '1 novo(s), 2 alterado(s), 0 reativado(s), 5 sem mudança, 1 com erro', 'texto');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesCadastroManual = () => {
  const dados = (c = {}) => validarCamposColaborador(entradaTeste(2, c), configTeste().unidades['empresa-a'], HOJE_TESTE).dados;
  const registros = [
    registroTeste({ id: 'c1' }),
    registroTeste({ id: 'c2', linha: 3, cpf: CPFS_TESTE.RH_A, nome: 'Inativa', ativo: false }),
    registroTeste({ id: 'c9', linha: 4, cpf: CPFS_TESTE.MEDICA, empresa: 'empresa-b' }),
  ];
  const decidir = (id, d) => decidirCadastroManual(registros, 'empresa-a', id, d);
  return rodarSuite('Cadastro manual e inativação (6.2)', [
    ['Incluir: novo; CPF já ativo é recusado; CPF inativo é reativado', () => {
      afirmarIgual(decidir('', dados({ cpf: CPFS_TESTE.ADMIN })).situacao, 'novo', 'novo');
      const ativo = decidir('', dados());
      afirmarIgual(`${ativo.situacao}|${/Editar/.test(ativo.erros.cpf)}`, 'erro|true', 'ativo');
      const inativo = decidir('', dados({ cpf: CPFS_TESTE.RH_A }));
      afirmarIgual(`${inativo.situacao}|${inativo.plano.reativados[0].registro.id}`, 'reativado|c2', 'reativa');
    }],
    ['Editar: troca de CPF vale se ninguém usa; CPF de outra pessoa ou de outra empresa é recusado', () => {
      const troca = decidir('c1', dados({ cpf: CPFS_TESTE.ADMIN }));
      afirmarIgual(`${troca.situacao}|${troca.plano.alterados[0].campos.join()}`, 'alterado|cpf', 'troca');
      afirmarIgual(decidir('c1', dados({ cpf: CPFS_TESTE.RH_A })).situacao, 'erro', 'outra pessoa');
      const outra = decidir('c1', dados({ cpf: CPFS_TESTE.MEDICA }));
      afirmarIgual(`${outra.erros.cpf}|${outra.plano.outraEmpresa.length}`, `${REGRAS_CADASTRO.CPF_OUTRA_EMPRESA}|1`, 'outra empresa');
      afirmarIgual(decidir('c1', dados()).situacao, 'sem_mudanca', 'sem mudança');
    }],
    ['ID de outra empresa ou inexistente: mesma resposta (isolamento)', () => {
      afirmarIgual(decidir('c9', dados()).situacao, 'nao_encontrado', 'outra empresa');
      afirmarIgual(decidir('zz', dados()).situacao, 'nao_encontrado', 'inexistente');
      afirmarLanca(() => lerIdColaborador('a b'), ehCodigo(CODIGOS_ERRO.REQUISICAO_INVALIDA), 'formato');
      afirmarIgual(lerIdColaborador(undefined), '', 'ausente');
    }],
    ['Inativar só sem caso em andamento (D15); a mensagem diz o que fazer', () => {
      afirmarIgual(SITUACOES_CASO_ABERTO.join(), 'PENDENTE_AGENDAMENTO,AGENDADO', 'situações');
      afirmarIgual(/Conclua o trâmite/.test(new ErroApp(CODIGOS_ERRO.INATIVACAO_RECUSADA).mensagemUsuario), true, 'mensagem');
    }],
    ['Avisos: não repete o aberto com a mesma chave; resolvido não impede um novo', () => {
      const existentes = [
        { linha: 2, valores: ['a1', 'empresa-a', 'RH', 'Reativação', 'c1', '', '', 'k1', AVISO.ABERTO] },
        { linha: 3, valores: ['a2', 'empresa-a', 'RH', 'Reativação', 'c1', '', '', 'k2', AVISO.RESOLVIDO] },
      ];
      const novos = ['k1', 'k2', 'k3', 'k3'].map((chave) => ({ chave }));
      afirmarIgual(avisosQueFaltam(novos, existentes).map((a) => a.chave).join(), 'k2,k3', 'faltam');
    }],
    ['HTTP: ações do cadastro exigem sessão de RH ou admin', () => {
      const acoes = obterAcoes();
      ['gestao.colaboradores', 'gestao.colaboradorSalvar', 'gestao.colaboradorInativar', 'gestao.cadastroConferir', 'gestao.cadastroGravar']
        .forEach((acao) => {
          afirmarIgual(acoes[acao].sessao, REQUISITOS.GESTAO, acao);
          const r = tratarRequisicao(eventoPost({ acao, cid: Utilities.getUuid().toLowerCase(), dados: {} }));
          afirmarIgual(r.codigo, 'SESSAO_INVALIDA', `${acao} sem token`);
        });
      afirmarIgual(sessaoAtende(sessaoTeste({ papel: PAPEIS.MEDICA }), REQUISITOS.GESTAO), false, 'médica não cadastra');
    }],
  ]);
};


/* ═════════════════════════ Incremento 3 ═════════════════════════ */

/** Segunda, 04/01/2027, 08:00 em São Paulo. */
const T_INC3 = Date.UTC(2027, 0, 4, 11, 0);
const MIN_MS = 60 * 1000;

/** Ator colaborador dos testes. */
const ATOR_COLAB = Object.freeze({ papel: PAPEIS.COLABORADOR, quem: 'Marina Alves' });

/**
 * Caso enviado (PDF) para os testes.
 * @param {Partial<Caso>} [campos]
 * @returns {Caso}
 */
const casoEnviadoTeste = (campos = {}) => aplicarEvento(null, {
  tipo: EVENTOS_CASO.ENVIAR_PDF,
  novo: {
    id: 'k1', empresa: 'empresa-a', colaborador: 'c1', enviadoEm: T_INC3, ...campos,
  },
}, ATOR_COLAB, T_INC3).caso;

/** @returns {ResultadoCaso[]} */
const testesCasos = () => {
  const transicao = ehCodigo(CODIGOS_ERRO.TRANSICAO_INVALIDA);
  const aplicar = (caso, evento, ator = ATOR_COLAB, instante = T_INC3) => aplicarEvento(caso, evento, ator, instante);
  return rodarSuite('Casos: transições (especificação 4)', [
    ['Envio de PDF: caso novo pendente, versão 1, histórico do novo; indício "declaração" só põe na fila da médica', () => {
      const r = aplicarEvento(null, { tipo: EVENTOS_CASO.ENVIAR_PDF, novo: { id: 'k1', indicioTipo: 'declaracao' } }, ATOR_COLAB, T_INC3);
      afirmarIgual(`${r.caso.situacao}|${r.caso.versao}|${r.caso.situacaoLeitura}`, 'PENDENTE_AGENDAMENTO|1|PENDENTE', 'caso');
      afirmarIgual(`${r.historico.anterior}|${r.historico.nova}|${r.historico.papel}`, '|PENDENTE_AGENDAMENTO|COLABORADOR', 'histórico');
      afirmarIgual(r.efeitos.join(), EFEITOS_CASO.FILA_POSSIVEL_DECLARACAO, 'fila');
      afirmarIgual(casoEnviadoTeste().situacao === SITUACOES_CASO.DECLARACAO, false, 'PDF nunca nasce declaração (D1)');
    }],
    ['Envio com consulta marcada (D13): nasce AGENDADO, ligado, com o primeiro agendamento', () => {
      const r = aplicar(null, { tipo: EVENTOS_CASO.ENVIAR_COM_CONSULTA, agendamento: 'g1', novo: { id: 'k2' } });
      afirmarIgual(`${r.caso.situacao}|${r.caso.agendamentoAtual}|${r.caso.primeiroAgendamentoEm === T_INC3}`, 'AGENDADO|g1|true', 'caso');
    }],
    ['Agendar, remarcar e cancelar: o primeiro agendamento fica; cancelar soma e devolve a pendente', () => {
      const ag = aplicar(casoEnviadoTeste(), { tipo: EVENTOS_CASO.AGENDAR, agendamento: 'g1' }).caso;
      const re = aplicar(ag, { tipo: EVENTOS_CASO.REMARCAR, agendamento: 'g2' }, ATOR_COLAB, T_INC3 + 1000).caso;
      afirmarIgual(`${re.situacao}|${re.agendamentoAtual}|${re.primeiroAgendamentoEm === T_INC3}`, 'AGENDADO|g2|true', 'remarcar');
      const can = aplicar(re, { tipo: EVENTOS_CASO.CANCELAR }).caso;
      afirmarIgual(`${can.situacao}|${can.cancelamentos}|${can.agendamentoAtual}|${can.versao}`, 'PENDENTE_AGENDAMENTO|1||4', 'cancelar');
      const fora = aplicar(aplicar(can, { tipo: EVENTOS_CASO.AGENDAR, agendamento: 'g3' }).caso, { tipo: EVENTOS_CASO.CANCELADO_FORA }, ATOR_RECONCILIACAO).caso;
      afirmarIgual(`${fora.situacao}|${fora.cancelamentos}`, 'PENDENTE_AGENDAMENTO|2', 'cancelado por fora');
    }],
    ['Recusas: situação errada, papel sem permissão, motivo faltando, sem agendamento', () => {
      const pendente = casoEnviadoTeste();
      afirmarLanca(() => aplicar(pendente, { tipo: EVENTOS_CASO.CANCELAR }), transicao, 'cancelar pendente');
      afirmarLanca(() => aplicar(pendente, { tipo: EVENTOS_CASO.ENCERRAR, motivo: 'x' }), transicao, 'colaborador encerra');
      afirmarLanca(() => aplicar(pendente, { tipo: EVENTOS_CASO.ENCERRAR }, { papel: PAPEIS.ADMIN, quem: 'Admin' }), transicao, 'sem motivo');
      afirmarLanca(() => aplicar(pendente, { tipo: EVENTOS_CASO.AGENDAR }), transicao, 'sem agendamento');
      afirmarLanca(() => aplicar(pendente, { tipo: EVENTOS_CASO.CANCELADO_FORA }, ATOR_COLAB), transicao, 'colaborador no evento do sistema');
      afirmarLanca(() => aplicar(pendente, { tipo: 'Inventado' }), transicao, 'evento desconhecido');
    }],
    ['Parecer só depois do início da consulta (D17) e com dias; grava a consulta realizada', () => {
      const medica = { papel: PAPEIS.MEDICA, quem: 'Dra.' };
      const ag = aplicar(casoEnviadoTeste(), { tipo: EVENTOS_CASO.AGENDAR, agendamento: 'g1' }).caso;
      const inicio = T_INC3 + HORA_MS;
      afirmarLanca(() => aplicar(ag, { tipo: EVENTOS_CASO.EMITIR_PARECER, inicioConsulta: inicio, diasPreenchidos: true, parecer: 'p' }, medica), transicao, 'antes');
      afirmarLanca(() => aplicar(ag, { tipo: EVENTOS_CASO.EMITIR_PARECER, inicioConsulta: inicio, diasPreenchidos: false, parecer: 'p' }, medica, inicio), transicao, 'sem dias');
      const fim = aplicar(ag, { tipo: EVENTOS_CASO.EMITIR_PARECER, inicioConsulta: inicio, diasPreenchidos: true, parecer: '2027-0001' }, medica, inicio + 1).caso;
      afirmarIgual(`${fim.situacao}|${fim.parecerVigente}|${fim.consultaRealizadaEm === inicio}`, 'CONCLUIDO|2027-0001|true', 'concluído');
    }],
    ['É declaração com consulta pede o cancelamento; é atestado volta a pendente; faltou soma', () => {
      const admin = { papel: PAPEIS.ADMIN, quem: 'Admin' };
      const ag = aplicar(casoEnviadoTeste(), { tipo: EVENTOS_CASO.AGENDAR, agendamento: 'g1' }).caso;
      const dec = aplicar(ag, { tipo: EVENTOS_CASO.E_DECLARACAO, motivo: 'só comparecimento' }, admin);
      afirmarIgual(`${dec.caso.situacao}|${dec.efeitos.join()}|${dec.caso.tipoConfirmado.tipo}`, `DECLARACAO|${EFEITOS_CASO.CANCELAR_CONSULTA_SE_UNICO}|declaracao`, 'declaração');
      afirmarIgual(aplicar(dec.caso, { tipo: EVENTOS_CASO.E_ATESTADO, motivo: 'era atestado' }, admin).caso.situacao, 'PENDENTE_AGENDAMENTO', 'atestado');
      const falta = aplicar(ag, { tipo: EVENTOS_CASO.FALTOU }, { papel: PAPEIS.MEDICA, quem: 'Dra.' }).caso;
      afirmarIgual(`${falta.situacao}|${falta.faltas}`, 'PENDENTE_AGENDAMENTO|1', 'faltou');
    }],
    ['Linha da aba Casos: ida e volta sem perder campo', () => {
      const caso = { ...aplicar(casoEnviadoTeste({ origem: 'LINK', plataforma: 'mevo', hashCodigo: 'abc' }), { tipo: EVENTOS_CASO.AGENDAR, agendamento: 'g1' }).caso, conflitoEm: T_INC3 };
      const volta = casoDaLinha({ linha: 5, valores: valoresDoCaso(caso).map((v) => (v instanceof Date ? v : v)) });
      ['id', 'situacao', 'origem', 'plataforma', 'hashCodigo', 'agendamentoAtual', 'versao', 'enviadoEm', 'primeiroAgendamentoEm', 'conflitoEm']
        .forEach((campo) => afirmarIgual(volta[campo], caso[campo], campo));
      afirmarIgual(valoresDoCaso(caso).length, CABECALHOS_ESTADO[ABAS_ESTADO.CASOS].length, 'colunas');
      const a = {
        linha: 0, id: 'g1', empresa: 'empresa-a', casos: ['k1', 'k2'], colaborador: 'c1', servico: 1944, atendente: 140810, dataHora: '2027-01-05 09:30',
        idAz: '9001', hashAz: 'h1', situacao: 'ATIVO', chave: 'ag-k1-0-2027-01-05T0930', cancelamentoPendente: '', origem: 'SISTEMA', criadoEm: T_INC3, encerradoEm: null,
      };
      const valores = valoresDoAgendamento(a).map((v) => (typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v));
      const lido = agendamentoDaLinha({ linha: 3, valores });
      afirmarIgual(`${lido.casos.join()}|${lido.dataHora}|${lido.idAz}|${lido.servico}`, 'k1,k2|2027-01-05 09:30|9001|1944', 'agendamento');
      afirmarIgual(valoresDoAgendamento(a).length, CABECALHOS_ESTADO[ABAS_ESTADO.AGENDAMENTOS].length, 'colunas do agendamento');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesAgendaColaborador = () => {
  const config = configTeste();
  const janela = janelaDeAgenda(config, T_INC3);
  return rodarSuite('Agenda e tela do colaborador (5.2 a 5.5, 7.2)', [
    ['Janela de 1 h a 7 dias: datas e horários fora ficam de fora', () => {
      afirmarIgual(dataHoraLocal(janela.de), '2027-01-04 09:00', 'de');
      afirmarIgual(dataHoraLocal(janela.ate), '2027-01-11 08:00', 'até');
      afirmarIgual(datasNaJanela(['2027-01-03', '2027-01-04', '2027-01-11', '2027-01-12', 'x'], janela).join(), '2027-01-04,2027-01-11', 'datas');
      afirmarIgual(horariosNaJanela('2027-01-04', ['08:30', '09:00', '14:00'], janela).join(), '09:00,14:00', 'hoje');
      afirmarIgual(horariosNaJanela('2027-01-11', ['07:30', '08:00', '08:30'], janela).join(), '07:30,08:00', 'último dia');
      afirmarIgual(mesesDaJanela(janelaDeAgenda(config, Date.UTC(2027, 0, 28, 12))).join(), '2027-01,2027-02', 'virada do mês');
    }],
    ['Horário pedido: formato estrito; chave de idempotência estável, nova depois de cancelar', () => {
      afirmarIgual(lerHorarioPedido({ data: '2027-01-05', hora: '09:30' }).dataHora, '2027-01-05 09:30', 'ok');
      [{ data: '05/01/2027', hora: '09:30' }, { data: '2027-02-30', hora: '09:30' }, { data: '2027-01-05', hora: '9:30' }, {}]
        .forEach((d, i) => afirmarLanca(() => lerHorarioPedido(d), ehCodigo(CODIGOS_ERRO.REQUISICAO_INVALIDA), `inválido ${i}`));
      const a = chaveIdempotenciaAgenda('ag', 'k1', 0, '2027-01-05 09:30');
      afirmarIgual(a, chaveIdempotenciaAgenda('ag', 'k1', 0, '2027-01-05 09:30'), 'dois cliques, mesma chave');
      afirmarIgual(a === chaveIdempotenciaAgenda('ag', 'k1', 1, '2027-01-05 09:30'), false, 'depois de cancelar, outra');
      afirmarIgual(/^[A-Za-z0-9-]+$/.test(a), true, 'só letras, números e hífen');
    }],
    ['Consulta na tela: destaque de 10 min antes até o fim; remarcar só antes do início; orientação com a médica', () => {
      const c = consultaParaTela(config, ['2027-01-05 09:30'], T_INC3);
      const inicio = instanteDaDataHora('2027-01-05 09:30');
      afirmarIgual(`${c.inicio === inicio}|${c.destaqueDe === inicio - (10 * MIN_MS)}|${c.fim === inicio + (30 * MIN_MS)}|${c.podeAlterar}`, 'true|true|true|true', 'janela');
      afirmarIgual(c.orientacao, 'No dia 05/01, às 09:30, abra o aplicativo MediQuo e procure a médica Dra. Teste.', 'orientação');
      afirmarIgual(consultaParaTela(config, ['2027-01-05 09:30'], inicio + MIN_MS).podeAlterar, false, 'durante');
      afirmarIgual(consultaParaTela(config, ['2027-01-05 09:30'], inicio + (31 * MIN_MS)), null, 'terminou');
      afirmarIgual(consultaParaTela(config, ['2027-01-07 10:00', '2027-01-05 09:30'], T_INC3).dataHora, '2027-01-05 09:30', 'a mais próxima');
    }],
    ['Estado da tela: histórico com as marcas, pendência e conflito; sem ID, CID ou arquivo', () => {
      const resumo = {
        c: [
          { e: T_INC3, s: SITUACOES_CASO.PENDENTE, f: true }, { e: T_INC3 - (40 * 24 * HORA_MS), s: SITUACOES_CASO.DECLARACAO, f: false },
          { e: T_INC3 - (60 * 24 * HORA_MS), s: SITUACOES_CASO.ENCERRADO, f: false }, { e: T_INC3 - (90 * 24 * HORA_MS), s: SITUACOES_CASO.CONCLUIDO, f: false },
        ],
        a: [],
      };
      const e = montarEstadoColaborador(config, 'empresa-a', resumo, T_INC3);
      afirmarIgual(`${e.pendente}|${e.conflito}|${e.primeiroEnvio}|${e.agenda.disponivel}`, 'true|true|false|true', 'flags');
      afirmarIgual(e.historico.map((h) => `${h.tipo}:${h.marca}`).join(), 'atestado:falta_agendar,declaracao:,atestado:encerrado,atestado:', 'histórico');
      afirmarIgual(e.historico[0].data, '2027-01-04', 'data do envio');
      afirmarIgual(/"k\d|"id"|arquivo|"cid"|"dias"|leitura/i.test(JSON.stringify(e)), false, 'sem dado de saúde nem ID');
      afirmarIgual(montarEstadoColaborador(config, 'empresa-c', { c: [], a: [] }, T_INC3).agenda.disponivel, false, 'empresa sem serviço');
    }],
    ['Resumo para o cache: casos do mais novo ao mais antigo e só as consultas ativas', () => {
      const r = resumoDaPessoa({
        casos: [{ enviadoEm: 1, situacao: 'AGENDADO', conflitoEm: null }, { enviadoEm: 2, situacao: 'PENDENTE_AGENDAMENTO', conflitoEm: 5 }],
        agendamentos: [{ situacao: 'ATIVO', dataHora: '2027-01-05 09:30' }, { situacao: 'REAGENDADO', dataHora: '2027-01-04 10:00' }],
      });
      afirmarIgual(JSON.stringify(r), '{"c":[{"e":2,"s":"PENDENTE_AGENDAMENTO","f":true},{"e":1,"s":"AGENDADO","f":false}],"a":["2027-01-05 09:30"]}', 'resumo');
    }],
    ['Consulta marcada que ainda não começou (D13) e texto com marcadores', () => {
      const ags = [
        { situacao: 'ATIVO', dataHora: '2027-01-04 07:00', id: 'passado' }, { situacao: 'ATIVO', dataHora: '2027-01-06 10:00', id: 'g2' },
        { situacao: 'CANCELADO_COLAB', dataHora: '2027-01-05 10:00', id: 'g3' },
      ];
      afirmarIgual(consultaFuturaAtiva(ags, T_INC3).id, 'g2', 'futura');
      afirmarIgual(consultaFuturaAtiva(ags.slice(0, 1), T_INC3), null, 'só passada');
      afirmarIgual(preencherTexto('No dia {data}, {x}.', { data: '05/01' }), 'No dia 05/01, {x}.', 'marcadores');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesEnvio = () => {
  const invalido = ehCodigo(CODIGOS_ERRO.ARQUIVO_INVALIDO);
  const b64 = (texto) => Utilities.base64Encode(texto);
  return rodarSuite('Envio do atestado (5.1, 8.2, D26)', [
    ['PDF: só com %PDF- nos primeiros 1024 bytes, base64 limpo e até 5 MB', () => {
      afirmarIgual(bytesDoPdfEnviado(b64(`%PDF-1.4\n${'x'.repeat(300)}`)).length > 300, true, 'PDF');
      afirmarIgual(bytesDoPdfEnviado(b64(`lixo antes %PDF-1.7 ${'x'.repeat(50)}`)).length > 0, true, 'lixo antes do cabeçalho');
      [b64('não é PDF'), b64(`${'x'.repeat(1100)}%PDF-`), 'a b c', '', 42].forEach((v, i) => afirmarLanca(() => bytesDoPdfEnviado(v), invalido, `recusado ${i}`));
      afirmarLanca(() => bytesDoPdfEnviado('A'.repeat((Math.ceil(DRIVE.ARQUIVO_MAX_BYTES / 3) * 4) + 8)), invalido, 'acima de 5 MB');
    }],
    ['Indício de tipo: só valores conhecidos (o resto vira "sem indício")', () => {
      afirmarIgual(['atestado', 'declaracao', 'indefinido', 'DECLARACAO', '<x>', undefined].map(lerIndicioTipo).join(), 'atestado,declaracao,indefinido,,,', 'indícios');
    }],
    ['Documento do link: PDF, JSON ou HTML; pequeno ou outro formato não conta', () => {
      const tipo = (texto) => (tipoDoDocumento(Utilities.newBlob(texto).getBytes(), texto) || { extensao: 'nada' }).extensao;
      afirmarIgual(tipo(`%PDF-1.7 ${'x'.repeat(300)}`), 'pdf', 'pdf');
      afirmarIgual(tipo(JSON.stringify({ a: 'x'.repeat(300) })), 'json', 'json');
      afirmarIgual(tipo(`<!DOCTYPE html><html>${'x'.repeat(300)}</html>`), 'html', 'html');
      afirmarIgual(tipo('<html></html>'), 'nada', 'pequeno');
      afirmarIgual(tipo('x'.repeat(400)), 'nada', 'outro');
    }],
    ['Redirecionamento só dentro dos domínios da plataforma, em HTTPS', () => {
      const d = ['assistant.memed.com.br'];
      afirmarIgual(destinoPermitido('/p/abc/receita', 'assistant.memed.com.br', d), 'https://assistant.memed.com.br/p/abc/receita', 'relativo');
      afirmarIgual(destinoPermitido('https://assistant.memed.com.br/x', 'assistant.memed.com.br', d), 'https://assistant.memed.com.br/x', 'absoluto');
      ['https://evil.com/x', 'http://assistant.memed.com.br/x', 'https://assistant.memed.com.br.evil.com/x', 'https://user@evil.com/x', '//evil.com/x', 'x']
        .forEach((l, i) => afirmarIgual(destinoPermitido(l, 'assistant.memed.com.br', d), null, `fora ${i}`));
    }],
    ['Envio repetido: mesmo arquivo ou mesmo código, só com o caso em andamento', () => {
      const situacao = {
        casos: [
          { situacao: 'PENDENTE_AGENDAMENTO', sha256: 'aaa', hashCodigo: '' }, { situacao: 'AGENDADO', sha256: 'bbb', hashCodigo: 'cod1' },
          { situacao: 'CONCLUIDO', sha256: 'ccc', hashCodigo: '' },
        ],
        agendamentos: [],
      };
      afirmarIgual(Boolean(envioRepetido(situacao, { sha256: 'aaa', hashCodigo: '' })), true, 'mesmo PDF');
      afirmarIgual(Boolean(envioRepetido(situacao, { sha256: 'zzz', hashCodigo: 'cod1' })), true, 'mesmo código');
      afirmarIgual(Boolean(envioRepetido(situacao, { sha256: 'ccc', hashCodigo: '' })), false, 'caso concluído não conta');
      afirmarLanca(() => exigirSemPendencia(situacao), ehCodigo(CODIGOS_ERRO.ENVIO_PENDENTE), 'um pendente por vez');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesReconciliacao = () => {
  const janela = { de: T_INC3 - (2 * HORA_MS), ate: T_INC3 + (8 * 24 * HORA_MS) };
  const nosso = (c = {}) => ({
    linha: 2, id: 'g1', empresa: 'empresa-a', casos: ['k1'], colaborador: 'c1', servico: 1944, atendente: 1, dataHora: '2027-01-05 09:30',
    idAz: '1', hashAz: 'h1', situacao: 'ATIVO', chave: '', cancelamentoPendente: '', origem: 'SISTEMA', criadoEm: T_INC3, encerradoEm: null, ...c,
  });
  const dele = (c = {}) => ({
    empresa: 'empresa-a', id: '1', hash: 'h1', dataHora: '2027-01-05 09:30', cancelado: false, telefone: '5534900000001', servico: 1944, ...c,
  });
  const colaboradores = [
    { id: 'c1', empresa: 'empresa-a', telefone: '34900000001', ativo: true }, { id: 'c2', empresa: 'empresa-a', telefone: '34991112222', ativo: true },
  ];
  const planejar = (nossos, deles, comPendencia = []) => planejarReconciliacao({
    nossos, deles, colaboradores, comPendencia: new Set(comPendencia), janela,
  }).map((a) => `${a.tipo}${a.az ? `:${a.az.hash}` : ''}`).join();
  const A = ACOES_RECONCILIACAO;
  return rodarSuite('Reconciliação com o AgendaZap (7.2)', [
    ['Sem mudança: nada a fazer', () => afirmarIgual(planejar([nosso()], [dele()]), '', 'nada')],
    ['Cancelado por fora volta a pendente; outro horário no mesmo agendamento é adotado', () => {
      afirmarIgual(planejar([nosso()], [dele({ cancelado: true })]), A.CANCELADO_FORA, 'cancelado');
      afirmarIgual(planejar([nosso()], [dele({ dataHora: '2027-01-06 10:00' })]), `${A.HORARIO_MUDOU}:h1`, 'horário');
    }],
    ['Remarcado por fora: um novo do mesmo telefone é adotado; dois são ambíguos', () => {
      const novo = dele({ id: '2', hash: 'h2', dataHora: '2027-01-06 14:00' });
      afirmarIgual(planejar([nosso()], [dele({ cancelado: true }), novo]), `${A.ADOTAR_REMARCACAO}:h2`, 'adota');
      afirmarIgual(planejar([nosso()], [dele({ cancelado: true }), novo, dele({ id: '3', hash: 'h3', dataHora: '2027-01-07 14:00' })]), A.REMARCACAO_AMBIGUA, 'ambígua');
    }],
    ['Desconhecido: adota se o telefone for de uma única pessoa com pendência; senão avisa o admin', () => {
      const desconhecido = dele({ id: '9', hash: 'h9' });
      afirmarIgual(planejar([], [desconhecido], ['c1']), `${A.ADOTAR}:h9`, 'adota');
      afirmarIgual(planejar([], [desconhecido], []), `${A.FORA}:h9`, 'sem pendência');
      afirmarIgual(planejar([], [dele({ hash: 'h8', telefone: '5511900000000' })], ['c1']), `${A.FORA}:h8`, 'telefone desconhecido');
      afirmarIgual(planejar([], [dele({ hash: 'h7', cancelado: true })], ['c1']), '', 'cancelado desconhecido é ignorado');
      afirmarIgual(planejar([], [dele({ hash: 'h6', dataHora: '2027-03-01 09:00' })], ['c1']), '', 'fora da janela');
    }],
    ['Cancelamento pendente que já aparece cancelado: confirmado; já conhecido não vira "de fora"', () => {
      afirmarIgual(planejar([nosso({ situacao: 'REAGENDADO', cancelamentoPendente: 'R' })], [dele({ cancelado: true })]), A.CANCELAMENTO_CONFIRMADO, 'confirmado');
      afirmarIgual(planejar([nosso({ situacao: 'CANCELADO_COLAB' })], [dele()]), '', 'conhecido');
    }],
    ['Item da lista vira a forma interna (data sem segundos, telefone só dígitos)', () => {
      const a = agendamentoAzDaLista({
        id: 10, hash: 'x', data_inicio: '2027-01-05 09:30:00', cancelado: 'S', cliente: { telefone: '+55 34 90000-0001' }, servico: { id: 1944 },
      }, 'empresa-a');
      afirmarIgual(`${a.dataHora}|${a.cancelado}|${a.telefone}|${a.servico}`, '2027-01-05 09:30|true|5534900000001|1944', 'forma');
      afirmarIgual(dataHoraFiltroAz(T_INC3), '04/01/2027 08:00', 'filtro do AgendaZap');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesConfigIncremento3 = () => {
  const bruta = configBrutaTeste();
  return rodarSuite('Configuração da agenda, textos e plataformas', [
    ['Serviço e atendente da consulta por empresa; sem eles, aviso (o agendamento fica indisponível)', () => {
      const c = configTeste();
      afirmarIgual(`${c.empresas['empresa-a'].consulta.servico}|${c.empresas['empresa-a'].consulta.atendente}`, '1|2', 'empresa-a');
      afirmarIgual(`${idAgendaZap(' 1944 ')}|${idAgendaZap('19a')}|${idAgendaZap('')}`, '1944|0|0', 'IDs');
      const sem = validarConfig({ ...bruta, empresas: [['empresa-a', 'A', 'portal-a', '', '', '', '', '', 'sim']] });
      afirmarIgual(sem.avisos.some((a) => /sem serviço ou atendente/.test(a)), true, 'aviso');
      afirmarIgual(c.consulta.duracaoMinutos, 30, 'duração');
      afirmarLanca(() => validarConfig(trocarParametro(bruta, CHAVES_CONFIG.consultaDuracao, '2')), ehConfigError, 'duração curta');
    }],
    ['Textos: os da aba valem; chave faltando vale o padrão, com aviso', () => {
      const r = lerTextosConfig([['aviso_cid', 'Texto novo'], ['', 'x']]);
      afirmarIgual(r.textos.aviso_cid, 'Texto novo', 'da aba');
      afirmarIgual(r.textos.link_nao_abre, 'Não conseguimos abrir este link. Envie o PDF do atestado.', 'padrão');
      afirmarIgual(r.avisos.length, 1, 'um aviso');
      afirmarIgual(lerTextosConfig(TEXTOS_PADRAO.map((l) => [...l])).avisos.length, 0, 'completa');
    }],
    ['Plataformas da aba: linhas inválidas ficam de fora com aviso', () => {
      const r = lerPlataformasConfig([
        ...linhasPlataformasPadrao(),
        ['outra', 'Outra', 'evil', '/p/{codigo}', '', '', '', 'sim'], ['mevo', 'Repetida', 're.x.com', '/{codigo}', '', '', '', 'sim'],
        ['sem', 'Sem código', 'a.com.br', '/p/', '', '', '', 'sim'], ['val', 'Val', 'a.com.br', '/{codigo}', '', 'http://x.com/{token}', '', 'sim'],
      ]);
      afirmarIgual(r.plataformas.map((p) => p.id).join(), 'mevo,memed', 'válidas');
      afirmarIgual(r.avisos.length, 4, 'avisos');
      afirmarIgual(r.plataformas[0].parametros.join(), 'hash', 'parâmetros');
      afirmarIgual(reconhecerLink('https://re.mevosaude.com.br/AB12CD3', r.plataformas).ok, true, 'reconhece pela aba');
    }],
    ['Verificação da agenda: médica e última reconciliação', () => {
      const c = configTeste();
      afirmarIgual(linhasDaAgenda(c, T_INC3 - (5 * MIN_MS), T_INC3).map(([s]) => s).join(), '✅,✅', 'em dia');
      afirmarIgual(linhasDaAgenda(c, T_INC3 - (45 * MIN_MS), T_INC3)[1][0], '⚠️', 'parada');
      afirmarIgual(linhasDaAgenda(c, null, T_INC3)[1][0], '⚠️', 'nunca rodou');
      afirmarIgual(linhasDaAgenda({ ...c, acessos: [] }, T_INC3, T_INC3)[0][0], '⚠️', 'sem médica');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesSuporteEHttpColaborador = () => rodarSuite('Suporte e ações do colaborador', [
  ['Código curto: 8 caracteres hexadecimais, maiúsculas e espaços ignorados', () => {
    afirmarIgual(`${normalizarCodigoCurto(' 0A1B2C3D ')}|${normalizarCodigoCurto('0a1b')}|${normalizarCodigoCurto('zzzzzzzz')}`, '0a1b2c3d||', 'código');
  }],
  ['Linha do tempo em ordem; o caso aparece sem leitura nem CID', () => {
    const linhas = montarLinhaDoTempo([
      { instante: T_INC3 + 1000, fonte: 'Histórico', texto: 'b' }, { instante: T_INC3, fonte: 'Caso', texto: 'a' },
    ]);
    afirmarIgual(linhas.map((l) => l.slice(-1)).join(), 'a,b', 'ordem');
    const caso = { ...casoEnviadoTeste(), leitura: { cid: { valor: 'J11' } }, correcao: { cid: 'M54.5' } };
    afirmarIgual(/J11|M54/.test(JSON.stringify(registrosDoCaso(caso))), false, 'sem CID');
  }],
  ['Ações do colaborador exigem sessão de colaborador; RH, médica e admin não as usam', () => {
    const acoes = obterAcoes();
    const colab = ['colab.estado', 'colab.enviarPdf', 'colab.enviarLink', 'colab.datas', 'colab.horarios', 'colab.agendar', 'colab.remarcar', 'colab.cancelar'];
    colab.forEach((acao) => {
      afirmarIgual(acoes[acao].sessao, REQUISITOS.COLABORADOR, acao);
      const r = tratarRequisicao(eventoPost({ acao, cid: Utilities.getUuid().toLowerCase(), dados: {} }));
      afirmarIgual(r.codigo, 'SESSAO_INVALIDA', `${acao} sem token`);
    });
    [PAPEIS.RH, PAPEIS.MEDICA, PAPEIS.ADMIN].forEach((papel) => afirmarIgual(sessaoAtende(sessaoTeste({ papel }), REQUISITOS.COLABORADOR), false, papel));
  }],
  ['Data e hora local ↔ instante, e soma de dias', () => {
    afirmarIgual(instanteDaDataHora('2027-01-04 08:00'), T_INC3, 'instante');
    afirmarIgual(dataHoraLocal(T_INC3), '2027-01-04 08:00', 'volta');
    afirmarIgual(`${instanteDaDataHora('2027-02-30 08:00')}|${instanteDaDataHora('2027-01-04 8:00')}`, 'null|null', 'inválidas');
    afirmarIgual(`${somarDiasIso('2027-01-31', 1)}|${somarDiasIso('2028-02-28', 1)}|${somarDiasIso('2027-03-01', -1)}`, '2027-02-01|2028-02-29|2027-02-28', 'dias');
  }],
]);

/* ═════════════════════════ Incremento 4 ═════════════════════════ */

/** Terça, 05/01/2027, 09:00 em São Paulo. */
const T_LEM = Date.UTC(2027, 0, 5, 12, 0);
const DIA_LEM = '2027-01-05';

/**
 * Caso pendente para os testes dos lembretes.
 * @param {string} id
 * @param {string} colaborador
 * @param {string} empresa
 * @param {number} enviadoEm
 * @returns {Caso}
 */
const casoPendenteTeste = (id, colaborador, empresa, enviadoEm) => casoEnviadoTeste({
  id, colaborador, empresa, enviadoEm,
});

/**
 * Item da fila para os testes.
 * @param {Partial<ItemFila>} [c]
 * @returns {ItemFila}
 */
const itemFilaTeste = (c = {}) => ({
  linha: 2,
  chave: chaveDoItemFila(DIA_LEM, 'c1', 'COLABORADOR'),
  dia: DIA_LEM,
  colaborador: 'c1',
  destinatario: 'COLABORADOR',
  empresa: 'empresa-a',
  caso: 'k1',
  alerta: 'LEMBRETE',
  pendenteDesde: T_LEM - (2 * 24 * HORA_MS),
  situacao: SITUACOES_FILA.ENVIANDO,
  tentativas: 0,
  proximaTentativa: T_LEM,
  ultimoErro: '',
  dataHora: '',
  idAz: '',
  hashAz: '',
  criadoEm: T_LEM - MIN_MS,
  ...c,
});

/** @returns {ResultadoCaso[]} */
const testesAlertas = () => {
  const { empresas } = configTeste();
  const fim = { hora: 12, minuto: 0 };
  return rodarSuite('Aba Alertas (7.5)', [
    ['Alerta por empresa: serviço e atendente; horário próprio ou o de lembrete.inicio', () => {
      const c = configTeste();
      const a = alertaDoLembrete(c, 'empresa-a');
      afirmarIgual(`${a.servico}|${a.atendente}|${a.inicio}|${a.destinatario}`, '1945|140812|null|COLABORADOR', 'empresa-a');
      afirmarIgual(textoDaHora(alertaDoLembrete(c, 'empresa-b').inicio), '10:00', 'empresa-b às 10:00');
      afirmarIgual(alertaDoLembrete(c, 'empresa-c'), null, 'sem alerta');
      afirmarIgual(c.avisos.some((x) => /Alertas/.test(x)), false, 'sem aviso');
    }],
    ['Linha inválida fica de fora com aviso; repetida ativa vale a primeira; vazia é ignorada', () => {
      const r = lerAlertasConfig([
        ['LEMBRETE', 'empresa-a', 'COLABORADOR', '1945', '140812', '', 'sim'],
        ['AVISO', 'empresa-a', 'COLABORADOR', '1', '2', '', 'sim'], ['LEMBRETE', 'empresa-x', 'COLABORADOR', '1', '2', '', 'sim'],
        ['LEMBRETE', 'empresa-b', 'COORDENADOR', '1', '2', '', 'sim'], ['LEMBRETE', 'empresa-b', 'COLABORADOR', '', '2', '', 'sim'],
        ['LEMBRETE', 'empresa-b', 'COLABORADOR', '1', '2', '12:00', 'sim'], ['LEMBRETE', 'empresa-b', 'COLABORADOR', '1', '2', '9h', 'sim'],
        ['LEMBRETE', 'empresa-b', 'COLABORADOR', '1', '2', '', 'talvez'], ['lembrete', 'Empresa-A', 'colaborador', '9', '9', '', 'sim'],
        ['LEMBRETE', 'empresa-a', 'COLABORADOR', '9', '9', '', 'nao'], ['', '', '', '', '', '', ''],
      ], empresas, fim);
      afirmarIgual(r.alertas.map((a) => `${a.empresa}:${a.servico}:${a.ativo}`).join(), 'empresa-a:1945:true,empresa-a:9:false', 'válidas');
      afirmarIgual(r.avisos.length, 8, 'avisos');
      afirmarIgual(r.avisos.some((x) => /repetido/.test(x)), true, 'repetida');
    }],
    ['Empresa ativa com endereço de colaborador e sem lembrete ativo: aviso na verificação', () => {
      const semAlertas = validarConfig({ ...configBrutaTeste(), alertas: [] });
      afirmarIgual(semAlertas.avisos.filter((x) => /sem lembrete ativo/.test(x)).length, 2, 'empresa-a e empresa-b');
      const inativo = validarConfig({ ...configBrutaTeste(), alertas: [['LEMBRETE', 'empresa-a', 'COLABORADOR', '1945', '140812', '', 'nao']] });
      afirmarIgual(inativo.avisos.some((x) => /empresa-a sem lembrete ativo/.test(x)), true, 'inativo conta como sem');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesPlanoLembretes = () => {
  const config = configTeste();
  const dias = (n) => n * 24 * HORA_MS;
  const colaboradores = [
    registroTeste({ id: 'c1' }), registroTeste({ id: 'c2', linha: 3, cpf: CPFS_TESTE.RH_A, telefone: '34991112222' }),
    registroTeste({ id: 'c3', linha: 4, cpf: CPFS_TESTE.MEDICA, empresa: 'empresa-b', unidade: 'Matriz' }),
    registroTeste({ id: 'c4', linha: 5, cpf: CPFS_TESTE.ADMIN, ativo: false }),
    registroTeste({ id: 'c5', linha: 6, cpf: '11122233396', telefone: '34993334444' }),
  ];
  const plano = (pendentes, agendamentos = [], cfg = config) => planejarLembretes({
    config: cfg, pendentes, agendamentos, colaboradores, agora: T_LEM,
  });
  return rodarSuite('Plano dos lembretes (7.4)', [
    ['Pendente desde: envio, última volta a pendente (cancelar, faltar, cancelado por fora) e reclassificação', () => {
      const caso = casoPendenteTeste('k1', 'c1', 'empresa-a', T_LEM - dias(5));
      afirmarIgual(pendenteDesdeDoCaso(caso, []), T_LEM - dias(5), 'envio');
      const ags = [
        { casos: ['k1'], situacao: 'CANCELADO_COLAB', encerradoEm: T_LEM - dias(3) }, { casos: ['k1'], situacao: 'FALTOU', encerradoEm: T_LEM - dias(1) },
        { casos: ['k1'], situacao: 'REAGENDADO', encerradoEm: T_LEM - 1000 }, { casos: ['k9'], situacao: 'CANCELADO_FORA', encerradoEm: T_LEM },
      ];
      afirmarIgual(pendenteDesdeDoCaso(caso, ags), T_LEM - dias(1), 'falta mais recente; remarcação e outro caso não contam');
      afirmarIgual(pendenteDesdeDoCaso({ ...caso, tipoConfirmado: { tipo: 'atestado', em: T_LEM - 5000 } }, ags), T_LEM - 5000, 'voltou a atestado');
    }],
    ['Recebe quem está pendente desde antes de hoje; quem espera há mais tempo sai antes', () => {
      const p = plano([
        casoPendenteTeste('k1', 'c1', 'empresa-a', T_LEM - dias(2)), casoPendenteTeste('k2', 'c2', 'empresa-a', T_LEM - (9 * HORA_MS) - 1000),
        casoPendenteTeste('k3', 'c3', 'empresa-b', T_LEM - dias(3)), casoPendenteTeste('k5', 'c5', 'empresa-a', T_LEM - HORA_MS),
      ]);
      afirmarIgual(p.recebem.map((x) => x.colaborador).join(), 'c3,c1,c2', 'ordem (c2: ontem às 23:59)');
      afirmarIgual(`${p.deFora[0].colaborador}|${p.deFora[0].motivo}`, 'c5|ficou pendente hoje: o lembrete começa amanhã', 'hoje');
      afirmarIgual(p.recebem[0].alerta.servico, 1952, 'cada empresa com o próprio serviço');
      afirmarIgual(p.dia, DIA_LEM, 'dia');
    }],
    ['De fora com o motivo: inativo, empresa sem lembrete, empresa inativa, telefone fora do modo teste', () => {
      const casos = [casoPendenteTeste('k4', 'c4', 'empresa-a', T_LEM - dias(2)), casoPendenteTeste('k1', 'c1', 'empresa-a', T_LEM - dias(2))];
      afirmarIgual(plano(casos).deFora.map((x) => x.motivo).join(), 'colaborador inativo ou fora do cadastro', 'inativo');
      afirmarIgual(plano(casos, [], { ...config, alertas: [] }).deFora.find((x) => x.colaborador === 'c1').motivo, 'empresa sem lembrete ativo na aba Alertas', 'sem alerta');
      const inativa = { ...config, empresas: { ...config.empresas, 'empresa-a': { ...config.empresas['empresa-a'], ativa: false } } };
      afirmarIgual(plano(casos, [], inativa).deFora[0].motivo, 'empresa inativa', 'empresa inativa');
      const teste = { ...config, teste: { ativo: true, telefones: ['34991112222'] } };
      afirmarIgual(plano(casos, [], teste).deFora.find((x) => x.colaborador === 'c1').motivo, 'modo teste: telefone fora de teste.telefones', 'modo teste');
    }],
    ['Uma pessoa, um lembrete: dois casos pendentes (consulta compartilhada cancelada) viram um item do mais antigo', () => {
      const p = plano([casoPendenteTeste('k2', 'c1', 'empresa-a', T_LEM - dias(1)), casoPendenteTeste('k1', 'c1', 'empresa-a', T_LEM - dias(4))]);
      afirmarIgual(`${p.recebem.length}|${p.recebem[0].caso}`, '1|k1', 'um item');
      const casoAgendado = { ...casoPendenteTeste('k8', 'c2', 'empresa-a', T_LEM - dias(4)), situacao: SITUACOES_CASO.AGENDADO };
      afirmarIgual(plano([casoAgendado]).recebem.length + plano([casoAgendado]).deFora.length, 0, 'agendado não entra');
    }],
    ['Item novo: chave do dia e saída a partir do horário do alerta da empresa', () => {
      const [b, a] = plano([casoPendenteTeste('k3', 'c3', 'empresa-b', T_LEM - dias(3)), casoPendenteTeste('k1', 'c1', 'empresa-a', T_LEM - dias(2))]).recebem;
      const itemB = novoItemDeLembrete(config, b, DIA_LEM, T_LEM);
      afirmarIgual(`${itemB.chave}|${itemB.situacao}|${dataHoraLocal(itemB.proximaTentativa)}`, '2027-01-05|c3|COLABORADOR|PENDENTE|2027-01-05 10:00', 'empresa-b');
      afirmarIgual(novoItemDeLembrete(config, a, DIA_LEM, T_LEM + MIN_MS).proximaTentativa, T_LEM + MIN_MS, 'empresa-a: agora');
    }],
    ['Janela em São Paulo e vagas até 12:00 (2 por minuto)', () => {
      const j = janelaDoDia(config, T_LEM + HORA_MS);
      afirmarIgual(`${j.dia}|${dataHoraLocal(j.inicio)}|${dataHoraLocal(j.fim)}`, '2027-01-05|2027-01-05 09:00|2027-01-05 12:00', 'janela');
      afirmarIgual(capacidadeRestante(T_LEM - HORA_MS, j, 2), 360, 'antes das 09:00');
      afirmarIgual(capacidadeRestante(j.fim - 30000, j, 2), 0, '11:59:30');
      afirmarIgual(capacidadeRestante(j.fim + 1, j, 2), 0, 'depois do fim');
      afirmarIgual(janelaDoDia(config, Date.UTC(2027, 0, 6, 2, 59)).dia, DIA_LEM, '23:59 ainda é o mesmo dia');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesFilaLembretes = () => {
  const config = configTeste();
  return rodarSuite('Fila e envio dos lembretes (7.4, D10)', [
    ['Linha da aba Fila: ida e volta; dia, pessoa e destinatário vêm da chave', () => {
      const item = itemFilaTeste({ dataHora: '2027-01-05 09:00', idAz: '901', hashAz: 'h901', ultimoErro: '=x' });
      const valores = valoresDoItemFila(item);
      afirmarIgual(valores.length, CABECALHOS_ESTADO[ABAS_ESTADO.FILA].length, 'colunas');
      afirmarIgual(valores[8], "'=x", 'erro sem fórmula');
      const volta = itemFilaDaLinha({ linha: 9, valores: valores.map((v) => (typeof v === 'string' && v.startsWith("'") ? v.slice(1) : v)) });
      ['chave', 'dia', 'colaborador', 'destinatario', 'empresa', 'caso', 'situacao', 'pendenteDesde', 'proximaTentativa', 'dataHora', 'idAz', 'criadoEm']
        .forEach((campo) => afirmarIgual(volta[campo], item[campo], campo));
    }],
    ['Escala de envios: 30 s entre um e outro; vez já reservada por outra execução fica para a próxima', () => {
      afirmarIgual(horariosDeEnvio(T_LEM, 0, 2).map((h) => h - T_LEM).join(), '0,30000', 'dois');
      afirmarIgual(horariosDeEnvio(T_LEM, T_LEM - 10000, 2).map((h) => h - T_LEM).join(), '20000,50000', 'espera a vez');
      afirmarIgual(horariosDeEnvio(T_LEM, T_LEM + 15000, 2).length, 0, 'ocupada');
      afirmarIgual(horariosDeEnvio(T_LEM, 0, 1).length, 1, 'um por minuto');
    }],
    ['Horário do lembrete: o primeiro livre a partir do minuto atual; recusado passa ao seguinte', () => {
      const horas = ['10:00', '09:00', '09:30'];
      const em = (hhmm, s = 0) => instanteDaDataHora(`${DIA_LEM} ${hhmm}`) + (s * 1000);
      afirmarIgual(escolherHorarioLembrete(horas, DIA_LEM, em('09:00', 40), new Set()), '09:00', 'mesmo minuto');
      afirmarIgual(escolherHorarioLembrete(horas, DIA_LEM, em('09:10'), new Set()), '09:30', 'próximo');
      afirmarIgual(escolherHorarioLembrete(horas, DIA_LEM, em('09:10'), new Set(['09:30'])), '10:00', 'recusado');
      afirmarIgual(escolherHorarioLembrete(horas, DIA_LEM, em('10:01'), new Set()), null, 'nenhum');
    }],
    ['Depois do envio: sucesso; transitório espera 1, 2 e 4 min; recusa ou 3ª falha encerram o dia', () => {
      const ok = itemDepoisDoEnvio(itemFilaTeste(), { resultado: RESULTADOS_AZ.SUCESSO, motivo: '', id: '9', hash: 'h9' }, T_LEM, '2027-01-05 09:00');
      afirmarIgual(`${ok.situacao}|${ok.idAz}|${ok.dataHora}|${ok.tentativas}`, 'ENVIADO|9|2027-01-05 09:00|1', 'sucesso');
      const t1 = itemDepoisDoEnvio(itemFilaTeste(), { resultado: RESULTADOS_AZ.TRANSITORIO, motivo: 'HTTP 503' }, T_LEM, '');
      afirmarIgual(`${t1.situacao}|${t1.proximaTentativa - T_LEM}|${t1.ultimoErro}`, 'PENDENTE|60000|HTTP 503', '1ª');
      const t2 = itemDepoisDoEnvio(t1, { resultado: LEMBRETES.SEM_HORARIO, motivo: 'sem horário' }, T_LEM, '');
      afirmarIgual(`${t2.situacao}|${t2.proximaTentativa - T_LEM}`, 'PENDENTE|120000', '2ª');
      afirmarIgual(itemDepoisDoEnvio(t2, { resultado: RESULTADOS_AZ.TRANSITORIO, motivo: 'x' }, T_LEM, '').situacao, 'RECUSADO', '3ª');
      ['PERMANENTE', 'CPF_REPETIDO'].forEach((resultado) => afirmarIgual(
        itemDepoisDoEnvio(itemFilaTeste(), { resultado, motivo: 'HTTP 422' }, T_LEM, '').situacao, 'RECUSADO', resultado,
      ));
    }],
    ['Idempotência: a mesma por item em todas as tentativas; nova se o item for recriado', () => {
      const chave = chaveIdempotenciaDoLembrete(itemFilaTeste());
      afirmarIgual(chave, chaveIdempotenciaDoLembrete(itemFilaTeste({ tentativas: 2, situacao: 'PENDENTE' })), 'estável');
      afirmarIgual(chave === chaveIdempotenciaDoLembrete(itemFilaTeste({ criadoEm: T_LEM })), false, 'recriado');
      afirmarIgual(/^[A-Za-z0-9-]+$/.test(chave), true, 'só letras, números e hífen');
    }],
    ['Reconferência: o motivo vem da situação atual do caso', () => {
      const S = SITUACOES_CASO;
      afirmarIgual([S.AGENDADO, S.ENCERRADO, S.DECLARACAO, S.CONCLUIDO].map((situacao) => motivoSemPendencia({ situacao })).join(),
        'agendou,caso encerrado,reclassificado como declaração,caso concluído', 'motivos');
      afirmarIgual(motivoSemPendencia(undefined), 'sem caso pendente', 'sem caso');
    }],
    ['Fechamento: dias a fechar (ontem, hoje depois das 12:00, no máximo 7 para trás) e resumo por empresa', () => {
      const j = janelaDoDia(config, T_LEM);
      afirmarIgual(diasParaFechar('', j, T_LEM).join(), '2027-01-04', 'primeira vez');
      afirmarIgual(diasParaFechar('2027-01-04', j, T_LEM).join(), '', 'ontem fechado, antes do fim');
      afirmarIgual(diasParaFechar('2027-01-04', j, j.fim).join(), DIA_LEM, '12:00 em ponto');
      afirmarIgual(diasParaFechar(DIA_LEM, j, j.fim + HORA_MS).join(), '', 'hoje já fechado');
      afirmarIgual(diasParaFechar('2026-12-01', j, T_LEM).join(), '2026-12-29,2026-12-30,2026-12-31,2027-01-01,2027-01-02,2027-01-03,2027-01-04', '7 dias');
      const r = resumoDoDia([
        itemFilaTeste({ situacao: 'ENVIADO' }), itemFilaTeste({ situacao: 'RECUSADO' }), itemFilaTeste({ situacao: 'NAO_ENVIADO' }),
        itemFilaTeste({ situacao: 'DESCARTADO', empresa: 'empresa-b' }),
      ]);
      afirmarIgual(JSON.stringify(r['empresa-a']), '{"enviados":1,"recusados":1,"naoEnviados":1,"descartados":0,"abertos":0}', 'empresa-a');
      afirmarIgual(/^Lembretes de 05\/01\/2027: 1 enviado\(s\), 1 recusado\(s\)/.test(textoDoResumo(DIA_LEM, r['empresa-a'])), true, 'texto');
    }],
    ['Simulação: a ordem do plano, a situação na fila e os de fora com o motivo, sem CPF inteiro', () => {
      const plano = planejarLembretes({
        config,
        pendentes: [casoPendenteTeste('k1', 'c1', 'empresa-a', T_LEM - (2 * 24 * HORA_MS)), casoPendenteTeste('k5', 'c5', 'empresa-a', T_LEM - HORA_MS)],
        agendamentos: [],
        colaboradores: [registroTeste({ id: 'c1' }), registroTeste({ id: 'c5', linha: 3, cpf: '11122233396' })],
        agora: T_LEM,
      });
      const linhas = linhasDaSimulacao(config, plano, [itemFilaTeste({ situacao: 'ENVIADO' })], T_LEM).join('\n');
      afirmarIgual(linhas.includes(`1. Marina Alves · empresa-a · CPF ${mascararCpf(CPFS_TESTE.COLAB)} · pendente desde`) && /serviço 1945 a partir de 09:00 · na fila: ENVIADO/.test(linhas), true, 'recebe');
      afirmarIgual(/Ficam de fora \(1\)[\s\S]*ficou pendente hoje/.test(linhas), true, 'de fora');
      afirmarIgual(linhas.includes(CPFS_TESTE.COLAB), false, 'CPF mascarado');
      afirmarIgual(/pausados/.test(linhasDaSimulacao({ ...config, pausas: { ...config.pausas, lembretes: true } }, plano, [], T_LEM).join()), true, 'pausa');
    }],
    ['Verificação: gatilho parado, fila que não cabe e dias anteriores sem fechamento', () => {
      const s = (linhas) => linhas.map(([simbolo]) => simbolo).join('');
      afirmarIgual(s(linhasDosLembretes(config, [], T_LEM - MIN_MS, T_LEM)), '✅✅✅✅', 'tudo certo');
      afirmarIgual(linhasDosLembretes(config, [], T_LEM - (10 * MIN_MS), T_LEM)[2][0], '⚠️', 'gatilho parado');
      afirmarIgual(linhasDosLembretes(config, [], null, T_LEM)[2][0], '⚠️', 'nunca rodou');
      const muitos = Array.from({ length: 361 }, (_, i) => itemFilaTeste({ chave: `x${i}`, situacao: 'PENDENTE' }));
      afirmarIgual(linhasDosLembretes(config, muitos, T_LEM, T_LEM)[3][0], '⚠️', 'não cabe');
      const antigo = itemFilaTeste({ dia: '2027-01-04', situacao: 'PENDENTE' });
      afirmarIgual(linhasDosLembretes(config, [antigo], T_LEM, T_LEM)[4][0], '⚠️', 'dia anterior');
    }],
  ]);
};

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
    ...testesTextoIncremento1(), ...testesAcessos(), ...testesTemas(), ...testesBloqueio(), ...testesSessao(),
    ...testesAuth(), ...testesColaboradoresIndice(), ...testesLogClienteIncremento1(),
    ...testesUnidades(), ...testesCadastroRegras(), ...testesImportacao(), ...testesCadastroManual(),
    ...testesCasos(), ...testesAgendaColaborador(), ...testesEnvio(), ...testesReconciliacao(), ...testesConfigIncremento3(),
    ...testesSuporteEHttpColaborador(), ...testesAlertas(), ...testesPlanoLembretes(), ...testesFilaLembretes(),
    ...testesIncremento5(), ...testesIncremento6(), ...testesIncremento7(), ...testesIncremento8(),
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
