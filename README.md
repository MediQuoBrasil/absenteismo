# Gestão de atestados · MediQuo

Webapp de gestão de absenteísmo: o colaborador envia o atestado e agenda uma consulta de acompanhamento com a médica do trabalho; a médica emite um parecer; o RH/DP acompanha. Backend em Google Apps Script (planilhas e Drive), frontend estático na Vercel.

**Versão:** backend `1.0.0` (`apps-script/84_Versao.gs`) · frontend `1.0.0` (`assets/js/config/app.js`). As duas mudam juntas a cada entrega.

**Estado:** Incremento 8 (versão 1.0.0, pronta para a virada): revisão de segurança e critérios de aceite finais como testes (isolamento entre empresas conferido pelas próprias ações da API sobre planilhas em memória, respostas do colaborador e do RH, logs sem dado sensível, horário dos lembretes, casos de borda da agenda, retenção, código publicado sem HTML montado por texto), modo teste completo (sessão presa ao modo, reconciliação só com os telefones de teste, fechamento do dia por modo), token recusado pelo AgendaZap tratado como agenda indisponível (nunca conflito de cadastro), lista do painel com 60 dias de folga para as janelas de 60 dias e `conferirProducao()` (menu **Conferir virada para produção**). Incremento 7: painel do RH e do admin (`gestao.painel`): avisos com "Marcar como resolvido", dashboard com todos os indicadores da seção 6.5 calculados no navegador (linha de base × operação com média e mediana, taxa de afastamento pelos períodos de atividade, funil, pendências, recorrência, INSS, motivos por capítulo da CID-11), casos com atestado e parecer na tela, colunas dos casos e CSV na lista de colaboradores; no admin, encerrar caso, mudar o tipo e a linha de base (`admin.linhaBase`). Incremento 6: frente da médica em `/saude/` (fila de trabalho, casos e colaboradores das duas empresas, PDF na tela, correção da leitura, tipo do documento, verificação da assinatura ICP-Brasil com PKI.js no navegador, compareceu/faltou) e parecer em texto livre com prévia, PDF numerado por empresa e versões; abertura de atestado e parecer com registro no log; `admin.encerrarCaso` na API. Incremento 5: leitura do atestado (pdf.js e OCR no navegador do colaborador; HTML e JSON de link no servidor), atestado ou declaração por página, indício de tipo no envio, declaração de link barrada pelo servidor, autenticidade em três camadas (assinatura, plataforma, coerência) e "Emitido por médico da MediQuo?". Incremento 4: lembretes diários por WhatsApp (AgendaZap) a quem enviou atestado e não agendou, das 09:00 às 12:00, um por pessoa por dia, com resumo diário ao RH e ao admin e `simularLembretesDeHoje` no editor. Incremento 3: envio do atestado pelo colaborador (PDF ou link, sem perguntar tipo nem plataforma), agendamento da consulta de acompanhamento na agenda da médica (AgendaZap), meus agendamentos (remarcar e cancelar), aviso da hora da consulta, histórico, reconciliação com o AgendaZap a cada 10 min e `rastrearCaso` no editor. Incremento 2: cadastro de colaboradores por planilha (.xlsx ou .csv, com conferência antes de gravar) e manual, lista de colaboradores com editar e inativar, unidades por empresa e avisos de cadastro (gravados na aba Avisos). Incremento 1: configuração (empresas, temas, acessos), login das quatro frentes (colaborador e RH no endereço da empresa, médica em `/saude/`, admin em `/admin/`), código de acesso, bloqueio por escopo e desbloqueio, sessões por papel, aparência da empresa e encerramento de sessões. Sobre a fundação do Incremento 0 (logs em camadas, `log.cliente`, versão, instalação, verificação, testes, menu, pausas, `/teste/` e diagnóstico das integrações).

- Como configurar: [`CONFIGURACAO.md`](CONFIGURACAO.md)
- Como testar: [`TESTE.md`](TESTE.md)

---

## Estrutura

