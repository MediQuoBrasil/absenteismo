/**
 * @file Envio das falhas e tempos do navegador ao servidor (`log.cliente`; prompt, seção 11).
 *
 * Só campos fixos, nos mesmos formatos que o servidor valida (72_LogCliente.gs): frente, código de
 * endereço, tipo, etapa, código, tempo, método, navegador, sistema, versão do frontend e o ID da
 * ação que falhou (`cidOrigem`, Incremento 1: a linha da aba Falhas tem o mesmo ID mostrado na
 * tela). Com sessão, vai com o token. Nunca texto livre nem valor lido do atestado. No máximo 20
 * envios por página aberta; falha no envio é descartada (nunca vira outra falha nem atrapalha a tela).
 */

import { APP_CONFIG } from '../config/app.js';
import { chamarApi } from './api-client.js';

/**
 * Mesmas regras do servidor.
 * @readonly
 */
export const LOG_CLIENTE = Object.freeze({
  FRENTES: Object.freeze(['colaborador', 'rh', 'saude', 'admin', 'inicio', 'teste']),
  TIPOS: Object.freeze(['falha', 'tempo']),
  METODOS: Object.freeze(['', 'texto', 'ocr', 'misto']),
  PADRAO_ETAPA: /^[a-z][a-z0-9_.-]{1,40}$/,
  PADRAO_CODIGO: /^[A-Z][A-Z0-9_]{1,40}$/,
  PADRAO_AMBIENTE: /^[A-Za-z0-9 ._()/-]{0,60}$/,
  PADRAO_VERSAO: /^\d{1,3}\.\d{1,3}\.\d{1,3}$/,
  PADRAO_ENDERECO: /^[a-z0-9][a-z0-9_-]{1,63}$/,
  PADRAO_CID: /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
  MS_MAX: 600000,
  ENVIOS_MAX: 20,
});

/**
 * @typedef {Object} AmbienteNavegador
 * @property {string} navegador  Ex.: 'Chrome 131'.
 * @property {string} sistema    Ex.: 'Android 14'.
 */

/**
 * Navegador e sistema resumidos a partir do user agent (pura). Nada além de nome e versão principal.
 * @param {string} userAgent
 * @returns {AmbienteNavegador}
 */
export const ambienteDoNavegador = (userAgent) => {
  const ua = String(userAgent ?? '');
  const achar = (regex, nome) => {
    const m = regex.exec(ua);
    return m ? `${nome} ${m[1]}` : '';
  };
  const navegador = achar(/Edg(?:A|iOS)?\/(\d+)/, 'Edge') || achar(/OPR\/(\d+)/, 'Opera')
    || achar(/SamsungBrowser\/(\d+)/, 'Samsung') || achar(/CriOS\/(\d+)/, 'Chrome')
    || achar(/Firefox\/(\d+)/, 'Firefox') || achar(/Chrome\/(\d+)/, 'Chrome')
    || achar(/Version\/(\d+)[\d.]* .*Safari/, 'Safari') || 'outro';
  const ios = /(?:iPhone|iPad|iPod).* OS (\d+)_(\d+)/.exec(ua);
  let sistema = 'outro';
  if (ios) sistema = `iOS ${ios[1]}.${ios[2]}`;
  else if (/Android (\d+)/.test(ua)) sistema = achar(/Android (\d+)/, 'Android');
  else if (/Windows NT/.test(ua)) sistema = 'Windows';
  else if (/Mac OS X/.test(ua)) sistema = 'macOS';
  else if (/Linux/.test(ua)) sistema = 'Linux';
  return { navegador: navegador.slice(0, 60), sistema: sistema.slice(0, 60) };
};

/**
 * @typedef {Object} EntradaLogCliente
 * @property {string} frente
 * @property {string} [codigoEndereco]
 * @property {'falha'|'tempo'} tipo
 * @property {string} etapa
 * @property {string} [codigo]
 * @property {number} ms
 * @property {string} [metodo]
 * @property {string} [cidOrigem]  ID da ação que falhou.
 * @property {AmbienteNavegador} ambiente
 */

