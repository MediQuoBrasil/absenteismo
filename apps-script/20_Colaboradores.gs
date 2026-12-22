/**
 * @file Colaboradores na planilha de Estado (especificação 2.2 e 2.4; prompt 6.2): índice CPF → linha
 * e leitura para o login (Incremento 1); regras do cadastro, gravação, lista, cadastro manual e
 * inativação (Incremento 2). A importação por planilha fica em `21_Importacao.gs` e usa as mesmas
 * regras e a mesma gravação.
 *
 * Aba Colaboradores: ID · Empresa · CPF · Nome · Nascimento · Telefone · Unidade · Ativo (sim/nao) ·
 * Períodos (JSON) · Criado em · Atualizado em · Atualizado por. O CPF é único entre empresas: a chave
 * é o CPF dentro da empresa, e CPF de outra empresa recebe uma mensagem neutra e vira aviso ao admin.
 * CPF, nascimento e telefone vão como texto (zero à esquerda; a data nunca vira mês/dia trocado).
 * Períodos: `[{de, ate}]` em `aaaa-mm-dd`; cadastro novo abre um período, inativar fecha, reativar
 * abre outro (o dashboard usa isso para saber quem estava ativo em cada dia).
 *
 * Toda gravação é sob o lock de script: lê a aba inteira (um `getValues`), decide em memória e grava
 * em bloco (`setValues`), nunca leitura e escrita alternadas.
 *
 * Cache `cad:{empresa}` (escopo Script): `{cpf: linha}` (~25 B por pessoa; 1.000 pessoas ≈ 17 KB).
 * TTL 6 h. Invalidação: toda gravação no cadastro e "Recarregar configuração". `null` no
 * get: monta lendo a aba. CPF fora do índice também remonta (pega quem foi incluído na planilha
 * depois do cache), no máximo uma vez por minuto por empresa (`lim:cad:{empresa}`), para CPFs
 * inventados em série não fazerem o servidor ler a aba a cada tentativa. O login lê só a linha do
 * CPF e confere que ela ainda é dele.
 */

/**
 * @readonly
 */
const CACHE_CADASTRO = Object.freeze({
  PREFIXO: 'cad:', TTL_S: 21600, PREFIXO_REMONTAR: 'lim:cad:', REMONTAR_JANELA_S: 60,
});

/**
 * @typedef {Object} ColaboradorLogin
 * @property {string} id
 * @property {string} empresa
 * @property {string} cpf
 * @property {string} nome
 * @property {string} nascimento  `aaaa-mm-dd` ('' se inválida).
 * @property {boolean} ativo
 */

/**
 * Índice CPF → linha das linhas de uma empresa (pura).
 * @param {LinhaTabela[]} linhas Já filtradas pelo escopo da empresa.
 * @returns {Record<string, number>}
 */
const montarIndiceColaboradores = (linhas) => linhas.reduce((indice, l) => {
  const cpf = normalizarCpf(l.valores[2]);
  return cpf === '' ? indice : { ...indice, [cpf]: l.linha };
}, {});

/**
 * Linha exibida → colaborador para o login (pura).
 * @param {unknown[]} valores Colunas A–H como texto exibido.
 * @returns {ColaboradorLogin}
 */
const colaboradorDaLinha = (valores) => ({
  id: normalizarEspacos(valores[0]),
  empresa: normalizarEspacos(valores[1]),
  cpf: normalizarCpf(valores[2]),
  nome: normalizarEspacos(valores[3]),
  nascimento: lerDataIso(valores[4]),
  ativo: normalizarEspacos(valores[7]).toLowerCase() === 'sim',
});

/**
 * Índice da empresa, do cache ou da planilha.
 * @param {ConfigSistema} config
 * @param {string} empresa
 * @param {boolean} [remontar] Ignora o cache.
 * @returns {Record<string, number>}
 */
const indiceColaboradores = (config, empresa, remontar = false) => {
  const chave = `${CACHE_CADASTRO.PREFIXO}${empresa}`;
  if (!remontar) {
    const emCache = cacheLerJson(chave);
    if (emCache !== null) return emCache;
  }
  const indice = montarIndiceColaboradores(lerComEscopo(config, ABAS_ESTADO.COLABORADORES, { empresa }));
  cacheGravarJson(chave, indice, CACHE_CADASTRO.TTL_S);
  return indice;
};

/**
 * Lê uma linha da aba (colunas A–H, como texto exibido).
 * @param {ConfigSistema} config
 * @param {number} linha
 * @returns {ColaboradorLogin}
 */
const lerLinhaColaborador = (config, linha) => colaboradorDaLinha(
  abaEstado(config, ABAS_ESTADO.COLABORADORES).getRange(linha, 1, 1, 8).getDisplayValues()[0],
);