```
index.html              / (página neutra MediQuo) e /{código} (colaborador ou RH, D28): uma página só
saude/index.html        Médica
admin/index.html        Admin
teste/index.html        Testes do navegador (sem login, sem API, só dados fictícios)
vercel.json             CSP, noindex, cabeçalhos de segurança e o rewrite de /{código}
assets/css/style.css    Componentes e tema MediQuo (os temas das empresas vêm da API)
assets/img/             Só a logo MediQuo
assets/js/config/       Configuração pública (URL do Web App, versão). Sem segredos
assets/js/core/         Genéricos: logger, erros, retry, ID de correlação, CPF, datas e telefone, leitura de .xlsx e .csv, pdf.js e OCR
assets/js/api/          Cliente do Web App, token da sessão, código do endereço e log.cliente
assets/js/ui/           DOM seguro (só textContent) e abas ARIA
assets/js/tema/         Valida, aplica e lembra o tema da empresa (tokens e logo)
assets/js/acesso/       Formulário de login
assets/js/comum/        Ciclo da página com login (abrir, entrar, prazo, sair) e mensagens com código
assets/js/inicio/       Entrada de / e /{código}
assets/js/gestao/       Peças do RH e do admin (aparência)
assets/js/painel/       RH e admin: indicadores do dashboard (puros), gráficos, dashboard, casos, avisos e o painel que liga tudo
assets/js/export/       CSV protegido contra injeção de fórmula
assets/js/cadastro/     Colaboradores e cadastro do RH e do admin: planilha pelo cabeçalho, conferência, formulário, lista
assets/js/colaborador/  Tela do colaborador: envio, consulta marcada, hora da consulta e histórico
assets/js/agenda/       Escolha do dia e do horário (agendar e remarcar)
assets/js/atestado/     Leitura do atestado: regras (também geradas para o Apps Script), leitor do PDF, leitura no envio, capítulos da CID-11
assets/js/saude/        Tela da médica: fila, listas e filtros (funções puras em painel-saude.js), caso, visualizador de PDF, assinatura (PKI.js)
assets/js/admin/        Entrada e telas do admin (bloqueados, acessos, sessões, sistema, gerenciar caso, linha de base)
assets/vendor/pkijs/    PKI.js 3.2.5 + asn1js 3.0.5 num pacote próprio (servido pelo site: o jsDelivr não dá SRI ao +esm)
assets/icp/             Certificados das ACs da ICP-Brasil (pacote do ITI), um JSON por nome, e indice.json com as 6 raízes
assets/js/teste/        Executor, suítes e dados fictícios (inclusive PDFs) da página /teste/
apps-script/            Backend: arquivos .gs colados no projeto vinculado à planilha de configuração
tools/                  Só para quem desenvolve: gera o 36_RegrasAtestado.gs, o hash do import map, o pacote do PKI.js e os JSON da ICP-Brasil (fora do deploy)
```

