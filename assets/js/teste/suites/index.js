/**
 * @file Lista das suítes da página /teste/. Cada incremento acrescenta as suas aqui.
 */

import { suiteLogger, suiteCorrelacao, suiteErros } from './core.js';
import { suiteConfig, suiteApi, suiteLogCliente } from './api.js';
import {
  suiteTexto, suiteLogin, suiteTema, suiteSessaoNavegador, suiteEndereco, suitePagina,
} from './acesso.js';
import { suitePlanilha, suiteCadastroTela } from './cadastro.js';
import { suiteTelaColaborador, suiteArquivoPdf } from './colaborador.js';
import { suiteRegrasAtestado, suiteLeituraPdf } from './atestado.js';
import { suiteTelaMedica, suiteAssinatura } from './saude.js';
import { suiteDashboard, suiteCasosGestao } from './painel.js';
import { suiteSegurancaSite } from './seguranca.js';

/** @type {ReadonlyArray<import('../runner.js').Suite>} */
// eslint-disable-next-line import/prefer-default-export -- padrão do projeto: exports nomeados.
export const SUITES = Object.freeze([
  suiteConfig, suiteLogger, suiteCorrelacao, suiteErros, suiteApi, suiteLogCliente,
  suiteTexto, suiteLogin, suiteTema, suiteSessaoNavegador, suiteEndereco, suitePagina,
  suitePlanilha, suiteCadastroTela, suiteTelaColaborador, suiteArquivoPdf, suiteRegrasAtestado, suiteLeituraPdf,
  suiteTelaMedica, suiteAssinatura, suiteDashboard, suiteCasosGestao, suiteSegurancaSite,
]);
