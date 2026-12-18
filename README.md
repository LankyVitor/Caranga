# Caranguejo do Messias — Sistema de Gestão de Estoque

Sistema web de mercadorias, controle de estoque, saídas e clientes do **Caranguejo do Messias**.

Next.js (App Router) + TypeScript + Tailwind CSS + Supabase (PostgreSQL, Auth, RLS). Hospedagem: Vercel.

## Como funciona
- **Movimentação rápida:** digite `CÓDIGO*QUANTIDADE` somando itens com `+` (ex.: `1*5+2*3+3*2`, decimais com `.` ou `,`). O sistema agrupa códigos repetidos, mostra uma prévia e só registra após **Confirmar**.
- **Estoque nunca negativo.** Toda movimentação é uma transação no banco, com proteção contra registro duplicado.
- **Estorno:** reverte o efeito no estoque, preserva o registro original e registra quem estornou. Não há estorno duplo.
- **Perfis:** *gerente* (tudo) e *funcionário* (consulta). O gerente pode liberar, individualmente, a permissão de registrar saídas.
- **Cadastro só por código** gerado pelo gerente (aleatório, uso único, com validade, revogável). Os códigos ficam salvos apenas como hash.
- As permissões são aplicadas no **banco** (RLS e funções `SECURITY DEFINER`), não só na interface.

## Uso diário
- **Cadastrar mercadoria:** menu *Mercadorias* → *Nova mercadoria* (gerente). O saldo inicial é lançado com uma **Entrada**.
- **Entradas/saídas:** menu *Movimentação rápida*.
- **Gerar código para funcionário:** *Usuários* → aba *Códigos* → *Gerar código*. Envie o código ao funcionário; ele usa *Criar conta* na tela de login.
- **Gerenciar usuários:** *Usuários* → aba *Usuários* (perfil, situação, permissão de saída).
- **Comunicados:** *Comunicados* → *Novo comunicado* (destinatários, prioridade, fixar, arquivar).
- **Relatórios:** *Relatórios* → escolha o período → exportar Excel ou PDF.

## Primeiro gerente
Um e-mail é liberado no banco (tabela `bootstrap_manager`). Quem criar a conta com esse e-mail vira gerente, sem código, e a liberação é apagada em seguida. Nenhuma senha é guardada no repositório.

## Desenvolvimento local
```bash
cp .env.example .env.local   # preencha URL e chave PUBLISHABLE do Supabase
npm install
npm run dev
```
Variáveis (públicas por desenho): `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`.
**Nunca** use a chave `service_role` no front-end nem no repositório.

## Atualizar o sistema
Faça commit e push na branch `main`: a Vercel publica automaticamente.

## Inventário, ajustes, auditoria e proteções
- **Inventário** (gerente): *Inventário → Iniciar conferência*. Informe as quantidades encontradas; o sistema calcula sobras, faltas e itens sem divergência. Para aplicar, é obrigatória uma justificativa e uma confirmação. Cada ajuste vira uma movimentação do tipo *Ajuste* (com quantidade anterior, nova e motivo) e **não altera nem apaga movimentações anteriores**. Ajustes não são estornáveis: corrija com um novo ajuste.
- **Estornos** exigem justificativa. O registro original é preservado e quem estornou fica registrado.
- **Quantidades grandes** (a partir do limite definido em *Configurações*; padrão 100 por item) exigem uma confirmação extra, validada também no banco.
- **Auditoria** (gerente): *Usuários → Auditoria*. Registros com usuário, data, descrição e valores anteriores/novos. O banco impede alterar ou apagar esses registros. Tentativas de login com senha errada ficam nos logs de Auth do Supabase.

## Lotes e validade
- **Ativar:** *Mercadorias → Ativar lotes* (por mercadoria; opcional). Se já houver estoque, ele vira um lote inicial.
- **Entrada** de mercadoria com lotes: informe lote, fabricação, validade e observações na conferência. Não é possível receber lote já vencido. O mesmo lote só pode receber mais quantidade com a mesma validade.
- **Saída:** baixa automática por **FEFO** (vence primeiro, sai primeiro). **Lotes vencidos nunca são usados**; para descartá-los use *Lotes → Ajustar / baixar* (vira movimentação de ajuste, com justificativa).
- **Saldo consistente:** o banco confere, ao fim de cada operação, que a soma dos lotes é igual ao saldo da mercadoria; se divergir, a operação inteira é desfeita.
- **Estorno** devolve a quantidade aos mesmos lotes. Estorno de entrada só é possível se o lote ainda não foi usado.
- **Inventário** em mercadoria com lotes: falta baixa os lotes de menor validade; sobra cria um lote "AJ" sem validade.
- **Alertas:** dashboard e *Lotes e validade* destacam lotes vencidos e a vencer (prazo em *Configurações*, padrão 7 dias).
- Desativar o controle de lotes arquiva os lotes (histórico preservado); mercadorias sem controle funcionam normalmente.

## Busca, painel e exportação
- **Estoque:** busca por nome/código, filtro por categoria e por situação (baixo/zerado), ordenação por código, nome, quantidade ou **validade mais próxima**, e atalho para as movimentações recentes.
- **Dashboard:** estoque baixo/zerado, lotes a vencer/vencidos, últimas movimentações, ajustes recentes, mercadorias com mais saídas, **valor das saídas** no período (só quem pode ver valores) e atividades recentes (gerente).
- **Exportar dados** (gerente): Excel completo (uma aba por assunto) e CSV individuais; cada exportação é auditada. **Não substitui backup**: veja `docs/BACKUP.md`.
- **Leitor de código de barras:** leitores USB/Bluetooth que "digitam" o código funcionam nos campos de busca. O cadastro de códigos de barras nas mercadorias ainda não foi implementado (recurso futuro, sem substituir o código numérico).

