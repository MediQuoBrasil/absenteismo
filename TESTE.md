# Roteiro de teste · Gestão de atestados

Cada incremento acrescenta casos às suítes e atualiza a contagem esperada abaixo.

| Incremento | `testarTudo()` | Página `/teste/` |
|---|---|---|
| 0 · Fundação e diagnóstico | ✅ 61/61 | ✅ 18/18 |
| 1 · Configuração, acessos, temas, login, bloqueio e desbloqueio | ✅ 97/97 | ✅ 36/36 |
| 2 · Cadastro por planilha e manual | ✅ 121/121 | ✅ 47/47 |
| 3 · Envio do atestado e agendamento | ✅ 153/153 | ✅ 56/56 |
| 4 · Lembretes | ✅ 171/171 | ✅ 56/56 (sem casos novos: os lembretes são só do servidor) |
| 5 · Leitura do atestado, tipo e autenticidade | ✅ 200/200 | ✅ 70/70 |
| 6 · Frente da médica e parecer em PDF | ✅ 222/222 | ✅ 83/83 |
| 7 · RH e admin: casos, colaboradores, pareceres, avisos, dashboard e linha de base | ✅ 237/237 | ✅ 103/103 |
| 8 · Segurança, casos de borda, modo teste completo e virada para produção | **✅ 257/257** | **✅ 106/106** |

---

## Incremento 0 · Fundação e diagnóstico das integrações

### 0.1 Instalação, testes e verificação

| # | O que fazer | Esperado |
|---|---|---|
| 1 | Colar os 24 `.gs` e o `appsscript.json` (ver `CONFIGURACAO.md`, passo 2) | — |
| 2 | Propriedade `AGENDAZAP_TOKEN` (e, se já tiver, `OMS_CLIENT_ID` e `OMS_CLIENT_SECRET`) | — |
| 3 | Rodar `instalarSistema` | Termina com **✅ Configuração válida** e "versão 0.1.1" |
| 4 | Implantar o Web App e preencher `webapp.url` | — |
| 5 | Menu **Absenteísmo → Atualizar sistema** | Testes **✅ 61/61** e última linha **✅ Sistema atualizado (versão 0.1.1)** |
| 6 | Menu **Absenteísmo → Verificar sistema** | Nenhum ❌; **✅ Versão 0.1.1 no editor e na implantação publicada**. ⚠️ só para OMS (se ainda sem credenciais), modo teste ou pausas |
| 7 | Abrir `https://{endereço da Vercel}/teste/` | **✅ 18/18** e "Frontend 0.1.1" no topo |
| 8 | Abrir `https://{endereço da Vercel}/` | Página MediQuo "Gestão de atestados", sem login e sem erro 404 (o `/{código}` passou a abrir o login no Incremento 1) |
| 9 | Planilha **Absenteísmo · Logs {ano}**, aba **Eventos** | Linhas `Instalação` e `Menu: …` com o seu e-mail |
| 10 | Menu **Pausar ou retomar lembretes** duas vezes | `pausa.lembretes` vai a `sim` e volta a `nao`; o Verificar mostra ⚠️ enquanto estiver `sim` |

### 0.2 Diagnóstico das integrações (só leitura)

Os dados reais ficam **só nas Propriedades do script**, por pouco tempo. Não cole nada disso em mensagem, planilha ou GitHub.

1. Suba ao Drive desta conta o `Atestado_e_declaracao_mevo.pdf` e o `atestado_tele.pdf`. Em cada um: botão direito → **Compartilhar → Copiar link**; o ID é o trecho entre `/d/` e `/view`.
2. Em **Propriedades do script**, crie:

| Propriedade | Valor |
|---|---|
| `DIAG_PDF_MEVO_ID` | ID do `Atestado_e_declaracao_mevo.pdf` no Drive |
| `DIAG_PDF_TELE_ID` | ID do `atestado_tele.pdf` no Drive |
| `DIAG_MEVO_TOKEN` | O número do **Token** impresso no quadro "Documento emitido via Mevo" |
| `DIAG_MEVO_CODIGO` | O **código de acesso** (4 dígitos) impresso no mesmo quadro |
| `DIAG_LINK_MEVO` | Um link real da Mevo, inteiro como chegou (de preferência com `?hash=…`, recebido há menos de 7 dias) |
| `DIAG_LINK_MEVO_VENCIDO` | (opcional) Um link da Mevo com `hash` de mais de 7 dias |
| `DIAG_LINK_MEMED` | Um link real da Memed, inteiro como chegou |

3. Menu **Absenteísmo → Diagnosticar integrações** (ou `diagnosticarIntegracoes` no editor).
4. Copie o **Registro de execução** inteiro e me mande. Ele não traz link, código, `hash`, token, código de acesso nem conteúdo de documento: só hosts, status, tipo e tamanho das respostas, marcas de assinatura e resultados.

O que o diagnóstico responde (especificação, seção 7):

| Pergunta | Onde no relatório |
|---|---|
| Serviços, profissionais, formulário (campo CPF e máscara), datas e horários da consulta e do lembrete | — AgendaZap |
| A assinatura PAdES da Mevo cobre o arquivo inteiro? Quais OIDs ICP-Brasil aparecem? | — PDFs de exemplo no Drive |
| A Mevo valida pelo token e código de acesso? Devolve o mesmo PDF (SHA-256 igual)? Recusa código errado? | — Mevo: validação |
| O que `re.mevosaude.com.br/{código}` devolve com e sem `hash` | — Mevo: link |
| A página da Memed já traz o texto no HTML ou monta por JavaScript? De onde busca os dados? | — Memed: link |
| Acesso à API da OMS, títulos da CID-11 em português, CID-10 | — OMS |
| Tamanho do índice `cad:` e da lista comprimida de uma empresa contra os limites do cache | — Cache |

### 0.3 Testes que criam e cancelam agendamentos (modo teste)

Ocupam a agenda real da médica por alguns segundos e mandam WhatsApp ao telefone de teste. Tudo é cancelado no fim, e o relatório confere na lista do AgendaZap.

1. Aba **Empresas** e **Alertas** preenchidas (`CONFIGURACAO.md`, passo 6).
2. `teste.ativo = sim` e `teste.telefones` com o seu celular e um segundo celular de teste. **Recarregar configuração.**
3. Propriedades do script: `DIAG_NOME`, `DIAG_CPF` (o seu), `DIAG_TELEFONE` (o seu), `DIAG_TELEFONE_2` (o segundo) e, se quiser, `DIAG_CPF_2` (outro CPF de teste) e `DIAG_EMPRESA` (ID da empresa cujos serviços usar).
4. Rodar **`testarIntegracoes`** no editor, **de manhã** (o serviço de lembrete só abre de manhã).

| Passo do relatório | Esperado |
|---|---|
| criar | ✅ SUCESSO; chega o WhatsApp da consulta |
| repetir com a mesma Idempotency-Key | ✅ mesmo agendamento (sem duplicar) |
| mesmo horário com outra chave | ✅ HORARIO (o AgendaZap recusa horário ocupado) |
| remarcar (novo horário) e cancelar o antigo com R | ✅ ✅ |
| cancelar com A (colaborador) | ✅ |
| conflito: mesmo CPF com outro telefone | ℹ️ o comportamento real (é o que queremos descobrir) |
| conflito: mesmo telefone com outro CPF | ℹ️ idem (só com `DIAG_CPF_2`) |
| lembrete | ✅; chega o WhatsApp do lembrete |
| limpeza e conferência | ✅ "conferidos como cancelados no AgendaZap" |

5. Me mande o Registro de execução.
6. **Depois:** apague todas as propriedades `DIAG_…`, volte `teste.ativo = nao` e **Recarregar configuração**.

## Incremento 1 · Configuração, empresas, acessos, temas, login, bloqueio e desbloqueio

Dados de teste: use o **modo teste** (`teste.ativo = sim`), para as sessões, bloqueios e colaboradores de teste ficarem na planilha **[TESTE] Absenteísmo · Estado**. Pessoas fictícias ou você mesmo, nunca um colaborador de cliente.

