# Caranguejo do Messias — Arquivamento automático (Supabase → Google Drive)

> Status: **Etapas A, B e C entregues** (monitoramento + backup + CSV + criptografia + envio e verificação). **Nada apaga dados.** A exclusão só será implementada e habilitada no fim (Etapa D), depois de um teste de restauração aprovado.

## 1. Como vai funcionar
1. **GitHub Actions** roda todo dia (e também por botão manual no app). Ele se conecta ao Supabase, mede o tamanho real do banco (soma de todos os bancos, como o painel do Supabase) e compara com a **cota configurada do plano** (500 MB no gratuito) × o percentual configurado (padrão 80%).
2. Se passou do percentual (ou se foi manual), o processo:
   1. trava uma execução por vez (evita duplicidade);
   2. tira um **backup completo e consistente** (`pg_dump`) e exporta os **CSVs** do histórico, ambos do **mesmo instante** do banco (mesmo *snapshot*);
   3. **criptografa** tudo (AES-256-GCM, senha só sua);
   4. envia para uma **pasta privada do seu Google Drive** e **confere** o arquivo enviado (tamanho e checksum devolvidos pelo Google);
   5. **só então** apaga do Supabase os registros arquivados — e apenas os que estão no arquivo, exatamente como foram exportados (se algo mudou no meio do processo, aquele registro fica para a próxima rodada);
   6. recupera o espaço (`VACUUM FULL`), mede de novo e registra o resultado.
3. Se **qualquer** etapa antes da exclusão falhar, nada é apagado. O GitHub envia e-mail de falha e o app mostra o alerta.

## 2. O que fica e o que sai do Supabase
| Fica sempre | Pode sair depois de arquivado |
|---|---|
| Usuários, credenciais e permissões | Entradas, saídas e vendas antigas (movimentações, itens, valores, totais) |
| Mercadorias, preços, unidades, saldos atuais | Observações das movimentações |
| Lotes que ainda têm saldo | Ajustes e inventários concluídos antigos |
| **Cadastro de clientes** (nova tabela) | Lotes esgotados antigos |
| Configurações do app, comunicados, códigos | Auditoria antiga (opcional, desligada no início) |

**Janela de retenção:** o histórico dos últimos **90 dias** (configurável) permanece no app para consultas e estornos. Só o que é mais antigo é arquivado. Movimentações arquivadas **não podem mais ser estornadas** nem aparecem nas telas; elas ficam nos CSVs do Drive.

## 3. Pontos de segurança do desenho
- **O saldo nunca muda:** o saldo vive em `products.current_stock`, que só as funções de movimentação alteram. O arquivamento confere o saldo de todas as mercadorias antes e depois e **desfaz tudo** se algo divergir.
- **Estornos em pares:** uma movimentação só é arquivada junto com o estorno dela (e vice-versa).
- **Sem perda de movimentações novas:** o corte é uma data fixa no passado e a lista de IDs é fechada no início.
- **Clientes:** hoje o nome do cliente só existe dentro da movimentação. Antes de apagar qualquer coisa, será criada uma tabela própria de clientes (nome, primeira e última compra, nº de compras).
- **Imutabilidade:** o banco impede apagar histórico. O processo de arquivamento é o único que roda como dono do banco (conexão do GitHub Actions) e libera essas proteções **só dentro da transação de limpeza**. Nenhum usuário do app consegue isso.
- **Credenciais:** ficam em **GitHub Secrets** (e, para o app, em variáveis **do servidor** da Vercel). Nada vai para o navegador nem para o repositório.
- **Criptografia:** AES-256-GCM com chave derivada da sua frase-senha (PBKDF2). A frase **não** fica em nenhum servidor do app: quem baixa informa na hora, e a decifragem acontece no navegador.
- **Espaço:** `DELETE` não encolhe o arquivo do banco. Por isso o processo roda `VACUUM FULL` nas tabelas afetadas (bloqueia essas tabelas por alguns segundos).