/**
 * Colaborador ativo de uma empresa pelo CPF, para o login.
 * @param {ConfigSistema} config
 * @param {string} empresa
 * @param {string} cpf
 * @returns {ColaboradorLogin|null} `null` se não existir, for de outra empresa ou estiver inativo.
 */
const buscarColaboradorParaLogin = (config, empresa, cpf) => {
  const tentar = (remontar) => {
    const linha = indiceColaboradores(config, empresa, remontar)[cpf];
    if (linha === undefined) return null;
    const colaborador = lerLinhaColaborador(config, linha);
    return colaborador.cpf === cpf && colaborador.empresa === empresa ? colaborador : null;
  };
  const podeRemontar = () => consumirLimite(`${CACHE_CADASTRO.PREFIXO_REMONTAR}${empresa}`, 1, CACHE_CADASTRO.REMONTAR_JANELA_S);
  const achado = tentar(false) || (podeRemontar() ? tentar(true) : null);
  return achado && achado.ativo ? achado : null;
};

/**
 * Nome de um colaborador pelo ID (sessão lida da planilha, sem nome no cache).
 * @param {ConfigSistema} config
 * @param {string} empresa
 * @param {string} id
 * @returns {string} '' se não achar.
 */
const nomeDoColaborador = (config, empresa, id) => {
  const achada = buscarPorChaveComEscopo(config, ABAS_ESTADO.COLABORADORES, { empresa }, id);
  return achada ? normalizarEspacos(achada.valores[3]) : '';
};

/* ═════════════════════════ Cadastro (Incremento 2) ═════════════════════════ */

/**
 * Limites e textos do cadastro.
 * @readonly
 */
const REGRAS_CADASTRO = Object.freeze({
  NOME_MAX: 120,
  CAMPO_MAX: 200,
  IDADE_MIN: 14,
  IDADE_MAX: 100,
  ID: /^[A-Za-z0-9_-]{1,40}$/,
  CPF_OUTRA_EMPRESA: 'Não foi possível cadastrar este CPF. Fale com a MediQuo.',
});

/**
 * Situações de caso que impedem inativar (D15). Literais para não depender da ordem dos arquivos.
 * @type {ReadonlyArray<string>}
 */
const SITUACOES_CASO_ABERTO = Object.freeze(['PENDENTE_AGENDAMENTO', 'AGENDADO']);

/** Campos que o cadastro grava, na ordem da tela. */
const CAMPOS_CADASTRO = Object.freeze(['nome', 'cpf', 'nascimento', 'telefone', 'unidade']);

/** Nome de cada campo nas mensagens. */
const ROTULOS_CAMPO = Object.freeze({
  nome: 'nome', cpf: 'CPF', nascimento: 'data de nascimento', telefone: 'telefone', unidade: 'unidade',
});

/**
 * @typedef {Object} DadosColaborador
 * @property {string} nome
 * @property {string} cpf         11 dígitos.
 * @property {string} nascimento  `aaaa-mm-dd`.
 * @property {string} telefone    11 dígitos (DDD + celular).
 * @property {string} unidade     Nome como está na aba Unidades.
 */

/**
 * @typedef {Object} PeriodoAtividade
 * @property {string} de          `aaaa-mm-dd`.
 * @property {string|null} ate    `aaaa-mm-dd`; `null` = período aberto (ativo).
 */

/**
 * @typedef {DadosColaborador & {linha: number, id: string, empresa: string, ativo: boolean,
 *   periodos: PeriodoAtividade[], valores: unknown[]}} RegistroColaborador
 */

/**
 * @typedef {Object} ValidacaoColaborador
 * @property {DadosColaborador|null} dados   `null` quando há erro.
 * @property {Record<string, string>} erros  Campo → mensagem.
 */

/**
 * @typedef {Object} MudancaCadastro
 * @property {RegistroColaborador} registro
 * @property {DadosColaborador} dados
 * @property {string[]} campos   Campos que mudaram (rótulos de CAMPOS_CADASTRO).
 */

/**
 * O que gravar. `outraEmpresa`: CPFs recusados porque já existem em outra empresa (viram aviso).
 * @typedef {Object} PlanoCadastro
 * @property {DadosColaborador[]} novos
 * @property {MudancaCadastro[]} alterados
 * @property {MudancaCadastro[]} reativados
 * @property {Array<{cpf: string, nome: string, registro: RegistroColaborador}>} outraEmpresa
 */

/**
 * @typedef {Object} ColaboradorTela
 * @property {string} id
 * @property {string} nome
 * @property {string} cpf
 * @property {string} nascimento    `aaaa-mm-dd`.
 * @property {string} telefone
 * @property {string} unidade
 * @property {boolean} ativo
 * @property {string} inativoDesde  `aaaa-mm-dd` ('' se ativo).
 */

/* ───────────────────────── Regras (puras) ───────────────────────── */