| Faixa | Arquivos `.gs` |
|---|---|
| 00–09 Base | 00_Config, 01_Cache, 02_Lock, 03_Http, 04_Erros, 05_Texto, 06_Cripto, 07_ModoTeste, 08_Estado, 09_Escopo |
| 10–14 Acesso | 10_Acessos, 11_Auth, 12_Bloqueio, 13_Sessao, 14_Empresas (e tema) |
| 20–21 Cadastro | 20_Colaboradores (índice do login, regras, lista, cadastro manual e inativação), 21_Importacao (planilha: conferir e gravar) |
| 30–38 Casos | 30_Casos (modelo e transições puras), 31_Envio (PDF e link), 32_Leitura (leitura do link e registro da leitura do navegador), 33_Autenticidade (camadas, validação na plataforma, novas tentativas, resultado da assinatura verificada no navegador), 34_MedicosMediQuo, 35_Plataformas (reconhecimento de links e aba Plataformas), 36_RegrasAtestado (**gerado** de `assets/js/atestado/regras.js`: não edite), 37_AcoesCaso (tipo, compareceu, faltou, encerrar; cancelamento com `N` no AgendaZap), 38_ConferenciaMedica (correção da leitura, releitura, verificação e confirmação da autenticidade) |
| 40–42 Arquivos | 40_Drive (pastas por empresa e ano, `_orfaos`), 41_Parecer (numeração, PDF e versões), 42_Abertura (`gestao.arquivo`: atestado e parecer, com registro no log) |
| 50–54 Agenda | 50_Fila (fila de lembretes), 51_AgendaZap, 52_Lembretes (aba Alertas, plano do dia, envio e fechamento), 53_Agenda (agenda e tela do colaborador), 54_Reconciliacao |
| 60–62 Painéis | 60_Avisos (gravação, lista na tela e "Marcar como resolvido"), 61_Painel (lista por empresa com cache, detalhe do caso, `saude.painel` e `gestao.painel`), 62_LinhaBase (aba LinhaBase e `admin.linhaBase`) |
| 70–72 Logs | 70_LogNegocio, 71_LogTecnico, 72_LogCliente |
| 80–85 Operação | 80_Gatilhos, 81_Menu, 82_Instalacao, 83_Verificacao, 84_Versao, 85_Producao (`conferirProducao`: o que falta para a virada) |
| 90–98 Testes e suporte | 90_Testes, 91_TestesIntegracao, 92_Suporte (`rastrearCaso`, `simularLembretesDeHoje`), 93_Diagnostico, 94_Cid11, 95_TestesLeitura (suítes do Incremento 5), 96_TestesMedica (suítes do Incremento 6), 97_TestesPainel (suítes do Incremento 7), 98_TestesAceite (critérios de aceite finais, com planilhas em memória) |

O navegador chama o Web App direto (sem funções nem segredos na Vercel). Toda leitura e escrita das regras de negócio passa por `09_Escopo.gs`, que exige o escopo (uma empresa ou todas) vindo da sessão no servidor.

### Acesso

| Frente | Login | Sessão |
|---|---|---|
| Colaborador (`/{código}`) | CPF + nascimento | sem expiração |
| RH (`/{código}`) | CPF + nascimento + código (se tiver) | 48 h |
| Médica (`/saude/`) | CPF + nascimento + código (se tiver) | 12 h |
| Admin (`/admin/`) | CPF + nascimento + código (se tiver) | 12 h |

- Toda página abre com uma chamada (`inicio.abrir`): frente do endereço, tema (só se mudou) e, com o token guardado, a sessão.
- A sessão é gravada na aba Sessoes (só o SHA-256 do token), com o cache como camada rápida. Papel, empresa e pessoa vêm sempre dela, e ela fica presa ao endereço: o token de uma empresa não vale no endereço da outra.
- 3 erros bloqueiam (escopos separados: colaborador e equipe); só o admin desbloqueia (tela ou menu da planilha). O bloqueio não derruba sessão aberta.
- "Sair", inativar ou mudar papel/empresa na aba Acessos e "Encerrar sessões" (admin ou menu) encerram na hora.

### Cadastro de colaboradores

- RH e admin, abas **Colaboradores** e **Cadastro**. O RH só vê e grava a própria empresa (vem da sessão); o admin escolhe a empresa.
- **Planilha** (.xlsx ou .csv, com "Baixar modelo"): colunas pelo nome do cabeçalho, em qualquer ordem, com coluna vazia ou extra. O navegador só lê; o servidor confere cada linha e mostra novos, alterados, reativados, sem mudança e com erro, com linha e motivo, antes de gravar. A chave é o CPF dentro da empresa: reenviar atualiza, nunca duplica nem apaga.
- **Manual:** os mesmos cinco campos e as mesmas regras (`validarCamposColaborador`, em `20_Colaboradores.gs`).
- Regras: CPF com dígitos verificadores (o zero que o Excel tira volta), data plausível, celular com WhatsApp (11 dígitos, DDD existente, 9 depois do DDD), unidade ativa da aba **Unidades** da empresa.
- CPF que já está em outra empresa: mensagem neutra e aviso ao admin. Reativação: aviso ao RH. Telefone trocado de quem tem consulta marcada: aviso ao admin (o AgendaZap não é alterado).
- Inativar fecha o período de atividade e encerra a sessão da pessoa na hora; é recusado com atestado em andamento (D15).