### 1.1 Atualizar

| # | O que fazer | Esperado |
|---|---|---|
| 1 | Criar os **6 arquivos novos** e substituir o conteúdo dos **12 alterados** (lista no `CONFIGURACAO.md`, passo 2) | São 30 `.gs` |
| 2 | Menu **Absenteísmo → Atualizar sistema** | Testes **✅ 97/97** e última linha **✅ Sistema atualizado (versão 0.2.0)** |
| 3 | **Implantar → Gerenciar implantações → ✏️ → Nova versão** | — |
| 4 | Menu **Verificar sistema** | Nenhum ❌; **✅ Versão 0.2.0 no editor e na implantação publicada**; linha **Acessos ativos** com as contagens |
| 5 | Recarregar a planilha (F5) | O menu ganhou **Desbloquear CPF…** e **Encerrar sessões…** |
| 6 | Abrir `https://{endereço da Vercel}/teste/` | **✅ 36/36** e "Frontend 0.2.0" |

### 1.2 Preparar os dados de teste

1. **Temas:** cole as linhas de tema de cada empresa (estão no projeto do Claude, fora do GitHub) e o ID da logo de cada uma no Drive (`CONFIGURACAO.md`, passo 6).
2. **Acessos:** uma linha para você como **ADMIN**, uma como **MEDICA** e uma como **RH** da primeira empresa (pode ser o mesmo CPF nas três; o papel muda a linha). Sem código por enquanto.
3. **Colaboradores** (só até o Incremento 2, que traz o cadastro): na planilha **[TESTE] Absenteísmo · Estado**, aba **Colaboradores**, uma linha por pessoa de teste:

| ID | Empresa | CPF | Nome | Nascimento | Telefone | Unidade | Ativo |
|---|---|---|---|---|---|---|---|
| `t1` | ID da empresa (ex.: `empresa-a`) | CPF de teste, 11 números | Nome | `dd/mm/aaaa` | `34900000001` | qualquer | `sim` |

4. Menu **Recarregar configuração**: deve dizer "Configuração válida" sem ⚠️ (se aparecer ⚠️, a mensagem diz a linha e o problema).

### 1.3 Roteiro no navegador

Use uma janela anônima para cada pessoa quando precisar de duas sessões ao mesmo tempo.

| # | O que fazer | Esperado (aceite) |
|---|---|---|
| 1 | Abrir `/{código do colaborador}` da empresa com aparência **MediQuo** | Login roxo MediQuo, só CPF e data de nascimento |
| 2 | `/admin` → entrar → aba **Aparência** → "Cores e logo da {empresa}" | Vale na hora, sem deploy |
| 3 | Recarregar `/{código do colaborador}` e `/{código do RH}` | Os dois abrem com as cores e a logo da empresa; o do RH tem o campo **Código de acesso** |
| 4 | Abrir `/{código do colaborador}` da **outra** empresa e entrar com o colaborador da primeira | "Não foi possível entrar…" com **(código XXXXXXXX)**, sem contar tentativa |
| 5 | Abrir `/qualquer-coisa` | Mesmo login, em MediQuo, sem dizer que o endereço está errado; nenhum login funciona |
| 6 | No endereço certo, errar a data de nascimento 3 vezes | 1ª e 2ª: "Não foi possível entrar"; 3ª: **"Acesso bloqueado depois de 3 tentativas erradas. Fale com o RH…"**; a data certa também não entra |
| 7 | Entrar no `/{código do RH}` com o seu CPF | Entra (o bloqueio do colaborador não tranca o da equipe) |
| 8 | No RH, aba **Aparência** → MediQuo | A tela do RH muda na hora; o login do colaborador, ao recarregar, abre em MediQuo. Volte para a da empresa |
| 9 | `/admin` → aba **Acessos** | O colaborador aparece em **CPFs bloqueados** com o CPF mascarado. **Desbloquear → Confirmar desbloqueio** |
| 10 | Entrar como o colaborador | Entra: "Olá, {primeiro nome}" |
| 11 | Fechar o navegador inteiro, abrir de novo `/{código do colaborador}` | Continua logado |
| 12 | Com o colaborador logado, errar 3 vezes a data **em outra janela anônima** | Bloqueia o login novo; a janela já logada continua funcionando ao recarregar (o bloqueio não derruba sessão aberta). Desbloqueie de novo pelo admin |
| 13 | `/admin` → **Acessos** → na sua linha de **Médica**: **Gerar código → Confirmar código** | Mostra o código de 6 números uma única vez |
| 14 | `/saude` sem o código | "Não foi possível entrar" (conta tentativa) |
| 15 | `/saude` com o código | Entra: "{nome} · Medicina do trabalho" |
| 16 | `/admin` → **Sessões** → empresa → **Encerrar sessões → Confirmar** | "N sessão(ões) encerrada(s)". O colaborador e o RH, ao recarregar ou clicar em algo, voltam ao login com "Sua sessão terminou" |
| 17 | Aba **Acessos** da planilha: mude a sua linha de RH para `Ativo = nao` | O RH logado cai na próxima ação. Volte para `sim` |
| 18 | **Sair** em cada frente | Volta ao login; o token antigo não vale mais |
| 19 | `/admin` → aba **Sistema** | Frontend e backend **0.2.0**, ✅ |
| 20 | `/admin` → **Sistema → Provocar uma falha** | "Falha inesperada. Tente novamente. **(código XXXXXXXX)**". Na planilha **[TESTE] Absenteísmo · Logs {ano}**, aba **Falhas**, uma linha cujo ID de correlação começa com esses 8 caracteres (em minúsculas), origem `servidor`, etapa `http/admin.testarFalha`. Em **Execuções**, o mesmo ID no erro, com a pilha |
| 21 | Aba **Eventos** da planilha de logs | Linhas `Login` (com o resultado de cada tentativa), `Desbloqueio`, `Aparência`, `Código de acesso gerado`, `Encerrar sessões`, `Sair`. Nenhuma com data de nascimento, código de acesso ou token |
| 22 | Menu **Desbloquear CPF…** e **Encerrar sessões…** | Funcionam pela planilha (o caminho quando o próprio admin está bloqueado) |

### 1.4 Prazos da sessão (sem esperar 48 h)

O prazo é conferido no servidor a cada chamada e na tela a cada minuto. Para conferir sem esperar:

1. Entre como RH. Na planilha **[TESTE] Absenteísmo · Estado**, aba **Sessoes**, ache a linha mais nova com papel `RH` e mude **Expira em** para alguns minutos atrás.
2. Menu **Recarregar configuração** (ele também faz o sistema reler as sessões da planilha).
3. Recarregue a página do RH: volta ao login. O mesmo vale para médica e admin (12 h).
4. A linha do colaborador não tem **Expira em**: não expira.

Os prazos de 48 h e 12 h também estão no `testarTudo()` (suíte "Sessão por papel").

## Incremento 2 · Cadastro por planilha e manual

Use o **modo teste** (`teste.ativo = sim`): os colaboradores ficam na planilha **[TESTE] Absenteísmo · Estado**. Só pessoas fictícias ou você mesmo. CPFs fictícios válidos para os testes: `012.345.678-90`, `390.533.447-05`, `862.883.667-57`, `734.065.510-76`, `153.509.460-56`, `471.235.869-64`.

### 2.1 Atualizar

