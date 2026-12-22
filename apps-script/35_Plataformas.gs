/**
 * @file Reconhecimento de links de plataformas de atestado digital (D23, D25, D26; prompt 8.0 e 8.2).
 *
 * Funções puras: recebem o texto colado inteiro e as plataformas da configuração. O servidor nunca
 * usa o texto colado como URL: extrai o código (e, na Mevo, o `hash`) e monta o endereço oficial.
 * Link de domínio fora da aba Plataformas não é buscado. Só HTTPS, sem usuário, senha ou porta.
 *
 * Segurança: o `hash` da Mevo e o código da Memed dão acesso ao documento. Nada aqui registra o
 * link, o código ou o `hash` em log; quem chama registra só a plataforma e o resultado.
 */

/**
 * @typedef {Object} Plataforma
 * @property {string} id
 * @property {string} nome
 * @property {string[]} dominios        Hosts aceitos, exatos.
 * @property {string} padrao            Caminho com `{codigo}` (ex.: '/p/{codigo}').
 * @property {string[]} parametros      Parâmetros do link que o servidor aceita (o resto é descartado).
 * @property {string} validacao         Endereço de validação com `{token}`, ou ''.
 * @property {string} forma             Forma de validação ('validador-iti' ou 'documento-oficial').
 * @property {boolean} ativa
 */

/**
 * Linhas iniciais da aba Plataformas (especificação 2.1). A aba é a fonte de verdade depois de criada.
 * @type {ReadonlyArray<Plataforma>}
 */
const PLATAFORMAS_PADRAO = Object.freeze([
  Object.freeze({
    id: 'mevo',
    nome: 'Mevo',
    dominios: ['re.mevosaude.com.br'],
    padrao: '/{codigo}',
    parametros: ['hash'],
    validacao: 'https://emr.nexodata.com.br/api/prescricao/atestado/validar/{token}',
    forma: 'validador-iti',
    ativa: true,
  }),
  Object.freeze({
    id: 'memed',
    nome: 'Memed',
    dominios: ['assistant.memed.com.br'],
    padrao: '/p/{codigo}',
    parametros: [],
    validacao: '',
    forma: 'documento-oficial',
    ativa: true,
  }),
]);

/**
 * @readonly
 */
