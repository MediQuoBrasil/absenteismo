/**
 * @file Caso aberto na tela da médica (prompt 9): cabeçalho com alertas, atestado na tela, leitura
 * (correção e releitura do documento neste navegador), tipo do documento, verificação documental
 * (assinatura com PKI.js e validação na plataforma), consulta (compareceu ou não), parecer (prévia,
 * emissão e versões) e histórico.
 *
 * O caso vem de `saude.caso` a cada abertura e depois de cada ação (o servidor é a verdade; a tela só
 * mostra). Toda ação leva a versão do caso: se outra pessoa mudou o caso no meio, o servidor recusa
 * (`CASO_DESATUALIZADO`) e a tela recarrega. Os bytes do atestado ficam só na memória desta tela.
 * Nenhum valor lido vai para log: só tempos e códigos.
 */

import { lerPdfDoAtestado } from '../atestado/leitor.js';
import { montarRegistroLeitura, sha256Hex } from '../atestado/envio-leitura.js';
import { codigoDoErro, createLogger } from '../core/logger.js';
import {
  criar, etiqueta, icone, ligarConfirmacao, nota, porId,
} from '../ui/dom.js';
import { bytesDeBase64 } from './visualizador.js';
import {
  dataBr, dataDoInstante, etiquetaDoCaso, inicioDaConsulta, isoDeDataBr, linhasDaPrevia, parecerDisponivel, possivelDeclaracao,
  quandoDaConsulta, textoAutenticidade, tipoDoCaso,
} from './painel-saude.js';

const log = createLogger('saude.caso');

/** Tempo das ações que leem arquivo ou consultam a plataforma. */
const TEMPO_LONGO_MS = 90 * 1000;

/** Campo do servidor → [input, erro]. */
const CAMPOS_LEITURA = Object.freeze({
  cid: ['lCid', 'lCidErro'],
  dias: ['lDias', 'lDiasErro'],
  inicio: ['lIni', 'lIniErro'],
  fim: ['lFim', 'lFimErro'],
  emissao: ['lEmissao', 'lEmissaoErro'],
  emissor: ['lEmissor', 'lEmissorErro'],
});

/** Quem fez a leitura guardada. */
const QUEM_LEU = Object.freeze({ servidor: 'do servidor (link)', medica: 'feita neste navegador', colaborador: 'do navegador do colaborador' });

/** Rótulos das camadas da verificação. */
const ROTULOS_CAMADA = Object.freeze({
  PRESENTE: 'Presente', AUSENTE: 'Não há (papel ou PDF comum)', NAO_SE_APLICA: 'Não se aplica', OK: 'Confirmado pela plataforma', DIVERGENTE: 'Divergente', INDISPONIVEL: 'Plataforma fora do ar (nova tentativa automática)', NAO_CONFERIDO: 'Não conferido', ALERTA: 'Com alertas', NAO_LIDO: 'Não lido',
});

/**
 * @typedef {import('../comum/frente.js').ContextoFrente} ContextoFrente
 */

/**
 * Mostra ou limpa o erro de um campo.
 * @param {string} idInput
 * @param {string} idErro
 * @param {string} texto '' limpa.
 * @returns {void}
 */
const erroDoCampo = (idInput, idErro, texto) => {
  const input = porId(idInput);
  const erro = porId(idErro);
  erro.textContent = texto;
  erro.hidden = texto === '';
  const campo = input.closest('.campo');
  if (campo) campo.classList.toggle('campo-erro', texto !== '');
  input.setAttribute('aria-invalid', String(texto !== ''));
};

/**
 * Texto de origem de um campo lido: método e confiança, ou "conferido".
 * @param {{corrigido: boolean}} efetivo
 * @param {{valor: unknown, metodo: string, confianca: number}|undefined} lido
 * @returns {string}
 */
const origemDoCampo = (efetivo, lido) => {
  if (efetivo.corrigido) return 'Conferido pela médica';
  if (!lido || lido.valor === null || lido.valor === undefined) return 'Não lido';
  if (lido.metodo === 'ocr') return `Lido por OCR · confiança ${lido.confianca}%`;
  if (lido.metodo === 'servidor') return 'Lido pelo servidor (link)';
  if (lido.metodo === 'misto') return `Lido por texto e OCR · confiança ${lido.confianca}%`;
  return 'Lido no texto digital';
};

/**
 * Liga a tela do caso.
 * @param {{contexto: ContextoFrente, visualizador: ReturnType<typeof import('./visualizador.js').default>,
 *   aoMudar: () => void, abrirOutro: (id: string) => void, medica: () => string}} opcoes
 * @returns {{abrir: (id: string) => Promise<void>, fechar: () => void}}
 */
