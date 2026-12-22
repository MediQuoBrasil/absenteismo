/**
 * @file Acessos de RH, médica e admin (só admin): quem tem código, gerar código novo (mostrado uma
 * única vez) e encerrar as sessões de uma pessoa. Também lista os avisos da configuração (linhas
 * ignoradas ou que valem MediQuo), para o admin corrigir na planilha.
 */

import {
  criar, etiqueta, ligarConfirmacao, nota, porId,
} from '../ui/dom.js';

/** Rótulo de cada papel na tela. */
export const ROTULOS_PAPEL = Object.freeze({
  RH: 'RH', MEDICA: 'Médica', ADMIN: 'Admin', COLABORADOR: 'Colaborador',
});

/**
 * @typedef {Object} AcessoTela
 * @property {string} id
 * @property {string} nome
 * @property {string} papel
 * @property {string} empresaNome
 * @property {boolean} temCodigo
 * @property {boolean} ativo
 */

/**
 * Liga a lista de acessos.
 * @param {import('../comum/frente.js').ContextoFrente} contexto
 * @returns {{carregar: () => Promise<void>}}
 */
const ligarAcessos = (contexto) => {
  const tabela = porId('tabelaAcessos');
  const status = porId('acessosStatus');
  const codigo = porId('codigoGerado');
  const avisos = porId('avisosConfig');

  const falhar = (mensagem) => status.replaceChildren(nota(mensagem, 'nota-erro'));

  const chamar = async (acao, dados, etapa) => {
    try {
      const resposta = await contexto.chamar(acao, dados);
      if (resposta === null) return null;
      if (!resposta.ok) {
        falhar(contexto.mensagemDaResposta(resposta));
        return null;
      }
      return /** @type {Record<string, any>} */ (resposta.dados);
    } catch (erro) {
      falhar(contexto.mensagemDaFalha(erro, etapa));
      return null;
    }
  };

  const gerarCodigo = async (acesso) => {
    status.replaceChildren();
    const dados = await chamar('admin.gerarCodigo', { acesso: acesso.id }, 'admin.gerarCodigo');
    if (dados === null) return;
    codigo.replaceChildren(criar('div', {
      classe: 'nota nota-ok',
      atributos: { role: 'status' },
      filhos: [criar('span', {
        filhos: [`Código de ${dados.nome}: `, criar('strong', { texto: dados.codigo }), '. Anote agora e entregue à pessoa: ele não será exibido de novo.'],
      })],
    }));
    codigo.hidden = false;
    // eslint-disable-next-line no-use-before-define -- atualiza a coluna "Código".
    await carregar();
  };

  const encerrar = async (acesso) => {
    status.replaceChildren();
    const dados = await chamar('admin.encerrarSessoes', { acesso: acesso.id }, 'admin.encerrarSessoes');
    if (dados !== null) status.replaceChildren(nota(`${dados.encerradas} sessão(ões) de ${acesso.nome} encerrada(s).`, 'nota-ok', 'ok'));
  };

  const botao = (texto, confirmar, acao) => {
    const b = /** @type {HTMLButtonElement} */ (criar('button', { classe: 'botao botao-texto', texto, atributos: { type: 'button' } }));
    ligarConfirmacao(b, confirmar, acao);
    return b;
  };

  const linha = (a) => criar('tr', {
    filhos: [
      criar('td', { texto: a.nome }),
      criar('td', { texto: ROTULOS_PAPEL[a.papel] ?? a.papel }),
      criar('td', { texto: a.empresaNome || '–' }),
      criar('td', { filhos: [a.temCodigo ? etiqueta('Com código', 'e-ok', 'ok') : etiqueta('Sem código', 'e-aviso', 'alerta')] }),
      criar('td', { filhos: [a.ativo ? 'Ativo' : etiqueta('Inativo', 'e-neutra')] }),
      criar('td', {
        filhos: [criar('span', {
          classe: 'acoes',
          filhos: [
            botao(
              a.temCodigo ? 'Gerar novo código' : 'Gerar código',
              a.temCodigo ? 'Confirmar: o atual deixa de valer' : 'Confirmar código',
              () => gerarCodigo(a),
            ),
            botao('Encerrar sessões', 'Confirmar encerramento', () => encerrar(a)),
          ],
        })],
      }),
    ],
  });

  const carregar = async () => {
    const dados = await chamar('admin.acessos', {}, 'admin.acessos');
    if (dados === null) return;
    avisos.replaceChildren(...dados.avisosConfig.map((texto) => nota(`Configuração: ${texto}`, 'nota-aviso')));
    tabela.replaceChildren(...(dados.acessos.length > 0 ? dados.acessos.map(linha)
      : [criar('tr', { filhos: [criar('td', { texto: 'Nenhum acesso na aba Acessos.', atributos: { colspan: '6' } })] })]));
  };

  return { carregar };
};

export default ligarAcessos;
