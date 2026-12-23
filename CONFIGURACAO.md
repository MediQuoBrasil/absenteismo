# Configuração · Gestão de atestados

Passo a passo para quem não programa. Tudo se faz pelo navegador: editor do Apps Script, planilha e Vercel. Nenhum terminal.

---

## 1. Conta e planilha de configuração

1. Entre na **conta Google própria deste produto** (separada da do Portal de NF: as cotas de gatilho não se somam). Se houver mais de uma pessoa cuidando do sistema, crie tudo num **Drive compartilhado**, para nada depender de uma conta pessoal.
2. Crie uma planilha em branco chamada **Absenteísmo · Configuração**. As outras planilhas e pastas serão criadas na mesma pasta dela.

## 2. Código do Apps Script

1. Na planilha: **Extensões → Apps Script**. Dê ao projeto o nome **Absenteísmo**.
2. **Configurações do projeto** (engrenagem) → marque **Mostrar o arquivo de manifesto "appsscript.json"** → confira o **fuso horário (GMT-03:00) São Paulo**.
3. Volte ao **Editor** (`< >`). Cole o conteúdo de `apps-script/appsscript.json` no arquivo `appsscript.json`.
4. Crie um arquivo de script (**+ → Script**) para cada `.gs` da pasta `apps-script/`, **com o mesmo nome** (sem o `.gs`; o editor acrescenta) e **nesta ordem**, colando o conteúdo de cada um. Apague o `Código.gs` que vem vazio.

| Arquivo | Incremento 0 | Incremento 1 | Incremento 2 | Incremento 3 | Incremento 4 | Incremento 5 |
|---|---|---|---|---|---|---|
| 00_Config, 01_Cache, 02_Lock, 03_Http, 04_Erros, 05_Texto, 06_Cripto, 07_ModoTeste, 08_Estado, 09_Escopo | novos | alterados: 00, 03, 04, 05, 09 | alterados: 00, 03, 04 | alterados: 00, 03, 04, 05, 09 | alterado: 00 | alterados: 00, 03 |
| 10_Acessos, 11_Auth, 12_Bloqueio, 13_Sessao, 14_Empresas | — | **novos** | alterados: 10, 11, 14 | alterados: 11, 14 | — | — |
| 20_Colaboradores | — | **novo** | alterado | — | — | — |
| 21_Importacao | — | — | **novo** | — | — | — |
| 30_Casos, 31_Envio | — | — | — | **novos** | — | alterado: 31 |
| 32_Leitura, 33_Autenticidade, 34_MedicosMediQuo | — | — | — | — | — | **novos** |
| 35_Plataformas | novo | — | — | alterado | — | — |
| 36_RegrasAtestado (gerado, não edite) | — | — | — | — | — | **novo** |
| 40_Drive | — | — | — | **novo** | — | — |
| 50_Fila, 52_Lembretes | — | — | — | — | **novos** | — |
| 51_AgendaZap | novo | — | — | alterado | — | — |
| 53_Agenda, 54_Reconciliacao | — | — | — | **novos** | — | — |
| 60_Avisos | — | — | **novo** | alterado | alterado | — |
| 70_LogNegocio, 71_LogTecnico, 72_LogCliente | novos | alterado: 72 | — | — | — | — |
| 80_Gatilhos, 81_Menu, 82_Instalacao, 83_Verificacao, 84_Versao | novos | alterados: todos | alterados: 83, 84 | alterados: todos | alterados: 80, 82, 83, 84 | alterados: 80, 83, 84 |
| 90_Testes, 91_TestesIntegracao, 92_Suporte, 93_Diagnostico, 94_Cid11 | novos (menos 92) | alterado: 90 | alterado: 90 | **novo: 92**; alterado: 90 | alterados: 90, 92 | alterados: 90, 92 |
| 95_TestesLeitura | — | — | — | — | — | **novo** |

São **45 arquivos `.gs`**. Num incremento, crie só os novos e substitua o conteúdo inteiro dos alterados. Se faltar algum, o `verificarSistema` aponta qual.

