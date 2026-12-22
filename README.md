# Gestão de atestados · MediQuo

Webapp de gestão de absenteísmo: o colaborador envia o atestado e agenda uma consulta de acompanhamento com a médica do trabalho; a médica emite um parecer; o RH/DP acompanha. Backend em Google Apps Script (planilhas e Drive), frontend estático na Vercel.

**Versão:** backend `0.1.0` (`apps-script/84_Versao.gs`) · frontend `0.1.0` (`assets/js/config/app.js`). As duas mudam juntas a cada entrega.

**Estado:** Incremento 0 (fundação): logs em camadas e `log.cliente`, versão, instalação, atualização, verificação, testes, menu, pausas, página `/teste/` e diagnóstico das integrações. Ainda não há login nem telas de uso.

- Como configurar: [`CONFIGURACAO.md`](CONFIGURACAO.md)
- Como testar: [`TESTE.md`](TESTE.md)

---

## Estrutura

```
index.html              Página neutra MediQuo, sem login
teste/index.html        Testes do navegador (sem login, sem API, só dados fictícios)
vercel.json             CSP, noindex e cabeçalhos de segurança
assets/css/style.css    Componentes e tema MediQuo (os temas das empresas vêm da API)
assets/img/             Só a logo MediQuo
assets/js/config/       Configuração pública (URL do Web App, versão). Sem segredos
assets/js/core/         Genéricos: logger, erros, retry, ID de correlação
assets/js/api/          Cliente do Web App e envio do log.cliente
assets/js/teste/        Executor e suítes da página /teste/
apps-script/            Backend: arquivos .gs colados no projeto vinculado à planilha de configuração
```

| Faixa | Arquivos `.gs` (Incremento 0) |
|---|---|
| 00–09 Base | 00_Config, 01_Cache, 02_Lock, 03_Http, 04_Erros, 05_Texto, 06_Cripto, 07_ModoTeste, 08_Estado, 09_Escopo |
| 30–35 Casos | 35_Plataformas (reconhecimento de links) |
| 50–54 Agenda | 51_AgendaZap |
| 70–72 Logs | 70_LogNegocio, 71_LogTecnico, 72_LogCliente |
| 80–84 Operação | 80_Gatilhos, 81_Menu, 82_Instalacao, 83_Verificacao, 84_Versao |
| 90–94 Testes e suporte | 90_Testes, 91_TestesIntegracao, 93_Diagnostico, 94_Cid11 |

O navegador chama o Web App direto (sem funções nem segredos na Vercel). Toda leitura e escrita das regras de negócio passa por `09_Escopo.gs`, que exige o escopo (uma empresa ou todas) vindo da sessão no servidor.

### Logs

Todas as camadas se ligam pelo **ID de correlação**, gerado no navegador a cada ação. Toda mensagem de erro mostra os 8 primeiros caracteres dele.

| Camada | Onde | O que entra |
|---|---|---|
| Negócio | Planilha de logs do ano, aba **Eventos** | Um registro por evento (com empresa, papel, quem, CPF) |
| Integrações | Mesma planilha, aba **Integracoes** | Eventos e falhas de AgendaZap, plataformas e OMS |
| Falhas | Mesma planilha, aba **Falhas** | Falhas do servidor e do navegador (via `log.cliente`) |
| Técnico | Execuções do Apps Script (Cloud Logging) | Início e fim de toda ação, toda chamada externa, resumo de cada gatilho, pilha de erro |

Nunca entram em log: CID, texto do atestado, data de nascimento, token de sessão, link, `hash`, token ou código de acesso de atestado.

---

## Origem do código copiado do Portal de NF

Nada aqui importa ou referencia o `nf-mediquo` em tempo de execução: o código foi copiado e cada produto evolui sozinho. Esta tabela diz quando uma correção num lado interessa ao outro.

