/**
 * @file Configuração pública do frontend (vai para o GitHub; nada aqui é segredo).
 *
 * Origem: nf-mediquo/assets/js/config/portal.js. Mudou: versão do frontend e limite do corpo.
 * Incremento 3: tamanho máximo do PDF do atestado (o mesmo do servidor) e tempo do envio.
 *
 * `gasUrl`: URL /exec da implantação do Web App do Apps Script. Para trocar: Implantar →
 * Gerenciar implantações → copiar a URL do app da Web. Atualizar a implantação existente
 * (✏️ → Nova versão) mantém a mesma URL. Vazia até a primeira implantação.
 */

/**
 * @typedef {Object} AppConfig
 * @property {string} versaoFrontend  Trocar a cada entrega, junto da do backend.
 * @property {string} gasUrl          URL do Web App (termina em /exec) ou '' antes da implantação.
 * @property {number} timeoutMs       Tempo máximo de uma chamada ao Apps Script.
 * @property {number} corpoMaxChars   Mesmo limite do servidor (HTTP_LIMITES.CORPO_MAX_CHARS).
 * @property {number} pdfMaxBytes     Mesmo limite do servidor (DRIVE.ARQUIVO_MAX_BYTES).
 * @property {number} envioTimeoutMs  Tempo máximo do envio do atestado (PDF de 5 MB no 4G + gravação).
 */

/** @type {Readonly<AppConfig>} */
// eslint-disable-next-line import/prefer-default-export -- padrão do projeto: exports nomeados.
export const APP_CONFIG = Object.freeze({
  versaoFrontend: '0.5.0',
  gasUrl: 'https://script.google.com/macros/s/AKfycbwte7Jhi3rgxdGZ4IrrObJmZJLLdv7xt3XFT6kTY5yaQAduOmwSk-_XJfggaYKkVErMIg/exec',
  timeoutMs: 25 * 1000,
  corpoMaxChars: 7 * 1024 * 1024,
  pdfMaxBytes: 5 * 1024 * 1024,
  envioTimeoutMs: 120 * 1000,
});