### Envio e agenda do colaborador

- **Uma entrada só:** o PDF (até 5 MB, conferido como PDF no navegador e no servidor) ou o link inteiro, como chegou. Nenhuma tela pergunta tipo de documento nem plataforma.
- O documento é gravado no Drive assim que chega e o caso nasce na hora: **falta agendar** (ou, se já houver consulta marcada que não começou, ligado a ela, D13). Fechar a aba depois do envio deixa o caso pendente, e a agenda volta primeiro a cada acesso.
- **Link:** só de plataformas da aba Plataformas. O servidor monta o endereço oficial, busca sem sair dos domínios da plataforma e grava uma cópia. Link de outro site não é buscado; link que não abre não cria caso e pede o PDF (D26). Link, código e `hash` nunca vão para log.
- **Agenda:** datas e horários livres do serviço de consulta **da empresa da sessão**, de 1 h a 7 dias à frente. O horário é conferido de novo logo antes de criar, com chave de idempotência (dois cliques → uma consulta). Recusa do AgendaZap por cadastro vira **conflito de cadastro**: o caso segue pendente e RH e admin recebem aviso. Nunca outro CPF.
- **Meus agendamentos:** remarcar (cria o novo e só depois cancela o antigo) e cancelar (com confirmação), até o início. No dia e na hora, "Sua consulta é agora", pelo relógio do servidor.
- A API do colaborador nunca devolve ID de arquivo, CID, dias, dados lidos ou parecer: só a situação, a consulta e o histórico.

### Leitura do atestado e autenticidade

- **PDF:** antes do envio, a leitura rápida (só texto digital, até ~2 s) manda junto o **indício** de tipo e as chaves de busca (plataforma e token). Depois, a leitura completa (pdf.js; OCR `por` só nas páginas sem texto) roda enquanto a pessoa escolhe o horário e vai ao servidor por `colab.registrarLeitura`, uma vez. Lenta ou com falha, nunca impede o agendamento: o caso fica com leitura pendente ou "falha", para a médica.
- **Tipo por página** (`assets/js/atestado/regras.js`): afastamento prevalece sobre comparecimento; CID não decide; título (linha inteira) só confirma; metadado ICP-Brasil de atestado num arquivo sem página de atestado → indefinido. Havendo atestado em qualquer página, o documento é atestado.
- **Quem barra declaração é só o servidor, e só num link que ele mesmo leu** (HTML ou JSON): declaração com segurança → caso `DECLARACAO`, sem agenda e sem lembrete, com o texto `declaracao_barrada`. No PDF, o indício "declaração" só põe o caso na fila "Possível declaração" da médica. Na dúvida, atestado.
- **Mesmo código nos dois lados:** o Apps Script recebe uma cópia gerada das regras (`apps-script/36_RegrasAtestado.gs`, por `node tools/gerar-regras-gs.mjs`).
- **Autenticidade** (`33_Autenticidade.gs`): assinatura (estrutura no PDF gravado), plataforma (link obtido no endereço oficial; PDF da Mevo validado pelo token e código no contrato do validar.iti.gov.br, com o SHA-256 do arquivo devolvido) e coerência (paciente contra o cadastro, documento de outra pessoa, emissão, registro). Resultado `CONFERIDO`, `NAO_CONFERIDO` ou `DIVERGENTE` com motivo; nunca recusa. Plataforma fora do ar → nova tentativa (`gatilhoAutenticidade`, a cada 10 min).
- **Emitido por médico da MediQuo?** pelo CRM (ou pelo nome, sem CRM) contra a aba Médicos MediQuo; calculado ao montar as listas, nunca gravado.
- CPF e nascimento lidos do documento só servem para comparar: do navegador vão como SHA-256; nada deles é gravado. Nenhum log leva CID, dias, texto, token, código de acesso, link ou `hash`.
- **Reconciliação** (`gatilhoReconciliacao`, a cada 10 min): cancelado no AgendaZap → volta a "falta agendar"; remarcado por fora → adota o novo horário (ambíguo → aviso ao admin); agendamento desconhecido de quem espera agendamento → adotado; feito por fora sem correspondência → aviso ao admin; cancelamento que falhou → repetido.

