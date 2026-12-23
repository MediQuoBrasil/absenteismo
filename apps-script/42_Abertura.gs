/**
 * @file Abertura do atestado original e do parecer (prompt 6.3, 9 e 11; especificação 5).
 *
 * `gestao.arquivo` {caso, tipo: 'atestado'|'parecer', versao?} (RH, médica, admin): devolve o arquivo
 * depois da checagem de papel e empresa (o RH só alcança a própria empresa; ID de outra empresa ou
 * inexistente → o mesmo `NAO_ENCONTRADO`). Nenhum arquivo tem compartilhamento por link: ele só sai por
 * aqui. **Toda abertura fica no log de Eventos** (quem, qual, quando). O RH vê só a versão vigente do
 * parecer; médica e admin, qualquer versão.
 *
 * PDF → `{formato: 'pdf', base64}`, aberto na tela com o pdf.js e com download. A cópia de um link que
 * veio como página (HTML) ou dados (JSON) nunca é devolvida como HTML (não é renderizada na tela): vai
 * como texto, extraído com as mesmas regras da leitura (`REGRAS_ATESTADO`), `{formato: 'texto', texto}`.
 * O nome do arquivo não leva nome da pessoa, CPF nem CID.
 */

/**
 * @readonly
 */
const ABERTURA = Object.freeze({
  TIPOS: Object.freeze(['atestado', 'parecer']),
  TEXTO_MAX: 20000,
});

/**
 * Texto de uma cópia HTML ou JSON (pura sobre os bytes).
 * @param {number[]} bytes
 * @param {string} mime
 * @returns {string}
 */
const textoDaCopia = (bytes, mime) => {
  const bruto = Utilities.newBlob(bytes).getDataAsString('UTF-8');
  let texto = '';
  if (/json/i.test(mime)) {
    try {
      texto = REGRAS_ATESTADO.textoDeJson(JSON.parse(bruto));
    } catch (erro) {
      texto = '';
    }
  } else texto = REGRAS_ATESTADO.textoDeHtml(bruto);
  return texto.slice(0, ABERTURA.TEXTO_MAX);
};

/**
 * Parecer pedido de um caso: a versão vigente, ou a versão pedida (só médica e admin).
 * @param {LinhaParecer[]} pareceres Do caso.
 * @param {unknown} versao
 * @param {boolean} soVigente
 * @returns {LinhaParecer|null}
 */
const parecerPedido = (pareceres, versao, soVigente) => {
  if (versao === undefined || versao === null || soVigente) return pareceres.find((p) => p.vigente) || null;
  return Number.isInteger(versao) ? pareceres.find((p) => p.versao === versao) || null : null;
};

/**
 * `gestao.arquivo` {caso, tipo, versao?}. 🩺
 * @param {Record<string, unknown>} dados
 * @param {ContextoAutenticado} contexto
 * @returns {{formato: 'pdf'|'texto', nome: string, base64?: string, texto?: string}}
 */
const acaoGestaoArquivo = (dados, contexto) => {
  const { config, sessao } = contexto;
  const tipo = /** @type {string} */ (dados.tipo);
  if (!ABERTURA.TIPOS.includes(tipo)) throw new ErroApp(CODIGOS_ERRO.REQUISICAO_INVALIDA, 'tipo de arquivo fora do formato');
  const caso = lerCasoDaSessao(config, sessao, dados.caso);
  let { arquivoId } = caso;
  let nome = `atestado-${dataLocalIso(caso.enviadoEm)}`;
  let detalhe = 'atestado original';
  if (tipo === 'parecer') {
    const pareceres = buscarLinhasPorColunaComEscopo(config, ABAS_ESTADO.PARECERES, { empresa: caso.empresa }, 2, caso.id).map(parecerDaLinha);
    const p = parecerPedido(pareceres, dados.versao, sessao.papel === PAPEIS.RH);
    if (!p || !p.arquivoId) throw new ErroApp(CODIGOS_ERRO.NAO_ENCONTRADO, 'parecer inexistente');
    arquivoId = p.arquivoId;
    nome = `parecer-${p.numero}-v${p.versao}`;
    detalhe = `parecer nº ${p.numero} versão ${p.versao}`;
  }
  if (!arquivoId) throw new ErroApp(CODIGOS_ERRO.NAO_ENCONTRADO, 'caso sem arquivo');
  const inicio = Date.now();
  const blob = DriveApp.getFileById(arquivoId).getBlob();
  const bytes = blob.getBytes();
  const mime = String(blob.getContentType() || '');
  const pdf = temAssinaturaPdf(bytes);
  logTecnico('info', 'abertura', 'arquivo lido', { tipo, bytes: bytes.length, ms: Date.now() - inicio });
  registrarEventoEquipe(contexto, caso, {
    evento: tipo === 'parecer' ? 'Abertura de parecer' : 'Abertura de atestado', resultado: 'Aberto', detalhe,
  });
  if (pdf) return { formato: 'pdf', nome: `${nome}.pdf`, base64: Utilities.base64Encode(bytes) };
  return { formato: 'texto', nome: `${nome}.txt`, texto: textoDaCopia(bytes, mime) };
};