## 3. Propriedades do script (segredos)

**Configurações do projeto → Propriedades do script → Adicionar propriedade do script.** Segredos ficam só aqui: nunca na planilha, no GitHub, em mensagem ou em log.

| Propriedade | Valor | Obrigatória |
|---|---|---|
| `AGENDAZAP_TOKEN` | O token do AgendaZap (está no `api-agendazap-v3.md`) | sim |
| `OMS_CLIENT_ID` e `OMS_CLIENT_SECRET` | Credenciais da API da OMS: cadastre-se em https://icd.who.int/icdapi e clique em **View API access key(s)** | só para a tabela CID-11 e o diagnóstico |
| `PEPPER_CODIGO` | **Não preencha**: a instalação gera sozinha. Nunca troque: trocar invalida os códigos de acesso já gerados | gerada |

## 4. Instalar

1. No editor, escolha **`instalarSistema`** na lista de funções e clique em **Executar**. Na primeira vez o Google pede autorização: **Revisar permissões → sua conta → Avançado → Acessar Absenteísmo (não seguro) → Permitir**. (O aviso aparece porque o script é seu e não foi publicado na loja.)
2. O **Registro de execução** mostra o que foi criado:
   - na planilha de configuração, as abas **Parametros, Empresas, Temas, Unidades, Acessos, LinhaBase, Médicos MediQuo, Plataformas, Textos e Alertas**;
   - na mesma pasta, as pastas **Absenteísmo** e **[TESTE] Absenteísmo**, com as planilhas **Absenteísmo · Estado**, **[TESTE] Absenteísmo · Estado** e as de logs do ano (**Absenteísmo · Logs 2026**…);
   - os gatilhos `aoMudarConfiguracao`, `gatilhoDiario`, `gatilhoReconciliacao` (a cada 10 min, desde o Incremento 3), `gatilhoLembretes` (a cada minuto, desde o Incremento 4) e `gatilhoAutenticidade` (a cada 10 min, desde o Incremento 5: novas tentativas da validação na plataforma; sem nada pendente, dura milissegundos).
3. Recarregue a planilha (F5): aparece o menu **Absenteísmo**.

`instalarSistema` pode ser rodada quantas vezes quiser: só cria o que falta e nunca muda um valor que já existe.

## 5. Publicar o Web App

1. **Implantar → Nova implantação → ⚙ → App da Web.**
   - Descrição: `Incremento 0`
   - Executar como: **Eu**
   - Quem pode acessar: **Qualquer pessoa**
2. **Implantar** e copie a **URL do app da Web** (termina em `/exec`).
3. Cole a URL na aba **Parametros**, chave `webapp.url`.
4. Mande a URL para atualizar `assets/js/config/app.js` (campo `gasUrl`) no GitHub.

**A cada código novo colado:** Implantar → **Gerenciar implantações** → ✏️ → Versão: **Nova versão** → Implantar. A URL não muda. Se esquecer, o `verificarSistema` mostra ❌ "Versões diferentes".

## 6. Empresas, temas, acessos e serviços do AgendaZap

As linhas com os nomes das empresas, os códigos de endereço, os temas e os acessos **não vão para o GitHub**: são coladas direto na planilha.