## 4. Limitações descobertas (e como o desenho lida com elas)
| Limitação | Consequência | Solução no desenho |
|---|---|---|
| **Conta de serviço do Google não envia para o Drive pessoal** (erro `storageQuotaExceeded`) | Não dá para usar "service account" no Drive gratuito | Usar **OAuth com *refresh token* da sua conta Google** |
| **Token OAuth de app em modo "Teste" expira em 7 dias** | Os envios parariam sozinhos | **Publicar o app ("Em produção")** na tela de consentimento antes de gerar o token |
| Escopo `drive.file` só enxerga arquivos criados pelo próprio app | Não dá para enviar para uma pasta criada à mão | O processo **cria a pasta** sozinho na primeira execução (privada, na sua Meu Drive) |
| **GitHub Actions só tem IPv4** e a conexão direta do Supabase é só IPv6 | A conexão direta falha | Usar a **string do *Session pooler*** (IPv4) |
| Plano gratuito do GitHub: 2.000 min/mês (repositório privado) | Monitorar a cada poucos minutos estouraria | Monitoramento **1 vez por dia** (~1 min/dia) |

**Plano B se o Google travar a publicação do app:** guardar os arquivos criptografados como *Releases* do próprio GitHub (gratuito, sem credencial extra). Diga se prefere esse caminho.

## 5. Passo a passo das configurações externas

### 5.1 Supabase
1. Painel do Supabase → projeto **Carangas** → botão **Connect**.
2. Escolha **Session pooler** (porta 5432, host `...pooler.supabase.com`) e copie a string. Ela tem a forma:
   `postgresql://postgres.REF:[SENHA]@aws-0-REGIAO.pooler.supabase.com:5432/postgres`
3. Se não souber a senha do banco: *Project Settings → Database → Reset database password*. Isso **não** afeta o aplicativo (ele usa as chaves da API).
4. Se a senha tiver caracteres especiais (`@`, `#`, `/`, `?`…), troque-os pela versão codificada (ex.: `@` → `%40`).
5. Guarde essa string completa: ela vira o secret `SUPABASE_DB_URL`.

### 5.2 Google Cloud (uma vez)
1. Entre em https://console.cloud.google.com com a conta Google **dona do Drive** que vai guardar os arquivos.
2. **Criar projeto:** menu do projeto → *Novo projeto* → nome `caranguejo-arquivo` → Criar.
3. **Ativar a API:** *APIs e serviços → Biblioteca* → procure **Google Drive API** → **Ativar**.
4. **Tela de consentimento OAuth:** *APIs e serviços → Tela de permissão OAuth* (ou *Google Auth Platform*):
   - Tipo de usuário: **Externo**.
   - Nome do app: `Caranguejo do Messias Arquivo`; e-mail de suporte e de contato: o seu.
   - **Escopos:** adicione só `https://www.googleapis.com/auth/drive.file`.
5. **Publicar o app** (essencial): na mesma tela, em *Status de publicação*, clique em **Publicar app** → **Em produção**. Se o botão estiver desativado, complete os campos de *Branding* pedidos. O Google pode mostrar o aviso "app não verificado" na autorização: com o escopo `drive.file` e uso só seu, é normal; clique em *Avançado → Continuar*.
6. **Credenciais:** *Credenciais → Criar credenciais → ID do cliente OAuth* → tipo **Aplicativo da Web** → em **URIs de redirecionamento autorizados** adicione exatamente `https://developers.google.com/oauthplayground` → Criar. Anote **ID do cliente** e **Chave secreta**.
7. **Gerar o *refresh token*:**
   1. Abra https://developers.google.com/oauthplayground
   2. Engrenagem (canto superior direito) → marque **Use your own OAuth credentials** → cole o ID e a chave secreta.
   3. No campo de escopos digite `https://www.googleapis.com/auth/drive.file` → **Authorize APIs** → entre com a **mesma conta** → permita.
   4. **Exchange authorization code for tokens** → copie o **Refresh token**.
   5. **Confira:** a resposta **não** deve conter `refresh_token_expires_in`. Se contiver, o app ainda está em "Teste": volte ao passo 5.
8. Esses três valores viram os secrets `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` e `GOOGLE_REFRESH_TOKEN`.

### 5.3 Google Drive
- **Nada a criar:** a pasta **"Caranguejo do Messias - Arquivo"** será criada pelo processo na primeira execução, privada (só sua conta). Depois você a verá em *Meu Drive*. **Não compartilhe** essa pasta com ninguém.
- Espaço: a conta gratuita do Google tem 15 GB, compartilhados com Gmail e Fotos.

