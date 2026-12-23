/**
 * @file Dados fictícios da tela da médica (Incremento 6): listas do painel no formato de `saude.painel`
 * e a assinatura de teste.
 *
 * `pdfs/assinado-ficticio.pdf` é um atestado fictício assinado (CMS destacado, com `signingTime`) por
 * um certificado de teste emitido por uma AC raiz fictícia ("AC Raiz Ficticia de Teste"), criada só
 * para os testes: não é da ICP-Brasil. O certificado da raiz e o resumo SHA-256 dele ficam aqui, para a
 * suíte injetar a raiz como aceita. Nenhum dado real.
 */

/** Certificado (DER em base64) da AC raiz fictícia de teste. */
export const RAIZ_FICTICIA_B64 = 'MIIDhzCCAm+gAwIBAgIUNRRFtGfDK+4YnEjhjSqVQynVje4wDQYJKoZIhvcNAQELBQAwSjELMAkGA1UEBhMCQlIxFzAVBgNVBAoMDlRlc3RlIEZpY3RpY2lvMSIwIAYDVQQDDBlBQyBSYWl6IEZpY3RpY2lhIGRlIFRlc3RlMCAXDTI2MTIyMzAzMDQxNloYDzIxMjYxMTI5MDMwNDE2WjBKMQswCQYDVQQGEwJCUjEXMBUGA1UECgwOVGVzdGUgRmljdGljaW8xIjAgBgNVBAMMGUFDIFJhaXogRmljdGljaWEgZGUgVGVzdGUwggEiMA0GCSqGSIb3DQEBAQUAA4IBDwAwggEKAoIBAQDo5nGfw7aW4xBWXaiA8tt2d/wA8QxXcy0//2Pu1rXGN1dezW230ra5kkuZSv9N4NYfOHJSYLKYtqzSu0OhqqPZF53ZssTSM9y9cwAbwh5jUuKPMKYxQEexvqatkYFnKIcdVoSP9ZIsSTQT3aEbDOMnnIefM7z2R/D4gQ3O9X9CXeXLB9XVbwLs/lhcGS0eaXK/jnxJXONW/YAtx9U7Q0EzAnNXCzYfP6w+QHAPrrNYf9BCo9Qea4vIVyBm6zJq1RBHDZbLbhHd/xnnOlvEBDzNajQ4NUeiMNfmvLU53XnqArF0N361ETFIpPV46w8AqgrVVMO5epwyqk9ikpHcWeN3AgMBAAGjYzBhMB0GA1UdDgQWBBTbYBZAIIf2TM2WCHIyigAje2MqUjAfBgNVHSMEGDAWgBTbYBZAIIf2TM2WCHIyigAje2MqUjAPBgNVHRMBAf8EBTADAQH/MA4GA1UdDwEB/wQEAwIBBjANBgkqhkiG9w0BAQsFAAOCAQEAlkOwyUK8b1bIAfBJ7ei5qk0WBPWt/PBadbm5MVds84+F3mSTVqn39lXHRezwPwKUVRcGdLI3bFzwFaMmmSbKMCpwAhD9g0eELpBLTXNL/akzcKR5+0NcRM9XNo3afxTrwdcevlQwIHBw0QlXYoyQP+6owJKuxFARBOojOF1yZ6yegAIAYbtSF9Q1lOHr/rXRtX4IzeSUwwgz0mV7ZN9RA0Mhpp3byY0seGRdVZeorRB3QaeXuq2ksLKek84QVam7m/7Dt5FVMtBdfnv+mT92u+97Pu3eVC30ntgyUwIdOZkf6K0qK7tdQ58lsTZ1wIlnPi7kQ4DiqfNVwmmTNCjL/w==';

/** SHA-256 do certificado da raiz fictícia. */
export const RAIZ_FICTICIA_SHA256 = '7dfa41a160b9a73544496721b7322a31609b2244f93db3f99a5225c9eae53e16';

/** PDF fictício assinado. */
export const PDF_ASSINADO = '/assets/js/teste/pdfs/assinado-ficticio.pdf';

/** Terça, 05/01/2027, 10:05 em São Paulo. */
export const AGORA_SAUDE = Date.UTC(2027, 0, 5, 13, 5);

/**
 * Valor lido (ou corrigido) no formato da lista.
 * @param {unknown} valor
 * @param {boolean} [corrigido]
 * @returns {{valor: unknown, corrigido: boolean}}
 */