const PADROES_LINK = Object.freeze({
  URL: /^https:\/\/([a-z0-9.-]+)(\/[^?#\s]*)?(?:\?([^#\s]*))?(?:#\S*)?$/i,
  CODIGO: '([A-Za-z0-9]{4,32})',
  SUFIXO: '(?:\\/[a-z]{1,20})?\\/?',
  TOKEN: /^[A-Za-z0-9]{4,40}$/,
  JWT: /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/,
});

/**
 * @typedef {Object} LinkReconhecido
 * @property {boolean} ok
 * @property {string} [motivo]       'NAO_E_LINK' | 'DOMINIO_DESCONHECIDO' | 'CAMINHO_INVALIDO'.
 * @property {Plataforma} [plataforma]
 * @property {string} [codigo]
 * @property {Record<string, string>} [parametros]  Só os aceitos pela plataforma.
 * @property {string[]} [descartados]               Nomes dos parâmetros descartados.
 */

/**
 * Caminho-padrão → expressão regular (o código é o único grupo).
 * @param {string} padrao
 * @returns {RegExp}
 */
const regexDoPadrao = (padrao) => {
  const escapado = padrao.split('{codigo}').map((t) => t.replace(/[.*+?^${}()|[\]\\/]/g, '\\$&'));
  return new RegExp(`^${escapado.join(PADROES_LINK.CODIGO)}${PADROES_LINK.SUFIXO}$`);
};

/**
 * Query string → mapa (último valor vence). Valores ficam decodificados.
 * @param {string} query
 * @returns {Record<string, string>}
 */
const lerQuery = (query) => (query || '').split('&').filter(Boolean).reduce((acc, par) => {
  const [nome, ...resto] = par.split('=');
  try {
    return { ...acc, [decodeURIComponent(nome)]: decodeURIComponent(resto.join('=').replace(/\+/g, ' ')) };
  } catch (erro) {
    return acc;
  }
}, {});

/**
 * Reconhece um link colado pelo colaborador.
 * @param {unknown} textoColado
 * @param {ReadonlyArray<Plataforma>} plataformas  Só as ativas são consideradas.
 * @returns {LinkReconhecido}
 */
const reconhecerLink = (textoColado, plataformas) => {
  const texto = String(textoColado ?? '').replace(/\s+/g, '');
  const achado = PADROES_LINK.URL.exec(texto);
  if (!achado) return { ok: false, motivo: 'NAO_E_LINK' };
  const host = achado[1].toLowerCase();
  const plataforma = plataformas.find((p) => p.ativa && p.dominios.includes(host));
  if (!plataforma) return { ok: false, motivo: 'DOMINIO_DESCONHECIDO' };
  const caminho = regexDoPadrao(plataforma.padrao).exec(achado[2] || '/');
  if (!caminho) return { ok: false, motivo: 'CAMINHO_INVALIDO', plataforma };
  const query = lerQuery(achado[3]);
  const parametros = {};
  const descartados = [];
  Object.keys(query).forEach((nome) => {
    if (plataforma.parametros.includes(nome) && query[nome] !== '') parametros[nome] = query[nome];
    else descartados.push(nome);
  });
  return {
    ok: true, plataforma, codigo: caminho[1], parametros, descartados,
  };
};

/**
 * Endereço oficial montado pelo servidor (nunca o texto colado).
 * @param {Plataforma} plataforma
 * @param {string} codigo
 * @param {Record<string, string>} [parametros] Só os aceitos são incluídos.
 * @returns {string}
 */
const montarUrlOficial = (plataforma, codigo, parametros = {}) => {
  const base = `https://${plataforma.dominios[0]}${plataforma.padrao.replace('{codigo}', encodeURIComponent(codigo))}`;
  const query = plataforma.parametros
    .filter((nome) => parametros[nome])
    .map((nome) => `${encodeURIComponent(nome)}=${encodeURIComponent(parametros[nome])}`);
  return query.length > 0 ? `${base}?${query.join('&')}` : base;
};

/**
 * Endereço de validação da plataforma pelo token impresso no documento.
 * @param {Plataforma} plataforma
 * @param {string} token
 * @returns {string|null} `null` se a plataforma não tem validação ou o token é inválido.
 */
const montarUrlValidacao = (plataforma, token) => {
  if (!plataforma.validacao || !PADROES_LINK.TOKEN.test(String(token))) return null;
  return plataforma.validacao.replace('{token}', encodeURIComponent(token));
};

/**
 * @typedef {Object} AnaliseHashMevo
 * @property {boolean} valido
 * @property {string} motivo        '' quando válido.
 * @property {number|null} expiraEm ms, quando legível.
 */

/**
 * Confere o `hash` da Mevo (JWT) sem verificar a assinatura, que não temos como verificar (D25):
 * formato, `prescriptionToken` igual ao código e `exp` no futuro. Quem decide é a resposta da Mevo.
 * @param {string} hash
 * @param {string} codigo
 * @param {number} agora ms.
 * @returns {AnaliseHashMevo}
 */
const analisarHashMevo = (hash, codigo, agora) => {
  if (!PADROES_LINK.JWT.test(String(hash))) return { valido: false, motivo: 'FORMATO', expiraEm: null };
  let payload;
  try {
    const parte = hash.split('.')[1];
    const preenchida = parte + '='.repeat((4 - (parte.length % 4)) % 4);
    payload = JSON.parse(Utilities.newBlob(Utilities.base64DecodeWebSafe(preenchida)).getDataAsString());
  } catch (erro) {
    return { valido: false, motivo: 'ILEGIVEL', expiraEm: null };
  }
  const expiraEm = typeof payload.exp === 'number' ? payload.exp * 1000 : null;
  if (payload.prescriptionToken !== codigo) return { valido: false, motivo: 'CODIGO_DIFERENTE', expiraEm };
  if (expiraEm === null || expiraEm <= agora) return { valido: false, motivo: 'VENCIDO', expiraEm };
  return { valido: true, motivo: '', expiraEm };
};
