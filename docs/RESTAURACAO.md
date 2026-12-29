# Caranguejo do Messias — Restauração de dados (procedimento)

> **Leia primeiro.** O teste automatizado (item 2) prova que o backup volta **idêntico** para um PostgreSQL limpo. A importação em um **projeto novo do Supabase** (item 4) usa passos específicos da plataforma que o teste automatizado **não executa**; faça um **simulado** completo uma vez, em um projeto reserva, antes de precisar disso de verdade.

## 1. O que existe de backup
Cada arquivamento envia ao Google Drive (pasta privada "Caranguejo do Messias - Arquivo"), tudo **criptografado** (`.enc`):
| Arquivo | Conteúdo |
|---|---|
| `…__backup_completo.dump.enc` | Backup completo (`pg_dump`, formato custom) dos esquemas `public` (dados do sistema, funções, políticas de segurança, permissões) e `auth` (usuários e credenciais) |
| `…__manifest.json.enc` | Manifesto: checksums de cada arquivo, corte, ids arquivados e as **impressões digitais** (linhas e hash de cada tabela, usuários, estrutura, permissões, estoque) |
| `…__historico_movimentacoes.csv.enc` e `…__tabela_*.csv.enc` | Histórico legível (Excel) e tabelas brutas |

Sem a **frase-senha** (`ARCHIVE_PASSPHRASE`) nada abre. Guarde-a em um gerenciador de senhas.

## 2. Teste de restauração automatizado (obrigatório antes da exclusão)
**GitHub → Actions → "Teste de restauração do backup" → Run workflow.** Também roda sozinho todo dia 1 do mês.

O teste: (1) pega o backup mais recente no Drive; (2) decifra e confere **cada arquivo** pelo SHA-256 do manifesto; (3) restaura o `.dump` em um PostgreSQL 17 temporário e descartável; (4) recalcula as impressões digitais e exige que **todas** as tabelas, os usuários, a estrutura (funções, políticas, gatilhos, índices, RLS), as permissões (GRANT/REVOKE) e os saldos de estoque sejam **idênticos**; (5) registra o resultado.
- **Aprovado:** grava `archive_restore_verified_at`. Só a partir daí o banco aceita ligar a exclusão automática (e só por 90 dias; o teste mensal renova).
- **Reprovado:** grava o motivo, não renova a aprovação e o GitHub envia e-mail. A tela *Armazenamento* mostra o resultado.
- O teste **recusa** rodar contra qualquer banco que não seja local/temporário.
- Backups feitos antes desta versão **não** têm impressões digitais e não podem ser testados: gere um novo com *Arquivar agora*.

## 3. Obter e decifrar os arquivos
1. Pelo app: *Armazenamento → Arquivos no Google Drive → Baixar* (a frase-senha é pedida no navegador e o arquivo sai decifrado), **ou** baixe o `.enc` direto do Drive.
2. Para decifrar um `.enc` no computador (Node 22): `cd scripts/archive && npm install`, depois
   `ARCHIVE_PASSPHRASE='sua frase' node decrypt.mjs caminho/arquivo.enc` → gera o arquivo sem `.enc`.
3. Decifre pelo menos `backup_completo.dump` e `manifest.json`.

## 4. Restaurar em um projeto NOVO do Supabase (perda do projeto, pausa vencida, exclusão)
Pré-requisitos: cliente PostgreSQL 17 (`pg_restore`, `psql`) e Node 22. O plano gratuito permite 2 projetos: apague ou pause o `Carangas-dev` se necessário.
1. Crie o projeto no Supabase e copie a **string de conexão** (*Connect → Session pooler*). Chame-a de `NOVA_URL`.
2. **Extensões:**
   `psql "$NOVA_URL" -c "create extension if not exists pgcrypto with schema extensions; create extension if not exists unaccent with schema extensions;"`
3. **Usuários** (antes do `public`, porque `profiles` aponta para `auth.users`; o modo *replica* impede gatilhos de dispararem):
   `pg_restore --data-only --no-owner -t auth.users -t auth.identities backup_completo.dump | psql "$NOVA_URL" -v ON_ERROR_STOP=1 -c "set session_replication_role = replica" -f -`
   Se falhar por diferença de colunas entre versões do esquema `auth`, **pare**: não prossiga e peça ajuda técnica; o backup continua intacto.
4. **Esquema `public`** (tabelas, dados, funções, políticas, permissões):
   `pg_restore --no-owner --schema=public -d "$NOVA_URL" backup_completo.dump`
   Avisos "already exists" do esquema `public` são esperados. Mantenha as permissões (**não** use `--no-privileges`): a segurança por colunas depende delas.
5. **Gatilho do cadastro por código** (fica no esquema `auth` e não vem junto com o `public`):
   `psql "$NOVA_URL" -c "create trigger on_auth_user_created after insert on auth.users for each row execute function public.handle_new_user();"`
6. **Conferir:** `VERIFY_DB_URL="$NOVA_URL" node scripts/archive/verify-restored.mjs manifest.json`. Deve imprimir `OK: o banco restaurado é idêntico ao backup`. Qualquer diferença é listada.
7. **Religar o sistema:** na Vercel troque `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` pelos do projeto novo e faça *Redeploy*; no GitHub troque o secret `SUPABASE_DB_URL`; no Supabase novo (*Authentication → Providers → Email*) repita os ajustes que você usa (ex.: confirmação de e-mail).
8. **Teste de fumaça:** entre como gerente, abra Estoque e Histórico, registre uma entrada e uma saída pequenas e estorne-as.

## 5. Dados apagados por engano no projeto atual
Nunca restaure por cima do banco em produção. Restaure em um projeto **temporário** (item 4), copie só as linhas necessárias (`pg_dump --data-only -t public.tabela` do temporário e `psql` no de produção, depois de conferir) e só então descarte o temporário. O histórico antigo arquivado também está legível nos CSV.

## 6. O que o teste automatizado prova — e o que não prova
| Prova | Não prova |
|---|---|
| Todos os arquivos estão íntegros e decifram com a frase-senha | A importação no ambiente **gerenciado** do Supabase (extensões, esquema `auth` do projeto novo, gatilho em `auth.users`, ajustes de Auth) |
| O `.dump` restaura em PostgreSQL 17 limpo sem erros relevantes | Que a sua máquina tenha as ferramentas certas |
| Cada tabela volta com as mesmas linhas e o mesmo conteúdo (hash), usuários, estrutura, permissões e estoque | O tempo real de uma restauração com muitos dados |

Por isso: faça **um simulado completo** (item 4) em um projeto reserva e anote aqui o que precisar ajustar.
