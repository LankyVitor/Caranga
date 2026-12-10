-- Unidade de medida "Dúzia (dz)". Apenas amplia as unidades aceitas; não altera dados.
-- Execute uma vez no Supabase (SQL Editor) do projeto de PRODUÇÃO antes de usar a nova unidade.
do $$
declare c text;
begin
  select conname into c from pg_constraint
   where conrelid = 'public.products'::regclass and contype = 'c'
     and pg_get_constraintdef(oid) like '%unit%' and pg_get_constraintdef(oid) like '%kg%';
  if c is null then raise exception 'Constraint de unidade não encontrada'; end if;
  execute format('alter table public.products drop constraint %I', c);
  alter table public.products add constraint products_unit_check
    check (unit in ('kg','g','unidade','litro','caixa','pacote','bandeja','dz'));
end $$;