### 5.4 GitHub (repositório `LankyVitor/Caranga`)
1. *Settings → Secrets and variables → Actions → New repository secret*. Crie:
   | Secret | Valor |
   |---|---|
   | `SUPABASE_DB_URL` | string do Session pooler (5.1) |
   | `ARCHIVE_PASSPHRASE` | frase longa e aleatória (≥ 24 caracteres). **Guarde também em um gerenciador de senhas**: sem ela os arquivos não abrem |
   | `GOOGLE_CLIENT_ID` | passo 5.2 |
   | `GOOGLE_CLIENT_SECRET` | passo 5.2 |
   | `GOOGLE_REFRESH_TOKEN` | passo 5.2 |
2. Confirme em *Settings → Actions → General* que as Actions estão **habilitadas** e que *Workflow permissions* está em "Read repository contents".
3. **Token para o botão manual do app** (Etapa B): *Settings (da sua conta) → Developer settings → Personal access tokens → Fine-grained tokens → Generate*: repositório **somente** `Caranga`; permissão **Actions: Read and write**; validade de 1 ano. Esse token vai **só** para a Vercel (5.5), nunca para o GitHub Secrets nem para o código.
4. Observação: em repositórios **públicos**, o GitHub desativa agendamentos após 60 dias sem atividade; em privados isso não ocorre.

### 5.5 Vercel (Etapa B)
*Projeto caranga → Settings → Environment Variables* (marque somente **Production**, **não** use o prefixo `NEXT_PUBLIC_`):
- `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN`: os mesmos de 5.2 (para o app listar e baixar os arquivos).
- `GITHUB_ACTIONS_TOKEN`: o token do passo 5.4.3.
- `GITHUB_REPO` = `LankyVitor/Caranga`.

> **Nunca** cole senhas, tokens ou a frase-senha no chat. Cadastre direto nos painéis.

## 6. Etapas de entrega
| Etapa | O que entrega | Apaga algo? |
|---|---|---|
| **A** | Tabela de clientes, tabela de execuções, configurações; workflow diário; backup + CSV + criptografia + envio ao Drive + verificação | **Não** |
| **B** | Tela "Armazenamento e Arquivamento", lista e download de arquivos, botão manual, ajuste do percentual | Não |
| **C** | Procedimento de restauração e **teste de restauração** automatizado (Actions) | Não |
| **D** | Exclusão automática, só liberada depois do teste de restauração aprovado, com `VACUUM FULL` | **Sim**, com todas as travas |

Os testes automatizados rodam no GitHub Actions com um PostgreSQL temporário (gratuito) e dados sintéticos, **nunca** na produção.

## 7. Etapa A — como ativar (depois de fazer o item 5)
**O que já está no banco (aplicado):** tabela `customers` (cadastro de clientes que sobrevive ao arquivamento; um gatilho a mantém atualizada), tabela `archive_runs` (histórico de execuções), configurações `archive_threshold_percent` (80), `archive_retention_days` (90), `archive_delete_enabled` (false) e `archive_include_audit` (false). A função `set_archive_settings` valida os valores e **recusa habilitar a exclusão** enquanto não houver teste de restauração aprovado.

**Arquivos novos no repositório:** `scripts/archive/` (programa e testes) e dois *workflows* do GitHub.

### 7.1 Enviar ao GitHub
1. Envie o conteúdo do `.zip` normalmente (*Add file → Upload files*), **exceto** a pasta `workflows-para-copiar` se preferir (ela é só uma cópia para você).
2. As pastas que começam com ponto (`.github`) costumam **não** ser enviadas por arrastar e soltar. Crie os dois arquivos assim, um de cada vez:
   *Add file → Create new file* → no campo do nome digite `.github/workflows/arquivamento.yml` → cole o conteúdo de `workflows-para-copiar/arquivamento.yml` → *Commit changes*.
   Repita com `.github/workflows/testes-arquivamento.yml`.

