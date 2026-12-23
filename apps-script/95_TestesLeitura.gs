/**
 * @file Testes do Incremento 5 no editor (prompt 13.2 e 14): leitura do atestado, tipo,
 * autenticidade e "Emitido por médico da MediQuo?". Rodam dentro de `testarTudo`.
 *
 * Só dados fictícios, no formato dos modelos reais (Mevo em PDF, com a ordem de texto que o pdf.js
 * devolve: o título sai no fim; Memed como a página salva do link). Nenhum dado real (paciente, CPF,
 * médico, CRM, token, código) entra aqui. Rápidos e isolados: sem planilha, rede nem cache.
 */

/** Paciente e médico fictícios (CPF válido só no formato). */
const FICTICIO = Object.freeze({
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
 * Cabeçalho e rodapé de uma página da Mevo, na ordem do pdf.js (cabeçalho e título depois do corpo).
 * @param {string} corpo
 * @param {string} titulo
 * @param {string} [dataEmissao]
 * @returns {string}
 */
const paginaMevoFicticia = (corpo, titulo, dataEmissao = '05/01/2027') => [
  corpo,
  'Importante: Verifique a autenticidade e integridade do documento em: validar.iti.gov.br Assinado',
  `digitalmente conforme ICP-Brasil (MP 2.200-2/2001) por Dr(a). ${FICTICIO.MEDICO}`,
  `em ${dataEmissao} - 10:15:00`,
  `Dr(a). ${FICTICIO.MEDICO} | CRM ${FICTICIO.CRM} ${FICTICIO.UF}`,
  'Email: medico@exemplo.com',
  'RUA EXEMPLO - 100 CENTRO - Cidade Exemplo SP - CEP 01000000 Telefone: (11) 3000-0000',
  'A exibição do CID no atestado médico foi solicitada pelo paciente (ou representante legal), conforme Art. 5º, § 4º, da Resolução CFM',
  'nº 2.381/2024.',
  'Paciente:', FICTICIO.PACIENTE, 'CPF do Paciente:', FICTICIO.CPF_FORMATADO, 'Nascimento:', '15/03/1990',
  'Emissão:', `${dataEmissao} - 10:15:00`,
  'Documento emitido via', 'Mevo', 'Para verificar a validade', 'da assinatura, siga os', 'passos:',
  `Token ${FICTICIO.TOKEN}`, '1 Acesse o site do ITI', 'https://validar.iti.gov.br',
  '2 Escolha o arquivo no seu dispositivo ou leia o', 'QRCode', `3 Seu código de acesso é: ${FICTICIO.CODIGO}`,
  '4 Verifique a assinatura e se os dados', 'correspondem ao documento.',
  titulo,
].join('\n');

/** Modelo atual da Mevo (assinado): atestado de 3 dias com CID e declaração com o mesmo CID. */
const MEVO_ATUAL_FICTICIO = Object.freeze([
  paginaMevoFicticia('CID: T18.5\nEsteve sob cuidados profissionais no dia 05/01/2027 e Deverá permanecer em repouso a partir de\nhoje (05/01/2027) por 3 dia(s).', 'Atestado Médico'),
  paginaMevoFicticia(`CID: T18.5\nDeclaro para os devidos fins que o(a) paciente ${FICTICIO.PACIENTE} esteve em atendimento no\nperíodo das 08:30 às 09:30 do dia 05/01/2027.`, 'Declaração de Comparecimento'),
]);

/** Modelo de telemedicina da Mevo: atestado de 1 dia sem CID e declaração de 00:01 às 00:19. */
const MEVO_TELE_FICTICIO = Object.freeze([
  paginaMevoFicticia('Esteve sob cuidados profissionais no dia 05/01/2027 e Foi orientado a permanecer em repouso hoje\n(05/01/2027) .', 'Atestado Médico'),
  paginaMevoFicticia(`Declaro para os devidos fins que o(a) paciente ${FICTICIO.PACIENTE} esteve em atendimento por\ntelemedicina no período das 00:01 às 00:19 do dia 05/01/2027.`, 'Declaração de Comparecimento'),
]);

/** Metadados ICP-Brasil fictícios, como o pdf.js devolve em `info.Custom`. */
const META_MEVO_FICTICIO = Object.freeze({
  Custom: {
    '2.16.76.1.12.1.2': 'Atestado médico', '2.16.76.1.4.2.2.1': FICTICIO.CRM, '2.16.76.1.4.2.2.2': FICTICIO.UF, '2.16.76.1.4.2.2.3': 'CLINICA GERAL',
  },
});

/**
 * Página da Memed salva do link (só a parte que importa), com o texto do item "Relatório".
 * @param {string} relatorio HTML do item.
 * @returns {string}
 */
const paginaMemedFicticia = (relatorio) => '<!DOCTYPE html><html lang=pt-BR><head><title>Receita Digital | Memed</title>'
  + '<style>body{color:#000}</style><script>window.x = "Declaro para os devidos fins que (script não é lido)";</script></head><body>'
  + '<div class=bg-primary-50><p aria-label="Receita enviada por">Receita enviada por<p aria-label="Dr. Ana Exemplo Pereira">Dr. Ana Exemplo Pereira</p></div>'
  + '<button aria-label="Código da receita"><p>Código da receita: <strong>AB12CD</strong></p></button>'
  + '<h1>Itens da sua receita</h1><ul><li><h2 aria-label="Nome do medicamento: Relatório">Relatório </h2>'
  + `<div aria-label="Posologia do tratamento: ignorado">${relatorio}</div><p>Quantidade</p><strong>1 </strong></li></ul></body></html>`;

const MEMED_ATESTADO_FICTICIO = paginaMemedFicticia(`<p><span style=color:rgb(0,0,0)>Declaro para os devidos fins que o(a) Sr. ${FICTICIO.PACIENTE}, portador(a) do CPF </span>${FICTICIO.CPF} `
  + '<span>esteve em atendimento médico, no dia 05/01/2027, necessitando do afastamento de suas atividades por 1 (um) dia.</span></p><br><br><p><span>CID.10: z00</span></p>');

const MEMED_DECLARACAO_FICTICIA = paginaMemedFicticia(`<p><span>Declaro para os devidos fins que o(a) Sr.(a) ${FICTICIO.PACIENTE}, portador(a) do CPF </span>${FICTICIO.CPF} `
  + '<span>esteve em atendimento médico por telemedicina, no período das 00:01 às 00:46 horas do dia 05/01/2027.</span></p>');

/**
 * Páginas de texto digital.
 * @param {ReadonlyArray<string>} textos
 * @returns {Array<{texto: string, metodo: string, confianca: number}>}
 */
const paginasTexto = (textos) => textos.map((texto) => ({ texto, metodo: 'texto', confianca: 100 }));

/** Colaborador fictício do cadastro, para comparar o paciente. */
const COLAB_LEITURA = Object.freeze({ nome: FICTICIO.PACIENTE, cpf: FICTICIO.CPF, nascimento: FICTICIO.NASCIMENTO });

/** Instante de referência dos envios fictícios (05/01/2027, 11h em São Paulo). */
const T_LEITURA = Date.UTC(2027, 0, 5, 14, 0);

/**
 * Bytes UTF-8 de um texto.
 * @param {string} texto
 * @returns {number[]}
 */
const bytesDe = (texto) => Utilities.newBlob(texto).getBytes();

/* ───────────────────────── Suítes ───────────────────────── */

/** @returns {ResultadoCaso[]} */
const testesLeituraTipo = () => {
  const R = REGRAS_ATESTADO;
  return rodarSuite('Leitura do atestado: tipo por página (8.1, D24)', [
    ['Mevo (telemedicina): atestado de 1 dia, sem ser barrado pela declaração da página 2', () => {
      const r = R.lerAtestado(paginasTexto(MEVO_TELE_FICTICIO), { metadados: R.lerMetadadosIcp(META_MEVO_FICTICIO) });
      afirmarIgual(r.tipo, 'atestado', 'tipo');
      afirmarIgual(r.paginas.map((p) => p.tipo).join(), 'atestado,declaracao', 'por página');
      afirmarIgual(r.declaracaoSegura, false, 'não barra');
      afirmarIgual(`${r.campos.dias.valor} ${r.campos.inicio.valor} ${r.campos.fim.valor}`, '1 2027-01-05 2027-01-05', 'período');
      afirmarIgual(r.plataforma, 'mevo', 'plataforma');
    }],
    ['Mevo (modelo atual): atestado de N dias a partir da data impressa, CRM e UF iguais nos metadados e no texto', () => {
      const r = R.lerAtestado(paginasTexto(MEVO_ATUAL_FICTICIO), { metadados: R.lerMetadadosIcp(META_MEVO_FICTICIO) });
      afirmarIgual(r.tipo, 'atestado', 'tipo');
      afirmarIgual(`${r.campos.dias.valor} ${r.campos.inicio.valor} ${r.campos.fim.valor}`, '3 2027-01-05 2027-01-07', 'período');
      afirmarIgual(r.campos.cid.valor.join(), 'T18.5', 'CID');
      const e = r.campos.emissor.valor;
      afirmarIgual(`${e.nome}|${e.registroTipo} ${e.registro} ${e.uf}|${e.fonte}`, `${FICTICIO.MEDICO}|CRM ${FICTICIO.CRM} ${FICTICIO.UF}|metadados`, 'emissor');
      afirmarIgual(r.registroConfere, true, 'metadados = texto');
      afirmarIgual(r.campos.emissao.valor, '2027-01-05', 'emissão');
      afirmarIgual(`${r.chaves.token}|${r.chaves.codigo}`, `${FICTICIO.TOKEN}|${FICTICIO.CODIGO}`, 'chaves');
    }],
    ['Página de declaração da Mevo, sozinha: declaração mesmo com CID, com segurança', () => {
      const r = R.lerAtestado(paginasTexto([MEVO_ATUAL_FICTICIO[1]]));
      afirmarIgual(r.tipo, 'declaracao', 'tipo');
      afirmarIgual(r.declaracaoSegura, true, 'segura');
      afirmarIgual(r.campos.dias.valor, null, 'sem dias');
    }],
    ['Metadado de atestado num arquivo só com declaração: indefinido, para a médica', () => {
      const r = R.lerAtestado(paginasTexto([MEVO_ATUAL_FICTICIO[1]]), { metadados: R.lerMetadadosIcp(META_MEVO_FICTICIO) });
      afirmarIgual(`${r.tipo}|${r.declaracaoSegura}`, 'indefinido|false', 'indefinido');
    }],
    ['O título não depende da ordem; "atestado médico" no rodapé não é título', () => {
      afirmarIgual(R.classificarPagina('blá\nAtestado Médico').titulo, 'atestado', 'título no fim');
      afirmarIgual(R.classificarPagina('A exibição do CID no atestado médico foi solicitada').titulo, '', 'rodapé');
    }],
    ['Afastamento prevalece sobre comparecimento na mesma página; CID não é sinal', () => {
      afirmarIgual(R.classificarPagina('Compareceu das 08:00 às 09:00 e deve permanecer em repouso por 2 dias').tipo, 'atestado', 'afastamento');
      afirmarIgual(R.classificarPagina('CID: J11').tipo, 'indefinido', 'só CID');
      afirmarIgual(R.classificarPagina('Declaro que compareceu a esta clínica das 8h30 às 9h15 do dia 10/01/2027').tipo, 'declaracao', 'declaração');
    }],
    ['Na dúvida, atestado: OCR, sinais misturados ou nada lido nunca dão declaração segura', () => {
      const ocr = [{ texto: MEVO_ATUAL_FICTICIO[1], metodo: 'ocr', confianca: 70 }];
      afirmarIgual(R.lerAtestado(ocr).declaracaoSegura, false, 'OCR');
      afirmarIgual(R.lerAtestado(paginasTexto(['Declaro para os devidos fins que Fulano compareceu.'])).declaracaoSegura, false, 'sem título nem horário');
      afirmarIgual(R.lerAtestado(paginasTexto(['texto qualquer de receita'])).tipo, 'indefinido', 'nada');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesLeituraCampos = () => {
  const R = REGRAS_ATESTADO;
  const ler = (texto) => R.lerAtestado(paginasTexto([texto]));
  return rodarSuite('Leitura do atestado: campos (8.0)', [
    ['CID-10 e CID-11, com e sem ponto, maiúsculo ou minúsculo, um ou mais', () => {
      afirmarIgual(R.extrairCids('CID.10: z00').map((c) => c.codigo).join(), 'Z00', 'Memed');
      afirmarIgual(R.extrairCids('CID: m545, J11.1 e 1A00').map((c) => `${c.codigo}/${c.versao}`).join(), 'M54.5/10,J11.1/10,1A00/11', 'vários');
      afirmarIgual(R.extrairCids('C.I.D.: CA40.Z').map((c) => `${c.codigo}/${c.versao}`).join(), 'CA40.Z/11', 'CID-11');
      afirmarIgual(R.extrairCids('CID-10 J11').map((c) => c.codigo).join(), 'J11', 'CID-10 com hífen');
    }],
    ['CID sem falso positivo: CRM, CEP, token, telefone e "CID no atestado"', () => {
      const texto = 'Dr(a). X | CRM 100307 MG CEP 38110000 Token 1765381412260 Telefone (34) 3324-1313 A exibição do CID no atestado médico';
      afirmarIgual(R.extrairCids(texto).length, 0, 'nenhum');
    }],
    ['Dias e datas: extenso, horas, intervalo, "a partir desta data" e virada do ano', () => {
      const a = ler('Atestado\nNecessita de 3 (três) dias de afastamento a partir desta data.\nCidade, 10 de janeiro de 2027');
      afirmarIgual(`${a.campos.dias.valor} ${a.campos.inicio.valor} ${a.campos.fim.valor} ${a.campos.emissao.valor}`, '3 2027-01-10 2027-01-12 2027-01-10', 'extenso');
      afirmarIgual(ler('O paciente deve permanecer em repouso por 48 horas.').campos.dias.valor, 2, '48 horas');
      const b = ler('Deve se afastar de 30/12 a 02/01/2027. Emissão: 30/12/2026');
      afirmarIgual(`${b.campos.dias.valor} ${b.campos.inicio.valor} ${b.campos.fim.valor}`, '4 2026-12-30 2027-01-02', 'virada');
      afirmarIgual(ler('afastamento por dois dias').campos.dias.valor, 2, 'por extenso');
      afirmarIgual(ler('afastamento sem número de dias legível').campos.dias.valor, null, 'não lido');
    }],
    ['Emissor: nome sem "Dr(a).", CRM ou CRO com UF; Memed só com o nome', () => {
      const e1 = ler('Dra. Carla Exemplo\nCRM-MG 54321\nrepouso por 1 dia').campos.emissor.valor;
      afirmarIgual(`${e1.registroTipo} ${e1.registro} ${e1.uf}`, 'CRM 54321 MG', 'CRM-UF');
      const e2 = ler('repouso por 1 dia. CRO/SP: 9876').campos.emissor.valor;
      afirmarIgual(`${e2.registroTipo} ${e2.registro} ${e2.uf}`, 'CRO 9876 SP', 'CRO');
      const memed = REGRAS_ATESTADO.lerAtestado([{ texto: REGRAS_ATESTADO.textoDeHtml(MEMED_ATESTADO_FICTICIO), metodo: 'servidor', confianca: 100 }]);
      afirmarIgual(`${memed.campos.emissor.valor.nome}|${memed.campos.emissor.valor.registro}`, 'Ana Exemplo Pereira|', 'Memed');
    }],
    ['Página HTML: só o texto visível (sem script, estilo nem atributos), com as quebras dos blocos', () => {
      const t = REGRAS_ATESTADO.textoDeHtml(MEMED_DECLARACAO_FICTICIA);
      afirmarIgual(/script não é lido|Posologia do tratamento/.test(t), false, 'sem script nem atributo');
      afirmarIgual(/^Relatório$/m.test(t), true, 'quebra de linha');
      afirmarIgual(REGRAS_ATESTADO.textoDeJson({ a: ['x', { b: '<p>y</p>' }] }), 'x\ny', 'JSON');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesLeituraServidor = () => {
  const config = configTeste();
  const ctx = { plataformas: config.plataformas, colaborador: COLAB_LEITURA, instante: T_LEITURA };
  return rodarSuite('Leitura no servidor: link e registro do navegador (8.0, 8.2, D1)', [
    ['Memed por link: atestado de 1 dia com CID Z00, leitura OK, segue para a agenda', () => {
      const lida = lerDocumentoDoLink({ bytes: bytesDe(MEMED_ATESTADO_FICTICIO), extensao: 'html' }, ctx);
      const c = lida.leitura.campos;
      afirmarIgual(`${lida.leitura.tipo} ${c.dias.valor} ${c.inicio.valor} ${c.cid.valor.join()}`, 'atestado 1 2027-01-05 Z00', 'leitura');
      afirmarIgual(`${lida.leitura.paciente.nome} ${lida.leitura.paciente.cpf}`, 'confere confere', 'paciente');
      const plano = planejarEnvioDoLink(lida);
      afirmarIgual(`${plano.evento}|${plano.extras.situacaoLeitura}|${plano.extras.tipoServidor}`, `${EVENTOS_CASO.ENVIAR_LINK_ATESTADO}|OK|atestado`, 'plano');
    }],
    ['Declaração da Memed por link: barrada pelo servidor, embora comece com "Declaro" como o atestado', () => {
      const lida = lerDocumentoDoLink({ bytes: bytesDe(MEMED_DECLARACAO_FICTICIA), extensao: 'html' }, ctx);
      afirmarIgual(`${lida.leitura.tipo}|${lida.declaracaoSegura}`, 'declaracao|true', 'segura');
      const plano = planejarEnvioDoLink(lida);
      afirmarIgual(plano.evento, EVENTOS_CASO.ENVIAR_LINK_DECLARACAO, 'barrada');
      const { caso } = aplicarEvento(null, { tipo: plano.evento, novo: { id: 'k1', ...plano.extras } }, { papel: PAPEL_SISTEMA, quem: 'leitura do link' }, T_LEITURA);
      afirmarIgual(caso.situacao, SITUACOES_CASO.DECLARACAO, 'situação');
      afirmarLanca(() => aplicarEvento(null, { tipo: plano.evento, novo: {} }, { papel: 'COLABORADOR', quem: 'x' }, T_LEITURA), ehCodigo(CODIGOS_ERRO.TRANSICAO_INVALIDA), 'só o servidor barra');
    }],
    ['PDF, casca sem texto ou JSON ilegível pelo link: leitura pendente para a médica, segue como atestado', () => {
      ['pdf', 'html', 'json'].forEach((extensao) => {
        const corpo = extensao === 'html' ? '<html><body><div id=root></div><script>x()</script></body></html>' : '%PDF-1.7 {nada';
        const lida = lerDocumentoDoLink({ bytes: bytesDe(corpo), extensao }, ctx);
        afirmarIgual(lida.lida, false, extensao);
        afirmarIgual(planejarEnvioDoLink(lida).evento, EVENTOS_CASO.ENVIAR_LINK_ATESTADO, `${extensao}: atestado`);
      });
    }],
    ['Registro do navegador: campo fora do formato vira "não lido"; fim recalculado; plataforma desconhecida sai', () => {
      const campo = (valor) => ({ valor, metodo: 'ocr', confianca: 55 });
      const r = lerRegistroLeitura({
        sha256: 'a'.repeat(64),
        leitura: {
          plataforma: 'outra',
          tipo: 'atestado',
          paginas: [{ tipo: 'atestado', metodo: 'ocr', confianca: 55 }],
          metodo: 'ocr',
          campos: {
            cid: campo(['j11', '<script>', 'CA40.Z']), dias: campo(2), inicio: campo('2027-01-04'), fim: campo('2030-01-01'),
            emissao: campo('1999-01-01'), emissor: campo({ nome: '<b>x</b>', registroTipo: 'CRM', registro: '12a', uf: 'XX' }),
          },
          paciente: { nome: FICTICIO.PACIENTE, cpfSha256: 'nao-hex' },
        },
      }, { plataformas: config.plataformas, instante: T_LEITURA });
      const c = r.leitura.campos;
      afirmarIgual(c.cid.valor.join(), 'J11,CA40.Z', 'CIDs válidos');
      afirmarIgual(`${c.inicio.valor} ${c.fim.valor}`, '2027-01-04 2027-01-05', 'fim pelo início e dias');
      afirmarIgual(c.emissao.valor, null, 'data fora da janela');
      afirmarIgual(c.emissor.valor, null, 'emissor inválido');
      afirmarIgual(`${r.leitura.plataforma}|${c.dias.metodo}|${c.dias.confianca}`, '|ocr|55', 'plataforma e confiança');
      afirmarIgual(compararPaciente(r.paciente, COLAB_LEITURA).cpf, 'nao_lido', 'hash inválido');
    }],
    ['Registro do navegador: formato errado é recusado; falha relatada vira leitura "FALHA"', () => {
      const recusa = ehCodigo(CODIGOS_ERRO.REQUISICAO_INVALIDA);
      [{}, { sha256: 'x' }, { sha256: 'a'.repeat(64) }, { sha256: 'a'.repeat(64), falha: 'minúscula' }]
        .forEach((d, i) => afirmarLanca(() => lerRegistroLeitura(d, { plataformas: config.plataformas, instante: T_LEITURA }), recusa, `recusado ${i}`));
      const f = lerRegistroLeitura({ sha256: 'b'.repeat(64), falha: 'PDF_CORRUPT' }, { plataformas: config.plataformas, instante: T_LEITURA });
      const caso = casoComLeitura({ ...casoVazio({ indicioTipo: 'declaracao' }), versao: 1 }, f, null, {
        autenticidade: 'NAO_CONFERIDO', motivo: 'm', camadas: {}, novaTentativa: false,
      }, T_LEITURA);
      afirmarIgual(`${caso.situacaoLeitura}|${caso.leitura.falha}|${caso.indicioTipo}|${caso.versao}`, 'FALHA|PDF_CORRUPT|declaracao|2', 'falha');
    }],
    ['Paciente: CPF e nascimento comparados pelo SHA-256, nome com o do meio abreviado; nada disso é gravado', () => {
      const p = compararPaciente({ nome: 'Marina T. Alves', cpfSha256: sha256Hex(FICTICIO.CPF), nascimentoSha256: sha256Hex('1990-03-16') }, COLAB_LEITURA);
      afirmarIgual(`${p.nome} ${p.cpf} ${p.nascimento}`, 'confere confere difere', 'comparação');
      const lida = lerDocumentoDoLink({ bytes: bytesDe(MEMED_ATESTADO_FICTICIO), extensao: 'html' }, ctx);
      afirmarIgual(JSON.stringify(lida.leitura).includes(FICTICIO.CPF), false, 'sem CPF na leitura gravada');
    }],
    ['Indício: o tipo lido só preenche o indício quando o envio não trouxe um (nunca muda a situação)', () => {
      const r = lerRegistroLeitura({ sha256: 'c'.repeat(64), leitura: { tipo: 'declaracao', campos: {} } }, { plataformas: config.plataformas, instante: T_LEITURA });
      const aut = {
        autenticidade: 'NAO_CONFERIDO', motivo: '', camadas: {}, novaTentativa: false,
      };
      const base = { ...casoVazio({ situacao: SITUACOES_CASO.PENDENTE }), versao: 1 };
      afirmarIgual(casoComLeitura(base, r, null, aut, T_LEITURA).indicioTipo, 'declaracao', 'sem indício');
      const novo = casoComLeitura({ ...base, indicioTipo: 'atestado' }, r, null, aut, T_LEITURA);
      afirmarIgual(`${novo.indicioTipo}|${novo.situacao}`, `atestado|${SITUACOES_CASO.PENDENTE}`, 'com indício');
    }],
    ['Caso da leitura: só o PDF da própria pessoa com o mesmo arquivo e leitura pendente', () => {
      const casos = [
        { ...casoVazio({ id: 'k1', origem: 'PDF', sha256: 'f'.repeat(64), situacaoLeitura: 'OK', enviadoEm: 1 }), linha: 2 },
        { ...casoVazio({ id: 'k2', origem: 'LINK', sha256: 'f'.repeat(64), enviadoEm: 2 }), linha: 3 },
        { ...casoVazio({ id: 'k3', origem: 'PDF', sha256: 'f'.repeat(64), enviadoEm: 3 }), linha: 4 },
      ];
      afirmarIgual((casoComLeituraPendente(casos, 'f'.repeat(64)) || {}).id, 'k3', 'pendente');
      afirmarIgual(casoComLeituraPendente(casos, 'e'.repeat(64)), undefined, 'outro arquivo');
    }],
    ['Chaves de busca: só da aba Plataformas e só dígitos; o mesmo token do PDF repete o envio', () => {
      const ch = lerChavesDeBusca({ plataforma: 'MEVO', token: FICTICIO.TOKEN, codigo: FICTICIO.CODIGO }, config.plataformas);
      afirmarIgual(`${ch.plataforma}|${ch.token}|${ch.codigo}`, `mevo|${FICTICIO.TOKEN}|${FICTICIO.CODIGO}`, 'aceitas');
      afirmarIgual(lerChavesDeBusca({ plataforma: 'x', token: '1' }, config.plataformas).plataforma, '', 'desconhecida');
      const situacao = { casos: [{ situacao: SITUACOES_CASO.AGENDADO, sha256: 'a', hashCodigo: hashDoToken(ch) }], agendamentos: [] };
      afirmarIgual(Boolean(envioRepetido(situacao, { sha256: 'b', hashCodigo: hashDoToken(ch) })), true, 'mesmo token');
      afirmarIgual(Boolean(envioRepetido(situacao, { sha256: 'a', hashCodigo: '' })), true, 'mesmo arquivo sem token');
    }],
  ]);
};

/** @returns {ResultadoCaso[]} */
const testesAutenticidade = () => rodarSuite('Autenticidade (8.2, D2)', [
  ['Assinatura: presente e cobrindo o arquivo; alterada depois de assinar; ausente', () => {
    const corpo = '%PDF-1.7 /Type /Sig /SubFilter /PBAD.PAdES /ByteRange [0 100 200 50] fim';
    afirmarIgual(JSON.stringify(analisarAssinaturaNoConteudo(corpo, 250)), '{"resultado":"PRESENTE","cobreTudo":true,"subfiltro":"PBAD.PAdES"}', 'cobre');
    afirmarIgual(analisarAssinaturaNoConteudo(corpo, 400).cobreTudo, false, 'bytes depois da assinatura');
    afirmarIgual(analisarAssinaturaNoConteudo('%PDF-1.4 sem nada', 20).resultado, 'AUSENTE', 'ausente');
    afirmarIgual(analisarAssinaturaPdf(bytesDe(corpo)).resultado, 'PRESENTE', 'pelos bytes');
  }],
  ['Validação na plataforma: código recusado e documento inexistente divergem; fora do ar tenta de novo', () => {
    afirmarIgual(decidirRespostaValidacao(401, '').camada.resultado, 'DIVERGENTE', '401');
    afirmarIgual(decidirRespostaValidacao(404, '').camada.resultado, 'DIVERGENTE', '404');
    ['0', '429', '503'].forEach((s) => afirmarIgual(decidirRespostaValidacao(Number(s), '').camada.resultado, 'INDISPONIVEL', s));
    afirmarIgual(decidirRespostaValidacao(200, 'não é json').camada.resultado, 'NAO_CONFERIDO', 'formato');
    afirmarIgual(decidirRespostaValidacao(200, '{"prescription":{"signatureFiles":[]}}').camada.resultado, 'NAO_CONFERIDO', 'sem arquivo');
    const ok = decidirRespostaValidacao(200, '{"version":"1","prescription":{"signatureFiles":[{"url":"https://arquivos.exemplo.com/a.pdf"}]}}');
    afirmarIgual(`${ok.camada.resultado}|${ok.arquivoUrl}`, 'OK|https://arquivos.exemplo.com/a.pdf', 'arquivo');
    afirmarIgual(decidirArquivoValidacao('abc', 'abc').resultado, 'OK', 'mesmo arquivo');
    afirmarIgual(decidirArquivoValidacao('abc', 'abd').resultado, 'DIVERGENTE', 'outro arquivo');
    afirmarIgual(hostDaUrl('https://user@evil.com/x'), '', 'sem usuário no endereço');
  }],
  ['Coerência: paciente diferente e documento de outra pessoa divergem; emissão e registro só alertam', () => {
    const leitura = { tipo: 'atestado', registroConfere: false, campos: { emissao: { valor: '2027-01-09' }, emissor: { valor: { nome: 'X', registro: '' } } } };
    const ok = { nome: 'confere', cpf: 'confere', nascimento: 'nao_lido' };
    const c1 = coerenciaDoDocumento({ leitura, paciente: ok, enviadoEm: T_LEITURA, deOutraPessoa: false });
    afirmarIgual(`${c1.resultado}|${c1.itens.length}`, 'ALERTA|3', 'alertas');
    const c2 = coerenciaDoDocumento({ leitura, paciente: { ...ok, cpf: 'difere' }, enviadoEm: T_LEITURA, deOutraPessoa: true });
    afirmarIgual(c2.resultado, 'DIVERGENTE', 'divergente');
    const antiga = { ...leitura, registroConfere: true, campos: { emissao: { valor: '2026-11-01' }, emissor: { valor: { registro: '1' } } } };
    afirmarIgual(coerenciaDoDocumento({ leitura: antiga, paciente: ok, enviadoEm: T_LEITURA, deOutraPessoa: false }).itens[0].texto, 'emissão mais de 30 dias antes do envio', 'antiga');
    afirmarIgual(coerenciaDoDocumento({ leitura: null, paciente: null, enviadoEm: T_LEITURA, deOutraPessoa: false }).resultado, 'NAO_LIDO', 'sem leitura');
  }],
  ['Resultado: plataforma confirma → CONFERIDO; papel → NAO_CONFERIDO sem suspeita; nunca recusa', () => {
    const ass = (resultado, cobreTudo = true) => ({ resultado, cobreTudo, subfiltro: '' });
    const coer = { resultado: 'OK', itens: [] };
    const r = (assinatura, plataforma, coerencia = coer) => combinarAutenticidade({ assinatura, plataforma, coerencia });
    afirmarIgual(r(ass('PRESENTE'), { resultado: 'OK', motivo: 'ok' }).autenticidade, 'CONFERIDO', 'conferido');
    const papel = r(ass('AUSENTE'), { resultado: 'NAO_SE_APLICA', motivo: '' });
    afirmarIgual(`${papel.autenticidade}|${papel.motivo}`, 'NAO_CONFERIDO|sem assinatura digital (papel ou PDF comum)', 'papel');
    afirmarIgual(r(ass('PRESENTE'), { resultado: 'NAO_SE_APLICA', motivo: '' }).motivo, 'assinatura digital presente, sem verificação automática (a médica confere)', 'assinado sem verificação');
    afirmarIgual(r(ass('PRESENTE', false), { resultado: 'OK', motivo: '' }).autenticidade, 'DIVERGENTE', 'alterado depois de assinar');
    afirmarIgual(/nova tentativa/.test(r(ass('PRESENTE'), { resultado: 'INDISPONIVEL', motivo: 'fora' }).motivo), true, 'fora do ar não diverge');
    afirmarIgual(r(ass('AUSENTE'), { resultado: 'OK', motivo: '' }, { resultado: 'DIVERGENTE', itens: [{ texto: 'x', grave: true }] }).autenticidade, 'DIVERGENTE', 'coerência');
    afirmarIgual(autenticidadeInicial(ass('PRESENTE')).motivo, 'aguardando a leitura do documento', 'inicial');
  }],
]);

/** @returns {ResultadoCaso[]} */
const testesMedicosMediquo = () => {
  const { medicos, avisos } = lerMedicosConfig([
    ['Paulo Ficticio Ramos', 'CRM-SP 123.456'], ['Ana Exemplo Pereira', '7654'], ['', ''], ['Sem Numero', 'CRM'], ['', '1'],
  ]);
  const r = (emissor) => {
    const x = REGRAS_ATESTADO.emitidoPorMedicoMediquo(emissor, medicos);
    return `${x.resultado}${x.porNome ? ' (pelo nome)' : ''}`;
  };
  return rodarSuite('Emitido por médico da MediQuo? (8.3)', [
    ['Aba: CRM com ou sem UF e pontuação; linha sem número ou sem nome fica de fora, com aviso', () => {
      afirmarIgual(medicos.map((m) => `${m.crm}/${m.uf}`).join(), '123456/SP,7654/', 'médicos');
      afirmarIgual(avisos.length, 2, 'avisos');
    }],
    ['Pelo CRM: Sim (UF igual ou ausente numa ponta); Não com outra UF ou outro número', () => {
      afirmarIgual(r({ nome: '', registroTipo: 'CRM', registro: '123456', uf: 'SP' }), 'SIM', 'mesmo CRM');
      afirmarIgual(r({ nome: '', registroTipo: 'CRM', registro: '0123456', uf: '' }), 'SIM', 'sem UF no documento');
      afirmarIgual(r({ nome: '', registroTipo: 'CRM', registro: '123456', uf: 'MG' }), 'NAO', 'outra UF');
      afirmarIgual(r({ nome: 'Paulo Ficticio Ramos', registroTipo: 'CRM', registro: '999', uf: 'SP' }), 'NAO', 'CRM vale mais que o nome');
    }],
    ['Sem CRM (Memed): pelo nome completo; médico não lido nunca vira "Não"; CRO sai "Não"', () => {
      afirmarIgual(r({ nome: 'Dra. Ana Exemplo Pereira', registroTipo: '', registro: '', uf: '' }), 'SIM (pelo nome)', 'pelo nome');
      afirmarIgual(r({ nome: 'Outra Pessoa', registroTipo: '', registro: '', uf: '' }), 'NAO', 'outro médico');
      afirmarIgual(r(null), 'NAO_IDENTIFICADO', 'não lido');
      afirmarIgual(r({ nome: '', registroTipo: 'CRO', registro: '123456', uf: 'SP' }), 'NAO', 'dentista');
    }],
    ['Na lista: o emissor corrigido pela médica vale no lugar do lido', () => {
      const config = { medicos };
      const lido = { leitura: { campos: { emissor: { valor: { nome: '', registroTipo: 'CRM', registro: '1', uf: '' } } } }, correcao: null };
      afirmarIgual(emitidoPorMediquoDoCaso(config, lido), 'Não', 'lido');
      afirmarIgual(emitidoPorMediquoDoCaso(config, { ...lido, correcao: { emissor: { nome: 'Ana Exemplo Pereira', registroTipo: '', registro: '', uf: '' } } }), 'Sim (pelo nome)', 'corrigido');
    }],
  ]);
};

/**
 * Todas as suítes do Incremento 5.
 * @returns {ResultadoCaso[]}
 */
const testesIncremento5 = () => [
  ...testesLeituraTipo(), ...testesLeituraCampos(), ...testesLeituraServidor(), ...testesAutenticidade(), ...testesMedicosMediquo(),
];