| # | O que fazer | Esperado |
|---|---|---|
| 1 | Criar os **2 arquivos novos** (`21_Importacao`, `60_Avisos`) e substituir o conteúdo dos **11 alterados** (lista no `CONFIGURACAO.md`, passo 2) | São 32 `.gs` |
| 2 | Aba **Unidades** da configuração: as unidades de cada empresa (`CONFIGURACAO.md`, passo 6, Unidades). Para o teste, pelo menos `Centro` e `Norte` ativas e uma `Sul` com `nao` na primeira empresa, e uma unidade na segunda | — |
| 3 | Menu **Absenteísmo → Atualizar sistema** | Testes **✅ 121/121** e última linha **✅ Sistema atualizado (versão 0.3.0)** |
| 4 | **Implantar → Gerenciar implantações → ✏️ → Nova versão** | — |
| 5 | Menu **Verificar sistema** | Nenhum ❌; **✅ Versão 0.3.0 no editor e na implantação publicada**; linha **Unidades ativas** com a contagem por empresa |
| 6 | Abrir `https://{endereço da Vercel}/teste/` | **✅ 47/47** e "Frontend 0.3.0" |

### 2.2 Planilha de teste

Monte no Excel ou no Google Sheets (e baixe como .xlsx ou .csv) uma planilha com estes títulos **nesta ordem**, de propósito fora da ordem do modelo, com a coluna C **sem título e vazia** e uma coluna extra no fim:

| A | B | C | D | E | F | G |
|---|---|---|---|---|---|---|
| Unidade | CPF | | Nome completo | Data de nascimento | Telefone | Observações |
| Centro | 01234567890 (digite como número: o Excel tira o zero) | | Pessoa Teste Um | 05/03/1990 | 34900000001 | x |
| norte | 390.533.447-05 | | Pessoa Teste Dois | 21/07/1988 | (34) 99775-1111 | |
| Centro | 86288366757 | | Telefone Fixo | 01/01/1990 | 3432221111 | |
| Leste | 73406551076 | | Unidade Fora | 01/01/1990 | 34997750000 | |
| Sul | 15350946056 | | Unidade Inativa | 01/01/1990 | 34997750001 | |
| Centro | 47123586964 | | Repetido Um | 01/01/1990 | 34997750002 | |
| Centro | 47123586964 | | Repetido Dois | 01/01/1991 | 34997750003 | |

Para o CSV do Excel: **Arquivo → Salvar como → CSV (separado por vírgulas)**. O Excel brasileiro grava com `;` e em Windows-1252; os dois são aceitos, assim como `,` e UTF-8.

### 2.3 Roteiro no navegador

| # | O que fazer | Esperado (aceite) |
|---|---|---|
| 1 | `/{código do RH}` → entrar → aba **Cadastro** → **Baixar modelo** | Baixa `modelo-cadastro-colaboradores.csv` com os cinco títulos; abre no Excel com as colunas separadas |
| 2 | **Escolher a planilha** → a de 2.2 | "Planilha lida. Colunas ignoradas: Observações." e a **Conferência antes de gravar**: Novos **2**, Com erro **5** |
| 3 | Conferir os motivos, erros primeiro | Linha 4: "Parece telefone fixo…"; linha 5: **Unidade "Leste" não está entre as unidades da empresa**; linha 6: Unidade "Sul" está inativa; linhas 7 e 8: **CPF repetido na planilha (linhas 7 e 8)** |
| 4 | **Gravar 2 linhas válidas** | "Gravado: 2 novo(s)… 5 linha(s) com erro ficaram de fora" |
| 5 | Planilha **[TESTE] Absenteísmo · Estado**, aba **Colaboradores** | Duas linhas. CPF **`01234567890` com o zero**; **telefone `34900000001` (a coluna vazia no meio não fez o telefone sumir)**; nascimento `05/03/1990`; unidade `Norte` com N maiúsculo (o nome da configuração); Ativo `sim`; Períodos `[{"de":"…hoje…","ate":null}]`; Atualizado por `RH: {seu nome}` |
| 6 | Escolher **a mesma planilha de novo** | Conferência: Novos **0**, Sem mudança **2**, Com erro **5** (os mesmos). **Gravar** fica desabilitado. Nenhuma linha nova na aba (**reenvio não duplica**) |
| 7 | Na planilha do cliente, trocar o telefone da Pessoa Teste Dois, salvar e enviar | Alterados **1**, "Alterado · telefone"; ao gravar, a **mesma linha** da aba muda (nada é incluído) |
| 8 | `/{código do colaborador}` → entrar com `012.345.678-90` e `05/03/1990` | Entra: "Olá, Pessoa" (o colaborador importado já faz login) |
| 9 | Aba **Colaboradores** | As duas pessoas, com CPF, unidade e telefone. Buscar `390.533` acha a Pessoa Teste Dois; buscar `pessoa teste um` (sem maiúscula) acha a primeira |
| 10 | **Editar** na Pessoa Teste Um → trocar o celular → **Salvar alterações** | "Pessoa Teste Um atualizado(a)." |
| 11 | **Incluir colaborador**: CPF `123.456.789-00`, data `31/02/1990`, telefone `(34) 3222-1111`, sem unidade | O erro aparece embaixo de cada campo, sem chamar o servidor |
| 12 | Incluir `Joana Teste`, `734.065.510-76`, `10/10/1995`, `(34) 99111-2222`, unidade Norte | "Joana Teste incluído(a)." |
| 13 | Incluir de novo com o CPF da Pessoa Teste Um | Embaixo do CPF: "Este CPF já está cadastrado. Use "Editar" na lista de colaboradores" |
| 14 | Aba **Colaboradores** → **Inativar** na Joana → **Confirmar inativação** | "Joana Teste inativado(a)…"; em **Cadastro: Inativos** ela aparece "Inativo desde {hoje}". Na aba: Ativo `nao`, período com `ate` |
| 15 | Enviar uma planilha com a Joana | Reativados **1**; ao gravar, a aba **Avisos** ganha uma linha `RH · Reativação · ABERTO`, e a Joana volta como ativa, com um segundo período |
| 16 | Na aba **Casos** da planilha de Estado, incluir à mão uma linha: ID `teste`, Empresa (ID da empresa), Colaborador (ID da Pessoa Teste Um, coluna A da aba Colaboradores), Situação `PENDENTE_AGENDAMENTO`. Tentar **Inativar** a Pessoa Teste Um | "Não é possível inativar: há um atestado em andamento… Conclua o trâmite antes…" com o código. **Apague a linha de teste da aba Casos** depois |
| 17 | `/{código do RH}` da **outra** empresa (ou `/admin` → Cadastro → a outra empresa) → incluir alguém com o CPF da Pessoa Teste Um | Embaixo do CPF: **"Não foi possível cadastrar este CPF. Fale com a MediQuo."**, sem dizer o motivo. Na aba **Avisos**: `ADMIN · CPF em outra empresa` |
| 17 | `/admin` → aba **Colaboradores** → trocar a **Empresa** | A lista muda; a aba **Cadastro** passa a gravar na empresa escolhida |
| 19 | Planilha de logs do ano, aba **Eventos** | Linhas `Importação` (com as contagens), `Cadastro manual`, `Inativação`, `Reativação`, `CPF em outra empresa`. Nenhuma com data de nascimento |
| 20 | Menu **Verificar sistema** | ⚠️ **Avisos abertos: N** (os do cadastro). Para limpar o teste, mude a Situação deles para `RESOLVIDO` na aba Avisos (a tela de avisos chega com o painel) |

**Uma planilha com 1.000 pessoas** grava em poucos segundos (os novos entram numa única escrita). Se a tela disser que o servidor demorou, envie a mesma planilha de novo: o reenvio não duplica ninguém.

## Incremento 3 · Envio do atestado e agendamento

Use o **modo teste** (`teste.ativo = sim`) com o seu celular em `teste.telefones`: casos e agendamentos ficam na planilha **[TESTE] Absenteísmo · Estado**, os arquivos em **[TESTE] Absenteísmo**, e o AgendaZap só aceita consulta para os telefones de teste. As consultas de teste **ocupam a agenda real da médica**: cancele todas no fim (passo 3.4). Use um colaborador de teste com o **seu** CPF e o **seu** celular (Incremento 2). Nunca um atestado de colaborador de cliente.

### 3.1 Atualizar

