# Roteiro de teste · Gestão de atestados

Cada incremento acrescenta casos às suítes e atualiza a contagem esperada abaixo.

| Incremento | `testarTudo()` | Página `/teste/` |
|---|---|---|
| 0 · Fundação e diagnóstico | ✅ 61/61 | ✅ 18/18 |
| 1 · Configuração, acessos, temas, login, bloqueio e desbloqueio | **✅ 97/97** | **✅ 36/36** |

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

1. **Temas:** cole as linhas de tema da Koch e da UnidaSul (estão no projeto do Claude, fora do GitHub) e o ID da logo de cada uma no Drive (`CONFIGURACAO.md`, passo 6).
2. **Acessos:** uma linha para você como **ADMIN**, uma como **MEDICA** e uma como **RH** da primeira empresa (pode ser o mesmo CPF nas três; o papel muda a linha). Sem código por enquanto.
3. **Colaboradores** (só até o Incremento 2, que traz o cadastro): na planilha **[TESTE] Absenteísmo · Estado**, aba **Colaboradores**, uma linha por pessoa de teste:

| ID | Empresa | CPF | Nome | Nascimento | Telefone | Unidade | Ativo |
|---|---|---|---|---|---|---|---|
| `t1` | ID da empresa (ex.: `koch`) | CPF de teste, 11 números | Nome | `dd/mm/aaaa` | `34997758727` | qualquer | `sim` |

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

## Se algo não sair como esperado

Me envie a linha do log com o **ID de correlação** (ou o código curto mostrado na tela), a mensagem e, se for erro de sistema, a linha da aba **Falhas** da planilha de logs do ano.
