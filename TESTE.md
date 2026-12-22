# Roteiro de teste · Gestão de atestados

Cada incremento acrescenta casos às suítes e atualiza a contagem esperada abaixo.

| Incremento | `testarTudo()` | Página `/teste/` |
|---|---|---|
| 0 · Fundação e diagnóstico | **✅ 61/61** | **✅ 18/18** |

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
| 8 | Abrir `https://{endereço da Vercel}/` e `https://{endereço da Vercel}/{código da aba Empresas}` | As duas abrem a página MediQuo "Gestão de atestados", sem login e sem erro 404. O login no tema da empresa chega no Incremento 1 |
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

## Se algo não sair como esperado

Me envie a linha do log com o **ID de correlação** (ou o código curto mostrado na tela), a mensagem e, se for erro de sistema, a linha da aba **Falhas** da planilha de logs do ano.