- **Empresas:** ID (minúsculas, sem espaço, ex.: `empresa-a`), nome, código do colaborador, código do RH, aparência (`empresa` ou `mediquo`; vazio vale `mediquo`), tema (o **ID da linha na aba Temas**), **ID do serviço** e **ID do atendente** da consulta no AgendaZap, ativa (`sim`/`nao`). A aparência também é trocada pelo RH (aba Aparência) e pelo admin, e a troca grava nesta coluna. Desde o Incremento 3, o serviço e o atendente da consulta são os que a agenda do colaborador usa (os números de cada empresa estão na especificação, seção 7, no projeto do Claude). Sem eles, o colaborador envia o atestado mas não consegue agendar, e o **Verificar sistema** mostra ⚠️.
- **Alertas** (lida desde o Incremento 4): uma linha por empresa para o lembrete de quem não agendou.

  | Tipo | Empresa | Tipo de destinatário | Serviço | Atendente | Horário | Ativo |
  |---|---|---|---|---|---|---|
  | `LEMBRETE` | ID da empresa (como na aba Empresas) | `COLABORADOR` | número do **serviço de lembrete** da empresa no AgendaZap | número do profissional do lembrete | vazio (vale `lembrete.inicio`) ou `HH:MM` antes de `lembrete.fim` | `sim` |

  O texto do WhatsApp, com o endereço de colaborador da empresa, fica no serviço do AgendaZap, por isso cada empresa tem o seu serviço de lembrete. Os números de cada empresa estão na especificação, seção 7, no projeto do Claude. O serviço de lembrete precisa ter **horários livres a manhã inteira, até `lembrete.fim`**: cada lembrete reserva o primeiro horário livre a partir da hora do envio (sem horário, tenta de novo em 1, 2 e 4 min e depois desiste até amanhã). Empresa ativa sem esta linha: o **Verificar sistema** mostra ⚠️ e quem não agendar não recebe lembrete. Linha com erro fica de fora, com ⚠️ e o número da linha. Uma mudança aqui vale na hora com **Recarregar configuração**.

**Serviço e atendente vão pelo ID numérico** do AgendaZap (`id_servico`, `id_atendente`), nunca pelo nome. Célula com nome é ignorada. O `diagnosticarIntegracoes` mostra o nome ao lado de cada ID para conferir.

**Código do colaborador e código do RH = endereço da página.** O que estiver na célula é o caminho da URL:

| Na célula | Endereço |
|---|---|
| `colaborador` | `https://{endereço da Vercel}/colaborador` |
| `rh` | `https://{endereço da Vercel}/rh` |

- De 2 a 64 caracteres: letras sem acento, números, `-` ou `_`, começando por letra ou número. Maiúsculas viram minúsculas e barras nas pontas são ignoradas (`/RH/` vale como `rh`).
- Cada código só pode existir uma vez em toda a aba, somando as duas colunas e todas as empresas.
- Não use `assets`, `teste`, `saude`, `admin`, `api` nem `index`: são endereços do próprio site.
- Barra no fim é aceita no navegador: `/rh/` abre o mesmo que `/rh`.
- O endereço abre o login já no tema escolhido pela empresa (a aparência). Código que não existe abre o mesmo login em MediQuo, e nenhum login funciona nele.

### Temas (aba Temas)

Uma linha por tema de empresa. O tema MediQuo é o do site e não entra aqui.

| Coluna | O que vai |
|---|---|
| ID | minúsculas, sem espaço (ex.: `koch`). É o que vai na coluna **Tema** da aba Empresas |
| Nome | só para você reconhecer |
| Tokens (JSON) | a linha de tokens que mando à parte (uma célula, um JSON só). Todos os tokens precisam estar lá; valor fora do formato faz a empresa ficar em MediQuo |
| ID da logo no Drive | suba a logo recortada (PNG, JPG, WebP ou SVG, **até 64 KB**) no Drive **desta conta**, botão direito → Compartilhar → Copiar link; o ID é o trecho entre `/d/` e `/view`. Não precisa compartilhar com ninguém |

Tema inválido ou logo inacessível nunca impedem o acesso: a empresa fica em MediQuo e o problema aparece como ⚠️ no **Recarregar configuração** e no **Verificar sistema**.

### Acessos (aba Acessos)

Uma linha por pessoa **e papel** (a mesma pessoa como RH e admin são duas linhas).

| Coluna | O que vai |
|---|---|
| ID | curto, sem espaço (ex.: `ana-rh`). Não muda depois: as sessões são ligadas a ele |
| Nome | nome completo (aparece no topo da tela e nos logs) |
| CPF | 11 números (a coluna é texto: o zero à esquerda fica) |
| Nascimento | `dd/mm/aaaa` |
| Código (HMAC) | **deixe vazio**. O código é gerado pelo admin (tela `/admin/` → Acessos → Gerar código) e mostrado uma única vez; a planilha guarda só o HMAC |
| Papel | `RH`, `MEDICA` ou `ADMIN` |
| Empresa (só RH) | ID da empresa da aba Empresas. Vazio para médica e admin |
| CRM | da médica (vai no parecer, Incremento 6) |
| Ativo | `sim` ou `nao` |

