/**
 * @file Testes do Incremento 7 no editor (prompt 6.3 a 6.8, 13.2 e 14): painel do RH e do admin,
 * avisos e linha de base. Rodam dentro de `testarTudo`.
 *
 * Cobrem as regras puras: leitura da aba LinhaBase (mês convertido em data pela planilha, semana,
 * repetidas, números), onde gravar uma mudança, avisos na tela (quem vê, ordem, resolvidos há mais de
 * 30 dias), a lista como o RH vê (sem a conferência da médica, "em análise pela médica"), a lista
 * versão 2 (períodos de atividade e "pendente desde") e as permissões das ações novas. Os
 * indicadores do dashboard são do navegador: suíte "Dashboard" da página /teste/.
 * Só dados fictícios; sem planilha, rede nem cache.
 */

/** Quarta, 17/03/2027, 10:00 em São Paulo. */
const T_INC7 = Date.UTC(2027, 2, 17, 13, 0);

/**
 * Linha da aba Avisos fictícia.
 * @param {Partial<Record<string, unknown>>} c
 * @returns {LinhaTabela}
 */
const linhaAvisoTeste = (c = {}) => ({
  linha: c.linha ?? 2,
  valores: [
    c.id ?? 'a000000000000001', c.empresa ?? 'empresa-a', c.destino ?? AVISO.DESTINO_RH, c.tipo ?? TIPOS_AVISO.REATIVACAO,
    c.colaborador ?? 'c1', '', c.detalhe ?? 'Voltou na planilha', 'chave', c.situacao ?? AVISO.ABERTO,
    new Date(c.criadoEm ?? T_INC7 - 1000), c.resolvidoPor ?? '', c.resolvidoEm ? new Date(c.resolvidoEm) : '',
  ],
});

