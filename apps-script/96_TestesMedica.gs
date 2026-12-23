/**
 * @file Testes do Incremento 6 no editor (prompt 9, 13.2 e 14): frente da médica e parecer em PDF.
 * Rodam dentro de `testarTudo`.
 *
 * Cobrem as regras puras: valores que valem (correção sobre a leitura), correção da leitura, tipo do
 * documento, consulta que já começou e consulta a cancelar (D13), parecer (D17, dias obrigatórios,
 * numeração por empresa, versões, HTML escapado e sem "homologar"), autenticidade com a verificação
 * da assinatura feita pela médica, lista do painel (sem CPF nem nascimento, 12 meses + em andamento,
 * etiquetas, lembretes, parecer vigente), abertura de arquivo e as permissões das ações novas.
 * Só dados fictícios; sem planilha, rede nem cache.
 */

/** Terça, 05/01/2027, 10:00 em São Paulo (consulta marcada para as 09:30). */
const T_INC6 = Date.UTC(2027, 0, 5, 13, 0);

/** Médica dos testes. */
const ATOR_MEDICA = Object.freeze({ papel: PAPEIS.MEDICA, quem: 'Dra. Teste' });

/** Palavras que nenhuma tela ou PDF usa (prompt 0 e 9). */
const PALAVRAS_PROIBIDAS = /homolog|abon[ao]|\bapt[oa]\b|inapt|exame ocupacional|\bASO\b/i;

/**
 * Leitura gravada fictícia (formato de `normalizarLeitura`).
 * @param {Record<string, unknown>} [campos]
 * @param {Record<string, unknown>} [extra]
 * @returns {Record<string, unknown>}
 */
const leituraGravadaTeste = (campos = {}, extra = {}) => {
  const c = (valor) => ({ valor, metodo: 'texto', confianca: 100 });
  return {
    v: 1,
    por: 'navegador',
    em: T_INC3,
    plataforma: '',
    tipo: 'atestado',
    paginas: [{ tipo: 'atestado', metodo: 'texto', confianca: 100 }],
    metodo: 'texto',
    metadados: null,
    campos: {
      cid: c(['M54.5']),
      dias: c(3),
      inicio: c('2027-01-04'),
      fim: c('2027-01-06'),
      emissao: c('2027-01-04'),
      emissor: c({
        nome: 'PAULO FICTICIO RAMOS', registroTipo: 'CRM', registro: '123456', uf: 'SP', fonte: 'texto',
      }),
      ...Object.keys(campos).reduce((acc, k) => ({ ...acc, [k]: c(campos[k]) }), {}),
    },
    registroConfere: null,
    paciente: { nome: 'confere', cpf: 'nao_lido', nascimento: 'nao_lido' },
    ...extra,
  };
};

/**
 * Caso agendado com leitura, para os testes.
 * @param {Partial<Caso>} [campos]
 * @returns {Caso}
 */
const casoAgendadoTeste = (campos = {}) => ({
  ...aplicarEvento(casoEnviadoTeste(), { tipo: EVENTOS_CASO.AGENDAR, agendamento: 'g1' }, ATOR_COLAB, T_INC3).caso,
  situacaoLeitura: 'OK',
  leitura: leituraGravadaTeste(),
  ...campos,
});

/**
 * Agendamento fictício.
 * @param {Partial<Agendamento>} [c]
 * @returns {Agendamento}
 */
const agendamentoTesteInc6 = (c = {}) => ({
  linha: 2,
  id: 'g1',
  empresa: 'empresa-a',
  casos: ['k1'],
  colaborador: 'c1',
  servico: 1,
  atendente: 2,
  dataHora: '2027-01-05 09:30',
  idAz: '9001',
  hashAz: 'h1',
  situacao: SITUACOES_AGENDAMENTO.ATIVO,
  chave: '',
  cancelamentoPendente: '',
  origem: 'SISTEMA',
  criadoEm: T_INC3,
  encerradoEm: null,
  ...c,
});

