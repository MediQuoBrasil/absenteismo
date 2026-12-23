/**
 * @file Capítulo da CID-11 de um código lido (CID-10 ou CID-11) e a categoria-raiz (prompt 6.5 e 8.4;
 * D8), puro, para o dashboard ("Principais motivos" e "Atenção ao INSS").
 *
 * CID-11: o capítulo sai do primeiro caractere do código-tronco (`CA40.Z` → capítulo 12). CID-10:
 * correspondência por faixa de códigos com os capítulos da CID-11 (ex.: `J11` → 12, `M54.5` → 15),
 * aproximada no nível do capítulo, até a tabela estática de correspondência da OMS (D6) existir.
 * A raiz é o código antes do ponto (D8): `CA40.Z` → `CA40`, `M54.5` → `M54`.
 */

/**
 * @typedef {Object} CapituloCid
 * @property {string} curto   Rótulo curto (gráfico).
 * @property {string} titulo  Título do capítulo (dica e tabela).
 */

/** Capítulos da CID-11 (títulos em português, resumidos). */
export const CAPITULOS_CID11 = Object.freeze({
  '01': { curto: 'Infecciosas', titulo: 'Algumas doenças infecciosas ou parasitárias' },
  '02': { curto: 'Neoplasias', titulo: 'Neoplasias' },
  '03': { curto: 'Sangue', titulo: 'Doenças do sangue ou dos órgãos hematopoéticos' },
  '04': { curto: 'Imunológico', titulo: 'Doenças do sistema imunológico' },
  '05': { curto: 'Endócrinas', titulo: 'Doenças endócrinas, nutricionais ou metabólicas' },
  '06': { curto: 'Saúde mental', titulo: 'Transtornos mentais, comportamentais ou do neurodesenvolvimento' },
  '07': { curto: 'Sono', titulo: 'Transtornos do sono-vigília' },
  '08': { curto: 'Sistema nervoso', titulo: 'Doenças do sistema nervoso' },
  '09': { curto: 'Visual', titulo: 'Doenças do sistema visual' },
  10: { curto: 'Ouvido', titulo: 'Doenças do ouvido ou do processo mastoide' },
  11: { curto: 'Circulatório', titulo: 'Doenças do sistema circulatório' },
  12: { curto: 'Respiratório', titulo: 'Doenças do sistema respiratório' },
  13: { curto: 'Digestivo', titulo: 'Doenças do sistema digestivo' },
  14: { curto: 'Pele', titulo: 'Doenças da pele' },
  15: { curto: 'Musculoesquelético', titulo: 'Doenças do sistema musculoesquelético ou do tecido conjuntivo' },
  16: { curto: 'Geniturinário', titulo: 'Doenças do sistema geniturinário' },
  17: { curto: 'Saúde sexual', titulo: 'Condições relacionadas à saúde sexual' },
  18: { curto: 'Gravidez', titulo: 'Gravidez, parto ou puerpério' },
  19: { curto: 'Perinatal', titulo: 'Algumas afecções originadas no período perinatal' },
  20: { curto: 'Desenvolvimento', titulo: 'Anomalias do desenvolvimento' },
  21: { curto: 'Sintomas e sinais', titulo: 'Sintomas, sinais ou achados clínicos não classificados em outra parte' },
  22: { curto: 'Lesões', titulo: 'Lesões, envenenamentos ou outras consequências de causas externas' },
  23: { curto: 'Causas externas', titulo: 'Causas externas de morbidade ou mortalidade' },
  24: { curto: 'Fatores de saúde', titulo: 'Fatores que influenciam o estado de saúde ou o contato com serviços de saúde' },
  25: { curto: 'Códigos especiais', titulo: 'Códigos para propósitos especiais' },
  26: { curto: 'Medicina tradicional', titulo: 'Condições da medicina tradicional' },
});

/** Primeiro caractere do código-tronco da CID-11 → capítulo. */
const CID11_INICIAL = Object.freeze({
  1: '01',
  2: '02',
  3: '03',
  4: '04',
  5: '05',
  6: '06',
  7: '07',
  8: '08',
  9: '09',
  A: '10',
  B: '11',
  C: '12',
  D: '13',
  E: '14',
  F: '15',
  G: '16',
  H: '17',
  J: '18',
  K: '19',
  L: '20',
  M: '21',
  N: '22',
  P: '23',
  Q: '24',
  R: '25',
  S: '26',
});

/**
 * Faixas da CID-10 (letra e número da categoria) → capítulo da CID-11. Primeira que serve, vale.
 * @type {ReadonlyArray<[string, number, number, string]>}
 */
const FAIXAS_CID10 = Object.freeze([
  ['A', 0, 99, '01'], ['B', 0, 99, '01'], ['C', 0, 99, '02'], ['D', 0, 48, '02'], ['D', 50, 79, '03'], ['D', 80, 89, '04'],
  ['E', 0, 99, '05'], ['F', 51, 51, '07'], ['F', 0, 99, '06'], ['G', 47, 47, '07'], ['G', 0, 99, '08'], ['H', 0, 59, '09'],
  ['H', 60, 95, '10'], ['I', 0, 99, '11'], ['J', 0, 99, '12'], ['K', 0, 99, '13'], ['L', 0, 99, '14'], ['M', 0, 99, '15'],
  ['N', 0, 99, '16'], ['O', 0, 99, '18'], ['P', 0, 99, '19'], ['Q', 0, 99, '20'], ['R', 0, 99, '21'], ['S', 0, 99, '22'],
  ['T', 0, 99, '22'], ['V', 0, 99, '23'], ['W', 0, 99, '23'], ['X', 0, 99, '23'], ['Y', 0, 99, '23'], ['Z', 0, 99, '24'],
  ['U', 0, 99, '25'],
]);

/**
 * Categoria-raiz: o código antes do ponto, em maiúsculas (D8).
 * @param {unknown} codigo
 * @returns {string}
 */
export const raizDoCid = (codigo) => String(codigo ?? '').trim().toUpperCase().split('.')[0];

/**
 * Capítulo da CID-11 de um código CID-10 ou CID-11 (`null` se não reconhecido).
 * @param {unknown} codigo
 * @returns {string|null} '01' a '26'.
 */
export const capituloDoCid = (codigo) => {
  const raiz = raizDoCid(codigo);
  if (/^[0-9A-HJ-NP-Z][A-HJ-NP-Z][0-9]/.test(raiz)) return CID11_INICIAL[raiz[0]] || null;
  const cid10 = /^([A-Z])(\d{2})/.exec(raiz);
  if (!cid10) return null;
  const numero = Number(cid10[2]);
  const faixa = FAIXAS_CID10.find(([letra, de, ate]) => letra === cid10[1] && numero >= de && numero <= ate);
  return faixa ? faixa[3] : null;
};