## Identidade visual e nome do aplicativo
- Nome: **Caranguejo do Messias** (subtítulo: *Sistema de Gestão de Estoque*), definido em `lib/brand.ts`.
- Cores da marca centralizadas em `tailwind.config.js` (`brand.navy #17213D`, `brand.orange #F0781E`, `brand.dark #292929`, `brand.light #F2F2F2`). Para mudar a identidade, altere só esse arquivo e `lib/brand.ts`.
- Logo original em `public/logo.png` (e favicon/ícones em `app/icon.png`, `app/apple-icon.png`, `public/icon-*.png`); a logo para PDFs fica em `lib/logo.ts`.
- O app tem `manifest` (PWA): em muitos celulares é possível "Adicionar à tela inicial" com o nome e o ícone da marca.

## Tipo de controle de estoque por mercadoria
- **Estoque controlado:** tem saldo, estoque mínimo, alertas, inventário, ajustes e (opcional) lotes; saída acima do saldo é bloqueada.
- **Estoque não controlado:** sem saldo (o banco guarda *nulo*, nunca zero), sem mínimo, sem alertas, fora do inventário e sem bloqueio por falta de saldo. Entradas e saídas continuam registradas, com preço e valores, e aparecem nos relatórios de movimentações e valores.
- Só o **gerente** altera o tipo (Mercadorias → Editar → *Alterar tipo de controle*). De controlado para não controlado: confirmação, o último saldo conhecido vai para a auditoria e lotes são arquivados. De não controlado para controlado: exige quantidade inicial real e mínimo (as movimentações antigas **não** entram no cálculo).
- **Estornos após mudar o tipo de controle:** movimentações feitas antes da mudança não ajustam o saldo atual. O estorno exige uma confirmação administrativa explícita, que fica registrada na auditoria.
- Comando rápido: `1*5+2*3+3*2+4*4` mistura mercadorias controladas e não controladas; a operação é tudo-ou-nada.

## Clientes nas saídas
- Campo opcional **Identificação do cliente** (texto livre, com sugestões de nomes já usados, sem acento/maiúsculas). Sem cadastro prévio e sem dados pessoais. Sem preenchimento aparece "Cliente não identificado". Vale só para saídas.
- O mesmo nome com outra grafia (maiúsculas, acentos, espaços) é unificado; nomes apenas parecidos **não** são unidos.
- Histórico: coluna **Cliente** (computador) e cartões com o cliente em destaque (celular); busca e filtro por cliente, período e mercadoria, com resumo de compras e valores.
- Gerente pode **corrigir o cliente** de uma saída (justificativa obrigatória; a identificação anterior fica na auditoria; não altera estoque, quantidades nem valores).
- Relatórios: *Compras por cliente* (quantidade de compras, mercadorias, valor total, valor médio, última compra), com Excel e PDF. Os valores são saídas registradas, não pagamentos recebidos.
- Os dados de cliente só aparecem para gerentes e funcionários com permissão de saída (imposto pelo banco).

## Ambiente: somente produção
- O **único ambiente oficial é a produção**: um projeto Supabase, um projeto Vercel (ligado ao repositório `LankyVitor/Caranga`, branch `main`) e o endereço atual da aplicação. Não há ambiente de desenvolvimento hospedado.
- **Nunca** use dados fictícios no banco de produção. Novas funcionalidades são validadas por **testes locais ou automatizados** (por exemplo, rodando as funções puras do código em Node e `npm run dev` apontando para um banco local ou descartável criado só para o teste), sem manter um ambiente separado permanentemente hospedado.
- Qualquer mudança no banco é aplicada por migração versionada (veja `docs/`), depois de conferir um backup (`docs/BACKUP.md`).
- As variáveis de ambiente da Vercel (`NEXT_PUBLIC_SUPABASE_URL` e `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`) apontam apenas para o projeto de produção.

## Unidade de medida "Dúzia (dz)"
- Disponível no cadastro/edição de mercadorias, ao lado de kg, g, unidade, litro, caixa, pacote e bandeja. Na tela aparece como **Dúzia** (seleção) e **dz** (tabelas).
- **1 dz = 12 unidades.** O **preço de venda é por dúzia** e o **saldo é contado em dúzias**; o sistema **não converte** saldo nem preço. A equivalência em unidades aparece apenas como informação (prévia e histórico).
- Aceita decimais (0,5 dz = 6 unidades; 1,5 dz; 2,5 dz) e funciona com estoque controlado ou não controlado, entradas, saídas, comando rápido, lotes, inventário, estornos, dashboard, relatórios e exportações.
- Exemplo ilustrativo (não cadastrado): 20 dz a R$ 60,00/dz; `5*2` → 2 dz (= 24 unidades), R$ 120,00, restam 18 dz; `5*0,5` → 0,5 dz (= 6 unidades), R$ 30,00.
- Para habilitar no banco existente, execute `docs/migracao-duzia.sql` uma vez.

## Aviso de espaço do banco
A tela **Armazenamento** (gerente) mostra dados **reais** do Supabase: tamanho do banco (soma de todos os bancos, como o painel do Supabase), cota do plano, disco estimado (bancos + WAL), consumo por tabela e quantidade de movimentações, com atualização a cada 5 minutos e botão *Atualizar agora*. A capacidade vem das configurações (plano informado), não de um número fixo no código. O dashboard exibe alerta quando a cota passa de 60% (amarelo) e 80% (vermelho). Detalhes em `docs/ARQUIVAMENTO-PASSO-A-PASSO.md`, seção 9.