- Quem tem código **só entra com ele**, e quem não tem não entra digitando um. Recomendado: código pelo menos para a médica e o admin.
- Inativar (`nao`), mudar o papel ou a empresa encerra a sessão da pessoa **na hora** (o gatilho `aoMudarConfiguracao` cuida disso).
- Linha com erro (CPF inválido, data inválida, papel desconhecido, empresa que não existe, repetida) é **ignorada**, ninguém entra por ela, e aparece como ⚠️ com o número da linha.
- Pelo menos um **ADMIN ativo**: é quem desbloqueia CPF pelo site. Se o próprio admin for bloqueado: menu **Absenteísmo → Desbloquear CPF…**.

### Unidades (aba Unidades)

O cadastro de colaboradores só aceita unidades desta aba (Incremento 2). Uma linha por unidade:

| Coluna | O que vai |
|---|---|
| Empresa | ID da empresa da aba Empresas |
| Nome | como o RH escreve na planilha (ex.: `Centro`). A comparação ignora acento, maiúsculas e espaços a mais; o cadastro grava o nome desta coluna |
| Ativa | `sim` ou `nao`. Unidade inativa não recebe cadastro novo (a planilha mostra o erro na linha) |
| Início no produto | `dd/mm/aaaa` em que a unidade entrou no produto (usado no dashboard, Incremento 7). Pode ficar vazio por enquanto |

- Cada empresa ativa precisa de pelo menos uma unidade ativa; sem isso o **Verificar sistema** mostra ⚠️ e o cadastro recusa todas as linhas.
- Linha com empresa desconhecida, nome vazio, `ativa` fora de `sim`/`nao` ou repetida na mesma empresa é ignorada e aparece como ⚠️ com o número da linha.

### Textos ao colaborador (aba Textos)

A instalação cria a aba com os textos padrão. Pode reescrever a coluna **Texto** à vontade (o jurídico valida o de privacidade). Não mude a coluna **Chave**. Chave que faltar ou ficar vazia vale o texto padrão, com ⚠️ na verificação.

| Chave | Onde aparece | Marcadores |
|---|---|---|
| `privacidade` | Antes do primeiro envio | — |
| `aviso_cid` | Sempre junto do envio | — |
| `link_nao_reconhecido` | Link de um site que não está na aba Plataformas | — |
| `link_nao_abre` | Link de plataforma que não devolveu o documento | — |
| `orientacao_consulta` | Embaixo da consulta marcada | `{data}`, `{hora}`, `{medica}` |
| `consulta_agora` | Destaque na hora da consulta. A primeira frase vira o título | `{medica}` |
| `consulta_ja_marcada` | Atestado enviado com consulta já marcada | `{data}` (dia e hora) |
| `declaracao_barrada` | Declaração lida pelo servidor num link (Incremento 5) | — |

`{medica}` é o nome do **primeiro acesso de médica ativo** da aba Acessos.

### Plataformas de atestado digital (aba Plataformas)

A instalação cria as linhas da Mevo e da Memed. Desde o Incremento 3 a aba é lida: só links destes domínios são buscados pelo servidor. Linha com erro fica de fora, com ⚠️ e o número da linha.

| Coluna | O que vai |
|---|---|
| ID, Nome | `mevo`, `Mevo` |
| Domínios aceitos | separados por `;`, exatos (ex.: `re.mevosaude.com.br`) |
| Padrão do link | caminho com `{codigo}` (ex.: `/{codigo}` ou `/p/{codigo}`) |
| Parâmetros aceitos do link | separados por `;` (ex.: `hash`); os outros do link colado são descartados |
| Endereço de validação | `https://…/{token}` ou vazio |
| Forma de validação, Ativa | como estão; `ativa` = `sim`/`nao` |

