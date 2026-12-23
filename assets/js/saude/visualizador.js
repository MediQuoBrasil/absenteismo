/**
 * @file Visualizador do atestado e do parecer na tela da equipe (prompt 6.3 e 9): o PDF é desenhado
 * com o pdf.js em canvas (o visualizador nativo num iframe esbarra na CSP), com botão de baixar.
 * A cópia de um link que veio como página ou dados chega do servidor já como texto (nunca HTML) e é
 * mostrada como texto simples.
 *
 * Os bytes ficam só na memória desta tela (dado de saúde: nada em localStorage, IndexedDB ou cache),
 * e o endereço `blob:` do download é revogado ao fechar ou trocar de documento.
 */

import { openPdf, renderPageToCanvas } from '../core/pdf-reader.js';
import { nota, porId } from '../ui/dom.js';

/** Largura do desenho de cada página (nítido numa tela comum, sem pesar). */
const LARGURA_PX = 1100;

/** Páginas desenhadas no máximo (atestados têm 1 ou 2; um PDF enorme não trava a tela). */
const PAGINAS_MAX = 12;

/**
 * @typedef {Object} ArquivoAberto
 * @property {'pdf'|'texto'} formato
 * @property {string} nome
 * @property {Uint8Array} [bytes]
 * @property {string} [texto]
 */

/**
 * Bytes de um base64.
 * @param {string} b64
 * @returns {Uint8Array}
 */
export const bytesDeBase64 = (b64) => Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));

/**
 * Liga o visualizador aos elementos da página.
 * @returns {{mostrar: (arquivo: ArquivoAberto, titulo: string) => Promise<void>, carregando: (titulo: string) => void,
 *   erro: (mensagem: string) => void, fechar: () => void}}
 */
const criarVisualizador = () => {
  const secao = porId('visualizador');
  const titulo = porId('visualizadorTitulo');
  const status = porId('visualizadorStatus');
  const paginas = porId('visualizadorPaginas');
  const texto = porId('visualizadorTexto');
  const baixar = /** @type {HTMLAnchorElement} */ (porId('btnBaixar'));
  let url = '';
  let geracao = 0;

  const limpar = () => {
    if (url) URL.revokeObjectURL(url);
    url = '';
    baixar.removeAttribute('href');
    baixar.hidden = true;
    paginas.replaceChildren();
    paginas.hidden = true;
    texto.textContent = '';
    texto.hidden = true;
    status.replaceChildren();
  };

  const fechar = () => {
    geracao += 1;
    limpar();
    secao.hidden = true;
  };

  porId('btnFecharVisualizador').addEventListener('click', fechar);

  return {
    carregando: (rotulo) => {
      geracao += 1;
      limpar();
      titulo.textContent = rotulo;
      status.replaceChildren(nota('Abrindo o documento…', '', 'relogio'));
      secao.hidden = false;
      secao.scrollIntoView({ behavior: 'smooth', block: 'start' });
    },
    erro: (mensagem) => {
      status.replaceChildren(nota(mensagem, 'nota-erro'));
    },
    mostrar: async (arquivo, rotulo) => {
      geracao += 1;
      const minha = geracao;
      limpar();
      titulo.textContent = rotulo;
      secao.hidden = false;
      const conteudo = arquivo.formato === 'pdf' ? arquivo.bytes : new TextEncoder().encode(arquivo.texto || '');
      url = URL.createObjectURL(new Blob([conteudo], { type: arquivo.formato === 'pdf' ? 'application/pdf' : 'text/plain;charset=utf-8' }));
      baixar.href = url;
      baixar.download = arquivo.nome;
      baixar.hidden = false;
      if (arquivo.formato === 'texto') {
        texto.textContent = arquivo.texto || '(sem texto)';
        texto.hidden = false;
        status.replaceChildren(nota('Cópia guardada do link (página ou dados da plataforma), mostrada como texto.', '', 'doc'));
        return;
      }
      status.replaceChildren(nota('Desenhando as páginas…', '', 'relogio'));
      const pdf = await openPdf(/** @type {Uint8Array} */ (arquivo.bytes));
      try {
        const total = Math.min(Number(pdf.numPages) || 0, PAGINAS_MAX);
        for (let n = 1; n <= total && minha === geracao; n += 1) {
          // eslint-disable-next-line no-await-in-loop -- uma página por vez, para não estourar a memória.
          const pagina = await pdf.getPage(n);
          // eslint-disable-next-line no-await-in-loop
          const canvas = await renderPageToCanvas(pagina, LARGURA_PX);
          canvas.setAttribute('role', 'img');
          canvas.setAttribute('aria-label', `Página ${n} de ${pdf.numPages}`);
          paginas.append(canvas);
          paginas.hidden = false;
          pagina.cleanup();
        }
        if (minha !== geracao) return;
        if (pdf.numPages > PAGINAS_MAX) status.replaceChildren(nota(`Mostrando ${PAGINAS_MAX} de ${pdf.numPages} páginas. Baixe para ver todas.`, 'nota-aviso'));
        else status.replaceChildren();
      } finally {
        await pdf.destroy();
      }
    },
    fechar,
  };
};

export default criarVisualizador;