/**
 * Texto de um campo vindo da planilha ou da tela (número vira texto; outro tipo, vazio).
 * @param {unknown} valor
 * @returns {string}
 */
const textoDoCampo = (valor) => {
  if (typeof valor === 'number' && Number.isFinite(valor)) return String(valor);
  return typeof valor === 'string' ? valor.slice(0, REGRAS_CADASTRO.CAMPO_MAX) : '';
};

/**
 * Mesma data `aaaa-mm-dd`, `anos` antes (pura, sem fuso).
 * @param {string} iso
 * @param {number} anos
 * @returns {string}
 */
const anosAntes = (iso, anos) => `${String(Number(iso.slice(0, 4)) - anos).padStart(4, '0')}${iso.slice(4)}`;

/**
 * Erro do telefone (D14): celular com WhatsApp, 11 dígitos, DDD existente e 9 depois do DDD.
 * @param {string} bruto
 * @returns {string} '' quando vale.
 */
const erroDoTelefone = (bruto) => {
  const digitos = somenteDigitos(bruto);
  if (digitos === '') return 'Telefone vazio';
  if (digitos.length === 10) return 'Parece telefone fixo: use o celular com WhatsApp (DDD + 9 + número)';
  if (digitos.length === 13 && digitos.startsWith('55')) return 'Tire o 55 do começo: use só DDD + número';
  if (digitos.length !== 11) return 'Telefone precisa de 11 números (DDD + celular)';
  if (!DDDS_VALIDOS.has(digitos.slice(0, 2))) return `DDD ${digitos.slice(0, 2)} não existe`;
  if (!celularValido(digitos)) return 'Celular precisa ter 9 depois do DDD';
  return '';
};

/**
 * Erro do CPF: vazio, em notação científica (Excel) ou com dígito verificador errado.
 * @param {string} bruto
 * @returns {string} '' quando vale.
 */
const erroDoCpf = (bruto) => {
  const texto = normalizarEspacos(bruto);
  if (texto === '') return 'CPF vazio';
  if (/^\d+([.,]\d+)?e\+?\d+$/i.test(texto)) return 'CPF em notação científica: formate a coluna como texto e salve de novo';
  return cpfValido(normalizarCpf(texto)) ? '' : 'CPF inválido';
};

/**
 * Erro da data de nascimento: vazia, fora do formato ou idade fora de 14 a 100 anos.
 * @param {string} bruto
 * @param {string} hoje `aaaa-mm-dd`.
 * @returns {string} '' quando vale.
 */
const erroDoNascimento = (bruto, hoje) => {
  if (normalizarEspacos(bruto) === '') return 'Data de nascimento vazia';
  const iso = lerDataIso(bruto);
  if (iso === '') return 'Data de nascimento inválida (use dd/mm/aaaa)';
  if (iso > anosAntes(hoje, REGRAS_CADASTRO.IDADE_MIN) || iso < anosAntes(hoje, REGRAS_CADASTRO.IDADE_MAX)) {
    return 'Data de nascimento fora do esperado (confira o ano)';
  }
  return '';
};

/**
 * Unidade da empresa pelo nome digitado (sem diferença de acento, maiúsculas ou espaços).
 * @param {string} bruto
 * @param {UnidadeConfig[]} unidades
 * @returns {{unidade: UnidadeConfig|null, erro: string}}
 */
const acharUnidade = (bruto, unidades) => {
  const texto = normalizarEspacos(bruto);
  if (texto === '') return { unidade: null, erro: 'Unidade vazia' };
  const chave = normalizarNomeComparacao(texto);
  const unidade = unidades.find((u) => normalizarNomeComparacao(u.nome) === chave) || null;
  if (!unidade) return { unidade: null, erro: `Unidade "${texto}" não está entre as unidades da empresa` };
  return unidade.ativa ? { unidade, erro: '' } : { unidade: null, erro: `Unidade "${unidade.nome}" está inativa` };
};

/**
 * Confere e normaliza os cinco campos (mesmas regras na planilha e no cadastro manual).
 * @param {Record<string, unknown>} entrada {nome, cpf, nascimento, telefone, unidade}.
 * @param {UnidadeConfig[]} unidades Unidades da empresa.
 * @param {string} hoje `aaaa-mm-dd`.
 * @returns {ValidacaoColaborador}
 */