**Validação na plataforma (Incremento 5).** Com a forma `validador-iti`, o servidor consulta o endereço de validação pelo token e pelo código de acesso impressos no PDF e baixa o arquivo assinado que a plataforma devolve, para comparar com o enviado. Esse arquivo só é baixado se estiver num dos **Domínios aceitos** da linha ou no domínio do próprio endereço de validação. Se o diagnóstico ou um caso mostrar "arquivo da validação em domínio não cadastrado ({domínio})", confira se o domínio é mesmo da plataforma e, se for, acrescente-o em **Domínios aceitos** (com `;`) e rode **Recarregar configuração**.

### Médicos MediQuo (aba Médicos MediQuo)

Lida desde o Incremento 5, para a coluna **"Emitido por médico da MediQuo?"** (mostra ao cliente que os atestados avaliados não são emitidos pela MediQuo). Uma linha por médico que atende pela MediQuo: **A** nome completo, **B** CRM, com ou sem UF e pontuação (`123456`, `CRM-SP 123.456`, `123456/SP`). Linha sem nome ou sem número no CRM fica de fora, com ⚠️ no **Verificar sistema**. Quando o documento traz o CRM, a comparação é pelo CRM (e pela UF, se as duas pontas tiverem); sem CRM (como na Memed), pelo nome completo. A lista nunca vai para o navegador, e uma mudança na aba vale depois de **Recarregar configuração** (ou sozinha, pelo gatilho da planilha).

### AgendaZap (conferir uma vez)

- Os serviços de consulta de cada empresa com a agenda real da médica. Se a mensagem do WhatsApp de consulta trouxer link para alterar ou cancelar, o ideal é tirá-lo: quem usa o link muda a consulta por fora (a reconciliação acompanha, mas com até 10 min de atraso). Se o AgendaZap permitir, tire também os serviços de consulta da página pública de agendamento.
- A mensagem de cada serviço de consulta pode levar o endereço de colaborador da própria empresa.

### Endereços das frentes

| Frente | Endereço |
|---|---|
| Colaborador | `https://{endereço da Vercel}/{código do colaborador}` |
| RH | `https://{endereço da Vercel}/{código do RH}` |
| Médica | `https://{endereço da Vercel}/saude` |
| Admin | `https://{endereço da Vercel}/admin` |

Depois de qualquer mudança: menu **Absenteísmo → Recarregar configuração**.

## 7. Conferir

Menu **Absenteísmo → Atualizar sistema** (ou `atualizarSistema` no editor). Faz instalar + testar + verificar e termina com **✅ Sistema atualizado** ou **❌** com o motivo.