const v = (valor, corrigido = false) => ({ valor, corrigido });

/**
 * Caso da lista com padrões.
 * @param {Record<string, unknown>} c
 * @returns {Record<string, unknown>}
 */
export const casoLista = (c) => ({
  id: 'k1',
  colaborador: 'c1',
  situacao: 'AGENDADO',
  origem: 'PDF',
  plataforma: '',
  enviadoEm: Date.UTC(2027, 0, 4, 11),
  indicio: 'atestado',
  tipoLido: 'atestado',
  tipoConfirmado: '',
  leitura: 'OK',
  cid: v(['M54.5']),
  dias: v(3),
  inicio: v('2027-01-04'),
  fim: v('2027-01-06'),
  emissao: v('2027-01-04'),
  emissor: v({ nome: 'PAULO FICTICIO RAMOS', registro: 'CRM 123456/SP' }),
  autenticidade: 'NAO_CONFERIDO',
  motivoAutenticidade: 'sem assinatura digital (papel ou PDF comum)',
  origemAutenticidade: 'AUTO',
  emitidoMediquo: 'Não',
  primeiroAgendamentoEm: Date.UTC(2027, 0, 4, 11, 5),
  consultaRealizadaEm: null,
  faltas: 0,
  cancelamentos: 0,
  conflito: false,
  consulta: { dataHora: '2027-01-05 14:00', situacao: 'ATIVO' },
  ultimoAgendamento: 'ATIVO',
  lembretes: 0,
  parecer: null,
  encerramento: null,
  alertas: [],
  versao: 3,
  ...c,
});

/** Listas fictícias de duas empresas, como vêm de `saude.painel`. */
export const LISTAS_FICTICIAS = Object.freeze([
  {
    v: 1,
    empresa: { id: 'empresa-a', nome: 'Empresa A' },
    unidades: ['Centro', 'Norte'],
    desde: Date.UTC(2026, 0, 1, 3),
    colaboradores: [
      {
        id: 'c1', nome: 'Marina Alves', unidade: 'Centro', ativo: true, idade: 36, telefone: '(34) 99775-8727',
      },
      {
        id: 'c2', nome: 'Bruno Teles', unidade: 'Centro', ativo: true, idade: 41, telefone: '(34) 99775-8728',
      },
      {
        id: 'c4', nome: 'Carla Nunes', unidade: 'Norte', ativo: true, idade: 29, telefone: '(34) 99775-8730',
      },
    ],
    casos: [
      casoLista({ id: 'k1', colaborador: 'c1' }),
      casoLista({
        id: 'k2', colaborador: 'c2', situacao: 'PENDENTE_AGENDAMENTO', consulta: null, ultimoAgendamento: 'FALTOU', faltas: 1, lembretes: 2, enviadoEm: Date.UTC(2026, 11, 30, 12),
      }),
      casoLista({
        id: 'k3', colaborador: 'c1', situacao: 'AGENDADO', consulta: { dataHora: '2027-01-04 09:30', situacao: 'REALIZADO' }, enviadoEm: Date.UTC(2026, 11, 28, 12), dias: v(null), inicio: v(null), fim: v(null), leitura: 'PENDENTE', tipoLido: '', indicio: '', alertas: ['Leitura pendente'],
      }),
    ],
  },
  {
    v: 1,
    empresa: { id: 'empresa-b', nome: 'Empresa B' },
    unidades: ['Matriz'],
    desde: Date.UTC(2026, 0, 1, 3),
    colaboradores: [{
      id: 'c1', nome: 'Sofia Kraus', unidade: 'Matriz', ativo: true, idade: 27, telefone: '(51) 99775-8729',
    }],
    casos: [
      casoLista({
        id: 'k9', colaborador: 'c1', indicio: 'declaracao', tipoLido: '', consulta: { dataHora: '2027-01-05 09:30', situacao: 'ATIVO' }, autenticidade: 'DIVERGENTE',
      }),
      casoLista({
        id: 'k8', colaborador: 'c1', situacao: 'CONCLUIDO', consulta: { dataHora: '2026-12-10 10:00', situacao: 'REALIZADO' }, parecer: { numero: '2026-0004', versao: 1, emitidoEm: Date.UTC(2026, 11, 10, 15) }, enviadoEm: Date.UTC(2026, 11, 9, 12), cid: v(null, true),
      }),
    ],
  },
]);
