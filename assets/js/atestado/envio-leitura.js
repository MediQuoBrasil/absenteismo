/**
 * @file A leitura do atestado no envio do colaborador (prompt 5.1, 8.0 a 8.2; D1, D2, D22).
 *
 * 1. Antes do envio, a leitura rápida (só texto digital, até ~2 s) dá o **indício** de tipo
 *    (`tipoRapido`) e as chaves de busca (plataforma e token), que vão na mesma chamada do PDF. Se o
 *    pdf.js não responder a tempo ou falhar, o PDF segue sem indício: o envio nunca espera a leitura.
 * 2. Depois do envio, a leitura completa (com OCR nas páginas digitalizadas) roda enquanto a pessoa
 *    escolhe o horário e vai ao servidor por `colab.registrarLeitura`, identificada pelo SHA-256 do
 *    arquivo (o caso é o do próprio colaborador com esse arquivo e leitura pendente).
 *
 * O navegador do colaborador nunca decide o tipo nem a autenticidade: manda indício, campos lidos e
 * chaves de busca, e o servidor confere (D1, D2). O CPF e o nascimento lidos do documento vão só
 * como SHA-256, para o servidor comparar com o cadastro (o CPF só trafega no login, D22); nada disso
 * é gravado. Nenhum valor lido vai para log: só tempo, método e código de erro.
 */

import { LEITURA } from '../config/app.js';
import { codigoDoErro, createLogger } from '../core/logger.js';
import lerPdfDoAtestado from './leitor.js';

const logRapida = createLogger('leitura.rapida');
const logCompleta = createLogger('leitura.pdf');

/**
 * @typedef {import('./regras.js').LeituraAtestado} LeituraAtestado
 */

/**
 * @typedef {Object} ResultadoRapido
 * @property {''|'atestado'|'declaracao'|'indefinido'} tipoRapido  '' = sem indício.
 * @property {{plataforma: string, token: string}|null} chaves
 * @property {number} ms
 */

/**
 * SHA-256 em hexadecimal (bytes ou texto UTF-8).
 * @param {Uint8Array|string} entrada
 * @returns {Promise<string>}
 */
export const sha256Hex = async (entrada) => {
  const dados = typeof entrada === 'string' ? new TextEncoder().encode(entrada) : entrada;
  const resumo = await crypto.subtle.digest('SHA-256', dados);
  return Array.from(new Uint8Array(resumo), (b) => b.toString(16).padStart(2, '0')).join('');
};

/**
 * Indício e chaves a partir de uma leitura (pura). Sem nenhuma página com texto digital, não há
 * indício (a página digitalizada só é lida depois, com OCR).
 * @param {LeituraAtestado} leitura
 * @param {number} paginasComTexto
 * @returns {{tipoRapido: ResultadoRapido['tipoRapido'], chaves: ResultadoRapido['chaves']}}
 */
export const indicioDaLeitura = (leitura, paginasComTexto) => {
  if (paginasComTexto === 0) return { tipoRapido: '', chaves: null };
  const { plataforma, token } = leitura.chaves;
  return { tipoRapido: leitura.tipo, chaves: plataforma ? { plataforma, token } : null };
};

/**
 * Leitura rápida antes do envio, com prazo. Nunca lança: falha ou demora viram "sem indício".
 * @param {Uint8Array} bytes
 * @param {{prazoMs?: number, ler?: typeof lerPdfDoAtestado}} [opcoes]
 * @returns {Promise<ResultadoRapido>}
 */
export const leituraRapida = async (bytes, opcoes = {}) => {
  const inicio = performance.now();
  const ler = opcoes.ler ?? lerPdfDoAtestado;
  let timer = 0;
  const prazo = new Promise((resolve) => {
    timer = setTimeout(() => resolve(null), opcoes.prazoMs ?? LEITURA.rapidaTimeoutMs);
  });
  try {
    const r = await Promise.race([ler(bytes, { somenteTexto: true, maxPaginas: LEITURA.rapidaMaxPaginas }), prazo]);
    const ms = Math.round(performance.now() - inicio);
    if (r === null) {
      logRapida.info('sem indício: prazo esgotado', { ms });
      return { tipoRapido: '', chaves: null, ms };
    }
    return { ...indicioDaLeitura(r.leitura, r.paginasComTexto), ms };
  } catch (erro) {
    const ms = Math.round(performance.now() - inicio);
    logRapida.warn('sem indício: falha na leitura rápida', { codigo: codigoDoErro(erro), ms });
    return { tipoRapido: '', chaves: null, ms };
  } finally {
    clearTimeout(timer);
  }
};

/**
 * @typedef {Object} RegistroLeitura
 * @property {string} sha256
 * @property {Record<string, unknown>} [leitura]
 * @property {{plataforma: string, token: string, codigo: string}} [chaves]
 * @property {string} [falha]   Código do erro quando a leitura falhou.
 */

/**
 * Corpo do `colab.registrarLeitura`: a leitura sem o CPF e o nascimento lidos (só o SHA-256 deles)
 * e as chaves de busca. A decisão de declaração segura não vai: só o servidor barra, e só num link.
 * @param {LeituraAtestado} leitura
 * @param {string} sha256 Do arquivo enviado.
 * @returns {Promise<RegistroLeitura>}
 */
export const montarRegistroLeitura = async (leitura, sha256) => {
  const p = leitura.paciente;
  const paciente = {
    nome: p.nome,
    cpfSha256: p.cpf ? await sha256Hex(p.cpf) : '',
    nascimentoSha256: p.nascimento ? await sha256Hex(p.nascimento) : '',
  };
  return {
    sha256,
    leitura: {
      plataforma: leitura.plataforma,
      tipo: leitura.tipo,
      paginas: leitura.paginas,
      metodo: leitura.metodo,
      metadados: leitura.metadados,
      campos: leitura.campos,
      registroConfere: leitura.registroConfere,
      paciente,
    },
    chaves: { ...leitura.chaves },
  };
};

/**
 * Leitura completa depois do envio e registro no servidor. Nunca lança: a falha vai ao
 * `log.cliente` (sem valor lido) e ao servidor como "falha", para a médica ler.
 * @param {Uint8Array} bytes
 * @param {(acao: string, dados: Record<string, unknown>, opcoes: Record<string, unknown>) => Promise<unknown>} chamar
 * @param {{tempo: (etapa: string, ms: number, metodo?: string) => void, ler?: typeof lerPdfDoAtestado}} opcoes
 * @returns {Promise<'registrada'|'falha'|'nao_enviada'>}
 */
export const lerERegistrar = async (bytes, chamar, opcoes) => {
  const inicio = performance.now();
  const ler = opcoes.ler ?? lerPdfDoAtestado;
  const sha256 = await sha256Hex(bytes);
  let corpo;
  try {
    const { leitura } = await ler(bytes, {});
    opcoes.tempo('leitura.completa', Math.round(performance.now() - inicio), leitura.metodo === 'servidor' ? '' : leitura.metodo);
    corpo = await montarRegistroLeitura(leitura, sha256);
  } catch (erro) {
    logCompleta.error('falha na leitura do atestado', erro, { ms: Math.round(performance.now() - inicio) });
    corpo = { sha256, falha: codigoDoErro(erro) };
  }
  try {
    await chamar('colab.registrarLeitura', corpo, { timeoutMs: LEITURA.registroTimeoutMs, silencioso: true });
    return corpo.falha ? 'falha' : 'registrada';
  } catch (erro) {
    logCompleta.warn('leitura não registrada', { codigo: codigoDoErro(erro) });
    return 'nao_enviada';
  }
};