### Frente da médica e parecer

- **`/saude/`** (papel MEDICA; a API também aceita o admin no painel, no caso, no tipo e no encerramento). Uma chamada (`saude.painel`) traz as listas das duas empresas: casos enviados nos últimos 12 meses mais todos em andamento ("Ver anteriores" traz tudo). Sem CPF, nascimento nem ID de arquivo: idade e telefone. Filtros, busca e etiquetas são calculados no navegador, sem nova chamada.
- **Lista no cache** (`CacheService` do script, por empresa, compactada, até 6 h): a versão da empresa (`lista:ver:{empresa}`) muda a cada gravação de caso, colaborador, agendamento, parecer e no fechamento do dia de lembretes. Leitura sem a versão → monta de novo das planilhas.
- **Fila de trabalho:** consultas de hoje por horário, aguardando parecer (consulta já passou), possíveis declarações e quem enviou e não agendou (quem espera há mais tempo primeiro).
- **Caso:** PDF desenhado na tela (pdf.js) ou cópia em texto do link; leitura com quem leu e quando; **correção** (CID, dias, início, fim, emissão, emissor) que vale em todas as telas e guarda o lido; releitura no navegador da médica quando a do colaborador ficou pendente ou falhou; **tipo** (atestado ou declaração, com motivo; declaração cancela a consulta com `N` se nenhum outro caso estiver ligado a ela); **verificação**: assinatura conferida com PKI.js contra as ACs da ICP-Brasil publicadas no site, mais a plataforma pelo token; a médica pode confirmar o resultado com motivo.
- **Consulta:** compareceu e não compareceu (com confirmação) valem para todos os casos do mesmo agendamento. Não compareceu → volta a "falta agendar" e os lembretes voltam no dia seguinte.
- **Parecer:** texto livre (até 5.000 caracteres) com o aviso fixo ao RH, prévia no navegador, PDF gerado no servidor (HTML convertido em PDF pelo Apps Script) na pasta `{empresa}/{ano}/Pareceres`. Só depois do início da consulta e com dias, início e fim preenchidos. Número `aaaa-nnnn` **por empresa e ano**; correção = nova versão com o mesmo número (a anterior fica, o RH vê a vigente). Declaração também pode ter parecer. Nenhuma tela ou PDF fala em homologar ou em aptidão.
- **Abertura** (`gestao.arquivo`): a médica e o admin abrem atestado e qualquer versão do parecer; o RH, só da própria empresa e só o parecer vigente. Toda abertura fica no log de negócio (sem conteúdo).
- **Sair** limpa da tela e da memória os dados de saúde.

### Painel do RH e do admin