| # | O que fazer | Esperado |
|---|---|---|
| 1 | Criar os **6 arquivos novos** (`30_Casos`, `31_Envio`, `40_Drive`, `53_Agenda`, `54_Reconciliacao`, `92_Suporte`) e substituir o conteúdo dos **16 alterados** (lista no `CONFIGURACAO.md`, passo 2) | São 38 `.gs` |
| 2 | Aba **Empresas**: colunas **Serviço da consulta** e **Atendente da consulta** de cada empresa (os números do AgendaZap) | — |
| 3 | Menu **Absenteísmo → Atualizar sistema** | Testes **✅ 153/153** e última linha **✅ Sistema atualizado (versão 0.4.0)**. A instalação incluiu `consulta.duracao_minutos = 30` na aba Parametros e o gatilho `gatilhoReconciliacao` |
| 4 | **Implantar → Gerenciar implantações → ✏️ → Nova versão** | — |
| 5 | Esperar 10 min e menu **Verificar sistema** | Nenhum ❌; **✅ Versão 0.4.0**; **✅ Reconciliação com o AgendaZap: última há N min**; **✅ Médica da orientação da consulta**; **✅ Cancelamentos pendentes no AgendaZap: 0** |
| 6 | Abrir `https://{endereço da Vercel}/teste/` | **✅ 56/56** e "Frontend 0.4.0" |

### 3.2 Roteiro no navegador (de preferência no celular)

Tenha à mão o `atestado_tele.pdf` (do projeto) e um PDF qualquer que não seja atestado.

| # | O que fazer | Esperado (aceite) |
|---|---|---|
| 1 | `/{código do colaborador}` → entrar | "Olá, {nome}" e **Enviar atestado** com o texto de privacidade, o aviso de CID e a escolha **PDF** ou **Link**. Nenhuma pergunta de tipo ou plataforma |
| 2 | Escolher um arquivo `.jpg` (ou um PDF acima de 5 MB) | Erro na tela, sem chamar o servidor |
| 3 | Enviar o `atestado_tele.pdf` | "**Atestado recebido.** O envio só termina quando você escolher o horário da consulta." e a agenda com os dias livres (até 7 dias à frente). O envio some da tela |
| 4 | **Fechar a aba** sem agendar. Abrir o endereço de novo | Continua logado e a **agenda aparece primeiro**, com o mesmo aviso. No histórico, o envio de hoje com a etiqueta **Falta agendar** |
| 5 | Planilha **[TESTE] Absenteísmo · Estado**, aba **Casos** | Uma linha `PENDENTE_AGENDAMENTO`, origem `PDF`, com o ID do arquivo. Na pasta **[TESTE] Absenteísmo / {empresa} / {ano} / Atestados**, o PDF com o ID do caso como nome |
| 6 | Procurar o envio na tela | Não aparece enquanto falta agendar: só a agenda (o servidor também recusa outro envio; o reenvio do mesmo PDF está no `testarTudo()`) |
| 7 | Escolher um dia e um horário → **Agendar** com **dois cliques rápidos** | "Consulta marcada. O envio do atestado está concluído." Chega **um** WhatsApp do AgendaZap. Aba **Agendamentos**: **uma** linha `ATIVO` com o ID e o hash do AgendaZap; o caso foi a `AGENDADO` |
| 8 | Tela | **Sua consulta**, com dia, hora, orientação com o nome da médica e os botões **Remarcar** e **Cancelar**. O envio continua disponível embaixo |
| 9 | **Remarcar** → outro horário → **Agendar** | "Consulta remarcada." e a nova data. No AgendaZap: o novo ativo e o antigo cancelado como **reagendado**. Na aba Agendamentos: o antigo `REAGENDADO`, o novo `ATIVO` |
| 10 | **Cancelar** → **Confirmar cancelamento** | "Consulta cancelada. Escolha um novo horário para concluir o envio do atestado." e **a agenda volta**. No AgendaZap: cancelado pelo cliente |
| 11 | Agendar de novo. Depois **cancelar a consulta direto no painel do AgendaZap**, esperar até 10 min e recarregar a página | A agenda voltou: o caso está de novo em "falta agendar" (reconciliação) |
| 12 | Agendar de novo. No painel do AgendaZap, **remarcar** essa consulta para outro horário (do mesmo serviço e telefone). Esperar até 10 min e recarregar | A tela mostra o **novo horário** (a reconciliação adotou a remarcação) |
| 13 | Com a consulta marcada, enviar **outro atestado** (um PDF diferente) | "Atestado recebido. Este atestado será visto na sua consulta de {dd/mm}, às {hh:mm}.", sem pedir novo horário. Aba **Casos**: o segundo caso `AGENDADO`, ligado ao mesmo agendamento |
| 14 | Aba **Agendamentos**: mude a **Data e hora** da consulta ativa para daqui a 5 min (formato `aaaa-mm-dd hh:mm`) e menu **Recarregar configuração**. Recarregue a página | "**Sua consulta é agora.**" em destaque, sem os botões de remarcar e cancelar, pelo relógio do servidor (mude a hora do celular: nada muda). Depois do fim (30 min), a consulta sai da tela. Faça o teste logo: na próxima reconciliação (até 10 min) o sistema volta sozinho ao horário do AgendaZap, que é o certo |
| 15 | Envio **por link**: colar um link qualquer de outro site (ex.: `https://exemplo.com/abc`) | "Este link não é de uma plataforma reconhecida. Envie o PDF do atestado." com o código. Nenhum caso novo |
| 16 | Colar um link da Mevo de um atestado seu (se tiver) | Atestado recebido e agenda, como no PDF. Na pasta, a cópia que a Mevo devolveu (PDF ou página). Se a Mevo não devolver o documento: "Não conseguimos abrir este link. Envie o PDF do atestado." e nenhum caso |
| 17 | `/admin` → **Sistema → Provocar uma falha** e depois, no editor: arquivo **`92_Suporte`**, `codigo: 'XXXXXXXX'` (os 8 caracteres) → **`rastrearCaso`** | O Registro de execução mostra a falha e as chamadas com aquele ID |
| 18 | No `92_Suporte`, `cpf: '{o seu CPF}'`, `codigo: ''` → **`rastrearCaso`** | **Linha do tempo do caso**: os casos (situação, origem, datas), o histórico de cada transição, os agendamentos, as sessões, os eventos (envio, agendar, remarcar, cancelar, reconciliação), as chamadas ao AgendaZap com tempo e tentativas. **Sem CID, sem link, sem hash e sem conteúdo do atestado.** Apague o CPF do arquivo depois |
| 19 | Planilha de logs do ano: abas **Eventos**, **Integrações** e **Execuções** | `Envio de atestado`, `Agendamento`, `Remarcação`, `Cancelamento` e, quando houver, `Reconciliação: …`; chamadas `POST /agendamentos` e `PATCH /editar_agendamento` com status e tempo; o resumo de cada reconciliação. Nenhuma linha com link, `hash` ou nascimento |
| 20 | Ferramentas do desenvolvedor do navegador (aba Rede) numa chamada `colab.estado` | A resposta traz situação, consulta e histórico. **Nunca** ID de arquivo, CID, dias, dados lidos ou parecer |

### 3.3 Conflito de cadastro

Só se tiver um segundo celular de teste em `teste.telefones`: cadastre um colaborador de teste com o **mesmo CPF** de um agendamento antigo do AgendaZap e **outro telefone**, e tente agendar. Se o AgendaZap recusar: "Não foi possível agendar agora…", o caso fica em "falta agendar" e a aba **Avisos** ganha `RH · Conflito de cadastro` e `ADMIN · Conflito de cadastro`. (Depende do comportamento real registrado no 0.3 do diagnóstico.)

### 3.4 Limpar

1. Na tela do colaborador, **Cancelar** a consulta que ficou marcada.
2. Confira no painel do AgendaZap: nenhum agendamento de teste ativo.
3. Avisos de teste: mude a Situação para `RESOLVIDO` na aba Avisos. Casos de teste ficam na planilha de teste (nada é apagado).
4. `teste.ativo = nao` e **Recarregar configuração**, quando terminar.

