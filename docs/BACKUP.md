# Caranguejo do Messias — Backup e recuperação de dados

O sistema guarda tudo no banco PostgreSQL do Supabase (mercadorias, usuários e logins, movimentações, lotes, comunicados, códigos de cadastro e auditoria). Proteger esse banco é o que protege o sistema inteiro.

## 1. Backups automáticos do Supabase
Segundo a documentação do Supabase:
- **Plano Pro:** backup automático **diário**, com acesso aos últimos **7 dias** (Team: 14 dias; Enterprise: até 30).
- **Plano Free:** **não há backup automático** disponível para download. A recomendação oficial é exportar os dados regularmente com a CLI (`supabase db dump`) e manter cópias fora do Supabase.
- **PITR (Point-in-Time Recovery):** opcional, pago à parte nos planos pagos. Permite restaurar para qualquer momento (granularidade de segundos; perda máxima de cerca de 2 minutos). Ao ativar o PITR, os backups diários deixam de ser feitos.
- Backup diário significa que, no pior caso, até **24 horas de dados** podem ser perdidas.

**Confira o seu plano:** Supabase → projeto → *Database → Backups*. Registre aqui o que aparece (plano, frequência, retenção): ____________________

## 2. O que cada cópia cobre
| Cópia | Cobre | Observação |
|---|---|---|
| Backup do Supabase (diário/PITR) | **Banco inteiro**: mercadorias, usuários/logins, movimentações, lotes, comunicados, códigos, auditoria, funções e políticas | É o backup de verdade |
| Exportação do sistema (*Exportar dados*) | Dados em planilha (sem senhas) | **Não** substitui o backup; serve para conferência e arquivo |
| Código-fonte | Repositório GitHub | O esquema do banco deve ficar versionado junto (ver item 5) |

## 3. Quem pode fazer o quê
- **Backup e restauração** são feitos no painel do Supabase, apenas por quem tem acesso à conta/organização do Supabase (dono do projeto). Não existe botão de restauração dentro do sistema, de propósito.
- **Exportação de planilhas:** apenas **gerentes**, e cada exportação é registrada na auditoria.

## 4. Rotina recomendada
1. **Plano Pro** (recomendado para uso oficial): confirmar semanalmente que o backup diário aparece em *Database → Backups*. Considerar PITR se não puder perder nem um dia de movimentações.
2. **Plano Free:** gerar um dump semanal com a CLI e guardá-lo fora do Supabase:
   `supabase db dump --db-url "postgresql://postgres:SENHA@db.REF_DO_PROJETO.supabase.co:5432/postgres" -f backup.sql`
   (a senha do banco está em *Project Settings → Database*; **nunca** a coloque no repositório). Consulte a documentação do CLI para incluir também o schema `auth` (usuários).
3. **Todo mês:** baixar o *Excel completo* em *Exportar dados* e guardar uma cópia.
4. **Antes de mudanças grandes** (atualização do sistema, limpeza de dados de teste): fazer backup/dump antes.

## 5. Como recuperar
**A) Restaurar um backup diário (plano Pro)**
1. Supabase → *Database → Backups → Scheduled backups*.
2. Escolha a data e clique em *Restore*. Isso **substitui o banco atual** pelo conteúdo daquele dia.
3. Se houver *roles* personalizadas, redefina as senhas depois.
4. Valide o sistema (veja o item 6).

**B) Restaurar com PITR (se ativado)**
1. *Database → Backups → Point in time → Start a restore*.
2. Escolha o dia e o horário imediatamente anteriores ao problema.
3. Dica da própria documentação: para não perder dados atuais, restaure primeiro em **um novo projeto**, confira, e só então troque as variáveis de ambiente da Vercel para o novo projeto.

**C) Restaurar a partir de um dump (`backup.sql`)**
1. Crie um projeto Supabase novo (vazio).
2. Aplique o dump com `psql` (ou pelo editor SQL), seguindo a documentação do Supabase para restauração por dump.
3. Atualize na Vercel (*Settings → Environment Variables*) `NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` e faça um novo deploy.

## 6. Validação depois de restaurar
- Entrar como gerente; conferir *Estoque* e *Histórico* (última movimentação esperada).
- Em *Lotes e validade*, conferir que o saldo dos lotes bate com o saldo das mercadorias.
- Abrir *Usuários → Auditoria* e verificar os últimos registros.
- Testar uma entrada e uma saída pequenas e estorná-las.

## 7. Cópia de segurança interna (esquema `backup_pre_adendo`)
Antes das mudanças estruturais de 09/12/2026 foi criada uma cópia dos dados no esquema `backup_pre_adendo`, dentro do próprio banco. Ela **não substitui** o backup do Supabase e pode ser removida quando você decidir (apague apenas com sua autorização).

## 8. Espaço do banco de dados (plano gratuito)
- No plano gratuito do Supabase há **dois limites diferentes**: (1) a **cota de 500 MB** de tamanho do banco, avaliada por organização (média diária no período de cobrança); ultrapassá-la pode levar à *restrição por uso justo* do projeto; (2) o **disco de 2 GB**, que inclui o log de transações (WAL): a **95% do disco** o banco entra em **modo somente leitura**. *(Uma versão anterior deste documento atribuía o modo somente leitura aos 500 MB; isso estava incorreto.)*
- O sistema mostra o uso em **Configurações → Espaço do banco de dados** (somente gerente) e exibe um **alerta no dashboard** a partir de **60%** (amarelo) e **80%** (vermelho).
- Estimativa (não medida): cada movimentação ocupa na ordem de 2 a 4 KB; a auditoria é o que mais cresce, pois não pode ser apagada.
- Ao chegar perto do limite: exporte o *Excel completo* (*Exportar dados*), avalie o plano Pro ou o arquivamento de dados antigos (apenas com autorização do proprietário).
- Se o plano mudar, ajuste `v_limit` na função `database_usage` (ver `docs/migracao-uso-banco.sql`).
- Projetos gratuitos do Supabase também são **pausados após ~7 dias com pouca atividade**; use o sistema ou abra o painel do Supabase com regularidade.