const validarCamposColaborador = (entrada, unidades, hoje) => {
  const bruto = Object.fromEntries(CAMPOS_CADASTRO.map((campo) => [campo, textoDoCampo(entrada[campo])]));
  const nome = normalizarEspacos(bruto.nome);
  const { unidade, erro: erroUnidade } = acharUnidade(bruto.unidade, unidades);
  const erros = {};
  if (nome === '') erros.nome = 'Nome vazio';
  else if (nome.length > REGRAS_CADASTRO.NOME_MAX) erros.nome = `Nome com mais de ${REGRAS_CADASTRO.NOME_MAX} letras`;
  [['cpf', erroDoCpf(bruto.cpf)], ['nascimento', erroDoNascimento(bruto.nascimento, hoje)],
    ['telefone', erroDoTelefone(bruto.telefone)], ['unidade', erroUnidade]]
    .forEach(([campo, erro]) => { if (erro !== '') erros[campo] = erro; });
  if (Object.keys(erros).length > 0) return { dados: null, erros };
  return {
    dados: {
      nome,
      cpf: normalizarCpf(bruto.cpf),
      nascimento: lerDataIso(bruto.nascimento),
      telefone: somenteDigitos(bruto.telefone),
      unidade: unidade.nome,
    },
    erros,
  };
};

/**
 * Períodos de uma célula; item fora do formato é descartado.
 * @param {unknown} celula
 * @returns {PeriodoAtividade[]}
 */
const lerPeriodos = (celula) => {
  const lidos = jsonDaCelula(celula, []);
  if (!Array.isArray(lidos)) return [];
  return lidos.filter((p) => p && dataIsoValida(p.de) && (p.ate === null || dataIsoValida(p.ate)))
    .map((p) => ({ de: p.de, ate: p.ate }));
};

/**
 * Garante um período aberto (cadastro novo, reativação ou cadastro antigo sem período).
 * @param {PeriodoAtividade[]} periodos
 * @param {string} hoje
 * @returns {PeriodoAtividade[]}
 */
const abrirPeriodo = (periodos, hoje) => {
  const ultimo = periodos[periodos.length - 1];
  return ultimo && ultimo.ate === null ? periodos : [...periodos, { de: hoje, ate: null }];
};

/**
 * Fecha o período aberto em `hoje` (inativação). Sem período aberto (cadastro antigo, feito à mão),
 * registra um de `desde` a `hoje`.
 * @param {PeriodoAtividade[]} periodos
 * @param {string} hoje
 * @param {string} desde `aaaa-mm-dd` (data de criação da linha, ou '' para `hoje`).
 * @returns {PeriodoAtividade[]}
 */
const fecharPeriodo = (periodos, hoje, desde) => {
  const ultimo = periodos[periodos.length - 1];
  if (ultimo && ultimo.ate === null) return [...periodos.slice(0, -1), { de: ultimo.de, ate: hoje }];
  const de = desde && desde <= hoje ? desde : hoje;
  return [...periodos, { de, ate: hoje }];
};

/**
 * Linha da aba → registro (pura). Data como célula de data ou texto; CPF e telefone como número ou texto.
 * @param {LinhaTabela} linha
 * @returns {RegistroColaborador}
 */
const registroColaboradorDaLinha = (linha) => {
  const v = linha.valores;
  return {
    linha: linha.linha,
    id: normalizarEspacos(v[0]),
    empresa: normalizarEspacos(v[1]),
    cpf: normalizarCpf(v[2]),
    nome: normalizarEspacos(v[3]),
    nascimento: lerDataIso(v[4]),
    telefone: somenteDigitos(v[5]),
    unidade: normalizarEspacos(v[6]),
    ativo: normalizarEspacos(v[7]).toLowerCase() === 'sim',
    periodos: lerPeriodos(v[8]),
    valores: v,
  };
};

/**
 * Campos que mudam de um registro para os dados novos (pura).
 * @param {RegistroColaborador} registro
 * @param {DadosColaborador} dados
 * @returns {string[]}
 */
const camposAlterados = (registro, dados) => CAMPOS_CADASTRO.filter((campo) => registro[campo] !== dados[campo]);

/**
 * Data `aaaa-mm-dd` → `dd/mm/aaaa`.
 * @param {string} iso
 * @returns {string}
 */
const dataBr = (iso) => (iso ? `${iso.slice(8, 10)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}` : '');

/**
 * Texto que a planilha não pode converter (apóstrofo: fica texto mesmo sem o formato da coluna).
 * @param {string} texto
 * @returns {string}
 */
const celulaTextoFixo = (texto) => (texto ? `'${texto}` : '');

/**
 * Valores de uma linha da aba Colaboradores para gravar (pura).
 * @param {{id: string, empresa: string, dados: DadosColaborador, ativo: boolean, periodos: PeriodoAtividade[],
 *   criadoEm: unknown, instante: number, autor: string}} r
 * @returns {unknown[]}
 */
const valoresDoColaborador = (r) => [
  r.id, r.empresa, celulaTextoFixo(r.dados.cpf), celulaSegura(r.dados.nome), celulaTextoFixo(dataBr(r.dados.nascimento)),
  celulaTextoFixo(r.dados.telefone), celulaSegura(r.dados.unidade), r.ativo ? 'sim' : 'nao', JSON.stringify(r.periodos),
  r.criadoEm, new Date(r.instante), celulaSegura(r.autor),
];

