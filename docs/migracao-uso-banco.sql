-- Função que informa o espaço usado pelo banco (somente gerentes). Já aplicada na produção.
create function public.database_usage() returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare
  v_size bigint;
  v_app bigint;
  v_limit constant bigint := 500::bigint * 1024 * 1024;   -- limite do plano gratuito do Supabase (500 MB)
begin
  if not public.is_manager() then
    raise exception 'Apenas gerentes' using errcode = '42501';
  end if;
  v_size := pg_database_size(current_database());
  select coalesce(sum(pg_total_relation_size(c.oid)), 0) into v_app
    from pg_class c join pg_namespace n on n.oid = c.relnamespace
   where n.nspname = 'public' and c.relkind = 'r';
  return jsonb_build_object('db_bytes', v_size, 'app_bytes', v_app, 'limit_bytes', v_limit,
                            'percent', round(v_size * 100.0 / v_limit, 1));
end $$;
revoke execute on function public.database_usage() from public, anon;
grant execute on function public.database_usage() to authenticated;
-- Se o plano mudar (ex.: Pro), ajuste o valor de v_limit nesta função.