| Item da verificação | Se aparecer ❌ ou ⚠️ |
|---|---|
| Arquivo(s) .gs faltando | Crie o arquivo com o nome indicado e cole o conteúdo |
| Propriedade AGENDAZAP_TOKEN | Passo 3 |
| Gatilhos faltando | Rode `instalarSistema` |
| Configuração inválida | A mensagem diz a chave e o problema; corrija na planilha e **Recarregar configuração** |
| Versões diferentes | Implantar → Gerenciar implantações → ✏️ → Nova versão |
| Modo teste ligado / pausas | Só aviso: confirme que é o que você quer |
| ⚠️ Acessos linha N: … / Temas linha N: … / Empresas linha N: … / Unidades linha N: … | A mensagem diz a linha e o problema; corrija na planilha e **Recarregar configuração** |
| ⚠️ Empresa sem unidade ativa na aba Unidades | Inclua as unidades da empresa (passo 6, Unidades) |
| ⚠️ Avisos abertos: N | Avisos do cadastro na aba **Avisos** da planilha de Estado (reativação, CPF em outra empresa, telefone trocado com consulta marcada). A lista na tela chega com o painel |
| ⚠️ Nenhum admin ativo | Inclua uma linha `ADMIN` ativa na aba Acessos |
| ⚠️ Médica ou admin sem código de acesso | Gere o código pela tela `/admin/` → Acessos |
| ⚠️ Empresas linha N: sem serviço ou atendente da consulta | Preencha as colunas **Serviço da consulta** e **Atendente da consulta** com os números do AgendaZap |
| ⚠️ Nenhum acesso de médica ativo | A orientação da consulta sai sem o nome da médica: inclua a linha `MEDICA` na aba Acessos |
| ⚠️ Reconciliação ainda não rodou / parada há N min | Confira o gatilho `gatilhoReconciliacao` (rode `instalarSistema`) e, em **Execuções**, o resumo de cada execução |
| ⚠️ Cancelamentos pendentes no AgendaZap: N | Cancelamento que o AgendaZap recusou: a reconciliação repete a cada 10 min. Se não sumir, confira o agendamento no AgendaZap |
| ⚠️ Avisos abertos: N (Incremento 3) | Também: **Conflito de cadastro** (RH e admin: o AgendaZap recusou o CPF ou o telefone; corrija o cadastro), **Agendamento feito por fora** e **Remarcação ambígua** (admin: confira no AgendaZap) |
| ⚠️ Avisos abertos: N (Incremento 4) | Também: **Resumo dos lembretes** (um por empresa e dia, RH e admin: só informativo), **Lembrete recusado** (RH e admin: o AgendaZap recusou o lembrete daquela pessoa; confira o telefone e o CPF do cadastro) e **Fila de lembretes não coube** (admin: mais pendências do que vagas até 12:00) |
| ⚠️ Alertas: empresa X sem lembrete ativo | Inclua a linha da empresa na aba **Alertas** (passo 6) e **Recarregar configuração** |
| ⚠️ Lembretes: o gatilho ainda não rodou / gatilho parado há N min | Rode `instalarSistema` (recria o gatilho `gatilhoLembretes`) e confira em **Execuções** o resumo de cada execução |
| ⚠️ Fila de lembretes de hoje: … na fila (vagas para N até 12:00) | Mais lembretes que vagas: saem primeiro os que esperam há mais tempo; o resto vira "não enviado" e volta amanhã |
| ⚠️ Fila de lembretes: N item(ns) de dias anteriores sem fechamento | O gatilho ficou parado no fim daquele dia. Rode `instalarSistema` e espere um minuto: o fechamento é refeito (até 7 dias para trás) |

**Menu da planilha** (além de Atualizar, Recarregar, Rodar testes, Verificar e Diagnosticar): **Desbloquear CPF…** (os dois escopos, colaborador e equipe) e **Encerrar sessões…** (pelo ID da empresa ou pelo CPF de uma pessoa). Cada uso fica no log de Eventos com o seu e-mail.

**Rastrear um caso** (suporte, no editor): abra o arquivo `92_Suporte`, preencha no topo `cpf` (do colaborador) **ou** `codigo` (os 8 caracteres que a tela mostrou no erro), salve, escolha **`rastrearCaso`** e **Executar**. O Registro de execução mostra a linha do tempo: casos, histórico, agendamentos, sessões, eventos, integrações e falhas, sem CID nem dado lido do atestado. Apague o valor depois.

**Simular os lembretes de hoje** (suporte, no editor): escolha **`simularLembretesDeHoje`** no arquivo `92_Suporte` e **Executar**. O Registro de execução mostra quem receberia lembrete hoje, em que ordem, com a situação de cada um na fila, e quem fica de fora e por quê (empresa sem lembrete, ficou pendente hoje, colaborador inativo, telefone fora do modo teste…). Não envia nada. O uso fica no log de Eventos com o seu e-mail.

**Arquivos no Drive:** cada documento enviado fica em `Absenteísmo/{empresa}/{ano}/Atestados/`, com o ID do caso como nome (sem nome, CPF ou CID). Sem compartilhamento: só sai pela API. Se a planilha falhar depois de gravar o arquivo, ele vai para `Absenteísmo/_orfaos/` (nada é apagado).

## 8. Vercel

1. https://vercel.com → **Add New → Project → Import** o repositório `MediQuoBrasil/absenteismo`.
2. Framework Preset: **Other**. Sem build command, sem output directory.
3. **Deploy.** Confira `https://{seu-endereço}/teste/`: deve mostrar ✅ N/N (contagem no `TESTE.md`).