## Incremento 4 · Lembretes

Use o **modo teste** (`teste.ativo = sim`) com o seu celular em `teste.telefones`: só os telefones de teste recebem lembrete, e a fila fica na planilha **[TESTE] Absenteísmo · Estado**. Os lembretes são agendamentos no serviço de lembrete (não ocupam a agenda da médica).

### 4.1 Atualizar

| # | O que fazer | Esperado |
|---|---|---|
| 1 | Criar os **2 arquivos novos** (`50_Fila`, `52_Lembretes`) e substituir o conteúdo dos **8 alterados** (`00_Config`, `60_Avisos`, `80_Gatilhos`, `82_Instalacao`, `83_Verificacao`, `84_Versao`, `90_Testes`, `92_Suporte`) | São 40 `.gs` |
| 2 | Aba **Alertas** da configuração: uma linha por empresa (`CONFIGURACAO.md`, passo 6) | — |
| 3 | Menu **Absenteísmo → Atualizar sistema** | Testes **✅ 171/171** e última linha **✅ Sistema atualizado (versão 0.5.0)**. A instalação criou o gatilho `gatilhoLembretes` |
| 4 | **Implantar → Gerenciar implantações → ✏️ → Nova versão** | — |
| 5 | Esperar 2 min e menu **Verificar sistema** | Nenhum ❌; **✅ Versão 0.5.0**; **✅ Lembretes de {empresa}: serviço …, atendente …, a partir de 09:00** para cada empresa; **✅ Lembretes: gatilho rodando**; **✅ Fila de lembretes de hoje: …** |
| 6 | Abrir `https://{endereço da Vercel}/teste/` | **✅ 56/56** e "Frontend 0.5.0" |

### 4.2 Roteiro

O lembrete só começa **no dia seguinte** ao envio e só sai entre `lembrete.inicio` e `lembrete.fim`. Os passos 3 e 4 adiantam isso para o teste não esperar até amanhã às 09:00.

| # | O que fazer | Esperado (aceite) |
|---|---|---|
| 1 | Com o colaborador de teste (o **seu** CPF e celular), enviar um PDF e **não agendar** | Agenda na tela, caso `PENDENTE_AGENDAMENTO` na aba Casos |
| 2 | No editor, arquivo `92_Suporte` → **`simularLembretesDeHoje`** → Executar | Você aparece em **Ficam de fora**, com "ficou pendente hoje: o lembrete começa amanhã" |
| 3 | Aba **Casos** (planilha de teste): na coluna **Enviado em** do seu caso, ponha a data de **ontem** (mesma hora) | — |
| 4 | Se agora não estiver entre 09:00 e 12:00: aba **Parametros**, `lembrete.inicio` = a hora atual arredondada para baixo (ex.: `15:00`) e `lembrete.fim` = uma hora depois. Em qualquer caso, menu **Recarregar configuração** (a fila do dia é remontada na hora) | — |
| 5 | **`simularLembretesDeHoje`** de novo | Você em **Recebem hoje**, na posição 1, "pendente desde {ontem}", o serviço de lembrete da sua empresa e "ainda não está na fila" |
| 6 | Esperar 1 a 2 min | Chega **um** WhatsApp do AgendaZap com a mensagem do serviço de lembrete **da sua empresa** (e o endereço de colaborador dela). Aba **Fila**: uma linha `{hoje}|{seu ID}|COLABORADOR`, `ENVIADO`, com data e hora e o ID do AgendaZap |
| 7 | Menu **Recarregar configuração** (remonta a fila) e esperar 3 min | **Nenhum** WhatsApp novo; a aba Fila continua com **uma** linha sua de hoje (um por pessoa por dia, mesmo com reprocessamento) |
| 8 | **`simularLembretesDeHoje`** | Você em **Recebem hoje** com "na fila: ENVIADO" (a simulação bate com o que saiu) |
| 9 | Menu **Pausar ou retomar lembretes** → pausar. Em **Execuções**, abra uma execução de `gatilhoLembretes` | O resumo diz `pausado: true`. **Verificar sistema**: ⚠️ Lembretes pausados. Retome pelo mesmo menu |
| 10 | Agendar a consulta pela tela do colaborador. **`simularLembretesDeHoje`** | Você sai de **Recebem hoje** e aparece só em "Já na fila de hoje e sem pendência agora". Amanhã não sai lembrete (quem agendou sai da fila) |
| 11 | Depois de `lembrete.fim`, aba **Avisos** | `RH · Resumo dos lembretes` e `ADMIN · Resumo dos lembretes` da sua empresa: "Lembretes de {hoje}: 1 enviado(s), 0 recusado(s)…" |
| 12 | Planilha de logs do ano | **Eventos**: `Lembrete · Enviado` (com o seu CPF e o caso), `Resumo dos lembretes` e `Suporte: simularLembretesDeHoje` com o seu e-mail. **Integracoes**: `POST /agendamentos (lembrete)` com status e tempo. **Execuções**: um resumo de `gatilhoLembretes` por minuto, mesmo sem nada a fazer |
| 13 | `92_Suporte`, `cpf: '{o seu CPF}'` → **`rastrearCaso`** | Na linha do tempo, `Evento · Lembrete · Enviado`. Apague o CPF do arquivo depois |
| 14 | Volte `lembrete.inicio = 09:00` e `lembrete.fim = 12:00` e **Recarregar configuração** | — |

### 4.3 Recusa do AgendaZap (opcional)

Só se tiver um segundo celular de teste em `teste.telefones`: um colaborador de teste com o **mesmo CPF** de um cliente que já existe no AgendaZap com **outro telefone**, e um caso pendente desde ontem (passos 3 e 4). Esperado: na aba Fila, `RECUSADO` com o retorno da API (ex.: "HTTP 422: CPF já está cadastrado…"); aba **Falhas** com `lembretes/enviar · LEMBRETE_RECUSADO`; aba **Avisos** com `RH · Lembrete recusado` e `ADMIN · Lembrete recusado`; nenhuma nova tentativa no mesmo dia e **nunca** outro CPF (no AgendaZap, nenhum agendamento com CPF diferente do cadastro).

### 4.4 Limpar

1. Cancele a consulta de teste pela tela do colaborador (ela ocupa a agenda da médica).
2. Avisos de teste: Situação `RESOLVIDO` na aba Avisos.
3. `teste.ativo = nao` e **Recarregar configuração**, quando terminar.

## Incremento 5 · Leitura do atestado, tipo e autenticidade

Use o **modo teste** (`teste.ativo = sim`) e o colaborador de teste (o **seu** CPF e nascimento). Os documentos de teste são **fictícios**: os PDFs da pasta `assets/js/teste/pdfs/` do repositório (paciente "Marina Teste Alves", CPF 987.654.321-00, médico "PAULO FICTICIO RAMOS", CRM 123456/SP), baixados de `https://{endereço da Vercel}/assets/js/teste/pdfs/…`. Como o paciente fictício não é você, a autenticidade desses PDFs sai **DIVERGENTE** ("nome do paciente diferente do cadastro"): é o esperado e mostra a coerência funcionando.

### 5.1 Atualizar