### 7.2 Rodar os testes automatizados (obrigatório antes de usar)
*Actions → "Testes do arquivamento" → Run workflow*. Ele sobe um PostgreSQL temporário, cria dados **sintéticos** e verifica: criptografia, CSVs, backup válido, pares de estorno, que **nada é apagado**, que o estoque fica idêntico, que a falha no envio é registrada e que abaixo do limite nada acontece. Todos os itens devem ficar verdes. Se algum falhar, me envie o texto do erro.

### 7.3 Primeira execução real (manual)
1. Cadastre os segredos (item 5.4).
2. *Actions → "Arquivamento (Supabase para Google Drive)" → Run workflow* → marque **force** → Run.
3. Resultado esperado: a pasta **"Caranguejo do Messias - Arquivo"** aparece no seu Google Drive com arquivos `.enc`, e o log termina com "Nenhum registro foi apagado".
4. A partir daí o GitHub roda sozinho todo dia às 04:17 (Brasília) e só arquiva quando o banco passar do percentual configurado.

### 7.4 Abrir um arquivo criptografado (enquanto a tela do app não existe)
Os arquivos usam AES-256-GCM. Na Etapa B o app decifra no navegador com a sua frase-senha. Até lá, o formato está descrito em `scripts/archive/lib/crypto.mjs` (função `decrypt`).

## 8. Etapa B — tela "Armazenamento e Arquivamento" (menu: Armazenamento, só gerente)
**O que a tela mostra e faz:** utilização do banco (usado, capacidade, livre), data do último arquivamento e da última verificação automática, quantidade de registros arquivados, histórico de execuções (com situação, uso antes/depois, nº de arquivos verificados, mensagem de erro e link para o registro no GitHub), configurações (percentual, janela de retenção, incluir auditoria, exclusão), botão **Arquivar agora**, e a lista de arquivos do Google Drive com **download e decifragem no navegador**. No dashboard aparece um aviso de **falha** (7 dias) ou de **sucesso** (2 dias) do último arquivamento.