const criarCasoView = (opcoes) => {
  const { contexto, visualizador } = opcoes;
  /** @type {Record<string, any>|null} */
  let atual = null;
  let recebidoEm = 0;
  /** @type {{caso: string, formato: string, nome: string, bytes?: Uint8Array, texto?: string}|null} */
  let documento = null;

  const agora = () => (atual ? atual.agora + (Date.now() - recebidoEm) : Date.now());
  const caso = () => /** @type {Record<string, any>} */ (atual.caso);
  const status = (id, texto, variante = '') => porId(id).replaceChildren(...(texto ? [nota(texto, variante, variante === 'nota-ok' ? 'ok' : 'alerta')] : []));

  /* ───────── Chamadas ───────── */

  /**
   * Chama uma ação do caso; trata sessão, recusa e falha. Devolve a resposta ok ou `null`.
   * @param {string} acao
   * @param {Record<string, unknown>} dados
   * @param {string} idStatus
   * @param {{timeoutMs?: number, ocupado?: string}} [extra]
   * @returns {Promise<{dados: any, codigo: string, recusa?: boolean}|null>}
   */
  const executar = async (acao, dados, idStatus, extra = {}) => {
    status(idStatus, extra.ocupado || 'Salvando…');
    try {
      const r = await contexto.chamar(acao, dados, { timeoutMs: extra.timeoutMs });
      if (r === null) return null;
      if (!r.ok) {
        status(idStatus, contexto.mensagemDaResposta(r), 'nota-erro');
        if (r.codigo === 'CASO_DESATUALIZADO' || r.codigo === 'TRANSICAO_INVALIDA') {
          // eslint-disable-next-line no-use-before-define -- definida abaixo; só roda em clique, com a tela montada.
          await recarregar();
          status(idStatus, `${contexto.mensagemDaResposta(r)} O caso foi atualizado na tela.`, 'nota-erro');
        }
        return { dados: r.dados, codigo: r.codigo, recusa: true };
      }
      status(idStatus, '');
      return { dados: r.dados, codigo: r.codigo };
    } catch (erro) {
      status(idStatus, contexto.mensagemDaFalha(erro, acao), 'nota-erro');
      return null;
    }
  };

  /**
   * O atestado (bytes ou texto), da memória desta tela ou do servidor (abertura vai ao log).
   * @returns {Promise<typeof documento>}
   */
  const obterAtestado = async () => {
    if (documento && documento.caso === caso().id) return documento;
    const r = await contexto.chamar('gestao.arquivo', { caso: caso().id, tipo: 'atestado' }, { timeoutMs: TEMPO_LONGO_MS });
    if (r === null) return null;
    if (!r.ok) throw Object.assign(new Error('recusa'), { resposta: r });
    const d = r.dados;
    documento = d.formato === 'pdf'
      ? {
        caso: caso().id, formato: 'pdf', nome: d.nome, bytes: bytesDeBase64(d.base64),
      }
      : {
        caso: caso().id, formato: 'texto', nome: d.nome, texto: d.texto,
      };
    return documento;
  };

  const mensagemDeFalha = (erro, etapa) => (erro && erro.resposta ? contexto.mensagemDaResposta(erro.resposta) : contexto.mensagemDaFalha(erro, etapa));

  /* ───────── Desenho ───────── */

  const desenharCabecalho = () => {
    const c = caso();
    const p = atual.colaborador;
    porId('casoNome').textContent = p ? p.nome : 'Colaborador não encontrado';
    porId('casoApoio').textContent = [atual.empresa.nome, p && p.unidade, p && p.idade !== null ? `${p.idade} anos` : '', p && p.telefone,
      `enviado em ${dataDoInstante(c.enviadoEm)}`, c.origem === 'LINK' ? `por link${c.plataforma ? ` (${c.plataforma})` : ''}` : 'em PDF']
      .filter(Boolean).join(' · ');
    const notas = [
      ...(c.encerramento ? [nota(`Caso encerrado em ${dataDoInstante(c.encerramento.em)}: ${c.encerramento.motivo}`, 'nota-aviso')] : []),
      ...(possivelDeclaracao(c) ? [nota('Possível declaração de comparecimento: confirme o tipo do documento.', 'nota-aviso', 'doc')] : []),
      ...(c.conflito ? [nota('Conflito de cadastro no AgendaZap: o RH foi avisado para corrigir o telefone ou o CPF.', 'nota-aviso')] : []),
      ...c.alertas.map((a) => nota(a, 'nota-aviso')),
    ];
    porId('casoNotas').replaceChildren(...notas);
  };

  const desenharLeitura = () => {
    const c = caso();
    const lido = atual.caso.leituraDetalhe && atual.caso.leituraDetalhe.campos ? atual.caso.leituraDetalhe.campos : {};
    const editavel = c.situacao !== 'ENCERRADO';
    const valor = (id, v) => { /** @type {HTMLInputElement} */ (porId(id)).value = v; };
    valor('lCid', Array.isArray(c.cid.valor) ? c.cid.valor.join(', ') : '');
    valor('lDias', typeof c.dias.valor === 'number' ? String(c.dias.valor) : '');
    valor('lIni', dataBr(c.inicio.valor));
    valor('lFim', dataBr(c.fim.valor));
    valor('lEmissao', dataBr(c.emissao.valor));
    const emissorBruto = c.emissor.corrigido ? null : lido.emissor && lido.emissor.bruto;
    const emissor = c.emissor.valor || { nome: '', registro: '' };
    const reg = /^(CRM|CRO) (\d+)(?:\/([A-Z]{2}))?$/.exec(emissor.registro || '');
    valor('lEmissor', emissor.nome || '');
    /** @type {HTMLSelectElement} */ (porId('lReg')).value = reg ? reg[1] : (emissorBruto && emissorBruto.registroTipo) || 'CRM';
    valor('lRegNum', reg ? reg[2] : '');
    valor('lUf', reg && reg[3] ? reg[3] : '');
    Object.entries({
      lCidInfo: ['cid', c.cid], lDiasInfo: ['dias', c.dias], lIniInfo: ['inicio', c.inicio], lFimInfo: ['fim', c.fim], lEmissaoInfo: ['emissao', c.emissao], lEmissorInfo: ['emissor', c.emissor],
    }).forEach(([id, [campo, efetivo]]) => { porId(id).textContent = origemDoCampo(efetivo, lido[campo]); });
    Object.values(CAMPOS_LEITURA).forEach(([input, erro]) => erroDoCampo(input, erro, ''));
    porId('formLeitura').querySelectorAll('input,select,button').forEach((el) => el.toggleAttribute('disabled', !editavel));
    const notaLeitura = porId('leituraNota');
    if (c.leitura === 'OK') {
      const d = atual.caso.leituraDetalhe;
      notaLeitura.replaceChildren(...(d ? [criar('p', { classe: 'subtitulo', texto: `Leitura ${QUEM_LEU[d.por] || QUEM_LEU.colaborador} em ${dataDoInstante(d.em)} · tipo lido: ${d.tipo}${atual.caso.correcao ? ` · conferida por ${atual.caso.correcao.por} em ${dataDoInstante(atual.caso.correcao.em)}` : ''}` })] : []));
      return;
    }
    const botao = criar('button', { classe: 'botao botao-2', texto: 'Ler o documento agora', atributos: { type: 'button' } });
    // eslint-disable-next-line no-use-before-define -- definida abaixo; só roda em clique, com a tela montada.
    botao.addEventListener('click', () => { releitura(botao); });
    const texto = c.leitura === 'FALHA' ? 'A leitura no celular do colaborador falhou.' : 'Leitura pendente: o documento ainda não foi lido.';
    notaLeitura.replaceChildren(nota(`${texto} Leia aqui (pode levar alguns segundos) ou preencha os campos à mão.`, 'nota-aviso'), ...(editavel ? [criar('div', { classe: 'acoes', filhos: [botao] })] : []));
  };

  const desenharTipo = () => {
    const c = caso();
    const tipoAtual = c.situacao === 'DECLARACAO' ? 'declaracao' : 'atestado';
    porId('tipoOpcoes').querySelectorAll('input').forEach((i) => {
      const opcao = /** @type {HTMLInputElement} */ (i);
      opcao.checked = opcao.value === tipoAtual;
      i.toggleAttribute('disabled', c.situacao === 'ENCERRADO');
    });
    /** @type {HTMLInputElement} */ (porId('tMotivo')).value = '';
    erroDoCampo('tMotivo', 'tMotivoErro', '');
    const conf = atual.caso.tipoConfirmadoDetalhe;
    porId('tipoApoio').textContent = [
      `Na tela: ${tipoDoCaso(c)}`,
      c.tipoLido ? `lido como ${c.tipoLido}` : 'tipo não lido',
      c.indicio ? `indício no envio: ${c.indicio}` : '',
      conf ? `confirmado por ${conf.por} em ${dataDoInstante(conf.em)}${conf.motivo ? ` (${conf.motivo})` : ''}` : 'ainda não confirmado',
    ].filter(Boolean).join(' · ');
    porId('btnConfirmarTipo').toggleAttribute('disabled', c.situacao === 'ENCERRADO');
  };

  const desenharAutenticidade = () => {
    const c = caso();
    const aut = textoAutenticidade(c.autenticidade);
    porId('autEtiqueta').replaceChildren(aut.alerta ? etiqueta(aut.texto, 'e-aviso', 'alerta') : etiqueta(aut.texto, c.autenticidade === 'CONFERIDO' ? 'e-ok' : 'e-neutra', c.autenticidade === 'CONFERIDO' ? 'ok' : ''));
    porId('autMotivo').textContent = c.motivoAutenticidade || '';
    const cam = atual.caso.camadas || {};
    const a = cam.assinatura || {};
    const v = a.verificacao;
    const assinatura = [ROTULOS_CAMADA[a.resultado] || 'Não lida', a.resultado === 'PRESENTE' && !a.cobreTudo ? 'não cobre o arquivo inteiro' : '',
      v ? `verificada: ${v.resultado === 'VALIDA' ? 'íntegra' : 'inválida'}${v.cadeia === 'ICP_BRASIL' ? ', ICP-Brasil' : ''}${v.ac ? ` (${v.ac})` : ''}` : ''].filter(Boolean).join(' · ');
    const plataforma = cam.plataforma ? [ROTULOS_CAMADA[cam.plataforma.resultado] || cam.plataforma.resultado, cam.plataforma.motivo].filter(Boolean).join(': ') : 'Não lida';
    const rotuloCoerencia = cam.coerencia && cam.coerencia.resultado === 'OK' ? 'Confere com o cadastro' : '';
    const coerencia = cam.coerencia ? [rotuloCoerencia || ROTULOS_CAMADA[cam.coerencia.resultado] || cam.coerencia.resultado, (cam.coerencia.itens || []).map((i) => i.texto).join('; ')].filter(Boolean).join(': ') : 'Não lida';
    porId('autCamadas').replaceChildren(...[['1. Assinatura digital', assinatura], ['2. Validação na plataforma', plataforma], ['3. Coerência com o cadastro', coerencia]]
      .map(([dt, dd]) => criar('div', { filhos: [criar('dt', { texto: dt }), criar('dd', { texto: dd })] })));
    /** @type {HTMLSelectElement} */ (porId('vRes')).value = c.autenticidade || 'NAO_CONFERIDO';
    /** @type {HTMLInputElement} */ (porId('vMotivo')).value = '';
    erroDoCampo('vMotivo', 'vMotivoErro', '');
    porId('btnVerificar').toggleAttribute('disabled', c.situacao === 'ENCERRADO');
  };

  const desenharConsulta = () => {
    const c = caso();
    const acoes = porId('consultaAcoes');
    const apoio = porId('consultaApoio');
    const etq = porId('consultaEtiqueta');
    if (c.situacao === 'AGENDADO' && c.consulta) {
      const inicio = inicioDaConsulta(c);
      const comecou = inicio !== null && inicio <= agora();
      etq.replaceChildren(etiqueta(quandoDaConsulta(c.consulta.dataHora, agora()), '', 'agenda'));
      acoes.hidden = c.consulta.situacao !== 'ATIVO';
      acoes.querySelectorAll('button').forEach((b) => b.toggleAttribute('disabled', !comecou));
      apoio.textContent = c.consulta.situacao === 'REALIZADO'
        ? `Comparecimento registrado em ${dataDoInstante(c.consultaRealizadaEm)}. Falta o parecer.`
        : `${comecou ? '' : 'Os botões ficam disponíveis a partir do horário da consulta. '}Não compareceu devolve o caso para "falta agendar" e os lembretes voltam no dia seguinte.`;
      return;
    }
    acoes.hidden = true;
    const e = etiquetaDoCaso(c, agora());
    etq.replaceChildren(etiqueta(e.texto, e.variante, e.icone));
    if (c.consultaRealizadaEm) apoio.textContent = `Consulta realizada em ${dataDoInstante(c.consultaRealizadaEm)}.`;
    else if (c.situacao === 'PENDENTE_AGENDAMENTO') apoio.textContent = `O colaborador ainda não marcou a consulta${c.faltas ? ` (faltou ${c.faltas} ${c.faltas === 1 ? 'vez' : 'vezes'})` : ''}.`;
    else apoio.textContent = 'Sem consulta marcada.';
  };

  const desenharParecer = () => {
    const c = caso();
    const disp = parecerDisponivel(c, agora());
    const vigente = (atual.pareceres || []).find((p) => p.vigente);
    const texto = /** @type {HTMLTextAreaElement} */ (porId('parecerTexto'));
    texto.value = vigente ? vigente.texto : '';
    erroDoCampo('parecerTexto', 'parecerErro', '');
    porId('btnEmitirParecer').textContent = vigente ? 'Emitir nova versão' : 'Emitir parecer';
    porId('btnEmitirParecer').toggleAttribute('disabled', !disp.pode);
    let condicao = nota('Dias, início e fim preenchidos.', 'nota-ok', 'ok');
    if (!disp.pode) condicao = nota(disp.motivo, 'nota-aviso');
    else if (c.situacao === 'DECLARACAO') condicao = nota('Parecer de declaração: registre a reclassificação, se for o caso.', '', 'doc');
    porId('parecerCondicao').replaceChildren(condicao);
    porId('parecerPrevia').hidden = true;
    porId('parecerVersoes').replaceChildren(...(atual.pareceres || []).map((p) => {
      const botao = criar('button', {
        classe: 'botao botao-icone', atributos: { type: 'button', 'aria-label': `Abrir parecer nº ${p.numero}, versão ${p.versao}` }, filhos: [icone('pdf')],
      });
      // eslint-disable-next-line no-use-before-define -- definida abaixo; só roda em clique, com a tela montada.
      botao.addEventListener('click', () => { abrirParecer(p.versao); });
      return criar('li', {
        filhos: [criar('span', { texto: `Nº ${p.numero} · versão ${p.versao} · ${dataDoInstante(p.emitidoEm)} · ${p.medica}` }),
          criar('span', { classe: 'acoes', filhos: [p.vigente ? etiqueta('Vigente', 'e-ok', 'ok') : etiqueta('Anterior', 'e-neutra'), botao] })],
      });
    }));
  };

  const desenharHistorico = () => {
    const p = atual.colaborador;
    porId('historicoTitulo').textContent = `Histórico${p ? ` de ${p.nome}` : ''}`;
    const rotulo = (s) => ({
      PENDENTE_AGENDAMENTO: 'Não agendou', AGENDADO: 'Agendado', CONCLUIDO: 'Parecer emitido', DECLARACAO: 'Declaração', ENCERRADO: 'Encerrado',
    })[s] || s;
    const outros = atual.outros || [];
    porId('historicoCasos').replaceChildren(...(outros.length === 0 ? [criar('li', { filhos: [criar('span', { classe: 'apoio', texto: 'Nenhum outro envio desta pessoa.' })] })]
      : outros.map((o) => {
        const botao = criar('button', { classe: 'botao botao-texto', texto: 'Abrir', atributos: { type: 'button' } });
        botao.addEventListener('click', () => opcoes.abrirOutro(o.id));
        return criar('li', {
          filhos: [criar('span', { texto: `${dataDoInstante(o.enviadoEm)} · ${o.situacao === 'DECLARACAO' ? 'Declaração' : `Atestado${typeof o.dias === 'number' ? ` de ${o.dias} ${o.dias === 1 ? 'dia' : 'dias'}` : ''}`}` }),
            criar('span', { classe: 'acoes', filhos: [etiqueta(rotulo(o.situacao), o.situacao === 'CONCLUIDO' ? 'e-ok' : 'e-neutra'), botao] })],
        });
      })));
    porId('historicoEventos').replaceChildren(...(atual.historico || []).map((h) => criar('li', {
      filhos: [criar('span', { texto: `${dataDoInstante(h.em)} · ${h.evento}${h.motivo ? ` (${h.motivo})` : ''}` }), criar('span', { classe: 'subtitulo', texto: `${h.papel} ${h.quem}` })],
    })));
  };

  const desenhar = () => {
    desenharCabecalho();
    desenharLeitura();
    desenharTipo();
    desenharAutenticidade();
    desenharConsulta();
    desenharParecer();
    desenharHistorico();
    porId('btnVerAtestado').replaceChildren(icone('pdf'), caso().situacao === 'DECLARACAO' ? 'Ver documento' : 'Ver atestado');
  };

  const recarregar = async () => {
    if (!atual) return;
    const r = await contexto.chamar('saude.caso', { caso: caso().id });
    if (r === null || !r.ok) return;
    atual = r.dados;
    recebidoEm = Date.now();
    desenhar();
  };

  const depoisDeMudar = async () => {
    await recarregar();
    opcoes.aoMudar();
  };

  /* ───────── Ações ───────── */

  const abrirParecer = async (versao) => {
    visualizador.carregando(`Parecer · versão ${versao}`);
    try {
      const r = await contexto.chamar('gestao.arquivo', { caso: caso().id, tipo: 'parecer', versao }, { timeoutMs: TEMPO_LONGO_MS });
      if (r === null) return;
      if (!r.ok) {
        visualizador.erro(contexto.mensagemDaResposta(r));
        return;
      }
      await visualizador.mostrar({ formato: 'pdf', nome: r.dados.nome, bytes: bytesDeBase64(r.dados.base64) }, `Parecer · versão ${versao}`);
    } catch (erro) {
      visualizador.erro(mensagemDeFalha(erro, 'parecer.abrir'));
    }
  };

  const releitura = async (botao) => {
    botao.toggleAttribute('disabled', true);
    status('leituraStatus', 'Lendo o documento neste navegador…');
    try {
      const doc = await obterAtestado();
      if (doc === null) return;
      if (doc.formato !== 'pdf') {
        status('leituraStatus', 'A cópia do link não é PDF: preencha os campos à mão, olhando o documento.', 'nota-aviso');
        return;
      }
      const sha256 = await sha256Hex(doc.bytes);
      let corpo;
      try {
        const { leitura } = await lerPdfDoAtestado(doc.bytes, {});
        corpo = await montarRegistroLeitura(leitura, sha256);
      } catch (erro) {
        log.error('falha na releitura', erro);
        corpo = { sha256, falha: codigoDoErro(erro) };
      }
      const r = await executar('saude.leitura', { caso: caso().id, versao: caso().versao, ...corpo }, 'leituraStatus', { timeoutMs: TEMPO_LONGO_MS, ocupado: 'Gravando a leitura…' });
      if (r && !r.recusa) {
        await depoisDeMudar();
        status('leituraStatus', corpo.falha ? 'Não foi possível ler o documento: preencha os campos à mão.' : 'Leitura gravada. Confira os campos.', corpo.falha ? 'nota-aviso' : 'nota-ok');
      }
    } catch (erro) {
      status('leituraStatus', mensagemDeFalha(erro, 'leitura'), 'nota-erro');
    } finally {
      botao.toggleAttribute('disabled', false);
    }
  };

  porId('btnVerAtestado').addEventListener('click', async () => {
    const rotulo = caso().situacao === 'DECLARACAO' ? 'Documento enviado' : 'Atestado enviado';
    visualizador.carregando(rotulo);
    try {
      const doc = await obterAtestado();
      if (doc === null) return;
      await visualizador.mostrar(doc, rotulo);
    } catch (erro) {
      visualizador.erro(mensagemDeFalha(erro, 'atestado.abrir'));
    }
  });

  porId('formLeitura').addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const valor = (id) => /** @type {HTMLInputElement} */ (porId(id)).value.trim();
    Object.values(CAMPOS_LEITURA).forEach(([input, erro]) => erroDoCampo(input, erro, ''));
    const datas = {};
    let invalida = false;
    [['inicio', 'lIni'], ['fim', 'lFim'], ['emissao', 'lEmissao']].forEach(([campo, id]) => {
      const t = valor(id);
      datas[campo] = t === '' ? '' : isoDeDataBr(t);
      if (t !== '' && datas[campo] === '') {
        erroDoCampo(id, CAMPOS_LEITURA[campo][1], 'Use dd/mm/aaaa.');
        invalida = true;
      }
    });
    if (invalida) return;
    const correcao = {
      cid: valor('lCid'),
      dias: valor('lDias'),
      ...datas,
      emissor: {
        nome: valor('lEmissor'), registroTipo: /** @type {HTMLSelectElement} */ (porId('lReg')).value, registro: valor('lRegNum'), uf: valor('lUf').toUpperCase(),
      },
    };
    const botao = porId('btnSalvarLeitura');
    botao.toggleAttribute('disabled', true);
    const r = await executar('saude.leitura', { caso: caso().id, versao: caso().versao, correcao }, 'leituraStatus');
    botao.toggleAttribute('disabled', false);
    if (r && r.recusa && r.codigo === 'DADOS_INVALIDOS' && r.dados && r.dados.campos) {
      Object.entries(r.dados.campos).forEach(([campo, texto]) => { if (CAMPOS_LEITURA[campo]) erroDoCampo(CAMPOS_LEITURA[campo][0], CAMPOS_LEITURA[campo][1], String(texto)); });
      return;
    }
    if (r && !r.recusa) {
      await depoisDeMudar();
      status('leituraStatus', 'Correção salva. Vale em todas as telas.', 'nota-ok');
    }
  });

  porId('btnConfirmarTipo').addEventListener('click', async () => {
    const marcado = /** @type {HTMLInputElement|null} */ (porId('tipoOpcoes').querySelector('input:checked'));
    const motivo = /** @type {HTMLInputElement} */ (porId('tMotivo')).value.trim();
    const muda = marcado && marcado.value !== (caso().situacao === 'DECLARACAO' ? 'declaracao' : 'atestado');
    erroDoCampo('tMotivo', 'tMotivoErro', muda && motivo === '' ? 'Informe o motivo da mudança.' : '');
    if (!marcado || (muda && motivo === '')) return;
    const r = await executar('caso.tipo', {
      caso: caso().id, versao: caso().versao, tipo: marcado.value, motivo,
    }, 'tipoStatus', { timeoutMs: TEMPO_LONGO_MS });
    if (r && !r.recusa) {
      await depoisDeMudar();
      status('tipoStatus', muda
        ? `Tipo corrigido.${r.dados.consultaCancelada ? ' A consulta marcada foi cancelada e o horário voltou para a agenda.' : ''}`
        : 'Tipo confirmado.', 'nota-ok');
    }
  });

  porId('btnVerificar').addEventListener('click', async () => {
    const botao = porId('btnVerificar');
    botao.toggleAttribute('disabled', true);
    status('autStatus', 'Verificando a assinatura e a plataforma…');
    try {
      const doc = await obterAtestado();
      if (doc === null) return;
      if (doc.formato !== 'pdf') {
        status('autStatus', 'Documento obtido pelo link: a plataforma já confirmou a emissão; não há assinatura em PDF para conferir.', 'nota-aviso');
        return;
      }
      const { verificarAssinaturaPdf } = await import('./assinatura.js');
      const assinatura = await verificarAssinaturaPdf(doc.bytes);
      let chaves = null;
      try {
        const { leitura } = await lerPdfDoAtestado(doc.bytes, { somenteTexto: true });
        if (leitura.chaves.plataforma) chaves = { ...leitura.chaves };
      } catch (erro) {
        log.warn('sem chaves de busca na verificação', { codigo: codigoDoErro(erro) });
      }
      if (assinatura.resultado === 'SEM_ASSINATURA' && !chaves) {
        status('autStatus', 'Este documento não tem assinatura digital nem token de plataforma: confira pelo conteúdo e confirme o resultado abaixo.', 'nota-aviso');
        return;
      }
      const r = await executar('saude.autenticidadeVerificar', {
        caso: caso().id,
        versao: caso().versao,
        ...(assinatura.resultado === 'SEM_ASSINATURA' ? {} : {
          assinatura: {
            resultado: assinatura.resultado, cadeia: assinatura.cadeia, motivo: assinatura.motivo, ac: assinatura.ac,
          },
        }),
        ...(chaves ? { chaves } : {}),
      }, 'autStatus', { timeoutMs: TEMPO_LONGO_MS, ocupado: 'Gravando o resultado…' });
      if (r && !r.recusa) {
        await depoisDeMudar();
        status('autStatus', `Verificação concluída: ${textoAutenticidade(r.dados.autenticidade).texto.toLowerCase()}. ${assinatura.resultado === 'SEM_ASSINATURA' ? '' : assinatura.motivo}`, 'nota-ok');
      }
    } catch (erro) {
      status('autStatus', mensagemDeFalha(erro, 'autenticidade.verificar'), 'nota-erro');
    } finally {
      botao.toggleAttribute('disabled', caso().situacao === 'ENCERRADO');
    }
  });

  porId('btnConfirmarVerificacao').addEventListener('click', async () => {
    const motivo = /** @type {HTMLInputElement} */ (porId('vMotivo')).value.trim();
    erroDoCampo('vMotivo', 'vMotivoErro', motivo === '' ? 'Informe o motivo (só sobre o documento).' : '');
    if (motivo === '') return;
    const r = await executar('saude.autenticidadeConfirmar', {
      caso: caso().id, versao: caso().versao, resultado: /** @type {HTMLSelectElement} */ (porId('vRes')).value, motivo,
    }, 'autStatus');
    if (r && !r.recusa) {
      await depoisDeMudar();
      status('autStatus', 'Resultado da verificação confirmado.', 'nota-ok');
    }
  });

  porId('btnCompareceu').addEventListener('click', async () => {
    const r = await executar('saude.compareceu', { caso: caso().id, versao: caso().versao }, 'consultaStatus');
    if (r && !r.recusa) {
      await depoisDeMudar();
      status('consultaStatus', 'Comparecimento registrado.', 'nota-ok');
    }
  });

  ligarConfirmacao(/** @type {HTMLButtonElement} */ (porId('btnFaltou')), 'Confirmar: não compareceu', async () => {
    const r = await executar('saude.faltou', { caso: caso().id, versao: caso().versao }, 'consultaStatus');
    if (r && !r.recusa) {
      await depoisDeMudar();
      status('consultaStatus', 'Falta registrada. O caso voltou para "falta agendar" e os lembretes recomeçam amanhã.', 'nota-ok');
    }
  });

  porId('btnPrevia').addEventListener('click', () => {
    const c = caso();
    const previa = porId('parecerPrevia');
    const linhas = linhasDaPrevia({
      empresa: atual.empresa.nome,
      colaborador: atual.colaborador ? atual.colaborador.nome : '',
      documento: c.situacao === 'DECLARACAO' ? 'declaracao' : 'atestado',
      inicio: c.inicio.valor,
      fim: c.fim.valor,
      dias: c.dias.valor,
      emissao: c.emissao.valor,
      consulta: c.consulta ? c.consulta.dataHora : '',
    });
    const texto = /** @type {HTMLTextAreaElement} */ (porId('parecerTexto')).value.trim();
    previa.replaceChildren(
      criar('p', { classe: 'marca', texto: 'MediQuo' }),
      criar('h3', { texto: 'Parecer da consulta de acompanhamento' }),
      criar('p', { classe: 'subtitulo', texto: 'Prévia: o número e a data saem na emissão.' }),
      criar('table', { filhos: [criar('tbody', { filhos: linhas.map(([rotulo, valor]) => criar('tr', { filhos: [criar('th', { texto: rotulo }), criar('td', { texto: valor })] })) })] }),
      criar('h3', { texto: 'Parecer' }),
      criar('p', { texto: texto || '(sem texto)' }),
      criar('p', { texto: `${opcoes.medica()} · Medicina do trabalho` }),
    );
    previa.hidden = false;
  });

  porId('btnEmitirParecer').addEventListener('click', async () => {
    const texto = /** @type {HTMLTextAreaElement} */ (porId('parecerTexto')).value.trim();
    erroDoCampo('parecerTexto', 'parecerErro', texto === '' ? 'Escreva o parecer.' : '');
    if (texto === '') return;
    const botao = porId('btnEmitirParecer');
    botao.toggleAttribute('disabled', true);
    const r = await executar('saude.parecer', { caso: caso().id, versao: caso().versao, texto }, 'parecerStatus', { timeoutMs: TEMPO_LONGO_MS, ocupado: 'Gerando o PDF do parecer…' });
    botao.toggleAttribute('disabled', false);
    if (r && r.recusa && r.codigo === 'DADOS_INVALIDOS' && r.dados && r.dados.campos && r.dados.campos.texto) {
      erroDoCampo('parecerTexto', 'parecerErro', String(r.dados.campos.texto));
      return;
    }
    if (r && !r.recusa) {
      await depoisDeMudar();
      status('parecerStatus', `Parecer nº ${r.dados.numero}${r.dados.versao > 1 ? `, versão ${r.dados.versao},` : ''} emitido. O RH já vê a versão vigente.`, 'nota-ok');
    }
  });

  return {
    abrir: async (id) => {
      atual = null;
      documento = null;
      visualizador.fechar();
      ['casoStatus', 'leituraStatus', 'tipoStatus', 'autStatus', 'consultaStatus', 'parecerStatus'].forEach((s) => status(s, ''));
      status('casoStatus', 'Abrindo o caso…');
      try {
        const r = await contexto.chamar('saude.caso', { caso: id });
        if (r === null) return;
        if (!r.ok) {
          status('casoStatus', contexto.mensagemDaResposta(r), 'nota-erro');
          return;
        }
        atual = r.dados;
        recebidoEm = Date.now();
        status('casoStatus', '');
        desenhar();
      } catch (erro) {
        status('casoStatus', contexto.mensagemDaFalha(erro, 'saude.caso'), 'nota-erro');
      }
    },
    fechar: () => {
      atual = null;
      documento = null;
      visualizador.fechar();
    },
  };
};

export default criarCasoView;
