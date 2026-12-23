/**
 * @file Envio do atestado (prompt 5.1; D23): uma única entrada, o PDF ou o link inteiro como chegou.
 * Não há pergunta de tipo nem de plataforma: o sistema reconhece sozinho.
 *
 * O PDF é conferido no navegador (tamanho e `%PDF-`) e mandado assim que escolhido; o servidor
 * confere de novo e grava. O link vai como texto: quem reconhece a plataforma, monta o endereço e
 * busca o documento é o servidor (o navegador nunca busca o link).
 *
 * Incremento 5 (prompt 5.1, itens 3 e 4): antes de mandar o PDF, a leitura rápida (só texto
 * digital, até ~2 s) dá o indício de tipo e as chaves de busca, na mesma chamada. Depois do envio, a
 * leitura completa roda enquanto a pessoa escolhe o horário e é registrada no servidor; lenta ou com
 * falha, nunca impede o agendamento. Link lido pelo servidor como declaração volta com a situação
 * `DECLARACAO` e o texto da configuração: a agenda não abre.
 */

import { APP_CONFIG } from '../config/app.js';
import { mensagemComCodigo } from '../core/correlacao.js';
import { AppError } from '../core/errors.js';
import { lerPdfParaEnvio } from '../core/arquivo-pdf.js';
import { precarregarPdfJs } from '../core/pdf-reader.js';
import { leituraRapida, lerERegistrar } from '../atestado/envio-leitura.js';
import { nota, porId } from '../ui/dom.js';

/**
 * @typedef {import('../comum/frente.js').ContextoFrente} ContextoFrente
 * @typedef {import('../colaborador/tela-estado.js').EstadoColaborador} EstadoColaborador
 */

/**
 * @typedef {Object} RespostaEnvio
 * @property {string} situacao
 * @property {string} consultaEm
 * @property {string} mensagem
 * @property {EstadoColaborador} estado
 */

/**
 * @typedef {Object} EnvioView
 * @property {(estado: EstadoColaborador) => void} mostrar
 * @property {() => void} esconder
 */

/**
 * Mensagem de uma recusa do envio: o texto da configuração (link) quando vier, com o código curto.
 * @param {ContextoFrente} contexto
 * @param {import('../api/api-client.js').RespostaApi} resposta
 * @returns {string}
 */
const mensagemDoEnvio = (contexto, resposta) => {
  const texto = resposta.dados && typeof /** @type {{texto?: unknown}} */ (resposta.dados).texto === 'string'
    ? /** @type {{texto: string}} */ (resposta.dados).texto : '';
  return texto ? mensagemComCodigo(texto, resposta.cid) : contexto.mensagemDaResposta(resposta);
};

/**
 * Cria o bloco de envio.
 * @param {{contexto: ContextoFrente, aoEnviar: (r: RespostaEnvio) => void, aoDesatualizar: () => void,
 *   tempo: (etapa: string, ms: number, metodo?: string) => void}} opcoes
 * @returns {EnvioView}
 */
