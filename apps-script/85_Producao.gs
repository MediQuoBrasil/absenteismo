/**
 * @file Conferência da virada para produção (Incremento 8; prompt 14 e 15).
 *
 * `conferirProducao()` (editor e menu) junta, numa lista só, o que precisa estar certo antes de abrir
 * o sistema aos colaboradores: modo teste desligado, planilhas de produção separadas das de teste,
 * segredos, gatilhos, testes, versão publicada, acessos (médica e admin com código), e por empresa
 * ativa: endereços, consulta, lembrete, unidades com início no produto e linha de base.
 * ❌ barra a virada; ⚠️ é para conferir, mas não impede. Só leitura: não muda nada.
 *
 * A regra é pura (`conferenciaDeProducao`), testada em 98_TestesAceite.gs; a entrada só junta o
 * ambiente (Script Properties, gatilhos, versão publicada e o resultado de `executarTestes`).
 */

/**
 * @typedef {Object} ItemProducao
 * @property {'✅'|'⚠️'|'❌'} nivel
 * @property {string} texto
 */

/**
 * @typedef {Object} EntradaProducao
 * @property {ConfigSistema} config
 * @property {Record<string, string>} propriedades  Só a presença importa (valores nunca saem daqui).
 * @property {string[]} gatilhosFaltando
 * @property {string|null} versaoPublicada          `null` = sem URL ou sem resposta.
 * @property {number} falhasTestes
 * @property {number} [agora]
 */

/**
 * Itens de uma empresa ativa (pura).
 * @param {ConfigSistema} config
 * @param {EmpresaConfig} empresa
 * @returns {ItemProducao[]}
 */
const itensDaEmpresaNaProducao = (config, empresa) => {
  const itens = [];
  const r = (nivel, texto) => itens.push({ nivel, texto: `${empresa.id}: ${texto}` });
  const enderecos = Object.values(config.enderecos).filter((e) => e.empresa === empresa.id).map((e) => e.frente);
  if (!enderecos.includes('colaborador')) r('❌', 'sem endereço de colaborador (aba Empresas, coluna C)');
  if (!enderecos.includes('rh')) r('⚠️', 'sem endereço de RH (aba Empresas, coluna D)');
  if (empresa.consulta.servico === 0 || empresa.consulta.atendente === 0) r('❌', 'sem serviço ou atendente da consulta (colunas G e H)');
  if (!alertaDoLembrete(config, empresa.id)) r('❌', 'sem lembrete ativo na aba Alertas');
  const unidades = unidadesDaEmpresa(config, empresa.id).filter((u) => u.ativa);
  if (unidades.length === 0) r('❌', 'sem unidade ativa na aba Unidades');
  const semInicio = unidades.filter((u) => u.inicio === '').map((u) => u.nome);
  if (semInicio.length > 0) r('⚠️', `unidade(s) sem "início no produto" (marco do dashboard): ${semInicio.join(', ')}`);
  const comLinhaBase = new Set(linhaBaseDaEmpresa(config, empresa.id).map((l) => normalizarNomeComparacao(l.unidade)));
  const semLinhaBase = unidades.filter((u) => !comLinhaBase.has(normalizarNomeComparacao(u.nome))).map((u) => u.nome);
  if (semLinhaBase.length > 0) r('⚠️', `unidade(s) sem linha de base (indicador principal da POC): ${semLinhaBase.join(', ')}`);
  if (itens.length === 0) r('✅', 'endereços, consulta, lembrete, unidades e linha de base');
  return itens;
};

/**
 * O que falta para a virada (pura).
 * @param {EntradaProducao} e
 * @returns {ItemProducao[]}
 */