/**
 * Registro → o que a tela do RH e do admin mostra (pura).
 * @param {RegistroColaborador} r
 * @returns {ColaboradorTela}
 */
const colaboradorParaTela = (r) => {
  const ultimo = r.periodos[r.periodos.length - 1];
  return {
    id: r.id,
    nome: r.nome,
    cpf: r.cpf,
    nascimento: r.nascimento,
    telefone: r.telefone,
    unidade: r.unidade,
    ativo: r.ativo,
    inativoDesde: !r.ativo && ultimo && ultimo.ate ? ultimo.ate : '',
  };
};

/**
 * Plano vazio.
 * @returns {PlanoCadastro}
 */
const planoVazio = () => ({
  novos: [], alterados: [], reativados: [], outraEmpresa: [],
});

/**
 * Decide o cadastro manual (pura). Sem `id`: inclui; CPF já ativo na empresa é recusado (para não
 * sobrescrever alguém sem querer), CPF inativo na empresa é reativado. Com `id`: edita a pessoa,
 * inclusive o CPF, se o novo não for de outra pessoa. CPF de outra empresa: mensagem neutra.
 * @param {RegistroColaborador[]} registros Todas as empresas.
 * @param {string} empresa
 * @param {string} id  '' para incluir.
 * @param {DadosColaborador} dados
 * @returns {{situacao: 'novo'|'alterado'|'reativado'|'sem_mudanca'|'erro'|'nao_encontrado',
 *   plano: PlanoCadastro, erros: Record<string, string>, registro: RegistroColaborador|null}}
 */
const decidirCadastroManual = (registros, empresa, id, dados) => {
  const plano = planoVazio();
  const resposta = (situacao, extra = {}) => ({
    situacao, plano, erros: {}, registro: null, ...extra,
  });
  const alvo = id === '' ? null : registros.find((r) => r.id === id && r.empresa === empresa) || null;
  if (id !== '' && alvo === null) return resposta('nao_encontrado');
  const dono = registros.find((r) => r.cpf === dados.cpf) || null;
  if (dono && dono.empresa !== empresa) {
    plano.outraEmpresa.push({ cpf: dados.cpf, nome: dados.nome, registro: dono });
    return resposta('erro', { erros: { cpf: REGRAS_CADASTRO.CPF_OUTRA_EMPRESA } });
  }
  if (alvo) {
    if (dono && dono.id !== alvo.id) return resposta('erro', { erros: { cpf: 'Este CPF já está cadastrado para outra pessoa da empresa' } });
    const campos = camposAlterados(alvo, dados);
    if (campos.length === 0) return resposta('sem_mudanca', { registro: alvo });
    plano.alterados.push({ registro: alvo, dados, campos });
    return resposta('alterado', { registro: alvo });
  }
  if (dono && dono.ativo) return resposta('erro', { erros: { cpf: 'Este CPF já está cadastrado. Use "Editar" na lista de colaboradores' } });
  if (dono) {
    plano.reativados.push({ registro: dono, dados, campos: camposAlterados(dono, dados) });
    return resposta('reativado', { registro: dono });
  }
  plano.novos.push(dados);
  return resposta('novo');
};

/* ───────────────────────── Leitura e gravação ───────────────────────── */

/**
 * Registros de colaboradores no escopo (um `getValues` da aba).
 * @param {ConfigSistema} config
 * @param {Escopo} escopo
 * @returns {RegistroColaborador[]}
 */
const lerRegistrosColaboradores = (config, escopo) => lerComEscopo(config, ABAS_ESTADO.COLABORADORES, escopo)
  .map(registroColaboradorDaLinha);

/**
 * IDs de colaboradores da empresa com caso em andamento (D15).
 * @param {ConfigSistema} config
 * @param {string} empresa
 * @returns {Set<string>}
 */
const colaboradoresComCasoAberto = (config, empresa) => new Set(lerComEscopo(config, ABAS_ESTADO.CASOS, { empresa })
  .filter((l) => SITUACOES_CASO_ABERTO.includes(String(l.valores[3])))
  .map((l) => String(l.valores[2])));

/**
 * IDs de colaboradores da empresa com consulta marcada (agendamento ATIVO).
 * @param {ConfigSistema} config
 * @param {string} empresa
 * @returns {Set<string>}
 */
const colaboradoresComConsultaMarcada = (config, empresa) => new Set(lerComEscopo(config, ABAS_ESTADO.AGENDAMENTOS, { empresa })
  .filter((l) => String(l.valores[9]) === 'ATIVO')
  .map((l) => String(l.valores[3])));

/**
 * Tira do cache o índice do login e a versão da lista da empresa (a próxima leitura remonta).
 * @param {string} empresa
 * @returns {void}
 */