/** @returns {ResultadoCaso[]} */
const testesConferenciaMedica = () => {
  const dados = ehCodigo(CODIGOS_ERRO.DADOS_INVALIDOS);
  const camposDoErro = (executar) => {
    try {
      executar();
    } catch (erro) {
      return erro.detalhes && erro.detalhes.campos ? Object.keys(erro.detalhes.campos).sort().join() : `outro: ${erro.message}`;
    }
    return 'não lançou';
  };
  return rodarSuite('Incremento 6: leitura conferida pela médica', [
    ['Valor que vale: a correção prevalece, a leitura fica guardada', () => {
      const lido = casoAgendadoTeste();
      afirmarIgual(`${valorEfetivo(lido, 'dias').valor}|${valorEfetivo(lido, 'dias').corrigido}`, '3|false', 'lido');
      const corrigido = {
        ...lido,
        correcao: {
          dias: 5, cid: null, inicio: '2027-01-04', fim: '2027-01-08',
        },
      };
      afirmarIgual(`${valorEfetivo(corrigido, 'dias').valor}|${valorEfetivo(corrigido, 'dias').corrigido}`, '5|true', 'corrigido');
      afirmarIgual(`${valorEfetivo(corrigido, 'cid').valor}|${valorEfetivo(corrigido, 'cid').corrigido}`, 'null|true', 'sem CID conferido');
      afirmarIgual(corrigido.leitura.campos.dias.valor, 3, 'lido guardado');
      afirmarIgual(valorEfetivo(corrigido, 'emissor').corrigido, false, 'campo não corrigido segue lido');
    }],
    ['Dias obrigatórios: sem leitura ou com falha, só depois da correção', () => {
      afirmarIgual(diasPreenchidosDoCaso(casoAgendadoTeste()), true, 'lido');
      afirmarIgual(diasPreenchidosDoCaso(casoAgendadoTeste({ leitura: { v: 1, falha: 'OCR_FAILED' }, situacaoLeitura: 'FALHA' })), false, 'falha');
      afirmarIgual(diasPreenchidosDoCaso(casoAgendadoTeste({ leitura: leituraGravadaTeste({ dias: null, fim: null }) })), false, 'sem dias');
      afirmarIgual(diasPreenchidosDoCaso(casoAgendadoTeste({ leitura: null, correcao: { dias: 2, inicio: '2027-01-04', fim: '2027-01-05' } })), true, 'corrigido');
    }],
    ['Correção: CID-10 e CID-11 normalizados, fim calculado, sem CID vira nulo', () => {
      const c = lerCorrecao({
        cid: 'm545, CA40.Z',
        dias: '3',
        inicio: '2027-01-04',
        fim: '',
        emissao: '2027-01-04',
        emissor: {
          nome: 'Paulo Ficticio', registroTipo: 'CRM', registro: '123.456', uf: 'sp',
        },
      }, T_INC3);
      afirmarIgual(`${c.cid.join()}|${c.dias}|${c.fim}|${c.emissor.registro}/${c.emissor.uf}`, 'M54.5,CA40.Z|3|2027-01-06|123456/SP', 'normalizada');
      const vazio = lerCorrecao({
        cid: '', dias: '', inicio: '2027-01-04', fim: '2027-01-05',
      }, T_INC3);
      afirmarIgual(`${vazio.cid}|${vazio.dias}|${vazio.emissor}`, 'null|2|null', 'dias pelo período');
    }],
    ['Correção recusada por campo: CID, dias, fim, data fora da janela, registro sem UF', () => {
      afirmarIgual(camposDoErro(() => lerCorrecao({ cid: 'XYZ' }, T_INC3)), 'cid', 'CID');
      afirmarIgual(camposDoErro(() => lerCorrecao({ dias: '0' }, T_INC3)), 'dias', 'dias');
      afirmarIgual(camposDoErro(() => lerCorrecao({ dias: 3, inicio: '2027-01-04', fim: '2027-01-10' }, T_INC3)), 'fim', 'fim não confere');
      afirmarIgual(camposDoErro(() => lerCorrecao({ inicio: '2027-01-04', fim: '2027-01-01' }, T_INC3)), 'fim', 'fim antes');
      afirmarIgual(camposDoErro(() => lerCorrecao({ emissao: '2010-01-01' }, T_INC3)), 'emissao', 'janela');
      afirmarIgual(camposDoErro(() => lerCorrecao({ emissor: { nome: 'Ana', registroTipo: 'CRM', registro: '1234' } }, T_INC3)), 'emissor', 'UF');
      afirmarLanca(() => lerCorrecao({ cid: 'XYZ' }, T_INC3), dados, 'código');
    }],
    ['Alertas de leitura sem valor lido; a correção tira o "não lido"', () => {
      afirmarIgual(alertasDoCaso(casoAgendadoTeste({ situacaoLeitura: 'PENDENTE', leitura: null })).join(), 'Leitura pendente', 'pendente');
      const semEmissor = casoAgendadoTeste({ leitura: leituraGravadaTeste({ emissor: null, dias: null }, { paciente: { nome: 'difere', cpf: 'confere', nascimento: 'nao_lido' } }) });
      afirmarIgual(alertasDoCaso(semEmissor).join(), 'Dias não lidos,Emissor não lido,Nome difere do cadastro', 'alertas');
      afirmarIgual(alertasDoCaso({ ...semEmissor, correcao: { dias: 3, emissor: null } }).join(), 'Nome difere do cadastro', 'corrigido');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesAutenticidadeMedica = () => {
  const camadas = (verificacao, plataforma = { resultado: 'NAO_SE_APLICA', motivo: 'plataforma sem validação automática' }, cobreTudo = true) => ({
    assinatura: {
      resultado: 'PRESENTE', cobreTudo, subfiltro: 'PBAD.PAdES', ...(verificacao ? { verificacao } : {}),
    },
    plataforma,
    coerencia: { resultado: 'OK', itens: [] },
  });
  const v = (resultado, cadeia, motivo = '') => lerVerificacaoAssinatura({
    resultado, cadeia, motivo, ac: 'AC TESTE v5',
  }, T_INC6);
  return rodarSuite('Incremento 6: assinatura verificada pela médica', [
    ['Verificação: só valores conhecidos; texto sem marcação', () => {
      afirmarIgual(lerVerificacaoAssinatura({ resultado: 'OK', cadeia: 'ICP_BRASIL' }, T_INC6), null, 'resultado desconhecido');
      afirmarIgual(lerVerificacaoAssinatura(null, T_INC6), null, 'ausente');
      afirmarIgual(lerVerificacaoAssinatura({ resultado: 'INVALIDA', cadeia: 'NAO_ICP', motivo: '<b>x</b>' }, T_INC6).motivo, 'bx/b', 'sem < > "');
    }],
    ['Válida, cobrindo o arquivo e com cadeia ICP-Brasil → conferido', () => {
      const r = combinarAutenticidade(camadas(v('VALIDA', 'ICP_BRASIL')));
      afirmarIgual(r.autenticidade, 'CONFERIDO', 'conferido');
      afirmarIgual(/assinatura ICP-Brasil verificada/.test(r.motivo), true, 'motivo');
    }],
    ['Inválida → divergente, mesmo com a plataforma confirmando', () => {
      const r = combinarAutenticidade(camadas(v('INVALIDA', 'ICP_BRASIL', 'conteúdo alterado'), { resultado: 'OK', motivo: 'ok' }));
      afirmarIgual(r.autenticidade, 'DIVERGENTE', 'divergente');
      afirmarIgual(/conteúdo alterado/.test(r.motivo), true, 'motivo');
    }],
    ['Válida sem cadeia ICP-Brasil ou sem cobrir o arquivo → não conferido ou divergente', () => {
      afirmarIgual(combinarAutenticidade(camadas(v('VALIDA', 'NAO_ICP'))).motivo, 'assinatura íntegra, mas o certificado não é da ICP-Brasil', 'outra raiz');
      afirmarIgual(combinarAutenticidade(camadas(v('VALIDA', 'INCOMPLETA'))).autenticidade, 'NAO_CONFERIDO', 'cadeia incompleta');
      afirmarIgual(combinarAutenticidade(camadas(v('VALIDA', 'ICP_BRASIL'), undefined, false)).autenticidade, 'DIVERGENTE', 'não cobre');
      afirmarIgual(combinarAutenticidade(camadas(null)).motivo, 'assinatura digital presente, sem verificação automática (a médica confere)', 'sem verificação');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesConsultaEParecer = () => {
  const transicao = ehCodigo(CODIGOS_ERRO.TRANSICAO_INVALIDA);
  const naoComecou = ehCodigo(CODIGOS_ERRO.CONSULTA_NAO_COMECOU);
  const semDias = ehCodigo(CODIGOS_ERRO.DIAS_OBRIGATORIOS);
  const ag = agendamentoTesteInc6();
  const antes = Date.UTC(2027, 0, 5, 12, 0);
  return rodarSuite('Incremento 6: tipo, consulta e parecer', [
    ['Tipo: confirmar o mesmo só registra; corrigir muda; concluído e encerrado não mudam', () => {
      afirmarIgual(eventoDoTipo(casoAgendadoTeste(), 'atestado'), null, 'confirma');
      afirmarIgual(eventoDoTipo(casoAgendadoTeste(), 'declaracao'), EVENTOS_CASO.E_DECLARACAO, 'vira declaração');
      afirmarIgual(eventoDoTipo(casoAgendadoTeste({ situacao: SITUACOES_CASO.DECLARACAO }), 'atestado'), EVENTOS_CASO.E_ATESTADO, 'vira atestado');
      afirmarLanca(() => eventoDoTipo(casoAgendadoTeste({ situacao: SITUACOES_CASO.CONCLUIDO }), 'declaracao'), transicao, 'concluído');
      afirmarLanca(() => eventoDoTipo(casoAgendadoTeste({ situacao: SITUACOES_CASO.ENCERRADO }), 'atestado'), transicao, 'encerrado');
    }],
    ['Consulta a cancelar: só a futura, ativa e sem outro caso ativo ligado (D13)', () => {
      const caso = casoAgendadoTeste();
      afirmarIgual((consultaACancelar(caso, { casos: [caso], agendamentos: [ag] }, antes) || {}).id, 'g1', 'única');
      const outro = { ...casoAgendadoTeste({ id: 'k2' }) };
      afirmarIgual(consultaACancelar(caso, { casos: [caso, outro], agendamentos: [{ ...ag, casos: ['k1', 'k2'] }] }, antes), null, 'outro ligado');
      afirmarIgual(consultaACancelar(caso, { casos: [caso], agendamentos: [ag] }, T_INC6), null, 'já começou');
      afirmarIgual(consultaACancelar(caso, { casos: [caso], agendamentos: [{ ...ag, situacao: 'CANCELADO_COLAB' }] }, antes), null, 'não ativa');
    }],
    ['Compareceu e faltou só depois do início da consulta', () => {
      afirmarLanca(() => consultaQueJaComecou(casoAgendadoTeste(), [ag], antes), naoComecou, 'antes');
      afirmarIgual(consultaQueJaComecou(casoAgendadoTeste(), [ag], T_INC6).id, 'g1', 'depois');
      afirmarLanca(() => consultaQueJaComecou(casoEnviadoTeste(), [ag], T_INC6), transicao, 'sem consulta');
    }],
    ['Parecer: só depois do início (D17), com dias; nova versão; declaração', () => {
      afirmarLanca(() => planejarParecer(casoAgendadoTeste(), [ag], antes), naoComecou, 'antes');
      afirmarLanca(() => planejarParecer(casoAgendadoTeste({ leitura: leituraGravadaTeste({ dias: null }) }), [ag], T_INC6), semDias, 'sem dias');
      const p = planejarParecer(casoAgendadoTeste(), [ag], T_INC6);
      afirmarIgual(`${p.evento.tipo}|${p.evento.inicioConsulta === instanteDaDataHora('2027-01-05 09:30')}`, `${EVENTOS_CASO.EMITIR_PARECER}|true`, 'emitir');
      afirmarIgual(planejarParecer(casoAgendadoTeste({ situacao: SITUACOES_CASO.CONCLUIDO }), [ag], T_INC6).evento.tipo, EVENTOS_CASO.NOVA_VERSAO_PARECER, 'versão');
      afirmarIgual(planejarParecer(casoAgendadoTeste({ situacao: SITUACOES_CASO.DECLARACAO, leitura: null }), [], T_INC6).evento.tipo, EVENTOS_CASO.PARECER_DECLARACAO, 'declaração');
      afirmarLanca(() => planejarParecer(casoEnviadoTeste(), [], T_INC6), transicao, 'pendente');
    }],
    ['Numeração por empresa e por ano; nova versão mantém o número', () => {
      const linha = (numero, caso, versao = 1, vigente = true) => ({
        linha: 2, numero, empresa: 'empresa-a', caso, versao, texto: '', arquivoId: 'x', medica: '', crm: '', emitidoEm: T_INC6, vigente,
      });
      afirmarIgual(numeracaoDoParecer(casoAgendadoTeste(), [], T_INC6).numero, '2027-0001', 'primeiro');
      afirmarIgual(numeracaoDoParecer(casoAgendadoTeste(), [linha('2027-0007', 'k9'), linha('2026-0040', 'k8')], T_INC6).numero, '2027-0008', 'próximo do ano');
      const v = numeracaoDoParecer({ ...casoAgendadoTeste(), parecerVigente: '2027-0003' }, [linha('2027-0003', 'k1', 1, false), linha('2027-0003', 'k1', 2)], T_INC6);
      afirmarIgual(`${v.numero}|${v.versao}`, '2027-0003|3', 'versão');
    }],
    ['Texto do parecer: livre, sem controle, com limite', () => {
      afirmarIgual(lerTextoDoParecer('  Orientação\r\n\u0007sobre repouso.\n\n\n\nRetorno.  '), 'Orientação\nsobre repouso.\n\nRetorno.', 'limpo');
      afirmarLanca(() => lerTextoDoParecer('   '), ehCodigo(CODIGOS_ERRO.DADOS_INVALIDOS), 'vazio');
      afirmarLanca(() => lerTextoDoParecer('x'.repeat(5001)), ehCodigo(CODIGOS_ERRO.DADOS_INVALIDOS), 'longo');
    }],
    ['PDF do parecer: tudo escapado, número, CRM e datas; sem "homologar" nem "apto"', () => {
      const conteudo = {
        numero: '2027-0001',
        versao: 2,
        emitidoEm: T_INC6,
        empresa: 'Empresa A',
        colaborador: 'Marina <b>Alves</b>',
        documento: 'atestado',
        periodo: { inicio: '2027-01-04', fim: '2027-01-06', dias: 3 },
        emissao: '2027-01-04',
        consulta: '2027-01-05 09:30',
        texto: 'Orientada sobre repouso.\n<script>alert(1)</script>\n\nSugerido acompanhamento.',
        medica: 'Dra. Teste',
        crm: '12345/SC',
      };
      const html = htmlDoParecer(conteudo);
      afirmarIgual(html.includes('<script>'), false, 'sem script');
      afirmarIgual(html.includes('Marina &lt;b&gt;Alves&lt;/b&gt;'), true, 'nome escapado');
      afirmarIgual(/Nº 2027-0001 · versão 2/.test(html) && /CRM 12345\/SC/.test(html), true, 'número e CRM');
      afirmarIgual(html.includes('Atestado de 04/01/2027 a 06/01/2027 (3 dias)') && html.includes('05/01/2027 às 09:30'), true, 'datas');
      afirmarIgual(PALAVRAS_PROIBIDAS.test(html), false, 'linguagem');
      afirmarIgual(linhasDoParecer({ ...conteudo, documento: 'declaracao', consulta: '' })[2][1], 'Declaração de comparecimento', 'declaração');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesPainelMedica = () => {
  const config = configTeste({
    medicos: [{ nome: 'PAULO FICTICIO RAMOS', crm: '123456', uf: 'SP' }],
  });
  const registro = registroTeste();
  const antigo = { ...casoEnviadoTeste({ id: 'k0', enviadoEm: Date.UTC(2025, 6, 1) }), situacao: SITUACOES_CASO.CONCLUIDO };
  const antigoAberto = { ...casoEnviadoTeste({ id: 'k9', enviadoEm: Date.UTC(2025, 6, 2) }) };
  const faltou = { ...casoEnviadoTeste({ id: 'k3' }), faltas: 1 };
  const dados = {
    colaboradores: [registro],
    casos: [casoAgendadoTeste(), antigo, antigoAberto, faltou],
    agendamentos: [agendamentoTesteInc6(), agendamentoTesteInc6({
      id: 'g3', casos: ['k3'], situacao: 'FALTOU', criadoEm: T_INC3 + 1,
    })],
    pareceres: [{
      linha: 2, numero: '2025-0001', empresa: 'empresa-a', caso: 'k0', versao: 2, texto: 'x', arquivoId: 'a', medica: 'Dra.', crm: '', emitidoEm: Date.UTC(2025, 6, 9), vigente: true,
    }],
    lembretes: new Map([['k3', 4]]),
  };
  const lista = montarListaDaEmpresa(config, 'empresa-a', dados, T_INC6, desdePadrao(T_INC6));
  const caso = (id) => lista.casos.find((c) => c.id === id);
  return rodarSuite('Incremento 6: lista do painel', [
    ['Sem CPF, nascimento, token ou arquivo; idade e telefone para a equipe', () => {
      const json = JSON.stringify(lista);
      afirmarIgual(json.includes(CPFS_TESTE.COLAB) || json.includes('1990-03-05') || json.includes('arquivoId') || json.includes('sha256'), false, 'sem dado de login');
      afirmarIgual(`${lista.colaboradores[0].idade}|${lista.colaboradores[0].telefone}`, '36|(34) 90000-0001', 'idade e telefone');
    }],
    ['Últimos 12 meses mais os casos em andamento; parecer vigente; lembretes', () => {
      afirmarIgual(lista.casos.map((c) => c.id).sort().join(), 'k1,k3,k9', '12 meses + aberto antigo');
      afirmarIgual(caso('k3').lembretes, 4, 'lembretes');
      afirmarIgual(caso('k3').ultimoAgendamento, 'FALTOU', 'faltou');
      afirmarIgual(montarListaDaEmpresa(config, 'empresa-a', dados, T_INC6, null).casos.find((c) => c.id === 'k0').parecer.versao, 2, 'todos: parecer vigente');
      afirmarIgual(desdePadrao(T_INC6), instanteDaDataHora('2025-11-02 00:00'), 'desde (12 meses + 60 dias de folga)');
    }],
    ['Consulta, valores lidos e "Emitido por médico da MediQuo?" pela correção', () => {
      const k1 = caso('k1');
      afirmarIgual(`${k1.consulta.dataHora}|${k1.dias.valor}|${k1.cid.valor.join()}|${k1.emitidoMediquo}`, '2027-01-05 09:30|3|M54.5|Sim', 'lido');
      const outra = montarListaDaEmpresa(config, 'empresa-a', {
        ...dados,
        casos: [casoAgendadoTeste({
          correcao: {
            emissor: {
              nome: 'Outro Medico', registroTipo: 'CRM', registro: '999', uf: 'SC',
            },
          },
        })],
      }, T_INC6, null).casos[0];
      afirmarIgual(`${outra.emitidoMediquo}|${outra.emissor.valor.registro}|${outra.emissor.corrigido}`, 'Não|CRM 999/SC|true', 'corrigido');
    }],
    ['Idade e telefone (puras)', () => {
      afirmarIgual(idadeEm('1990-01-06', '2027-01-05'), 36, 'antes do aniversário');
      afirmarIgual(idadeEm('1990-01-05', '2027-01-05'), 37, 'no aniversário');
      afirmarIgual(idadeEm('', '2027-01-05'), null, 'sem data');
      afirmarIgual(telefoneParaTela('34900000001'), '(34) 90000-0001', 'telefone');
    }],
    ['Abertura: o RH só vê a versão vigente do parecer', () => {
      const p = [{ versao: 1, vigente: false, arquivoId: 'a' }, { versao: 2, vigente: true, arquivoId: 'b' }];
      afirmarIgual(parecerPedido(p, 1, true).versao, 2, 'RH');
      afirmarIgual(parecerPedido(p, 1, false).versao, 1, 'médica');
      afirmarIgual(parecerPedido(p, undefined, false).versao, 2, 'vigente');
      afirmarIgual(parecerPedido(p, 'x', false), null, 'versão inválida');
    }],
    ['Permissões das ações novas', () => {
      const acoes = obterAcoes();
      const medica = sessaoTeste({ papel: PAPEIS.MEDICA, empresa: '*' });
      const admin = sessaoTeste({ papel: PAPEIS.ADMIN, empresa: '*' });
      const rh = sessaoTeste({ papel: PAPEIS.RH });
      const colab = sessaoTeste();
      const pode = (acao, s) => sessaoAtende(s, acoes[acao].sessao);
      afirmarIgual(['saude.painel', 'saude.caso', 'caso.tipo'].every((a) => pode(a, medica) && pode(a, admin) && !pode(a, rh) && !pode(a, colab)), true, 'médica e admin');
      afirmarIgual(['saude.leitura', 'saude.parecer', 'saude.faltou', 'saude.compareceu', 'saude.autenticidadeVerificar', 'saude.autenticidadeConfirmar']
        .every((a) => pode(a, medica) && !pode(a, admin) && !pode(a, rh)), true, 'só médica');
      afirmarIgual(pode('admin.encerrarCaso', admin) && !pode('admin.encerrarCaso', medica), true, 'encerrar: admin');
      afirmarIgual(pode('gestao.arquivo', rh) && pode('gestao.arquivo', medica) && !pode('gestao.arquivo', colab), true, 'arquivo: equipe');
    }],
  ]);
};

/**
 * Suítes do Incremento 6.
 * @returns {ResultadoCaso[]}
 */
const testesIncremento6 = () => [
  ...testesConferenciaMedica(), ...testesAutenticidadeMedica(), ...testesConsultaEParecer(), ...testesPainelMedica(),
];
