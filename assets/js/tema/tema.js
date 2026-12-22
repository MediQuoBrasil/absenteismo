/**
 * @file Tema da empresa no navegador (prompt 6.6; D16): valida, aplica e lembra.
 *
 * O tema troca só tokens (custom properties, com `style.setProperty`, porque a CSP bloqueia estilo
 * embutido) e a logo. `null` = tema MediQuo, que é o do `style.css`. As regras de validação são as
 * mesmas do servidor (14_Empresas.gs): tema que não passa vale MediQuo, nunca impede o acesso.
 *
 * Tokens e logo são públicos e ficam no `localStorage` por código de endereço, com a frente e a
 * versão, para a tela abrir já na marca e revalidar em segundo plano.
 */

/** Nomes dos tokens (os mesmos de TOKENS_TEMA no servidor). */
export const TOKENS_TEMA = Object.freeze([
  '--esquema', '--fundo', '--superficie', '--superficie-2', '--borda', '--texto', '--texto-2', '--texto-3',
  '--primaria', '--titulo', '--acao', '--acao-hover', '--sobre-acao', '--topo-fundo', '--topo-texto',
  '--marca-fundo', '--destaque-fundo', '--destaque-texto', '--destaque-filete', '--login-fundo', '--login-cartao',
  '--fonte-titulo', '--fonte-texto', '--titulo-peso', '--titulo-caixa', '--titulo-espaco', '--botao-peso',
  '--botao-caixa', '--campo-fundo', '--campo-borda', '--campo-lados', '--campo-recuo', '--raio-campo',
  '--raio-botao', '--raio-cartao', '--raio-etiqueta', '--sombra', '--erro', '--erro-fundo', '--ok', '--ok-fundo',
  '--aviso', '--aviso-fundo', '--info', '--info-fundo', '--grafico-1', '--grafico-2', '--grafico-neutro',
]);