| # | O que fazer | Esperado |
|---|---|---|
| 1 | Criar os **5 arquivos novos** (`32_Leitura`, `33_Autenticidade`, `34_MedicosMediQuo`, `36_RegrasAtestado`, `95_TestesLeitura`) e substituir o conteúdo dos **8 alterados** (`00_Config`, `03_Http`, `31_Envio`, `80_Gatilhos`, `83_Verificacao`, `84_Versao`, `90_Testes`, `92_Suporte`). O `36_RegrasAtestado` é gerado: cole como está, sem editar | São 45 `.gs` |
| 2 | Aba **Médicos MediQuo**: uma linha por médico da MediQuo (A nome completo, B CRM). Para o teste do passo 5.2/9, inclua também a linha fictícia `Paulo Ficticio Ramos` · `CRM-SP 123456` | — |
| 3 | Menu **Absenteísmo → Atualizar sistema** | Testes **✅ 200/200** e última linha **✅ Sistema atualizado (versão 0.6.0)**. A instalação criou o gatilho `gatilhoAutenticidade` |
| 4 | **Implantar → Gerenciar implantações → ✏️ → Nova versão** | — |
| 5 | Menu **Verificar sistema** | Nenhum ❌; **✅ Versão 0.6.0**; **✅ Médicos MediQuo: N na aba**; **✅ Validações na plataforma esperando nova tentativa: 0**; os 45 arquivos presentes |
| 6 | Abrir `https://{endereço da Vercel}/teste/` | **✅ 70/70** e "Frontend 0.6.0". As suítes "Leitura do atestado: regras" e "Leitura do PDF no navegador" leem os PDFs fictícios com o pdf.js (precisa de internet: o pdf.js vem do jsDelivr). Um erro no console com `leitura.pdf` é esperado: é o caso de teste da falha de leitura |

### 5.2 Roteiro no navegador (de preferência no celular)

| # | O que fazer | Esperado (aceite) |
|---|---|---|
| 1 | Entrar como colaborador e enviar `mevo-ficticio.pdf` (atestado na página 1, declaração na página 2) | A agenda abre na hora ("Atestado recebido"). Aba **Casos**: `PENDENTE_AGENDAMENTO`, **Indício de tipo** `atestado` (não é barrado pela declaração da página 2), **Plataforma** `mevo`, **Hash do código/token** preenchido |
| 2 | Sem agendar, esperar uns segundos e reabrir a aba Casos | **Situação da leitura** `OK`; **Leitura (JSON)** com `"tipo":"atestado"`, `dias` 3, `inicio` 2027-01-05, `fim` 2027-01-07, CID `T18.5`, emissor com CRM 123456 SP `"fonte":"metadados"` e `"registroConfere":true`; `paciente` só com `confere`/`difere` (nenhum CPF nem nascimento) |
| 3 | Mesma linha: **Autenticidade** e **Camadas (JSON)** | `DIVERGENTE` com "nome do paciente diferente do cadastro; CPF do paciente diferente do cadastro…"; em Camadas, a validação na plataforma `NAO_CONFERIDO` ou `DIVERGENTE` (o token fictício não existe na Mevo). Nunca recusa: o caso segue para a agenda |
| 4 | Agendar a consulta e enviar `declaracao-ficticia.pdf` | Segue para a agenda (não é barrado: no PDF, o navegador só dá o indício). Aba Casos: `AGENDADO` (ligado à consulta marcada, D13) com **Indício de tipo** `declaracao`: fila "Possível declaração" da médica (Incremento 6) |
| 5 | Cancelar a consulta e enviar `digitalizado-ficticio.pdf` (só imagem) | Agenda na hora; a leitura rápida não dá indício (página sem texto). Em até ~30 s (o OCR baixa o modelo na 1ª vez), **Leitura (JSON)** com `"metodo":"ocr"` e a confiança em cada campo |
| 6 | Agendar. Colar um link **real** da Memed de uma **declaração de comparecimento** | Mensagem "Este documento é uma declaração de comparecimento, não um atestado…", sem agenda; histórico "Declaração de comparecimento (não é atestado)". Aba Casos: `DECLARACAO`, **Tipo lido pelo servidor** `declaracao`. *Se a Memed devolver só a casca da página (o diagnóstico 0.2 diz), o caso segue como atestado com leitura pendente: me mande o resultado* |
| 7 | Colar um link **real** da Memed de um **atestado** | Segue para a agenda; **Tipo lido pelo servidor** `atestado`, dias e CID lidos (com a mesma ressalva do passo 6) |
| 8 | Colar um link **real** da Mevo com `?utm_source=whatsapp&s=w` ou com `?hash=…&s=wpp` | Reconhecido sem perguntar tipo nem plataforma. Na planilha de logs, **nenhuma** linha (Eventos, Integracoes, Falhas) contém o `hash`, o código do link ou o link |
| 9 | Aba **Médicos MediQuo** com a linha fictícia do passo 5.1/2 | O emissor do `mevo-ficticio.pdf` sairá "Sim" na coluna "Emitido por médico da MediQuo?" (as listas chegam nos Incrementos 6 e 7; a regra está em `testarTudo`). Apague a linha fictícia depois |
| 10 | No celular, abrir a tela de envio com a internet bem fraca (ou modo avião depois de abrir) e enviar um PDF | O envio não espera a leitura. Na aba **Falhas** (ou no log técnico), a falha da leitura aparece como `colaborador/leitura.pdf` com o código (ex.: `LIB_LOAD_FAILED`), **sem nenhum valor lido**. A aba Casos fica com leitura `PENDENTE` ou `FALHA` |
| 11 | `92_Suporte`, `cpf: '{o seu CPF}'` → **`rastrearCaso`** | Cada caso com "leitura OK/PENDENTE/FALHA", o indício, o tipo lido pelo servidor e a autenticidade com o motivo, sem CID nem dado lido |

### 5.3 Atestado com consulta já marcada e duplicado

- Enviar de novo o **mesmo** `mevo-ficticio.pdf` com o caso em andamento: nada novo é criado (envio repetido, pelo arquivo ou pelo token).
- Com um segundo colaborador de teste da mesma empresa, enviar o mesmo PDF: a autenticidade do segundo caso traz "o mesmo documento foi enviado por outra pessoa".

### 5.4 Validação da Mevo com um PDF real (depois do diagnóstico)

O diagnóstico (0.2) mostra se a Mevo responde no formato do validador do ITI (`signatureFiles`) e se devolve o mesmo arquivo. Com isso confirmado, um PDF **real** da Mevo do **próprio** colaborador de teste sai `CONFERIDO` ("a plataforma devolveu o mesmo arquivo para o token impresso"). Se o arquivo vier de um domínio que não está na aba Plataformas, o motivo diz qual: acrescente-o em **Domínios aceitos** (`CONFIGURACAO.md`, Plataformas). Não suba PDF real ao repositório nem à planilha de testes.

### 5.5 Limpar

1. Cancele as consultas de teste pela tela do colaborador.
2. Apague a linha fictícia da aba Médicos MediQuo.
3. `teste.ativo = nao` e **Recarregar configuração**, quando terminar.

## Incremento 6 · Frente da médica e parecer em PDF

Use o **modo teste** e os documentos fictícios do Incremento 5 (`assets/js/teste/pdfs/`). Para a médica, uma linha na aba **Acessos** com papel `MEDICA`, o **seu** CPF e nascimento e CRM (ou a médica real, com o código de acesso dela). O novo `assinado-ficticio.pdf` tem assinatura digital de uma **AC fictícia de teste** (não ICP-Brasil): serve para ver a verificação dizer "certificado fora da ICP-Brasil".

### 6.1 Atualizar

| # | O que fazer | Esperado |
|---|---|---|
| 1 | Criar os **6 arquivos novos** (`37_AcoesCaso`, `38_ConferenciaMedica`, `41_Parecer`, `42_Abertura`, `61_Painel`, `96_TestesMedica`) e substituir o conteúdo dos **8 alterados** (`03_Http`, `04_Erros`, `11_Auth`, `33_Autenticidade`, `52_Lembretes`, `83_Verificacao`, `84_Versao`, `90_Testes`) | São 51 `.gs` |
| 2 | Menu **Absenteísmo → Atualizar sistema** | Testes **✅ 222/222** e **✅ Sistema atualizado (versão 0.7.0)** |
| 3 | **Implantar → Gerenciar implantações → ✏️ → Nova versão** | — |
| 4 | Menu **Verificar sistema** | Nenhum ❌; **✅ Versão 0.7.0**; os 51 arquivos presentes |
| 5 | Abrir `https://{endereço da Vercel}/teste/` | **✅ 83/83** e "Frontend 0.7.0". As suítes "Médica: fila, etiquetas e filtros" e "Médica: assinatura do PDF com PKI.js" rodam sem login. Um erro no console com `leitura.pdf` continua esperado (caso de teste do Incremento 5) |

