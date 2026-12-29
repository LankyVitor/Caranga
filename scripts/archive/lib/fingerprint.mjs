// "Impressão digital" do banco: contagem e hash do conteúdo de cada tabela do esquema public, usuários, estrutura e permissões.
// Calculada no momento do backup (dentro do mesmo snapshot) e recalculada no banco restaurado: têm de ser idênticas.
const SAFE = /^[a-z_][a-z0-9_]*$/;

export async function collectFingerprints(c) {
  // formatos fixos, para o texto das linhas ser igual no banco original e no restaurado
  const setter = c._inTx ? "set local" : "set";
  await c.query(`${setter} timezone = 'UTC'`);
  await c.query(`${setter} datestyle = 'ISO, MDY'`);
  await c.query(`${setter} intervalstyle = 'postgres'`);

  const names = (await c.query("select tablename from pg_tables where schemaname = 'public' order by tablename")).rows.map((r) => r.tablename);
  const tables = {};
  for (const t of names) {
    if (!SAFE.test(t)) throw new Error(`Nome de tabela inesperado: ${t}`);
    const r = await c.query(`select count(*)::int as n, md5(coalesce(string_agg(x::text, E'\\n' order by x::text), '')) as h from public."${t}" x`);
    tables[t] = { linhas: r.rows[0].n, md5: r.rows[0].h };
  }
  const one = async (sql) => Number((await c.query(sql)).rows[0].n);
  const users = (await c.query("select count(*)::int as n, md5(coalesce(string_agg(id::text || ':' || coalesce(email, ''), ',' order by id), '')) as h from auth.users")).rows[0];
  const estrutura = {
    tabelas: names.length,
    funcoes: await one("select count(*) n from pg_proc p join pg_namespace s on s.oid = p.pronamespace where s.nspname = 'public'"),
    politicas: await one("select count(*) n from pg_policies where schemaname = 'public'"),
    gatilhos: await one("select count(*) n from pg_trigger t join pg_class k on k.oid = t.tgrelid join pg_namespace s on s.oid = k.relnamespace where s.nspname = 'public' and not t.tgisinternal"),
    indices: await one("select count(*) n from pg_indexes where schemaname = 'public'"),
    tabelas_com_rls: await one("select count(*) n from pg_class k join pg_namespace s on s.oid = k.relnamespace where s.nspname = 'public' and k.relkind = 'r' and k.relrowsecurity"),
    tipos_enum: await one("select count(*) n from pg_type t join pg_namespace s on s.oid = t.typnamespace where s.nspname = 'public' and t.typtype = 'e'"),
  };
  // Permissões (GRANT/REVOKE) de anon, authenticated, service_role e PUBLIC: a segurança por colunas e funções depende delas.
  const perm = (await c.query(`
    select md5(coalesce(string_agg(x, ',' order by x), '')) as h from (
      select 't:' || k.relname || ':' || g.nome || ':' || a.privilege_type || ':' || a.is_grantable as x
        from pg_class k join pg_namespace n on n.oid = k.relnamespace
        cross join lateral aclexplode(k.relacl) a
        cross join lateral (select case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end as nome) g
       where n.nspname = 'public' and k.relkind in ('r','v','m','S','p','f') and g.nome in ('anon','authenticated','service_role','PUBLIC')
      union all
      select 'c:' || k.relname || '.' || t.attname || ':' || g.nome || ':' || a.privilege_type
        from pg_attribute t join pg_class k on k.oid = t.attrelid join pg_namespace n on n.oid = k.relnamespace
        cross join lateral aclexplode(t.attacl) a
        cross join lateral (select case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end as nome) g
       where n.nspname = 'public' and t.attacl is not null and not t.attisdropped and g.nome in ('anon','authenticated','service_role','PUBLIC')
      union all
      select 'f:' || p.proname || '(' || pg_get_function_identity_arguments(p.oid) || '):' || g.nome || ':' || a.privilege_type
        from pg_proc p join pg_namespace n on n.oid = p.pronamespace
        cross join lateral aclexplode(p.proacl) a
        cross join lateral (select case when a.grantee = 0 then 'PUBLIC' else a.grantee::regrole::text end as nome) g
       where n.nspname = 'public' and p.proacl is not null and g.nome in ('anon','authenticated','service_role','PUBLIC')
    ) q`)).rows[0].h;
  return { tabelas: tables, auth_users: { linhas: users.n, md5: users.h }, estrutura, permissoes: perm };
}

// Compara duas impressões; devolve a lista de diferenças (vazia = idênticas).
export function compareFingerprints(esperado, obtido) {
  const diffs = [];
  for (const [t, e] of Object.entries(esperado.tabelas)) {
    const o = obtido.tabelas[t];
    if (!o) { diffs.push(`tabela ausente no restaurado: ${t}`); continue; }
    if (o.linhas !== e.linhas) diffs.push(`${t}: ${e.linhas} linhas no backup, ${o.linhas} no restaurado`);
    else if (o.md5 !== e.md5) diffs.push(`${t}: conteúdo difere (hash)`);
  }
  for (const t of Object.keys(obtido.tabelas)) if (!esperado.tabelas[t]) diffs.push(`tabela inesperada no restaurado: ${t}`);
  if (esperado.auth_users.linhas !== obtido.auth_users.linhas || esperado.auth_users.md5 !== obtido.auth_users.md5) diffs.push("auth.users: usuários diferem");
  if (esperado.permissoes !== obtido.permissoes) diffs.push("permissões de acesso (GRANT/REVOKE para anon, authenticated, service_role) diferem");
  for (const [k, v] of Object.entries(esperado.estrutura)) if (obtido.estrutura[k] !== v) diffs.push(`estrutura.${k}: backup ${v}, restaurado ${obtido.estrutura[k]}`);
  return diffs;
}
