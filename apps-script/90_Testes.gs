/**
 * @file Testes executados no próprio Apps Script (prompt 13.2).
 *
 * Origem: nf-mediquo/apps-script/90_Testes.gs. Mudou: suítes deste produto e `executarTestes`, que
 * devolve o resultado sem lançar (usado por `atualizarSistema` e pelo menu). Incremento 1: acessos e
 * código, temas, bloqueio, sessão por papel, login e abertura das quatro frentes, índice do login.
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
      const fora = lerEmpresasConfig(linhas('koch'), temas);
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
      const volta = sessaoDoCache(sessaoParaCache(rh), rh.hash);
      afirmarIgual(JSON.stringify(volta), JSON.stringify(rh), 'igual');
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
    const c = colaboradorDaLinha(['c1', 'empresa-a', '01234567890', ' Marina  Alves ', '05/03/1990', '34997758727', 'Centro', 'sim']);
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