### 6.2 Preparar

Como colaborador de teste (empresa A): enviar `assinado-ficticio.pdf` e agendar para hoje, no primeiro horário livre. Com um segundo colaborador de teste (se tiver), enviar `declaracao-ficticia.pdf` e agendar para outro dia.

### 6.3 Roteiro no navegador (computador)

| # | O que fazer | Esperado (aceite) |
|---|---|---|
| 1 | Abrir `/saude/` e entrar com o CPF, nascimento e código da médica | **Fila de trabalho**: "Consultas de hoje" com o horário e o nome; "Possíveis declarações" com o caso da declaração. Nenhum CPF na tela |
| 2 | Abas **Casos** e **Colaboradores**: filtrar por empresa, situação e nome (sem acento) | A lista muda na hora, sem "Carregando". Colaboradores mostra também quem nunca enviou |
| 3 | Abrir o caso → **Ver atestado** | O PDF aparece desenhado na tela, com "Baixar". Na planilha de logs, aba Eventos: "Abertura de atestado" (sem conteúdo) |
| 4 | **Verificar assinatura e plataforma** | "Não conferido: assinatura íntegra, mas o certificado não é da ICP-Brasil" (é a AC fictícia). Com um PDF **real** da Mevo do seu cadastro (sem subir ao repositório): "Conferido: assinatura ICP-Brasil verificada" |
| 5 | **Leitura do atestado**: trocar Dias para 4 e Fim para um dia depois → **Salvar correção** | "Correção salva. Vale em todas as telas." Na aba Casos da planilha, o lido continua lá e a correção fica ao lado |
| 6 | Antes do horário da consulta | **Emitir parecer** desabilitado: "O parecer fica disponível a partir do horário da consulta" |
| 7 | Depois do início: escrever o parecer → **Ver prévia** → **Emitir parecer** | "Parecer nº {ano}-0001 emitido". Na pasta `{empresa}/{ano}/Pareceres` do Drive de teste, `{ano}-0001-v1.pdf` com empresa, colaborador, atestado, consulta, texto, médica e CRM. Nenhuma palavra "homologar", "abonar", "apto" ou "ASO" |
| 8 | Mudar o texto → **Emitir nova versão** | v2 vigente; a v1 continua listada e abre |
| 9 | No caso da declaração: **Tipo do documento** → Declaração de comparecimento, com motivo | Caso vira `DECLARACAO`; a consulta é cancelada no AgendaZap (se nenhum outro caso estiver ligado a ela) e o colaborador não recebe lembrete. O parecer de declaração pode ser emitido |
| 10 | Num terceiro caso agendado, depois do horário: **Não compareceu** (dois cliques) | Volta a "Faltou" na fila "Enviou e não agendou"; o lembrete volta no dia seguinte |
| 11 | Mudar o mesmo caso em duas abas e salvar na que ficou para trás | "Este caso mudou desde que a tela foi aberta…" e a tela recarrega o caso |
| 12 | **Sair** | Volta ao login, sem nenhum nome ou dado do caso na página |

### 6.4 Limpar

1. Cancele as consultas que sobraram pela tela do colaborador.
2. `teste.ativo = nao` e **Recarregar configuração**, quando terminar.

## Incremento 7 · RH e admin: casos, colaboradores, pareceres, avisos, dashboard e linha de base

Use o **modo teste**, com os casos que sobraram do Incremento 6 (ou envie dois ou três atestados fictícios de `assets/js/teste/pdfs/` com colaboradores de teste de unidades diferentes). O telefone de exemplo passou a ser o fictício `34900000001`: nos testes do navegador, use sempre os celulares da lista `teste.telefones`.

### 7.1 Atualizar

| # | O que fazer | Esperado |
|---|---|---|
| 1 | Criar os **2 arquivos novos** (`62_LinhaBase`, `97_TestesPainel`) e substituir o conteúdo dos **10 alterados** (`00_Config`, `03_Http`, `05_Texto`, `60_Avisos`, `61_Painel`, `82_Instalacao`, `83_Verificacao`, `84_Versao`, `90_Testes`, `96_TestesMedica`) | São 53 `.gs` |
| 2 | Menu **Absenteísmo → Atualizar sistema** | Testes **✅ 237/237** e **✅ Sistema atualizado (versão 0.8.0)** |
| 3 | **Implantar → Gerenciar implantações → ✏️ → Nova versão** | — |
| 4 | Menu **Verificar sistema** | Nenhum ❌; **✅ Versão 0.8.0**; os 53 arquivos presentes |
| 5 | Abrir `https://{endereço da Vercel}/teste/` | **✅ 103/103** e "Frontend 0.8.0". As suítes novas são "Dashboard: indicadores conferidos à mão" e "RH e admin: casos, colaboradores, CID-11 e CSV". O erro no console com `leitura.pdf` continua esperado |

### 7.2 Preparar a linha de base e o início no produto

1. Aba **Unidades** da configuração: preencha **Início no produto** das unidades de teste (ex.: `01/12/2026`).
2. Aba **LinhaBase**: alguns meses antes da entrada, por unidade (ex.: `empresa-a · Centro · mes · 2026-06 · 19`; seis linhas por unidade bastam). Ou, depois do passo 7.4-1, pela tela do admin.
3. **Recarregar configuração**. O **Verificar sistema** mostra ⚠️ para linha errada (unidade fora da aba Unidades, período fora do formato, número inválido, período repetido), com o número da linha.

### 7.3 Roteiro do RH (computador)

| # | O que fazer | Esperado (aceite) |
|---|---|---|
| 1 | Entrar pelo endereço do RH da empresa A | Abre na aba **Painel**: "Avisos" no topo com a contagem de abertos; filtros de período e unidade; a frase de cobertura ("N de M atestados com dias · K ainda não conferidos pela médica") |
| 2 | Conferir os números à mão com os casos de teste | Atestados contam no mês de início; um atestado que cruza o mês põe os dias nos dois meses; dois atestados sobrepostos da mesma pessoa contam os dias uma vez; declaração não soma dias; caso encerrado não aparece. Taxa = dias ÷ soma, dia a dia, dos colaboradores ativos |
| 3 | **Linha de base × operação** | Uma figura por unidade: meses da linha de base em cinza, meses de operação em roxo, marco "entrada", linhas de média (tracejada) e mediana (pontilhada) com o número na ponta, variação em % dos meses fechados; o mês atual com `*` e sem variação. "Semana" troca para a linha de base semanal (ou diz que não foi informada) |
| 4 | Trocar o período e a unidade | Tudo muda na hora, sem "Carregando" |
| 5 | Abrir **Avisos** → **Marcar como resolvido** (dois cliques) | Vira "Resolvido por {seu nome} em {data}". Na aba Avisos do Estado, colunas Resolvido por/em preenchidas; nada apagado. O RH não vê avisos do admin (ex.: "CPF em outra empresa") nem de outra empresa |
| 6 | Aba **Casos** | "Enviou e não agendou" no topo, quem espera há mais tempo primeiro, com dias parado, lembretes e "Faltou 1 vez"/"Cancelou"/"Conflito de cadastro". Abaixo, os documentos com filtros. Atestado divergente sem parecer aparece como **"Em análise pela médica"**; CID e dias com "conferido" ou "não conferido" |
| 7 | Clicar no ícone de PDF do atestado e do parecer | O documento aparece desenhado na tela, com "Baixar". Aba Eventos dos logs: "Abertura de atestado" e "Abertura de parecer" com o seu nome |
| 8 | Aba **Colaboradores** | Novas colunas Atestados, Dias (sobrepostos uma vez), Último caso e Parecer (ícone abre o vigente). **Exportar CSV** baixa a lista filtrada; abra no Excel: acentos certos e um nome começando com `=` aparece como texto |
| 9 | Ferramentas do navegador → Rede → resposta de `gestao.painel` | Sem CPF, nascimento, motivo da autenticidade, alertas de leitura, nem nada da empresa B |
| 10 | **Sair** | Volta ao login, sem nenhum dado na página |