const invalidarCachesDoCadastro = (empresa) => {
  cacheRemover([`${CACHE_CADASTRO.PREFIXO}${empresa}`, `lista:ver:${empresa}`]);
};

/**
 * ID opaco novo de colaborador (D22), diferente dos que já existem.
 * @param {Set<string>} usados
 * @returns {string}
 */
const novoIdColaborador = (usados) => {
  let id = '';
  do {
    id = `c${tokenAleatorioHex().slice(0, 15)}`;
  } while (usados.has(id));
  usados.add(id);
  return id;
};

/**
 * @typedef {Object} ResultadoGravacao
 * @property {string[]} novosIds
 * @property {MudancaCadastro[]} telefoneComConsulta  Mudanças de telefone de quem tem consulta marcada.
 * @property {number} avisos                          Avisos gravados.
 */

/**
 * Grava um plano: inclui os novos num `setValues`, regrava alterados e reativados em blocos, grava os
 * avisos (reativação ao RH; CPF de outra empresa e telefone alterado com consulta marcada ao admin)
 * e limpa os caches da empresa. Chamar dentro do lock, com `registros` lidos dentro dele.
 * @param {ConfigSistema} config
 * @param {string} empresa
 * @param {PlanoCadastro} plano
 * @param {RegistroColaborador[]} registros Todas as empresas (para IDs únicos).
 * @param {{instante: number, autor: string}} quem
 * @returns {ResultadoGravacao}
 */
const gravarPlanoCadastro = (config, empresa, plano, registros, quem) => {
  const hoje = dataLocalIso(quem.instante);
  const escopo = { empresa };
  const usados = new Set(registros.map((r) => r.id));
  const novosIds = plano.novos.map(() => novoIdColaborador(usados));
  anexarComEscopo(config, ABAS_ESTADO.COLABORADORES, escopo, plano.novos.map((dados, i) => valoresDoColaborador({
    id: novosIds[i], empresa, dados, ativo: true, periodos: [{ de: hoje, ate: null }], criadoEm: new Date(quem.instante), ...quem,
  })));
  const regravar = (m, reativar) => ({
    linha: m.registro.linha,
    valores: valoresDoColaborador({
      id: m.registro.id,
      empresa,
      dados: m.dados,
      ativo: reativar || m.registro.ativo,
      periodos: reativar || m.registro.ativo ? abrirPeriodo(m.registro.periodos, hoje) : m.registro.periodos,
      criadoEm: m.registro.valores[9] || '',
      ...quem,
    }),
  });
  regravarComEscopo(config, ABAS_ESTADO.COLABORADORES, escopo, [
    ...plano.alterados.map((m) => regravar(m, false)), ...plano.reativados.map((m) => regravar(m, true)),
  ]);
  const mudouTelefone = [...plano.alterados, ...plano.reativados].filter((m) => m.campos.includes('telefone'));
  const comConsulta = mudouTelefone.length === 0 ? new Set() : colaboradoresComConsultaMarcada(config, empresa);
  const telefoneComConsulta = mudouTelefone.filter((m) => comConsulta.has(m.registro.id));
  const dia = hoje;
  const avisos = gravarAvisos(config, [
    ...plano.reativados.map((m) => ({
      empresa, destino: AVISO.DESTINO_RH, tipo: TIPOS_AVISO.REATIVACAO, colaborador: m.registro.id,
      detalhe: `${m.dados.nome} voltou ao cadastro`, chave: `reativacao|${m.registro.id}|${dia}`,
    })),
    ...plano.outraEmpresa.map((o) => ({
      empresa, destino: AVISO.DESTINO_ADMIN, tipo: TIPOS_AVISO.CPF_OUTRA_EMPRESA, colaborador: o.registro.id,
      detalhe: `${o.nome}: CPF ${mascararCpf(o.cpf)} já está na empresa ${o.registro.empresa}`,
      chave: `cpf-outra-empresa|${empresa}|${o.cpf}`,
    })),
    ...telefoneComConsulta.map((m) => ({
      empresa, destino: AVISO.DESTINO_ADMIN, tipo: TIPOS_AVISO.TELEFONE_COM_CONSULTA, colaborador: m.registro.id,
      detalhe: `${m.dados.nome}: telefone trocado; ajuste a consulta no AgendaZap`, chave: `telefone-consulta|${m.registro.id}|${m.dados.telefone}`,
    })),
  ], quem.instante);
  invalidarCachesDoCadastro(empresa);
  return { novosIds, telefoneComConsulta, avisos };
};

/**
 * Registra no log de Eventos o que pede atenção depois de uma gravação: reativações, CPFs de outra
 * empresa e telefones trocados com consulta marcada (o AgendaZap não é alterado: o admin ajusta).
 * @param {ConfigSistema} config
 * @param {ContextoAutenticado} contexto
 * @param {string} empresa
 * @param {PlanoCadastro} plano
 * @param {MudancaCadastro[]} telefoneComConsulta
 * @returns {void}
 */