**Variáveis a cadastrar na Vercel** (*Settings → Environment Variables*, somente **Production**, sem o prefixo `NEXT_PUBLIC_`; depois faça um **Redeploy** para valerem):
| Variável | Para quê |
|---|---|
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_REFRESH_TOKEN` | o app listar e baixar os arquivos do Drive (mesmos valores do GitHub) |
| `GITHUB_ACTIONS_TOKEN` | token fino do GitHub, só no repositório `Caranga`, permissão **Actions: Read and write** |
| `GITHUB_REPO` | `LankyVitor/Caranga` |

Sem essas variáveis a tela funciona normalmente, mas mostra um aviso no lugar da lista de arquivos e o botão manual informa o que falta.

**Segurança:** as rotas `/api/archive/*` só existem no servidor; cada chamada confirma, com o seu login, que você é gerente ativo; o app só entrega arquivos que estão **dentro da pasta de arquivamento**; os arquivos descem **ainda criptografados** (em partes de 4 MB, por causa do limite da Vercel) e a **frase-senha é digitada no navegador e nunca enviada**.

**Limite da exclusão:** a opção "Apagar do banco o que foi arquivado" aparece, mas o banco **recusa** ligá-la enquanto não houver teste de restauração aprovado (Etapa C), e a exclusão em si ainda não existe (Etapa D).

## 9. Métricas reais de armazenamento (correção de 16/12/2026)
**O que estava errado:** a tela e o script comparavam o tamanho de **um** banco (`pg_database_size(current_database())`) com uma **capacidade escrita à mão (500 MB)**. O uso era real, mas (a) subestimava o valor do painel do Supabase e (b) a capacidade era uma suposição, não lida do plano. Também afirmei que passar de 500 MB deixaria o banco somente leitura: **isso estava errado** (ver abaixo).

**O que as fontes oficiais dizem** (documentação do Supabase, "Understanding Database and Disk Size"):
- **Database size** (o que o painel mostra em *Reports → Database*) = **soma de `pg_database_size` de todos os bancos** do servidor (`postgres` + `template0` + `template1`). O painel atualiza esse número **uma vez por dia**.
- **Cota do plano gratuito:** 500 MB de database size **por organização** (soma dos projetos). Passar da cota gera *restrição por uso justo*, não somente leitura imediato.
- **Modo somente leitura:** ocorre a **95% do disco** (disco fixo de 2 GB no plano gratuito, que inclui WAL e arquivos do sistema).
- **Supabase Storage** (arquivos enviados) é outro tipo de consumo; este aplicativo não o usa.
- O projeto `Carangas-dev` (se ainda existir) **conta na mesma cota da organização**; pause ou apague.

**O que a tela passou a mostrar** (função `storage_metrics`, só gerente, RLS preservado; nenhuma chave `service_role` envolvida): cota do banco, disco estimado (bancos + WAL), espaço usado/disponível/%, contagem de movimentações, consumo por tabela (tabela + índices, linhas aproximadas e linhas mortas), data/hora da última consulta, status da conexão, causa de falha e aviso de **dado desatualizado** (nunca mostra porcentagem inventada). Atualiza ao abrir, a cada 5 minutos com a página visível, no botão *Atualizar agora* e quando um arquivamento termina.

**Capacidade:** vem de `app_settings` (`storage_plan`, `storage_quota_mb`, `storage_disk_mb`), editável por gerente na própria tela, porque **o banco não consegue ler o plano**. Verificação opcional do plano real: na Vercel, cadastre `SUPABASE_ACCESS_TOKEN` (token pessoal em supabase.com/dashboard/account/tokens) e `SUPABASE_ORG_SLUG` (o identificador da organização na URL do painel), faça Redeploy e use *Verificar o plano no Supabase*. O token fica só no servidor.

**Como comparar com o painel do Supabase:** *Reports → Database → Database size* deve ficar próximo do valor "tamanho do banco" da tela (podem diferir porque o painel atualiza 1 vez por dia). O **disco** da tela é uma estimativa (bancos + WAL, sem arquivos do sistema); o disco oficial está em *Settings → Infrastructure*; o Supabase não oferece API pública para ele.

**Estratégia de espaço para a Etapa D (VACUUM):** `DELETE` só marca as linhas como mortas. O *autovacuum* devolve esse espaço para **reutilização** dentro do mesmo arquivo, então o crescimento para, mas o **tamanho medido não diminui**. Para o tamanho cair é preciso `VACUUM FULL` (reescreve a tabela; trava essa tabela por alguns segundos e precisa de espaço livre temporário). Como as tabelas de histórico são pequenas, a Etapa D usará `VACUUM (FULL, ANALYZE)` **só nas tabelas arquivadas**, depois da exclusão, e registrará o tamanho antes e depois. A tela já mostra as "linhas mortas" por tabela. O WAL (ex.: 128 MB) não diminui com VACUUM.

## 10. Etapa C — restauração e teste de restauração
- **Procedimento completo de restauração:** `docs/RESTAURACAO.md` (decifrar, restaurar em projeto novo do Supabase, conferir, religar o sistema).
- **Teste automatizado:** workflow *"Teste de restauração do backup"* (manual e todo dia 1). Restaura o backup mais recente em um PostgreSQL temporário e exige que **todas as tabelas, usuários, estrutura, permissões e estoque** voltem idênticos (contagem e hash). Também confere o SHA-256 de cada arquivo. Se aprovado, grava `archive_restore_verified_at`; se falhar, grava o motivo e **não** renova a aprovação.
- **Trava:** o banco só aceita ligar `archive_delete_enabled` com aprovação nos últimos 90 dias.
- **Backup agora leva impressões digitais** (no manifesto): backups criados antes desta versão **não** podem ser testados; gere um novo com *Arquivar agora*.
- **Criar o workflow no GitHub:** *Add file → Create new file* → nome `.github/workflows/teste-restauracao.yml` → colar o conteúdo de `workflows-para-copiar/teste-restauracao.yml` → *Commit*. Atualize também `.github/workflows/testes-arquivamento.yml` (arquivo existente) com o novo conteúdo de `workflows-para-copiar/testes-arquivamento.yml`.
- **Ordem recomendada:** (1) rodar *Testes do arquivamento* (agora inclui restauração sintética e backup adulterado); (2) configurar Google/GitHub/Vercel; (3) *Arquivamento* manual com *force*; (4) *Teste de restauração*; (5) só então a Etapa D.