- **Uma chamada** (`gestao.painel`): a lista da empresa (a mesma lista em cache da médica, versão 2, agora com os períodos de atividade de cada colaborador e "pendente desde"), as unidades com o início no produto, a linha de base e os avisos. RH: só a própria empresa (vem da sessão). Admin: todas, e o seletor "Empresa" do topo filtra na memória.
- **O que o RH não recebe:** CPF, nascimento, ID de arquivo, motivo e camadas da autenticidade, alertas de leitura, indício e tipo lido. Tipo só atestado ou declaração (na dúvida, atestado); divergente sem parecer chega como `EM_ANALISE` ("Em análise pela médica"). Avisos: só os da própria empresa com destino RH.
- **Avisos** no topo, recolhíveis, com a contagem de abertos; os abertos e os resolvidos nos últimos 30 dias. "Marcar como resolvido" (dois cliques) grava quem e quando; nada é apagado.
- **Dashboard** (`assets/js/painel/indicadores.js`, puro, testado na `/teste/` com números conferidos à mão): filtros de período (mês atual, 3, 6, 12 meses, personalizado) e unidade; cobertura ("N de M atestados com dias", não conferidos pela médica); cada cartão diz se usa a data do afastamento ou a do envio (D7). Dias corridos, sobrepostos uma vez, distribuídos pelos meses e contados até hoje; taxa = dias ÷ dias-pessoa ativos pelos períodos de atividade; encerrado fora de tudo; declaração só em "Declarações identificadas". Linha de base × operação por unidade, com média e mediana (por 100 colaboradores quando todos os períodos trazem o número), marco de entrada e variação dos períodos fechados. Recorrência (3+ em 60 dias) e INSS (15+ dias em 60, "Provável" com a mesma categoria-raiz da CID) com janelas que podem começar antes do período. Motivos pelo capítulo da CID-11 (CID-10 convertido por faixa até a tabela da OMS existir).
- **Casos:** "Enviou e não agendou" (quem espera há mais tempo primeiro, dias parado, lembretes, faltas, cancelamentos, conflito) e os documentos com filtros; atestado e parecer vigente abrem na tela (pdf.js, com download; abertura no log). CID e dias com "conferido" (corrigido pela médica ou com parecer) ou "não conferido".
- **Colaboradores:** as colunas Atestados, Dias, Último caso e Parecer vêm do painel (sem nova chamada); **Exportar CSV** com `;`, BOM e fórmulas neutralizadas.
- **Admin:** "Gerenciar" num caso em andamento ou declaração: encerrar (motivo obrigatório: arquivo errado, envio duplicado, desligamento ou outro com observação) e mudar o tipo, com a versão do caso conferida no servidor. **Linha de base:** incluir, editar e remover por empresa e unidade (`admin.linhaBase`), com erro por campo e cada mudança no log com o valor anterior.
- **Desempenho:** o código do RH é baixado só depois do login do RH (`import()`); o colaborador não o baixa. O admin passou a usar o mesmo import map das outras páginas (pdf.js para abrir os documentos).

### Lembretes de quem não agendou