const registrarEventosDoCadastro = (config, contexto, empresa, plano, telefoneComConsulta) => {
  const base = {
    cid: contexto.cid, instante: contexto.instante, empresa, papel: contexto.sessao.papel, quem: contexto.sessao.nome, cpfQuem: '',
  };
  plano.reativados.forEach((m) => registrarEvento(config, {
    ...base, evento: 'Reativação', cpfColaborador: m.dados.cpf, resultado: 'Reativado', detalhe: `colaborador ${m.registro.id}`,
  }));
  plano.outraEmpresa.forEach((o) => registrarEvento(config, {
    ...base, evento: 'CPF em outra empresa', cpfColaborador: o.cpf, resultado: 'Recusado', detalhe: `já na empresa ${o.registro.empresa}`,
  }));
  telefoneComConsulta.forEach((m) => registrarEvento(config, {
    ...base,
    evento: 'Telefone alterado com consulta marcada',
    cpfColaborador: m.dados.cpf,
    resultado: 'Aviso ao admin',
    detalhe: `colaborador ${m.registro.id}: AgendaZap não alterado`,
  }));
};

/**
 * "Atualizado por" de uma sessão.
 * @param {Sessao} sessao
 * @returns {string}
 */
const autorDaSessao = (sessao) => `${sessao.papel}: ${sessao.nome}`;

/* ───────────────────────── Ações do RH e do admin ───────────────────────── */

/**
 * `gestao.colaboradores` {empresa?}: colaboradores da empresa (RH: a da sessão; admin: a escolhida),
 * em ordem de nome, com as unidades. Lido da planilha a cada chamada no Incremento 2; a lista com
 * cache comprimido (`lista:{empresa}`) chega com o painel, no Incremento 7.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {{empresa: string, unidades: Array<{nome: string, ativa: boolean}>, colaboradores: ColaboradorTela[]}}
 */
const acaoGestaoColaboradores = (dados, contexto) => {
  const empresa = empresaDaGestao(contexto, dados);
  const colaboradores = lerRegistrosColaboradores(contexto.config, { empresa })
    .filter((r) => r.id !== '')
    .map(colaboradorParaTela)
    .sort((a, b) => (normalizarNomeComparacao(a.nome) < normalizarNomeComparacao(b.nome) ? -1 : 1));
  return { empresa, unidades: unidadesParaTela(contexto.config, empresa), colaboradores };
};

/**
 * ID de colaborador vindo do navegador ('' quando ausente).
 * @param {unknown} valor
 * @returns {string}
 * @throws {ErroApp} REQUISICAO_INVALIDA fora do formato.
 */
const lerIdColaborador = (valor) => {
  if (valor === undefined || valor === null || valor === '') return '';
  if (typeof valor !== 'string' || !REGRAS_CADASTRO.ID.test(valor)) {
    throw new ErroApp(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'ID de colaborador fora do formato');
  }
  return valor;
};

/**
 * `gestao.colaboradorSalvar` {id?, nome, cpf, nascimento, telefone, unidade, empresa?}: inclui ou
 * edita um colaborador com as mesmas regras da planilha.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {{situacao: string, colaborador: ColaboradorTela}}
 * @throws {ErroApp} DADOS_INVALIDOS (com `campos`), NAO_ENCONTRADO ou REQUISICAO_INVALIDA.
 */