### 7.4 Roteiro do admin (computador)

| # | O que fazer | Esperado (aceite) |
|---|---|---|
| 1 | Abrir `/admin/` | Abre na aba **Painel**, com "Empresa: Todas" no topo e todos os avisos (inclusive os gerais, "Todas"). Escolher uma empresa filtra painel, casos e avisos na hora |
| 2 | Aba **Linha de base**: escolher empresa e unidade, **Período** `2026-05`, **Atestados** `20` → **Salvar período** | "Período salvo"; a tabela e a média/mediana mudam; a linha aparece na aba LinhaBase (período como texto) e o evento "Linha de base" fica no log com o valor anterior. Período `julho` mostra o erro embaixo do campo |
| 3 | Aba **Casos** → **Gerenciar** num caso em "falta agendar" → motivo **Envio duplicado** → **Encerrar caso** (dois cliques) | "Caso encerrado"; o caso some de "Enviou e não agendou" e fica "Encerrado"; nenhum lembrete no dia seguinte; consulta marcada (se houver e não for de outro caso) cancelada no AgendaZap |
| 4 | **Gerenciar** outro caso → Tipo **Declaração de comparecimento** com motivo | Caso vira Declaração e entra em "Declarações identificadas" no dashboard |
| 5 | Abas **Colaboradores** e **Cadastro** | Iguais às do RH, com o seletor de empresa próprio e as colunas dos casos |

### 7.5 Limpar

1. Remova pela tela do admin os períodos de linha de base de teste, se não forem os reais.
2. `teste.ativo = nao` e **Recarregar configuração**, quando terminar.

## Incremento 8 · Segurança, casos de borda, modo teste completo e virada para produção

Use o **modo teste** até o passo 8.5. O que dá para conferir sem Google, AgendaZap e navegador já está nas suítes novas: **"Incremento 8: isolamento entre empresas (15)"**, **"horário dos lembretes (15)"**, **"casos de borda da agenda (15)"** e **"retenção, linguagem e produção (15)"** no `testarTudo()`, e **"Código publicado: DOM seguro e armazenamento (11, 15)"** na `/teste/`. O roteiro abaixo cobre o resto da seção 15 do prompt.

### 8.1 Atualizar

| # | O que fazer | Esperado |
|---|---|---|
| 1 | Criar os **2 arquivos novos** (`85_Producao`, `98_TestesAceite`) e substituir o conteúdo dos **12 alterados** (`00_Config`, `07_ModoTeste`, `13_Sessao`, `51_AgendaZap`, `52_Lembretes`, `54_Reconciliacao`, `61_Painel`, `81_Menu`, `83_Verificacao`, `84_Versao`, `90_Testes`, `96_TestesMedica`) | São 55 `.gs` |
| 2 | Recarregar a planilha de configuração (F5) e usar o menu **Absenteísmo → Atualizar sistema** | Testes **✅ 257/257** e **✅ Sistema atualizado (versão 1.0.0)**. O menu ganhou **Conferir virada para produção** |
| 3 | **Implantar → Gerenciar implantações → ✏️ → Nova versão** | — |
| 4 | Menu **Verificar sistema** | Nenhum ❌; **✅ Versão 1.0.0**; os 55 arquivos presentes |
| 5 | Abrir `https://{endereço da Vercel}/teste/` | **✅ 106/106** e "Frontend 1.0.0". A suíte nova lê o código das três páginas pelo próprio site |

As sessões abertas continuam valendo (na primeira chamada depois da atualização, cada uma é relida da planilha uma vez).

### 8.2 Isolamento e respostas da API (computador, com as ferramentas do navegador)

| # | O que fazer | Esperado (aceite) |
|---|---|---|
| 1 | Entrar como RH da empresa A. Em **Rede**, copiar como `fetch` a chamada `gestao.arquivo` de um atestado e, no **Console**, repetir trocando `caso` pelo ID de um caso da empresa B (veja na aba Casos do Estado) e depois por `k0000000000000ff` | As duas respostas iguais: `NAO_ENCONTRADO`, "Registro não encontrado." |
| 2 | Repetir com `gestao.painel` trocando `dados` por `{"empresa":"{id da B}"}` | Volta só a empresa A |
| 3 | Com o token do RH da A, repetir uma chamada trocando `endereco` pelo código do RH ou do colaborador da B | `SESSAO_INVALIDA` (o mesmo de token desconhecido) |
| 4 | Entrar como colaborador e olhar as respostas de `colab.estado`, `colab.enviarPdf` e `colab.registrarLeitura` | Nenhuma traz CID, dias, leitura, ID de arquivo, SHA-256 ou parecer |
| 5 | Ver o código-fonte de `/`, `/saude/`, `/admin/` e dos `.js` em **Fontes** | Nenhum nome, logo ou cor de empresa: o tema chega pela API só no endereço da própria empresa |

### 8.3 Casos de borda da agenda (modo teste, celulares da lista)

| # | O que fazer | Esperado (aceite) |
|---|---|---|
| 1 | Dois colaboradores de teste (podem ser de empresas diferentes), cada um num celular, escolhem **o mesmo horário** e tocam em **Confirmar** quase juntos | Só um consegue; o outro vê "Este horário não está mais livre. Escolha outro." com os horários atualizados |
| 2 | Com a agenda aberta, troque `AGENDAZAP_TOKEN` por um valor errado (Propriedades do script) e tente agendar | Mensagem "A agenda está indisponível no momento. Seu atestado está guardado…" com o código; o caso continua "falta agendar". **Volte o token certo** |
| 3 | Cancele uma consulta de teste direto no AgendaZap | Em até 10 min o caso volta a "falta agendar" e a agenda reaparece para o colaborador (`rastrearCaso` mostra "Reconciliação: cancelado por fora") |
| 4 | Remarque e, no AgendaZap, confira os dois horários | O novo fica ativo e o antigo cancelado (`R`); se o cancelamento falhar, ⚠️ "Cancelamentos pendentes" no Verificar, e a reconciliação libera o horário em minutos |

### 8.4 Modo teste completo

| # | O que fazer | Esperado |
|---|---|---|
| 1 | Com o modo teste ligado, abrir qualquer frente | Faixa "Modo teste" no topo |
| 2 | Agendamento real (de outra pessoa) na agenda da médica, com o modo teste ligado | A reconciliação o ignora: nenhum aviso "Agendamento feito por fora" nas planilhas de teste |
| 3 | Entrar como RH com o modo teste ligado; depois `teste.ativo = nao` e **Recarregar configuração**; recarregar a página do RH | A sessão do teste não vale em produção: volta ao login. (O contrário também vale) |
| 4 | Lembretes de manhã com o modo teste ligado e, no mesmo dia, troca para produção | O fechamento do dia (resumo e "não enviado") acontece nos dois modos, cada um com o seu |
| 5 | `testarIntegracoes()` no editor (`TESTE.md` 0.3) | Cria, remarca e cancela na agenda real só com os telefones de teste e termina sem nada pendente |

### 8.5 Virada para produção

Siga o passo 11 do `CONFIGURACAO.md`. O critério de pronto é o menu **Conferir virada para produção** terminar em **✅ Pronto para produção** (os ⚠️ são para conferir, não barram).

### 8.6 Horário dos lembretes (só observar, num dia de operação)

No dia seguinte a um envio sem agendamento, em **Execuções**, o resumo de `gatilhoLembretes`: nada sai antes das 09:00 nem a partir das 12:00 (às 12:00 em ponto o que sobrou vira "não enviado"); um gatilho atrasado depois do meio-dia só fecha o dia; um item de ontem nunca sai hoje. Na aba Fila, uma linha por pessoa por dia.

## Se algo não sair como esperado

Me envie a linha do log com o **ID de correlação** (ou o código curto mostrado na tela), a mensagem e, se for erro de sistema, a linha da aba **Falhas** da planilha de logs do ano.