- **Quem recebe:** todo colaborador ativo com atestado em "falta agendar" desde **antes de hoje** (o lembrete começa no dia seguinte ao envio, ao cancelamento ou à falta) e se repete todo dia, inclusive fim de semana e feriado, até agendar.
- **Como:** um agendamento no serviço de lembrete **da empresa da pessoa** (aba **Alertas**), com nome, telefone e CPF dela; o WhatsApp sai do próprio AgendaZap, com o texto e o endereço daquele serviço. Reserva o primeiro horário livre a partir de agora; horário recusado → o seguinte.
- **Quando:** `gatilhoLembretes`, a cada minuto. Fila das 09:00 às 12:00 (`lembrete.inicio`, `lembrete.fim`; a aba Alertas pode atrasar o início por empresa), 2 por minuto com 30 s entre envios, quem espera há mais tempo primeiro. Um por pessoa por dia, mesmo com reprocessamento (chave `{dia}|{colaborador}|COLABORADOR` na aba Fila e `Idempotency-Key` no AgendaZap).
- **Antes de cada envio** o sistema reconfere: pausa, ainda pendente (quem agendou sai da fila), colaborador ativo, alerta ativo, telefone (no modo teste, só os da lista).
- **Recusa do AgendaZap:** registro em Integracoes e Falhas com o retorno da API, aviso ao RH e ao admin; nova tentativa só no dia seguinte. Nunca outro CPF.
- **Depois das 12:00** nada sai: o que sobrou vira "não enviado", sem compensação, e cada empresa com lembrete no dia ganha o **resumo** (aviso ao RH e ao admin). Fila maior que as vagas até 12:00: aviso ao admin; saem primeiro os que esperam há mais tempo.
- **Pausa** (`pausa.lembretes`, também pelo menu): vale na hora, inclusive entre dois envios da mesma execução.
- **`simularLembretesDeHoje`** (editor): quem receberia hoje, em que ordem, e quem fica de fora e por quê, com a situação na fila. Usa o mesmo plano da fila: bate com o que sai.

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
| `apps-script/03_Http.gs` | `apps-script/03_Http.gs` | ações deste produto com papel exigido, endereço no envelope, versão no ping, papel e empresa no log, falha de sistema na aba Falhas |
| `apps-script/04_Erros.gs` | `apps-script/04_Erros.gs` | `ErroApp` e códigos deste produto |
| `apps-script/05_Texto.gs` | `apps-script/05_Texto.gs` | celular com WhatsApp, CPF (e zero à esquerda), datas no fuso, data de nascimento ISO |
| `apps-script/06_Cripto.gs` | `apps-script/06_Cripto.gs` | SHA-256 e HMAC pelo `Utilities` nativo; sem PBKDF2/AES (sem pacote cifrado) |
| `apps-script/07_ModoTeste.gs` | `apps-script/07_ModoTeste.gs` | troca de IDs em vez de prefixo de chave |
| `apps-script/08_Estado.gs` | `apps-script/08_Estado.gs` | abas deste produto, empresa sempre na coluna B |
| `apps-script/11_Auth.gs` | `apps-script/11_Auth.gs` | campos próprios (CPF, nascimento, código só na equipe), sem "Quem está acessando?", papel e empresa na sessão, sessão presa ao endereço, abertura da página |
| `apps-script/12_Bloqueio.gs` | `apps-script/12_Bloqueio.gs` | chave CPF + escopo (colaborador/equipe), aba pela camada de escopo, ID opaco no desbloqueio |
| `apps-script/13_Sessao.gs` | `apps-script/13_Sessao.gs` | sessão na planilha (hash do token) + cache + marca de encerrada, duração por papel, encerramento por empresa ou pessoa |
| `apps-script/40_Drive.gs` | `apps-script/40_Drive.gs` | pastas por empresa e ano no lugar das de ciclo, nome do arquivo pelo ID do caso, IDs de pasta em cache, base64 conferido como PDF |
| `apps-script/50_Fila.gs` | `apps-script/50_Fila.gs` | chave por dia, pessoa e destinatário; ordem por "pendente desde"; situações `RECUSADO` e `NAO_ENVIADO`; leitura só do dia |
| `apps-script/51_AgendaZap.gs` | `apps-script/51_AgendaZap.gs` | PATCH, novas tentativas, formulário por serviço, sem `cpfFicticio`; tempo e tentativas na resposta (Incremento 3) |
| `apps-script/52_Lembretes.gs` | `apps-script/52_Rodadas.gs` | quem recebe é quem está pendente desde antes de hoje; serviço e atendente da aba Alertas, por empresa; CPF do próprio colaborador; fechamento do dia com resumo |
| `apps-script/70_LogNegocio.gs` | `apps-script/70_LogNegocio.gs` | abas Eventos, Integracoes e Falhas numa planilha por ano |
| `apps-script/71_LogTecnico.gs` | `apps-script/71_LogTecnico.gs` | nada |
| `apps-script/80_Gatilhos.gs` | `apps-script/80_Gatilhos.gs` | lista única de gatilhos e sincronização |
| `apps-script/81_Menu.gs` | `apps-script/81_Menu.gs` | itens deste produto (Desbloquear CPF… nos dois escopos, Encerrar sessões… por empresa ou CPF) |
| `apps-script/82_Instalacao.gs` | `apps-script/82_Instalacao.gs` | estrutura deste produto, `atualizarSistema` |
| `apps-script/90_Testes.gs` | `apps-script/90_Testes.gs` | suítes deste produto, `executarTestes` |
| `assets/js/core/pdf-reader.js` | `assets/js/core/pdf-reader.js` | texto da página pronto (sem `text-layout`), metadados, links das anotações, pré-carga, cópia dos bytes |
| `assets/js/core/ocr.js` | `assets/js/core/ocr.js` | devolve a confiança; worker encerrado ao fim de cada leitura |
| `tools/import-map-hash.mjs` | `tools/import-map-hash.mjs` | confere as quatro páginas com import map (`/`, `/saude/`, `/admin/`, `/teste/`) e o `vercel.json` |
| `assets/js/export/csv.js` | `assets/js/export/csv-export.js` | genérico (cabeçalho e linhas quaisquer), nome do arquivo por quem chama |
| `assets/js/core/errors.js` | `assets/js/core/errors.js` | nada |
| `assets/js/core/xlsx-reader.js` | `assets/js/relatorio/xlsx-reader.js` | nada |
| `assets/js/core/arquivo-pdf.js` | `assets/js/core/file-guard.js` | limite da configuração, `.pdf` ou `application/pdf`, base64 em blocos para o envio |
| `assets/js/core/tabela-reader.js` | `assets/js/relatorio/tabela-reader.js` | não para no primeiro cabeçalho vazio; CSV com `;` ou `,`, em UTF-8 ou Windows-1252; células por posição, com o número da linha |
| `assets/js/ui/dom.js` | `assets/js/ui/dom.js` | nomes em português, ícones pelo `<symbol>` da página, troca de tela, confirmação em dois cliques |
| `assets/js/acesso/login-view.js` | `assets/js/portal/login-view.js` | campos próprios com máscara, erro no campo, código opcional |
| `assets/js/api/sessao-store.js` | `assets/js/portal/sessao-store.js` | `localStorage` (decisão tomada), uma chave por endereço ou frente |
| `assets/js/admin/bloqueados-view.js` | `assets/js/gestao/desbloqueio-view.js` | tabela do padrão visual, ID opaco, papel e empresa |
| `assets/js/core/retry.js` | `assets/js/core/retry.js` | nada |
| `assets/js/core/logger.js` | `assets/js/core/logger.js` | falhas vão ao `log.cliente`, só com campos fixos |
| `assets/js/api/api-client.js` | `assets/js/portal/api-client.js` | ID de correlação na resposta e no erro, modo silencioso, limite do corpo, endereço no envelope, tempo máximo por chamada |
| `assets/js/config/app.js` | `assets/js/config/portal.js` e `config/app.js` | versão do frontend, limite do corpo; limites da leitura e endereços do pdf.js e do Tesseract |
| `vercel.json` | `vercel.json` | `X-Robots-Tag`, rewrite de `/{código}`; jsDelivr, `wasm-unsafe-eval` e hash do import map desde o Incremento 5 |