const REGRAS = Object.freeze({
  VALOR: /^[#a-zA-Z0-9 .,%()/'-]{1,600}$/,
  PROIBIDO: /url|expression|javascript|image|attr|var\(|env\(/i,
  ESQUEMA: /^(light|dark)$/,
  FONTE: /^'(Inter|Roboto|Montserrat|Work Sans)',\s?(sans-serif|serif)$/,
  LOGO: /^data:image\/(png|jpeg|webp|svg\+xml);base64,[A-Za-z0-9+/]+=*$/,
  LOGO_MAX_CHARS: 90 * 1024,
});

/** Famílias permitidas e o pedido ao Google Fonts (só a do tema ativo é carregada). */
const FONTES = Object.freeze({
  Inter: 'Inter:wght@400;600;700',
  Roboto: 'Roboto:wght@300;400;500;700',
  Montserrat: 'Montserrat:wght@600;700',
  'Work Sans': 'Work+Sans:wght@400;600;700',
});

const LOGO_MEDIQUO = Object.freeze({ src: '/assets/img/logo-mediquo.png', alt: 'MediQuo' });
const PREFIXO_STORAGE = 'absenteismo.tema.';
const PADRAO_FRENTE = /^(colaborador|rh)$/;

/**
 * @typedef {Object} TemaPublico
 * @property {Record<string, string>} tokens
 * @property {string} logo  data URI.
 */

/**
 * @typedef {Object} TemaLembrado
 * @property {string} frente
 * @property {string} temaVersao
 * @property {TemaPublico|null} tema
 */

/**
 * Tokens completos, conhecidos e no formato (pura).
 * @param {unknown} tokens
 * @returns {boolean}
 */
export const tokensValidos = (tokens) => {
  if (tokens === null || typeof tokens !== 'object' || Array.isArray(tokens)) return false;
  const nomes = Object.keys(tokens);
  if (nomes.length !== TOKENS_TEMA.length || !TOKENS_TEMA.every((n) => nomes.includes(n))) return false;
  return nomes.every((nome) => {
    const valor = tokens[nome];
    if (typeof valor !== 'string' || !REGRAS.VALOR.test(valor) || REGRAS.PROIBIDO.test(valor)) return false;
    if (nome === '--esquema') return REGRAS.ESQUEMA.test(valor);
    if (nome === '--fonte-titulo' || nome === '--fonte-texto') return REGRAS.FONTE.test(valor);
    return true;
  });
};

/**
 * Tema da empresa válido para aplicar? `null` (MediQuo) também é válido (pura).
 * @param {unknown} tema
 * @returns {tema is (TemaPublico|null)}
 */
export const temaValido = (tema) => tema === null || (typeof tema === 'object' && tokensValidos(tema.tokens)
  && typeof tema.logo === 'string' && tema.logo.length <= REGRAS.LOGO_MAX_CHARS && REGRAS.LOGO.test(tema.logo));

/**
 * Famílias de fonte usadas pelos tokens (pura).
 * @param {Record<string, string>} tokens
 * @returns {string[]}
 */
export const familiasDoTema = (tokens) => [...new Set(['--fonte-titulo', '--fonte-texto']
  .map((nome) => (REGRAS.FONTE.exec(tokens[nome] ?? '') || [])[1])
  .filter((familia) => Boolean(familia) && Object.prototype.hasOwnProperty.call(FONTES, familia)))];

/**
 * Inclui o `<link>` do Google Fonts de cada família, uma vez por página.
 * @param {string[]} familias
 * @returns {void}
 */
const carregarFontes = (familias) => {
  familias.filter((f) => f !== 'Inter').forEach((familia) => {
    const id = `fonte-${familia.replace(/\s/g, '-').toLowerCase()}`;
    if (document.getElementById(id)) return;
    const link = document.createElement('link');
    link.id = id;
    link.rel = 'stylesheet';
    link.href = `https://fonts.googleapis.com/css2?family=${FONTES[familia]}&display=swap`;
    document.head.append(link);
  });
};

/**
 * Aplica o tema: tokens no `<html>` e logo em todo `img[data-logo]`. Inválido ou `null` → MediQuo.
 * @param {unknown} tema
 * @returns {boolean} `true` se aplicou o tema da empresa.
 */
export const aplicarTema = (tema) => {
  const raiz = document.documentElement;
  const daEmpresa = tema !== null && temaValido(tema);
  TOKENS_TEMA.forEach((nome) => {
    if (daEmpresa) raiz.style.setProperty(nome, tema.tokens[nome]);
    else raiz.style.removeProperty(nome);
  });
  if (daEmpresa) carregarFontes(familiasDoTema(tema.tokens));
  document.querySelectorAll('img[data-logo]').forEach((img) => {
    const imagem = /** @type {HTMLImageElement} */ (img);
    imagem.src = daEmpresa ? tema.logo : LOGO_MEDIQUO.src;
    imagem.alt = daEmpresa ? 'Logo da empresa' : LOGO_MEDIQUO.alt;
  });
  return daEmpresa;
};

/**
 * @typedef {Object} TemaStore
 * @property {() => TemaLembrado|null} ler
 * @property {(dados: TemaLembrado) => void} salvar
 */

/**
 * Tema lembrado de um código de endereço. Sem storage (modo privado), não lembra.
 * @param {string} codigo
 * @param {Storage|null} [storage]
 * @returns {TemaStore}
 */
export const criarTemaStore = (codigo, storage = globalThis.localStorage ?? null) => {
  const chave = `${PREFIXO_STORAGE}${codigo}`;
  return Object.freeze({
    ler: () => {
      try {
        const dados = JSON.parse(storage?.getItem(chave) ?? 'null');
        const valido = dados !== null && typeof dados === 'object' && PADRAO_FRENTE.test(dados.frente)
          && typeof dados.temaVersao === 'string' && temaValido(dados.tema);
        return valido ? dados : null;
      } catch (_erro) {
        return null;
      }
    },
    salvar: (dados) => {
      try {
        storage?.setItem(chave, JSON.stringify(dados));
      } catch (_erro) {
        // Storage cheio ou indisponível: a página só não abre na marca da próxima vez.
      }
    },
  });
};
