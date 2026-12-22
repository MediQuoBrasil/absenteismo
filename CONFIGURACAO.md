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

| Arquivo | Novo no Incremento 0 |
|---|---|
| 00_Config, 01_Cache, 02_Lock, 03_Http, 04_Erros, 05_Texto, 06_Cripto, 07_ModoTeste, 08_Estado, 09_Escopo | todos |
| 35_Plataformas | sim |
| 51_AgendaZap | sim |
| 70_LogNegocio, 71_LogTecnico, 72_LogCliente | todos |
| 80_Gatilhos, 81_Menu, 82_Instalacao, 83_Verificacao, 84_Versao | todos |
| 90_Testes, 91_TestesIntegracao, 93_Diagnostico, 94_Cid11 | todos |

São **24 arquivos `.gs`**. Se faltar algum, o `verificarSistema` aponta qual.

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
   - os gatilhos `aoMudarConfiguracao` e `gatilhoDiario`.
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

## 6. Empresas e serviços do AgendaZap

As linhas com os nomes das empresas e os códigos de endereço **não vão para o GitHub**: são coladas direto na planilha.

- **Empresas:** ID (minúsculas, sem espaço, ex.: `empresa-a`), nome, código do colaborador, código do RH, aparência (`mediquo` até a empresa escolher), tema, **ID do serviço** e **ID do atendente** da consulta no AgendaZap, ativa (`sim`/`nao`).
- **Alertas:** uma linha por empresa para o lembrete: tipo `LEMBRETE`, empresa, tipo de destinatário `COLABORADOR`, **ID do serviço** e **ID do atendente** do lembrete no AgendaZap, horário `09:00`, ativo `sim`.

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
- Até o Incremento 1, o endereço abre a página neutra MediQuo; depois abre o login no tema da empresa.

Depois: menu **Absenteísmo → Recarregar configuração**.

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
| `lembrete.inicio`, `lembrete.fim`, `lembrete.por_minuto` | `09:00`, `12:00`, `2` | Fila diária de lembretes |
| `consulta.destaque_antes_minutos` | `10` | Quando aparece "Sua consulta é agora" |

Valor inválido **para a operação** e aparece no log técnico e na verificação: o sistema nunca usa um valor padrão escondido.

## 10. Riscos assumidos (decisões da Fase 1)

Registrados aqui para que fiquem visíveis a quem opera o sistema.

- **Celular compartilhado (colaborador):** a sessão do colaborador não expira. Quem pegar o aparelho vê o histórico e pode agendar ou cancelar, mas não vê dado de saúde (a API do colaborador nunca devolve CID, dias, PDF ou parecer).
- **Computador compartilhado (RH, médica, admin):** sessão de 48 h (RH) e 12 h (médica e admin), sem expirar por inatividade. Quem usar a máquina vê atestados e CID. Por isso o botão **Sair** fica sempre visível. **Recomendação:** código de acesso pelo menos para a médica e o admin.
- **Bloqueio por CPF:** quem souber o CPF de um colega consegue bloqueá-lo com três tentativas erradas. Mitigação parcial: o bloqueio não derruba sessão aberta, e a do colaborador não expira.
- **Desempenho acima de tudo (D3):** a sessão não reconfere o cadastro a cada chamada; sair, inativar, mudar papel ou empresa e "Encerrar sessões" revogam na hora.
- **Cache com dado de saúde (D5):** as listas do painel ficam no cache do servidor (comprimidas, por até 6 h, por empresa), sempre atrás da checagem de papel e empresa.
- **CPF em texto claro nos logs:** como no Portal de NF. A planilha de logs é compartilhada só com o admin.
- **Endereços legíveis (D28):** decidido em 22/12/2026. Os códigos de endereço são palavras (`/colaborador`, `/rh`), não sequências aleatórias. Quem digitar um endereço comum vê a logo e as cores da empresa dona dele, e pode concluir que ela é cliente. O login continua exigindo CPF e nascimento de alguém daquela empresa, e nenhum dado aparece antes do login. Para voltar ao endereço difícil de adivinhar, basta trocar a célula por uma sequência aleatória de 16 ou mais caracteres.