Sem variáveis de ambiente nem segredos na Vercel.

## 9. Parâmetros (aba Parametros)

| Chave | Padrão | Para quê |
|---|---|---|
| `planilha.estado_id`, `planilha.estado_teste_id` | criada pela instalação | Planilhas de Estado (produção e teste) |
| `planilha.logs_id.{ano}`, `planilha.logs_teste_id.{ano}` | criada pela instalação e pelo gatilho diário (em dezembro, a do ano seguinte) | Planilhas de logs por ano |
| `drive.raiz_id`, `drive.raiz_teste_id` | criada pela instalação | Pastas de arquivos |
| `webapp.url` | vazio | URL `/exec` publicada, para conferir a versão |
| `teste.ativo` | `nao` | `sim` troca para as planilhas e a pasta de teste; WhatsApp e consultas só para `teste.telefones` |
| `teste.telefones` | vazio | Celulares do teste, com DDD, separados por `;` (obrigatório com o teste ligado) |
| `pausa.lembretes`, `pausa.reconciliacao` | `nao` | `sim` pausa na hora, sem apagar gatilho (também pelo menu) |
| `agenda.antecedencia_minutos`, `agenda.janela_dias` | `60`, `7` | Horários oferecidos: de 1 h a 7 dias à frente |
| `lembrete.inicio`, `lembrete.fim`, `lembrete.por_minuto` | `09:00`, `12:00`, `2` | Fila diária de lembretes: começa em `inicio` (ou no horário da empresa na aba Alertas), nada sai a partir de `fim`, 1 ou 2 por minuto com 30 s entre envios |
| `consulta.destaque_antes_minutos` | `10` | Quando aparece "Sua consulta é agora" |
| `consulta.duracao_minutos` | `30` | Duração da consulta: o destaque vai até o fim dela, e só então a consulta sai da tela (incluída pela instalação no Incremento 3) |

Valor inválido **para a operação** e aparece no log técnico e na verificação: o sistema nunca usa um valor padrão escondido.

## 10. Riscos assumidos (decisões da Fase 1)

Registrados aqui para que fiquem visíveis a quem opera o sistema.

