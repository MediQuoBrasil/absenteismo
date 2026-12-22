/**
 * @file Suítes do cliente da API, do `log.cliente` e da configuração (sem rede).
 */

import {
  suite, afirmarIgual, afirmarLanca, esperarCiclo,
} from '../runner.js';
import { APP_CONFIG } from '../../config/app.js';
import {
  lerResposta, chamarApi, ErroApi, montarCorpo,
} from '../../api/api-client.js';
import {
  LOG_CLIENTE, ambienteDoNavegador, montarRegistroCliente, criarEnviadorLogCliente,
} from '../../api/log-cliente.js';

/** Campos que o servidor aceita no `log.cliente` (LOG_CLIENTE.CAMPOS em 72_LogCliente.gs). */
const CAMPOS_DO_SERVIDOR = Object.freeze([
  'frente', 'codigoEndereco', 'tipo', 'etapa', 'codigo', 'ms', 'metodo', 'navegador', 'sistema', 'versaoFrontend',
  'cidOrigem',
]);

const CID = '3f2a9c1d-0000-4000-8000-000000000000';
const ANDROID = 'Mozilla/5.0 (Linux; Android 14; SM-A146M) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36';
const IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1';
const EDGE = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0';

/**
 * Entrada válida de falha.
 * @returns {import('../../api/log-cliente.js').EntradaLogCliente}
 */
const entradaValida = () => ({
  frente: 'colaborador',
  codigoEndereco: 'portal-a',
  tipo: 'falha',
  etapa: 'leitura.pdf',
  codigo: 'PDF_CORRUPT',
  ms: 812,
  metodo: 'texto',
  ambiente: { navegador: 'Chrome 131', sistema: 'Android 14' },
});

export const suiteConfig = suite('Configuração do frontend', [
  ['Versão em semver e URL vazia ou /exec', () => {
    afirmarIgual(/^\d+\.\d+\.\d+$/.test(APP_CONFIG.versaoFrontend), true, 'versão');
    const urlOk = APP_CONFIG.gasUrl === '' || /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]+\/exec$/.test(APP_CONFIG.gasUrl);
    afirmarIgual(urlOk, true, 'URL');
  }],
  ['Limite do corpo igual ao do servidor (~5 MB de PDF)', () => {
    afirmarIgual(APP_CONFIG.corpoMaxChars, 7 * 1024 * 1024, 'limite');
  }],
]);

export const suiteApi = suite('Cliente da API', [
  ['Resposta no formato vira objeto com o ID de correlação', () => {
    const r = lerResposta('{"ok":false,"codigo":"NAO_AUTORIZADO","mensagem":"Requisição não autorizada."}', CID);
    afirmarIgual(`${r.ok}|${r.codigo}|${r.cid}`, `false|NAO_AUTORIZADO|${CID}`, 'resposta');
  }],
  ['Resposta fora do formato vira ErroApi (com o ID)', async () => {
    await afirmarLanca(() => lerResposta('<html>login</html>', CID), (e) => e instanceof ErroApi && e.cid === CID, 'HTML');
    await afirmarLanca(() => lerResposta('{"ok":"sim"}', CID), (e) => e instanceof ErroApi, 'campos');
  }],
  ['Ação inválida é recusada sem tocar na rede', async () => {
    await afirmarLanca(() => chamarApi('Sistema.Ping'), (e) => e instanceof ErroApi && /ação inválida/.test(e.message), 'ação');
  }],
  ['Envelope: token e endereço só quando há', () => {
    const base = { acao: 'inicio.abrir', dados: {}, cid: CID };
    afirmarIgual(Object.keys(JSON.parse(montarCorpo({ ...base, sessao: '', endereco: '' }))).join(), 'acao,dados,cid', 'sem nada');
    const cheio = JSON.parse(montarCorpo({ ...base, sessao: 'ab'.repeat(32), endereco: 'portal-a' }));
    afirmarIgual(`${cheio.sessao.length}|${cheio.endereco}`, '64|portal-a', 'com token e endereço');
  }],
]);

export const suiteLogCliente = suite('log.cliente', [
  ['Mesmos campos que o servidor aceita', () => {
    const registro = montarRegistroCliente({ ...entradaValida(), cidOrigem: CID });
    afirmarIgual(Object.keys(registro).sort().join(), [...CAMPOS_DO_SERVIDOR].sort().join(), 'campos');
    afirmarIgual(registro.versaoFrontend, APP_CONFIG.versaoFrontend, 'versão');
    afirmarIgual('cidOrigem' in montarRegistroCliente(entradaValida()), false, 'sem ID, sem o campo');
    afirmarIgual('cidOrigem' in montarRegistroCliente({ ...entradaValida(), cidOrigem: 'ABC' }), false, 'ID fora do formato');
  }],
  ['Campos fora do formato: nada é enviado', () => {
    [
      { frente: 'outra' }, { tipo: 'texto' }, { etapa: 'Leitura do PDF' }, { codigo: '' }, { codigo: 'erro livre' },
      { ms: -1 }, { ms: 700000 }, { metodo: 'foto' }, { codigoEndereco: 'x' }, { codigoEndereco: 'rh dp' },
      { ambiente: { navegador: '<script>', sistema: 'x' } },
    ].forEach((troca, i) => afirmarIgual(montarRegistroCliente({ ...entradaValida(), ...troca }), null, `caso ${i}`));
    afirmarIgual(montarRegistroCliente({ ...entradaValida(), tipo: 'tempo', codigo: '' }).tipo, 'tempo', 'tempo sem código');
    afirmarIgual(montarRegistroCliente({ ...entradaValida(), codigoEndereco: '/Portal-B/' }).codigoEndereco, 'portal-b', 'caminho normalizado');
  }],
  ['Navegador e sistema resumidos', () => {
    const a = ambienteDoNavegador(ANDROID);
    afirmarIgual(`${a.navegador}|${a.sistema}`, 'Chrome 131|Android 14', 'Android');
    const i = ambienteDoNavegador(IPHONE);
    afirmarIgual(`${i.navegador}|${i.sistema}`, 'Safari 17|iOS 17.5', 'iPhone');
    const e = ambienteDoNavegador(EDGE);
    afirmarIgual(`${e.navegador}|${e.sistema}`, 'Edge 131|Windows', 'Edge');
    afirmarIgual(ambienteDoNavegador('').navegador, 'outro', 'desconhecido');
  }],
  ['Enviador: falha e tempo com campos fixos; máximo por página; erro de envio descartado', async () => {
    const enviados = [];
    const enviador = criarEnviadorLogCliente({
      frente: 'colaborador',
      codigoEndereco: 'portal-a',
      userAgent: ANDROID,
      enviar: async (dados) => {
        enviados.push(dados);
        throw new Error('rede fora');
      },
    });
    enviador.falha({
      etapa: 'api-client', codigo: 'API_INDISPONIVEL', ms: 0, cid: CID,
    });
    enviador.tempo('primeira.tela', 1840);
    enviador.falha({ etapa: 'Etapa Inválida', codigo: 'X1', ms: 0 });
    await esperarCiclo();
    afirmarIgual(enviados.length, 2, 'só os válidos');
    afirmarIgual(enviados[0].cidOrigem, CID, 'falha com o ID da ação');
    afirmarIgual(enviados[1].tipo, 'tempo', 'tempo');
    for (let i = 0; i < 30; i += 1) enviador.tempo('repetida', i);
    await esperarCiclo();
    afirmarIgual(enviador.enviados(), LOG_CLIENTE.ENVIOS_MAX, 'limite por página');
  }],
]);