const conferenciaDeProducao = (e) => {
  const { config } = e;
  const itens = [];
  const r = (nivel, texto) => itens.push({ nivel, texto });
  if (config.teste.ativo) r('❌', 'Modo teste ligado (teste.ativo = sim): desligue antes de abrir aos colaboradores');
  else r('✅', 'Modo produção (teste.ativo = nao)');
  if (config.planilhas.estadoId === config.planilhas.estadoTesteId || config.drive.raizId === config.drive.raizTesteId) {
    r('❌', 'Planilha de Estado ou pasta raiz igual à do modo teste: os dados de teste se misturariam aos reais');
  }
  const ano = String(partesLocais(e.agora ?? Date.now()).ano);
  if (!config.planilhas.logsPorAno[ano]) r('❌', `Planilha de logs de produção de ${ano} não existe (rode instalarSistema com o modo teste desligado)`);
  if (config.pausas.lembretes) r('⚠️', 'Lembretes pausados (pausa.lembretes)');
  if (config.pausas.reconciliacao) r('⚠️', 'Reconciliação pausada (pausa.reconciliacao)');
  [PROPRIEDADES.AGENDAZAP, PROPRIEDADES.PEPPER].forEach((p) => {
    if (!e.propriedades[p]) r('❌', `Falta a propriedade ${p} (Configurações do projeto → Propriedades do script)`);
  });
  if (e.gatilhosFaltando.length > 0) r('❌', `Gatilhos faltando: ${e.gatilhosFaltando.join(', ')} (rode instalarSistema)`);
  if (e.falhasTestes > 0) r('❌', `testarTudo com ${e.falhasTestes} falha(s)`);
  if (e.versaoPublicada === null) r('❌', `Versão publicada não conferida: informe ${CHAVES_CONFIG.webAppUrl} e confira o acesso "Qualquer pessoa"`);
  else if (e.versaoPublicada !== VERSAO_BACKEND) r('❌', `Versão publicada ${e.versaoPublicada}, editor ${VERSAO_BACKEND}: Implantar → Gerenciar implantações → ✏️ → Nova versão`);
  const ativos = config.acessos.filter((a) => a.ativo);
  if (!ativos.some((a) => a.papel === PAPEIS.ADMIN)) r('❌', 'Nenhum admin ativo na aba Acessos');
  if (!ativos.some((a) => a.papel === PAPEIS.MEDICA)) r('❌', 'Nenhuma médica ativa na aba Acessos');
  const semCodigo = (papeis) => ativos.filter((a) => papeis.includes(a.papel) && a.codigo === '').map((a) => a.id);
  const equipeSemCodigo = semCodigo([PAPEIS.MEDICA, PAPEIS.ADMIN]);
  if (equipeSemCodigo.length > 0) r('❌', `Médica ou admin sem código de acesso (abrem atestados das duas empresas; gere pela tela do admin): ${equipeSemCodigo.join(', ')}`);
  const rhSemCodigo = semCodigo([PAPEIS.RH]);
  if (rhSemCodigo.length > 0) r('⚠️', `RH sem código de acesso (recomendado): ${rhSemCodigo.join(', ')}`);
  const empresas = Object.values(config.empresas).filter((emp) => emp.ativa);
  if (empresas.length === 0) r('❌', 'Nenhuma empresa ativa');
  empresas.forEach((emp) => itens.push(...itensDaEmpresaNaProducao(config, emp)));
  const privacidadePadrao = (TEXTOS_PADRAO.find(([chave]) => chave === 'privacidade') || [])[1];
  if (config.textos.privacidade === privacidadePadrao) r('⚠️', 'Texto de privacidade ainda é o padrão (aba Textos, chave privacidade; validar com o jurídico)');
  if ((config.medicos || []).length === 0) r('⚠️', 'Aba Médicos MediQuo vazia: todo atestado sai "Não" ou "Não identificado"');
  if (config.avisos.length > 0) r('⚠️', `${config.avisos.length} aviso(s) da configuração (lista em verificarSistema)`);
  return itens;
};

/**
 * Junta o ambiente e devolve as linhas da conferência.
 * @returns {{linhas: string[], pronto: boolean}}
 */
const conferirProducaoComResultado = () => {
  const config = obterConfig();
  const props = PropertiesService.getScriptProperties();
  const propriedades = Object.fromEntries([PROPRIEDADES.AGENDAZAP, PROPRIEDADES.PEPPER]
    .map((p) => [p, props.getProperty(p) ? 'sim' : '']));
  const plano = planejarGatilhos(lerGatilhosExistentes(), GATILHOS_ESPERADOS, planilhaConfiguracao().getId());
  const publicada = config.webAppUrl ? consultarVersaoPublicada(config.webAppUrl) : null;
  const testes = executarTestes();
  const itens = conferenciaDeProducao({
    config,
    propriedades,
    gatilhosFaltando: plano.criar.map((g) => g.handler),
    versaoPublicada: publicada ? publicada.versao : null,
    falhasTestes: testes.falhas.length,
    agora: Date.now(),
  });
  const barram = itens.filter((i) => i.nivel === '❌').length;
  const linhas = [
    ...itens.map((i) => `${i.nivel} ${i.texto}`),
    barram === 0 ? '✅ Pronto para produção (confira os ⚠️ acima)' : `❌ ${barram} item(ns) a resolver antes da virada`,
  ];
  return { linhas, pronto: barram === 0 };
};

/**
 * Conferência da virada para produção. Selecione no editor e clique em Executar (ou use o menu).
 * Só leitura; o uso fica no log de negócio com o e-mail de quem rodou.
 * @returns {string[]}
 */
function conferirProducao() {
  const inicio = Date.now();
  const { linhas, pronto } = conferirProducaoComResultado();
  linhas.forEach((linha) => console.log(linha));
  registrarEvento(obterConfig(), {
    cid: Utilities.getUuid(),
    instante: inicio,
    empresa: '',
    papel: 'EDITOR',
    quem: Session.getEffectiveUser().getEmail(),
    cpfQuem: '',
    evento: 'Conferência de produção',
    resultado: pronto ? 'Pronto' : 'Pendente',
    detalhe: `${linhas.length - 1} item(ns) · ${Date.now() - inicio} ms`,
  });
  return linhas;
}