/** @returns {ResultadoCaso[]} */
const testesLinhaBase = () => {
  const config = configTeste();
  const dados = ehCodigo(CODIGOS_ERRO.DADOS_INVALIDOS);
  return rodarSuite('Incremento 7: linha de base (6.8)', [
    ['Aba LinhaBase: mês (também convertido em data pela planilha), semana e colaboradores opcionais', () => {
      const r = lerLinhaBaseConfig([
        ['empresa-a', 'Centro', 'mes', '2026-07', '19', ''],
        ['empresa-a', 'centro', 'mês', '01/08/2026', '16', '50'],
        ['empresa-a', 'Centro', 'mes', '9/2026', '26', ''],
        ['empresa-a', 'Norte', 'semana', '05/10/2026', '4', ''],
        ['', '', '', '', '', ''],
      ], config.empresas, config.unidades);
      afirmarIgual(r.avisos.length, 0, 'sem avisos');
      afirmarIgual(r.linhaBase['empresa-a'].map((l) => `${l.unidade}:${l.tipo}:${l.periodo}:${l.atestados}:${l.colaboradores}`).join(),
        'Centro:mes:2026-07:19:null,Centro:mes:2026-08:16:50,Centro:mes:2026-09:26:null,Norte:semana:2026-10-05:4:null', 'linhas');
    }],
    ['Linha inválida ou repetida fica de fora com aviso (sem derrubar as outras)', () => {
      const r = lerLinhaBaseConfig([
        ['empresa-a', 'Centro', 'mes', '2026-07', '19', ''],
        ['empresa-a', 'Centro', 'mes', '07/2026', '20', ''],
        ['empresa-x', 'Centro', 'mes', '2026-07', '1', ''],
        ['empresa-a', 'Leste', 'mes', '2026-07', '1', ''],
        ['empresa-a', 'Centro', 'ano', '2026', '1', ''],
        ['empresa-a', 'Centro', 'mes', '2026-13', '1', ''],
        ['empresa-a', 'Centro', 'mes', '2026-10', '-3', ''],
        ['empresa-a', 'Centro', 'mes', '2026-11', '5', '0'],
        ['empresa-b', 'Matriz', 'semana', '31/02/2026', '1', ''],
      ], config.empresas, config.unidades);
      afirmarIgual(r.linhaBase['empresa-a'].length, 1, 'só a primeira');
      afirmarIgual(r.avisos.length, 8, 'avisos');
      afirmarIgual(r.avisos.every((a) => /^LinhaBase linha \d+: .+ \(linha ignorada\)$/.test(a)), true, 'formato');
      afirmarIgual(r.linhaBase['empresa-b'], undefined, 'empresa-b vazia');
    }],
    ['A configuração inteira leva a linha de base e os avisos dela', () => {
      const c = validarConfig({ ...configBrutaTeste(), linhaBase: [['empresa-a', 'Centro', 'mes', '2026-07', '19', ''], ['empresa-a', 'Leste', 'mes', '2026-07', '1', '']] });
      afirmarIgual(linhaBaseDaEmpresa(c, 'empresa-a').length, 1, 'linha');
      afirmarIgual(c.avisos.some((a) => a.startsWith('LinhaBase linha 3')), true, 'aviso');
      afirmarIgual(linhaBaseDaEmpresa(c, 'empresa-b').length, 0, 'outra empresa');
    }],
    ['Campos da tela do admin: erro por campo', () => {
      const r = lerItemLinhaBase({
        unidade: 'Leste', tipo: 'mes', periodo: 'julho', atestados: '', colaboradores: 'x',
      }, unidadesDaEmpresa(config, 'empresa-a'));
      afirmarIgual(Object.keys(r.erros).sort().join(), 'atestados,colaboradores,periodo,unidade', 'campos');
      afirmarIgual(lerItemLinhaBase({ unidade: 'Centro', tipo: 'semana', periodo: '2026-10-05', atestados: '1.200' }, unidadesDaEmpresa(config, 'empresa-a')).item.atestados, 1200, 'milhar');
    }],
    ['Onde gravar: a linha da mesma unidade, tipo e período, mesmo com o mês convertido em data', () => {
      const unidades = unidadesDaEmpresa(config, 'empresa-a');
      const corpo = [['empresa-a', 'Centro', 'mes', '01/07/2026', '19', ''], ['empresa-a', 'Norte', 'mes', '2026-07', '9', ''], ['empresa-b', 'Centro', 'mes', '2026-07', '3', '']];
      const item = lerItemLinhaBase({ unidade: 'centro', tipo: 'mes', periodo: '2026-07', atestados: '20' }, unidades).item;
      afirmarIgual(indiceNaLinhaBase(corpo, 'empresa-a', item, unidades), 0, 'mesma chave');
      afirmarIgual(indiceNaLinhaBase(corpo, 'empresa-a', { ...item, periodo: '2026-08' }, unidades), -1, 'outro período');
      afirmarIgual(valoresLinhaBase('empresa-a', { ...item, unidade: '=Centro' }).join('|'), "empresa-a|'=Centro|mes|'2026-07|20|", 'valores seguros');
    }],
    ['admin.linhaBase recusa operação, empresa e campos inválidos antes de gravar', () => {
      const contexto = { config, sessao: sessaoTeste({ papel: PAPEIS.ADMIN, empresa: ESCOPO_TODAS }) };
      afirmarLanca(() => acaoAdminLinhaBase({ operacao: 'apagar', empresa: 'empresa-a' }, contexto), ehCodigo(CODIGOS_ERRO.REQUISICAO_INVALIDA), 'operação');
      afirmarLanca(() => acaoAdminLinhaBase({ operacao: 'salvar', empresa: 'nao-existe' }, contexto), ehCodigo(CODIGOS_ERRO.NAO_ENCONTRADO), 'empresa');
      afirmarLanca(() => acaoAdminLinhaBase({
        operacao: 'salvar', empresa: 'empresa-a', unidade: 'Centro', tipo: 'mes', periodo: 'x', atestados: '1',
      }, contexto), dados, 'campos');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesAvisosTela = () => {
  const linhas = [
    linhaAvisoTeste({ id: 'a000000000000001', criadoEm: T_INC7 - 5000 }),
    linhaAvisoTeste({ id: 'a000000000000002', destino: AVISO.DESTINO_ADMIN, tipo: TIPOS_AVISO.CPF_OUTRA_EMPRESA, criadoEm: T_INC7 - 4000 }),
    linhaAvisoTeste({ id: 'a000000000000003', empresa: 'empresa-b', criadoEm: T_INC7 - 3000 }),
    linhaAvisoTeste({
      id: 'a000000000000004', empresa: '', destino: AVISO.DESTINO_ADMIN, tipo: TIPOS_AVISO.FILA_NAO_COUBE, colaborador: '', criadoEm: T_INC7 - 2000,
    }),
    linhaAvisoTeste({
      id: 'a000000000000005', situacao: AVISO.RESOLVIDO, resolvidoPor: 'Ana RH', resolvidoEm: T_INC7 - (10 * 86400000), criadoEm: T_INC7 - 1000,
    }),
    linhaAvisoTeste({
      id: 'a000000000000006', situacao: AVISO.RESOLVIDO, resolvidoPor: 'Ana RH', resolvidoEm: T_INC7 - (40 * 86400000), criadoEm: T_INC7 - 900,
    }),
  ];
  const ids = (lista) => lista.map((a) => a.id.slice(-1)).join('');
  return rodarSuite('Incremento 7: avisos no painel (6.7)', [
    ['RH: só os da própria empresa com destino RH; abertos primeiro; resolvidos só dos últimos 30 dias', () => {
      const r = avisosParaTela(linhas, { papel: PAPEIS.RH, empresa: 'empresa-a' }, T_INC7);
      afirmarIgual(ids(r), '15', 'ids');
      afirmarIgual(`${r[1].situacao}|${r[1].resolvidoPor}|${r[1].resolvidoEm === T_INC7 - (10 * 86400000)}`, 'RESOLVIDO|Ana RH|true', 'resolvido');
    }],
    ['Admin: a empresa escolhida mais os gerais; "todas" vê tudo; a médica não vê nenhum', () => {
      afirmarIgual(ids(avisosParaTela(linhas, { papel: PAPEIS.ADMIN, empresa: 'empresa-a' }, T_INC7)), '4215', 'empresa-a');
      afirmarIgual(ids(avisosParaTela(linhas, { papel: PAPEIS.ADMIN, empresa: ESCOPO_TODAS }, T_INC7)), '43215', 'todas');
      afirmarIgual(avisosParaTela(linhas, { papel: PAPEIS.MEDICA, empresa: ESCOPO_TODAS }, T_INC7).length, 0, 'médica');
    }],
    ['Detalhe gravado com apóstrofo volta sem ele; datas como instante', () => {
      const a = avisoDaLinha(linhaAvisoTeste({ detalhe: "'=1+1" }));
      afirmarIgual(`${a.detalhe}|${typeof a.criadoEm}|${a.resolvidoEm}`, '=1+1|number|null', 'aviso');
    }],
    ['Resolver: ID fora do formato recebe NAO_ENCONTRADO (sem ler a aba)', () => {
      const contexto = { config: configTeste(), sessao: sessaoTeste({ papel: PAPEIS.RH }), instante: T_INC7 };
      afirmarLanca(() => acaoGestaoAvisoResolver({ aviso: 'x' }, contexto), ehCodigo(CODIGOS_ERRO.NAO_ENCONTRADO), 'id');
      afirmarIgual(avisoVisivel(avisoDaLinha(linhas[1]), { papel: PAPEIS.RH, empresa: 'empresa-a' }), false, 'RH não resolve aviso do admin');
      afirmarIgual(avisoVisivel(avisoDaLinha(linhas[2]), { papel: PAPEIS.RH, empresa: 'empresa-a' }), false, 'nem de outra empresa');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesListaGestao = () => {
  const config = configTeste();
  const divergente = { ...casoEnviadoTeste({ id: 'k2' }), autenticidade: 'DIVERGENTE', motivoAutenticidade: 'nome difere do cadastro' };
  const concluidoDivergente = { ...casoEnviadoTeste({ id: 'k4' }), situacao: SITUACOES_CASO.CONCLUIDO, autenticidade: 'DIVERGENTE' };
  const declaracao = { ...casoEnviadoTeste({ id: 'k5', indicioTipo: 'declaracao' }), situacao: SITUACOES_CASO.DECLARACAO };
  const cancelou = { ...casoEnviadoTeste({ id: 'k6' }), cancelamentos: 1 };
  const dados = {
    colaboradores: [registroTeste(), registroTeste({
      id: 'c2', nome: 'Bruno Teles', ativo: false, periodos: [{ de: '2026-12-01', ate: '2027-02-28' }],
    }), registroTeste({ id: 'c3', nome: 'Carla Antiga', periodos: [] })],
    casos: [casoAgendadoTeste(), divergente, concluidoDivergente, declaracao, cancelou],
    agendamentos: [agendamentoTesteInc6(), agendamentoTesteInc6({
      id: 'g6', casos: ['k6'], situacao: SITUACOES_AGENDAMENTO.CANCELADO_COLAB, encerradoEm: T_INC3 + 3600000,
    })],
    pareceres: [{
      linha: 2, numero: '2027-0001', empresa: 'empresa-a', caso: 'k4', versao: 1, texto: 'x', arquivoId: 'a', medica: 'Dra.', crm: '', emitidoEm: T_INC6, vigente: true,
    }],
    lembretes: new Map(),
  };
  const lista = montarListaDaEmpresa(config, 'empresa-a', dados, T_INC7, null);
  const rh = listaParaRh(lista);
  const caso = (l, id) => l.casos.find((c) => c.id === id);
  return rodarSuite('Incremento 7: lista do RH e do admin', [
    ['Lista versão 2: períodos de atividade (cadastro antigo ganha um aberto) e "pendente desde"', () => {
      afirmarIgual(lista.v, 2, 'versão');
      const pessoa = (id) => lista.colaboradores.find((c) => c.id === id);
      afirmarIgual(JSON.stringify(pessoa('c2').periodos), '[{"de":"2026-12-01","ate":"2027-02-28"}]', 'inativado');
      afirmarIgual(JSON.stringify(pessoa('c3').periodos), '[{"de":"","ate":null}]', 'antigo');
      afirmarIgual(caso(lista, 'k6').pendenteDesde, T_INC3 + 3600000, 'depois do cancelamento');
      afirmarIgual(caso(lista, 'k1').pendenteDesde, null, 'agendado');
    }],
    ['RH: sem motivo da autenticidade, alertas, indício e tipo lido; divergente sem parecer = em análise', () => {
      const json = JSON.stringify(rh);
      afirmarIgual(['motivoAutenticidade', 'origemAutenticidade', 'alertas', 'indicio', 'tipoLido', 'nome difere'].some((t) => json.includes(t)), false, 'campos fora');
      afirmarIgual(`${caso(rh, 'k2').autenticidade}|${caso(rh, 'k4').autenticidade}`, 'EM_ANALISE|DIVERGENTE', 'autenticidade');
      afirmarIgual(`${caso(rh, 'k5').tipo}|${caso(rh, 'k2').tipo}`, 'declaracao|atestado', 'tipo');
      afirmarIgual(`${caso(lista, 'k2').autenticidade}|${caso(lista, 'k2').motivoAutenticidade}`, 'DIVERGENTE|nome difere do cadastro', 'admin vê tudo');
    }],
    ['Lista em cache de outro formato é montada de novo', () => {
      afirmarIgual(PAINEL.VERSAO_LISTA, 2, 'versão atual');
    }],
    ['Permissões das ações novas', () => {
      const acoes = obterAcoes();
      const pode = (acao, s) => sessaoAtende(s, acoes[acao].sessao);
      const rhS = sessaoTeste({ papel: PAPEIS.RH });
      const admin = sessaoTeste({ papel: PAPEIS.ADMIN, empresa: '*' });
      const medica = sessaoTeste({ papel: PAPEIS.MEDICA, empresa: '*' });
      const colab = sessaoTeste();
      afirmarIgual(['gestao.painel', 'gestao.avisoResolver'].every((a) => pode(a, rhS) && pode(a, admin) && !pode(a, medica) && !pode(a, colab)), true, 'RH e admin');
      afirmarIgual(pode('admin.linhaBase', admin) && !pode('admin.linhaBase', rhS) && !pode('admin.linhaBase', medica), true, 'linha de base: admin');
    }],
    ['Empresas do painel: RH sempre a da sessão; admin uma ou todas', () => {
      const ctxRh = { config, sessao: sessaoTeste({ papel: PAPEIS.RH }) };
      const ctxAdmin = { config, sessao: sessaoTeste({ papel: PAPEIS.ADMIN, empresa: '*' }) };
      afirmarIgual(empresasDoPainel(ctxRh, { empresa: 'empresa-b' }).join(), 'empresa-a', 'RH');
      afirmarIgual(empresasDoPainel(ctxRh, { empresa: '*' }).join(), 'empresa-a', 'RH pedindo todas');
      afirmarIgual(empresasDoPainel(ctxAdmin, { empresa: 'empresa-b' }).join(), 'empresa-b', 'admin');
      afirmarIgual(empresasDoPainel(ctxAdmin, { empresa: '*' }).join(), 'empresa-a,empresa-b,empresa-c', 'todas');
      afirmarLanca(() => empresasDoPainel(ctxAdmin, { empresa: 'x' }), ehCodigo(CODIGOS_ERRO.NAO_ENCONTRADO), 'inexistente');
    }],
  ]);
};

/**
 * Suítes do Incremento 7.
 * @returns {ResultadoCaso[]}
 */
const testesIncremento7 = () => [...testesLinhaBase(), ...testesAvisosTela(), ...testesListaGestao()];