| Arquivo | Origem (`nf-mediquo/`) | O que mudou |
|---|---|---|
| `apps-script/appsscript.json` | `apps-script/appsscript.json` | nada |
| `apps-script/00_Config.gs` | `apps-script/00_Config.gs` | abas e chaves deste produto, IDs por modo, logs por ano, códigos de endereço |
| `apps-script/01_Cache.gs` | `apps-script/01_Cache.gs` | `getAll`/`putAll`, valor comprimido em partes e versionado |
| `apps-script/02_Lock.gs` | `apps-script/02_Lock.gs` | erro `ErroApp` |
| `apps-script/03_Http.gs` | `apps-script/03_Http.gs` | ações deste produto, versão no ping, papel e empresa no log |
| `apps-script/04_Erros.gs` | `apps-script/04_Erros.gs` | `ErroApp` e códigos deste produto |
| `apps-script/05_Texto.gs` | `apps-script/05_Texto.gs` | celular com WhatsApp, CPF, datas no fuso |
| `apps-script/06_Cripto.gs` | `apps-script/06_Cripto.gs` | SHA-256 e HMAC pelo `Utilities` nativo; sem PBKDF2/AES (sem pacote cifrado) |
| `apps-script/07_ModoTeste.gs` | `apps-script/07_ModoTeste.gs` | troca de IDs em vez de prefixo de chave |
| `apps-script/08_Estado.gs` | `apps-script/08_Estado.gs` | abas deste produto, empresa sempre na coluna B |
| `apps-script/51_AgendaZap.gs` | `apps-script/51_AgendaZap.gs` | PATCH, novas tentativas, formulário por serviço, sem `cpfFicticio` |
| `apps-script/70_LogNegocio.gs` | `apps-script/70_LogNegocio.gs` | abas Eventos, Integracoes e Falhas numa planilha por ano |
| `apps-script/71_LogTecnico.gs` | `apps-script/71_LogTecnico.gs` | nada |
| `apps-script/80_Gatilhos.gs` | `apps-script/80_Gatilhos.gs` | lista única de gatilhos e sincronização |
| `apps-script/81_Menu.gs` | `apps-script/81_Menu.gs` | itens deste produto |
| `apps-script/82_Instalacao.gs` | `apps-script/82_Instalacao.gs` | estrutura deste produto, `atualizarSistema` |
| `apps-script/90_Testes.gs` | `apps-script/90_Testes.gs` | suítes deste produto, `executarTestes` |
| `assets/js/core/errors.js` | `assets/js/core/errors.js` | nada |
| `assets/js/core/retry.js` | `assets/js/core/retry.js` | nada |
| `assets/js/core/logger.js` | `assets/js/core/logger.js` | falhas vão ao `log.cliente`, só com campos fixos |
| `assets/js/api/api-client.js` | `assets/js/portal/api-client.js` | ID de correlação na resposta e no erro, modo silencioso, limite do corpo |
| `assets/js/config/app.js` | `assets/js/config/portal.js` | versão do frontend e limite do corpo |
| `vercel.json` | `vercel.json` | CSP sem jsDelivr (ainda não usado), `X-Robots-Tag` |

---

## Deploy

1. **Backend:** ver [`CONFIGURACAO.md`](CONFIGURACAO.md).
2. **Frontend (Vercel):** Add New → Project → Import este repositório. Framework Preset: **Other**, sem build command e sem output directory. Os cabeçalhos vêm do `vercel.json`. A pasta `apps-script/` e os `.md` ficam fora do deploy (`.vercelignore`).

Diagnóstico no navegador: acrescente `?debug=1` à URL para logs detalhados no console (dígitos longos mascarados).

## Segurança

- CSP restritiva (`default-src 'none'`, sem script ou estilo embutido), `frame-ancestors 'none'`, `noindex` em todas as páginas.
- Texto vindo de fora só entra no DOM por `textContent`.
- Segredos (token do AgendaZap, credenciais da OMS, `PEPPER_CODIGO`) só nas Script Properties do Apps Script.
- Nomes, logos e temas das empresas, nome da médica e dados reais não entram no repositório: vêm da planilha de configuração e do Drive.