- **Celular compartilhado (colaborador):** a sessão do colaborador não expira. Quem pegar o aparelho vê o histórico e pode agendar ou cancelar, mas não vê dado de saúde (a API do colaborador nunca devolve CID, dias, PDF ou parecer).
- **Computador compartilhado (RH, médica, admin):** sessão de 48 h (RH) e 12 h (médica e admin), sem expirar por inatividade. Quem usar a máquina vê atestados e CID. Por isso o botão **Sair** fica sempre visível. **Recomendação:** código de acesso pelo menos para a médica e o admin.
- **Bloqueio por CPF:** quem souber o CPF de um colega consegue bloqueá-lo com três tentativas erradas. Mitigação parcial: o bloqueio não derruba sessão aberta, e a do colaborador não expira. O bloqueio é separado em dois escopos (colaborador e equipe): três erros num não trancam o outro.
- **Token no navegador (`localStorage`):** em todas as frentes, para ninguém perder o acesso ao fechar a aba. O token sozinho não dá acesso a outra empresa: a sessão fica presa ao endereço em que foi aberta.
- **Desempenho acima de tudo (D3):** a sessão não reconfere o cadastro a cada chamada; sair, inativar, mudar papel ou empresa e "Encerrar sessões" revogam na hora.
- **Cache com dado de saúde (D5):** as listas do painel ficam no cache do servidor (comprimidas, por até 6 h, por empresa), sempre atrás da checagem de papel e empresa.
- **CPF em texto claro nos logs:** como no Portal de NF. A planilha de logs é compartilhada só com o admin.
- **Envio por link (Incremento 3 e 5):** o servidor grava o que a plataforma devolver no endereço oficial (PDF, página ou dados) e, desde o Incremento 5, lê o texto da página ou dos dados com as mesmas regras do navegador; declaração lida com segurança é barrada. Se a Memed devolver só a casca da página montada por JavaScript (a confirmar pelo diagnóstico, `TESTE.md` 0.2), não há texto para ler: o caso segue com consulta e "leitura pendente", nunca é barrado, e o RH e a médica podem pedir o PDF. O mesmo vale para o PDF obtido pelo link da Mevo: a leitura fica para a médica.
- **Leitura no celular do colaborador (Incremento 5):** o pdf.js (~1 MB) é baixado quando a tela de envio aparece; o Tesseract (~10 MB, guardado pelo navegador) só quando uma página não tem texto digital. Em 4G fraco, a leitura rápida pode não terminar em 2 s: o PDF segue sem indício, e a leitura completa continua enquanto a pessoa agenda. Se a aba fechar antes, o caso fica com "leitura pendente", para a médica. Os campos lidos no navegador são "informados pelo navegador": o servidor valida formato e faixa e nunca decide nada sozinho com eles.
- **Autenticidade da Mevo sem diagnóstico registrado:** a validação pelo token segue o contrato publicado do validar.iti.gov.br (`TESTE.md`, 5.4). Se a Mevo responder diferente, o resultado fica `NAO_CONFERIDO` com o motivo (nunca `DIVERGENTE` por resposta fora do formato), e a médica confere. A comparação do SHA-256 parte do princípio de que a plataforma devolve o mesmo arquivo assinado; o diagnóstico confirma.
- **Código de acesso da Mevo no cache:** quando a plataforma está fora do ar, as chaves (token e código de acesso) ficam até 6 h no cache do script, para as novas tentativas; nunca na planilha nem em log.
- **Cota de gatilhos (Incremento 4):** `gatilhoLembretes` roda a cada minuto. Fora das 09:00–12:00, ou sem nada a enviar, cada execução dura menos de um segundo; com lembretes, uma execução espera os 30 s entre os dois envios do minuto. Uma conta Google comum tem 90 min de gatilho por dia (Google Workspace: 6 h): até cerca de 150 lembretes por dia ficam abaixo desse limite numa conta comum. A conta própria do produto (passo 1) não divide a cota com o Portal de NF.
- **Endereços legíveis (D28):** decidido em 22/12/2026. Os códigos de endereço são palavras (`/colaborador`, `/rh`), não sequências aleatórias. Quem digitar um endereço comum vê a logo e as cores da empresa dona dele, e pode concluir que ela é cliente. O login continua exigindo CPF e nascimento de alguém daquela empresa, e nenhum dado aparece antes do login. Para voltar ao endereço difícil de adivinhar, basta trocar a célula por uma sequência aleatória de 16 ou mais caracteres.
- **Verificação da assinatura no navegador da médica (Incremento 6):** o PKI.js confere a integridade do PDF e sobe a cadeia até uma das raízes da ICP-Brasil publicadas em `assets/icp/` (pacote de ACs do ITI). Não consulta revogação (LCR/OCSP) e, quando a assinatura não traz a data (`signingTime`, caso da Mevo), não confere a validade do certificado nessa data: o motivo diz isso. "Conferido" pela assinatura só sai com assinatura íntegra, cadeia ICP-Brasil fechada e assinatura cobrindo o arquivo inteiro; o resto fica com a médica.
- **ACs da ICP-Brasil e PKI.js servidos pelo próprio site:** para atualizar as ACs, baixe de novo o `ACcompactado.zip` do ITI, extraia numa pasta e rode `node tools/gerar-icp.mjs {pasta}` (regrava `assets/icp/`). O PKI.js fica num pacote fixo (`assets/vendor/pkijs/`), refeito por `node tools/gerar-pkijs.mjs` só ao trocar de versão (o jsDelivr não permite SRI no `+esm`).
- **Numeração do parecer por empresa:** cada empresa tem a sua sequência `aaaa-nnnn` (o número não revela o volume da outra). Duas empresas podem ter um parecer com o mesmo número; o que identifica é empresa + número + versão.
- **Parecer sem assinatura digital (P1):** o PDF traz nome e CRM da médica e o aviso "Documento sem assinatura digital".