const criarEnvioView = (opcoes) => {
  const el = {
    cartao: porId('colabEnvio'),
    privacidade: porId('envioPrivacidade'),
    privacidadeTexto: porId('envioPrivacidadeTexto'),
    avisoCid: porId('envioAvisoCid'),
    forma: porId('envioForma'),
    pdf: porId('envioPdf'),
    arquivo: /** @type {HTMLInputElement} */ (porId('arquivoAtestado')),
    formLink: /** @type {HTMLFormElement} */ (porId('envioLink')),
    link: /** @type {HTMLInputElement} */ (porId('linkAtestado')),
    botaoLink: /** @type {HTMLButtonElement} */ (porId('btnEnviarLink')),
    status: porId('envioStatus'),
  };
  let ocupado = false;

  const mostrarStatus = (texto, variante = 'nota-erro', icone = 'alerta') => {
    el.status.replaceChildren(texto ? nota(texto, variante, icone) : '');
  };
  const travar = (sim) => {
    ocupado = sim;
    el.arquivo.disabled = sim;
    el.botaoLink.disabled = sim;
    el.pdf.setAttribute('aria-disabled', String(sim));
  };

  const enviar = async (acao, dados, etapa) => {
    const inicio = performance.now();
    mostrarStatus('Enviando o atestado. Não feche esta página.', 'nota', 'envio');
    try {
      const resposta = await opcoes.contexto.chamar(acao, dados, { timeoutMs: APP_CONFIG.envioTimeoutMs });
      if (resposta === null) return;
      if (!resposta.ok) {
        if (resposta.codigo === 'ENVIO_PENDENTE') {
          opcoes.aoDesatualizar();
          return;
        }
        mostrarStatus(mensagemDoEnvio(opcoes.contexto, resposta));
        return;
      }
      opcoes.tempo(etapa, performance.now() - inicio);
      mostrarStatus('');
      el.link.value = '';
      opcoes.aoEnviar(/** @type {RespostaEnvio} */ (resposta.dados));
      return /** @type {RespostaEnvio} */ (resposta.dados);
    } catch (erro) {
      mostrarStatus(opcoes.contexto.mensagemDaFalha(erro, etapa));
    }
    return undefined;
  };

  /**
   * Leitura completa depois do envio, sem esperar (a agenda já está na tela).
   * @param {Uint8Array} conteudo
   * @returns {void}
   */
  const lerDepoisDoEnvio = (conteudo) => {
    lerERegistrar(conteudo, opcoes.contexto.chamar, { tempo: opcoes.tempo }).catch(() => { /* lerERegistrar não lança. */ });
  };

  el.forma.addEventListener('change', (evento) => {
    const link = /** @type {HTMLInputElement} */ (evento.target).value === 'link';
    el.pdf.hidden = link;
    el.formLink.hidden = !link;
    mostrarStatus('');
  });

  el.arquivo.addEventListener('change', async () => {
    const arquivo = el.arquivo.files && el.arquivo.files[0];
    el.arquivo.value = '';
    if (!arquivo || ocupado) return;
    travar(true);
    try {
      const { base64, conteudo } = await lerPdfParaEnvio(arquivo);
      mostrarStatus('Conferindo o arquivo…', 'nota', 'envio');
      const rapida = await leituraRapida(conteudo);
      opcoes.tempo('leitura.rapida', rapida.ms);
      const dados = { pdf: base64, ...(rapida.tipoRapido ? { tipoRapido: rapida.tipoRapido } : {}), ...(rapida.chaves ? { chaves: rapida.chaves } : {}) };
      const enviado = await enviar('colab.enviarPdf', dados, 'envio.pdf');
      if (enviado) lerDepoisDoEnvio(conteudo);
    } catch (erro) {
      if (erro instanceof AppError) mostrarStatus(`${erro.userMessage} Envie o PDF do atestado (até 5 MB).`);
      else mostrarStatus(opcoes.contexto.mensagemDaFalha(erro, 'envio.pdf'));
    } finally {
      travar(false);
    }
  });

  el.formLink.addEventListener('submit', async (evento) => {
    evento.preventDefault();
    const texto = el.link.value;
    if (ocupado) return;
    if (texto.trim() === '') {
      mostrarStatus('Cole o link do atestado, do jeito que você recebeu.');
      el.link.focus();
      return;
    }
    travar(true);
    try {
      await enviar('colab.enviarLink', { link: texto.slice(0, 2000) }, 'envio.link');
    } finally {
      travar(false);
    }
  });

  return {
    mostrar: (estado) => {
      precarregarPdfJs();
      el.privacidade.hidden = !estado.primeiroEnvio;
      el.privacidadeTexto.textContent = estado.textos.privacidade;
      el.avisoCid.textContent = estado.textos.avisoCid;
      el.cartao.hidden = false;
    },
    esconder: () => {
      el.cartao.hidden = true;
    },
  };
};

export default criarEnvioView;
