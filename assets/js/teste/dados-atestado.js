/**
 * @file Dados fictícios da leitura do atestado (Incremento 5), no formato dos modelos reais.
 *
 * Os mesmos textos estão em `apps-script/95_TestesLeitura.gs` (o Apps Script não importa módulos).
 * Mevo em PDF: o texto na ordem que o pdf.js devolve (o título sai no fim); Memed: a página salva do
 * link. Nenhum dado real: paciente, CPF, médico, CRM, token e código são inventados. Os PDFs em
 * `pdfs/` foram gerados com o mesmo conteúdo (o da Mevo com os metadados ICP-Brasil fictícios).
 */

/** @readonly */
export const FICTICIO = Object.freeze({
  PACIENTE: 'Marina Teste Alves',
  CPF: '98765432100',
  CPF_FORMATADO: '987.654.321-00',
  NASCIMENTO: '1990-03-15',
  MEDICO: 'PAULO FICTICIO RAMOS',
  CRM: '123456',
  UF: 'SP',
  TOKEN: '9999000011112',
  CODIGO: '4321',
});

/**
 * Página da Mevo na ordem do pdf.js.
 * @param {string} corpo
 * @param {string} titulo
 * @returns {string}
 */
const paginaMevo = (corpo, titulo) => [
  corpo,
  'Importante: Verifique a autenticidade e integridade do documento em: validar.iti.gov.br Assinado',
  `digitalmente conforme ICP-Brasil (MP 2.200-2/2001) por Dr(a). ${FICTICIO.MEDICO}`,
  'em 05/01/2027 - 10:15:00',
  `Dr(a). ${FICTICIO.MEDICO} | CRM ${FICTICIO.CRM} ${FICTICIO.UF}`,
  'Email: medico@exemplo.com',
  'RUA EXEMPLO - 100 CENTRO - Cidade Exemplo SP - CEP 01000000 Telefone: (11) 3000-0000',
  'A exibição do CID no atestado médico foi solicitada pelo paciente (ou representante legal), conforme Art. 5º, § 4º, da Resolução CFM',
  'nº 2.381/2024.',
  'Paciente:', FICTICIO.PACIENTE, 'CPF do Paciente:', FICTICIO.CPF_FORMATADO, 'Nascimento:', '15/03/1990',
  'Emissão:', '05/01/2027 - 10:15:00',
  'Documento emitido via', 'Mevo', 'Para verificar a validade', 'da assinatura, siga os', 'passos:',
  `Token ${FICTICIO.TOKEN}`, '1 Acesse o site do ITI', 'https://validar.iti.gov.br',
  '2 Escolha o arquivo no seu dispositivo ou leia o', 'QRCode', `3 Seu código de acesso é: ${FICTICIO.CODIGO}`,
  '4 Verifique a assinatura e se os dados', 'correspondem ao documento.',
  titulo,
].join('\n');

/** Modelo atual da Mevo: atestado de 3 dias com CID e declaração com o mesmo CID. */
export const MEVO_ATUAL = Object.freeze([
  paginaMevo('CID: T18.5\nEsteve sob cuidados profissionais no dia 05/01/2027 e Deverá permanecer em repouso a partir de\nhoje (05/01/2027) por 3 dia(s).', 'Atestado Médico'),
  paginaMevo(`CID: T18.5\nDeclaro para os devidos fins que o(a) paciente ${FICTICIO.PACIENTE} esteve em atendimento no\nperíodo das 08:30 às 09:30 do dia 05/01/2027.`, 'Declaração de Comparecimento'),
]);

/** Modelo de telemedicina da Mevo: atestado de 1 dia e declaração. */
export const MEVO_TELE = Object.freeze([
  paginaMevo('Esteve sob cuidados profissionais no dia 05/01/2027 e Foi orientado a permanecer em repouso hoje\n(05/01/2027) .', 'Atestado Médico'),
  paginaMevo(`Declaro para os devidos fins que o(a) paciente ${FICTICIO.PACIENTE} esteve em atendimento por\ntelemedicina no período das 00:01 às 00:19 do dia 05/01/2027.`, 'Declaração de Comparecimento'),
]);

/** Metadados ICP-Brasil fictícios, como o pdf.js devolve. */
export const META_MEVO = Object.freeze({
  Custom: Object.freeze({
    '2.16.76.1.12.1.2': 'Atestado médico', '2.16.76.1.4.2.2.1': FICTICIO.CRM, '2.16.76.1.4.2.2.2': FICTICIO.UF, '2.16.76.1.4.2.2.3': 'CLINICA GERAL',
  }),
});

/**
 * Página da Memed salva do link.
 * @param {string} relatorio
 * @returns {string}
 */
const paginaMemed = (relatorio) => '<!DOCTYPE html><html lang=pt-BR><head><title>Receita Digital | Memed</title></head><body>'
  + '<div><p>Receita enviada por<p>Dr. Ana Exemplo Pereira</p></div><button><p>Código da receita: <strong>AB12CD</strong></p></button>'
  + `<h1>Itens da sua receita</h1><ul><li><h2>Relatório </h2><div>${relatorio}</div><p>Quantidade</p><strong>1 </strong></li></ul></body></html>`;

export const MEMED_ATESTADO = paginaMemed(`<p><span>Declaro para os devidos fins que o(a) Sr. ${FICTICIO.PACIENTE}, portador(a) do CPF </span>${FICTICIO.CPF} `
  + '<span>esteve em atendimento médico, no dia 05/01/2027, necessitando do afastamento de suas atividades por 1 (um) dia.</span></p><br><br><p><span>CID.10: z00</span></p>');

export const MEMED_DECLARACAO = paginaMemed(`<p><span>Declaro para os devidos fins que o(a) Sr.(a) ${FICTICIO.PACIENTE}, portador(a) do CPF </span>${FICTICIO.CPF} `
  + '<span>esteve em atendimento médico por telemedicina, no período das 00:01 às 00:46 horas do dia 05/01/2027.</span></p>');

/** Texto que o OCR "leria" do PDF digitalizado fictício (pdfs/digitalizado-ficticio.pdf). */
export const OCR_DIGITALIZADO = 'ATESTADO\n\nAtesto que Marina Teste Alves deve permanecer\nem repouso por 2 (dois) dias.\n\nCID: J11\n\nDr. Exemplo Ficticio\nCRM-SP 54321';

/** Endereços dos PDFs fictícios. */
export const PDFS = Object.freeze({
  MEVO: '/assets/js/teste/pdfs/mevo-ficticio.pdf',
  DECLARACAO: '/assets/js/teste/pdfs/declaracao-ficticia.pdf',
  DIGITALIZADO: '/assets/js/teste/pdfs/digitalizado-ficticio.pdf',
});

/**
 * Páginas de texto digital.
 * @param {ReadonlyArray<string>} textos
 * @returns {Array<{texto: string, metodo: 'texto', confianca: number}>}
 */
export const paginasTexto = (textos) => textos.map((texto) => ({ texto, metodo: 'texto', confianca: 100 }));