/**
 * Monta o corpo do `log.cliente` com as mesmas regras do servidor (pura).
 * @param {EntradaLogCliente} entrada
 * @returns {Record<string, unknown>|null} `null` se algum campo não passar.
 */
export const montarRegistroCliente = (entrada) => {
  const L = LOG_CLIENTE;
  const registro = {
    frente: String(entrada.frente ?? ''),
    codigoEndereco: String(entrada.codigoEndereco ?? '').trim().toLowerCase().replace(/^\/+|\/+$/g, ''),
    tipo: String(entrada.tipo ?? ''),
    etapa: String(entrada.etapa ?? ''),
    codigo: String(entrada.codigo ?? ''),
    ms: Math.round(Number(entrada.ms)),
    metodo: String(entrada.metodo ?? ''),
    navegador: String(entrada.ambiente?.navegador ?? ''),
    sistema: String(entrada.ambiente?.sistema ?? ''),
    versaoFrontend: APP_CONFIG.versaoFrontend,
    cidOrigem: String(entrada.cidOrigem ?? ''),
  };
  const valido = L.FRENTES.includes(registro.frente)
    && L.TIPOS.includes(registro.tipo)
    && L.PADRAO_ETAPA.test(registro.etapa)
    && (registro.tipo === 'falha' ? L.PADRAO_CODIGO.test(registro.codigo) : (registro.codigo === '' || L.PADRAO_CODIGO.test(registro.codigo)))
    && Number.isInteger(registro.ms) && registro.ms >= 0 && registro.ms <= L.MS_MAX
    && L.METODOS.includes(registro.metodo)
    && L.PADRAO_AMBIENTE.test(registro.navegador) && L.PADRAO_AMBIENTE.test(registro.sistema)
    && L.PADRAO_VERSAO.test(registro.versaoFrontend)
    && (registro.codigoEndereco === '' || L.PADRAO_ENDERECO.test(registro.codigoEndereco));
  if (!valido) return null;
  if (registro.cidOrigem === '' || !L.PADRAO_CID.test(registro.cidOrigem)) delete registro.cidOrigem;
  return registro;
};

/**
 * @typedef {Object} EnviadorLogCliente
 * @property {(falha: {etapa: string, codigo: string, ms: number, cid?: string}) => void} falha
 * @property {(etapa: string, ms: number, metodo?: string) => void} tempo
 * @property {() => number} enviados
 */

/**
 * Cria o enviador de uma página. Use `falha` como destino do logger (`registrarDestinoFalhas`).
 * @param {{frente: string, codigoEndereco?: string, userAgent?: string, sessao?: () => string,
 *   enviar?: (dados: Record<string, unknown>) => Promise<unknown>}} opcoes `sessao`: lê o token atual.
 * @returns {EnviadorLogCliente}
 */
export const criarEnviadorLogCliente = (opcoes) => {
  const ambiente = ambienteDoNavegador(opcoes.userAgent ?? globalThis.navigator?.userAgent ?? '');
  const enviar = opcoes.enviar ?? ((dados) => chamarApi('log.cliente', dados, {
    silencioso: true, sessao: opcoes.sessao ? opcoes.sessao() : '', endereco: opcoes.codigoEndereco ?? '',
  }));
  let enviados = 0;
  const despachar = (entrada) => {
    if (enviados >= LOG_CLIENTE.ENVIOS_MAX) return;
    const registro = montarRegistroCliente({
      ...entrada, frente: opcoes.frente, codigoEndereco: opcoes.codigoEndereco ?? '', ambiente,
    });
    if (registro === null) return;
    enviados += 1;
    Promise.resolve()
      .then(() => enviar(registro))
      .catch(() => { /* Descartado de propósito: falha de envio não vira outra falha. */ });
  };
  return {
    falha: ({
      etapa, codigo, ms, cid,
    }) => despachar({
      tipo: 'falha', etapa, codigo, ms, cidOrigem: cid ?? '',
    }),
    tempo: (etapa, ms, metodo = '') => despachar({
      tipo: 'tempo', etapa, codigo: '', ms, metodo,
    }),
    enviados: () => enviados,
  };
};