const acaoGestaoColaboradorSalvar = (dados, contexto) => {
  const { config, sessao } = contexto;
  const empresa = empresaDaGestao(contexto, dados);
  const id = lerIdColaborador(dados.id);
  const hoje = dataLocalIso(contexto.instante);
  const validacao = validarCamposColaborador(dados, unidadesDaEmpresa(config, empresa), hoje);
  if (validacao.dados === null) {
    throw new ErroApp(CODIGOS_ERRO.DADOS_INVALIDOS, 'cadastro manual com campos inválidos', { campos: validacao.erros });
  }
  const quem = { instante: contexto.instante, autor: autorDaSessao(sessao) };
  const feito = comLockDoScript('cadastro.manual', () => {
    const registros = lerRegistrosColaboradores(config, { empresa: ESCOPO_TODAS });
    const decisao = decidirCadastroManual(registros, empresa, id, validacao.dados);
    const { plano } = decisao;
    const nadaAGravar = plano.novos.length + plano.alterados.length + plano.reativados.length + plano.outraEmpresa.length === 0;
    if (nadaAGravar) return { decisao, gravacao: null };
    return { decisao, gravacao: gravarPlanoCadastro(config, empresa, decisao.plano, registros, quem) };
  });
  const { decisao, gravacao } = feito;
  if (decisao.situacao === 'nao_encontrado') throw new ErroApp(CODIGOS_ERRO.NAO_ENCONTRADO, 'colaborador inexistente ao salvar');
  registrarEventosDoCadastro(config, contexto, empresa, decisao.plano, gravacao ? gravacao.telefoneComConsulta : []);
  if (decisao.situacao === 'erro') {
    throw new ErroApp(CODIGOS_ERRO.DADOS_INVALIDOS, 'cadastro manual recusado', { campos: decisao.erros });
  }
  const idFinal = decisao.situacao === 'novo' ? gravacao.novosIds[0] : decisao.registro.id;
  if (decisao.situacao !== 'sem_mudanca') {
    const mudanca = [...decisao.plano.alterados, ...decisao.plano.reativados][0];
    registrarEvento(config, {
      cid: contexto.cid,
      instante: contexto.instante,
      empresa,
      papel: sessao.papel,
      quem: sessao.nome,
      cpfQuem: '',
      evento: 'Cadastro manual',
      cpfColaborador: validacao.dados.cpf,
      resultado: { novo: 'Incluído', alterado: 'Alterado', reativado: 'Reativado' }[decisao.situacao],
      detalhe: `colaborador ${idFinal}${mudanca && mudanca.campos.length > 0 ? `: ${mudanca.campos.map((c) => ROTULOS_CAMPO[c]).join(', ')}` : ''}`,
    });
  }
  const atualizado = buscarPorChaveComEscopo(config, ABAS_ESTADO.COLABORADORES, { empresa }, idFinal);
  if (atualizado === null) throw new ErroApp(CODIGOS_ERRO.ERRO_INTERNO, 'colaborador gravado não encontrado na releitura');
  return { situacao: decisao.situacao, colaborador: colaboradorParaTela(registroColaboradorDaLinha(atualizado)) };
};

/**
 * `gestao.colaboradorInativar` {id, empresa?}: inativa (fecha o período) e encerra na hora as sessões
 * da pessoa. Recusado com caso em andamento (D15). Já inativo: nada a fazer.
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {{colaborador: ColaboradorTela, jaInativo: boolean, sessoesEncerradas: number}}
 * @throws {ErroApp} INATIVACAO_RECUSADA, NAO_ENCONTRADO ou REQUISICAO_INVALIDA.
 */
const acaoGestaoColaboradorInativar = (dados, contexto) => {
  const { config, sessao } = contexto;
  const empresa = empresaDaGestao(contexto, dados);
  const id = lerIdColaborador(dados.id);
  if (id === '') throw new ErroApp(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'inativar sem ID');
  const hoje = dataLocalIso(contexto.instante);
  const escopo = { empresa };
  const registro = comLockDoScript('cadastro.inativar', () => {
    const achado = lerRegistrosColaboradores(config, escopo).find((r) => r.id === id);
    if (!achado) throw new ErroApp(CODIGOS_ERRO.NAO_ENCONTRADO, 'colaborador inexistente ao inativar');
    if (!achado.ativo) return { ...achado, jaInativo: true };
    if (colaboradoresComCasoAberto(config, empresa).has(id)) {
      throw new ErroApp(CODIGOS_ERRO.INATIVACAO_RECUSADA, 'colaborador com caso em andamento');
    }
    const periodos = fecharPeriodo(achado.periodos, hoje, achado.valores[9] ? lerDataIso(achado.valores[9]) : '');
    // Só ativo, períodos e atualização mudam; os outros valores voltam como foram lidos.
    const valores = [...achado.valores];
    valores[7] = 'nao';
    valores[8] = JSON.stringify(periodos);
    valores[10] = new Date(contexto.instante);
    valores[11] = celulaSegura(autorDaSessao(sessao));
    regravarComEscopo(config, ABAS_ESTADO.COLABORADORES, escopo, [{ linha: achado.linha, valores }]);
    invalidarCachesDoCadastro(empresa);
    return {
      ...achado, ativo: false, periodos, jaInativo: false,
    };
  });
  const encerradas = registro.jaInativo ? [] : encerrarSessoes(
    config,
    (s) => s.papel === PAPEIS.COLABORADOR && s.empresa === empresa && s.pessoa === id,
    { por: sessao.nome, motivo: 'Colaborador inativado', instante: contexto.instante },
  );
  if (!registro.jaInativo) {
    registrarEvento(config, {
      cid: contexto.cid,
      instante: contexto.instante,
      empresa,
      papel: sessao.papel,
      quem: sessao.nome,
      cpfQuem: '',
      evento: 'Inativação',
      cpfColaborador: registro.cpf,
      resultado: 'Inativado',
      detalhe: `colaborador ${id}; ${encerradas.length} sessão(ões) encerrada(s)`,
    });
  }
  return { colaborador: colaboradorParaTela(registro), jaInativo: registro.jaInativo, sessoesEncerradas: encerradas.length };
};
