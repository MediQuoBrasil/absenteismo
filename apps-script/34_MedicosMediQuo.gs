/**
 * @file "Emitido por médico da MediQuo?" (prompt 8.3): aba Médicos MediQuo da configuração.
 *
 * A aba (A nome completo, B CRM, com ou sem UF e pontuação) é lida junto com a configuração e fica
 * no mesmo cache (`cfg`, escopo Script, 6 h, limpo quando a configuração muda: instalar, "Recarregar
 * configuração" e o onChange da planilha). A especificação previa uma chave `med` própria; juntar à
 * configuração dá a mesma invalidação com uma leitura a menos. A lista nunca vai para o navegador:
 * o servidor devolve só o resultado, calculado ao montar a lista (Incrementos 6 e 7), nunca gravado,
 * para a correção da médica ou uma mudança na aba valerem na hora.
 *
 * A comparação é a de `REGRAS_ATESTADO.emitidoPorMedicoMediquo`: pelo CRM quando lido (na Mevo, dos
 * metadados), senão pelo nome completo; médico não lido → "Não identificado"; CRO → "Não".
 */

/**
 * Médicos da aba (pura). Linha sem nome e sem CRM é ignorada; CRM sem dígitos fica de fora, com aviso.
 * Sem a aba lida (`undefined`, só nos testes), nenhum médico.
 * @param {Array<Array<string>>|undefined} linhas
 * @returns {{medicos: MedicoMediquo[], avisos: string[]}}
 */
const lerMedicosConfig = (linhas) => (linhas || []).reduce((acc, linha, i) => {
  const nome = normalizarEspacos(linha[0]);
  const crmBruto = normalizarEspacos(linha[1]);
  if (nome === '' && crmBruto === '') return acc;
  const crm = REGRAS_ATESTADO.normalizarCrm(crmBruto);
  if (!/^\d{1,8}$/.test(crm.numero) || nome === '') {
    acc.avisos.push(`${ABAS_CONFIG.MEDICOS} linha ${i + 2}: ${nome === '' ? 'sem nome' : 'CRM sem número'} (médico ignorado)`);
    return acc;
  }
  acc.medicos.push({ nome: nome.slice(0, 120), crm: crm.numero, uf: crm.uf });
  return acc;
}, { medicos: [], avisos: [] });

/**
 * Emissor que vale para um caso: o corrigido pela médica, se houver, senão o lido.
 * @param {Caso} caso
 * @returns {Emissor|null}
 */
const emissorDoCaso = (caso) => {
  const corrigido = caso.correcao && caso.correcao.emissor;
  if (corrigido && typeof corrigido === 'object') return /** @type {Emissor} */ (corrigido);
  const lido = caso.leitura && caso.leitura.campos && caso.leitura.campos.emissor;
  return lido && lido.valor ? /** @type {Emissor} */ (lido.valor) : null;
};

/**
 * "Emitido por médico da MediQuo?" de um caso, como aparece na lista: 'Sim', 'Sim (pelo nome)',
 * 'Não' ou 'Não identificado'.
 * @param {ConfigSistema} config
 * @param {Caso} caso
 * @returns {string}
 */
const emitidoPorMediquoDoCaso = (config, caso) => {
  const r = REGRAS_ATESTADO.emitidoPorMedicoMediquo(emissorDoCaso(caso), config.medicos || []);
  if (r.resultado === 'SIM') return r.porNome ? 'Sim (pelo nome)' : 'Sim';
  return r.resultado === 'NAO' ? 'Não' : 'Não identificado';
};