---

## Deploy

1. **Backend:** ver [`CONFIGURACAO.md`](CONFIGURACAO.md) (passo 11: virada para produção).
2. **Frontend (Vercel):** Add New → Project → Import este repositório. Framework Preset: **Other**, sem build command e sem output directory. Os cabeçalhos vêm do `vercel.json`. A pasta `apps-script/` e os `.md` ficam fora do deploy (`.vercelignore`).

Diagnóstico no navegador: acrescente `?debug=1` à URL para logs detalhados no console (dígitos longos mascarados).

## Segurança

- CSP restritiva (`default-src 'none'`, sem script ou estilo embutido além do import map, liberado pelo hash), `frame-ancestors 'none'`, `noindex` em todas as páginas. pdf.js e Tesseract.js vêm do jsDelivr com versão fixa e SRI no import map.
- Texto vindo de fora só entra no DOM por `textContent`. A `/teste/` confere isso no código publicado: lê todos os módulos das três páginas com login pelo próprio site e falha se algum usar `innerHTML` e afins, `eval`, ou o armazenamento do navegador fora do token e do tema.
- Isolamento entre empresas: a suíte "Incremento 8: isolamento entre empresas" do `testarTudo()` chama as próprias ações da API com a sessão do RH de uma empresa e IDs da outra, sobre planilhas em memória, e exige o mesmo erro de um ID inexistente, nada gravado e nenhuma marca da outra empresa nas respostas.
- A sessão guardada no cache fica presa ao modo (teste ou produção): ligar ou desligar o modo teste não deixa valer a sessão do outro.
- Segredos (token do AgendaZap, credenciais da OMS, `PEPPER_CODIGO`) só nas Script Properties do Apps Script.
- Nomes, logos e temas das empresas, nome da médica e dados reais não entram no repositório: vêm da planilha de configuração e do Drive.
