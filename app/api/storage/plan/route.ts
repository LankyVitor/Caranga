import { requireManager } from "../../archive/_lib";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Opcional: confirma o plano real da organização na API de gerenciamento do Supabase (token só no servidor).
export async function GET(req: Request) {
  const a = await requireManager(req);
  if ("error" in a) return Response.json({ error: a.error }, { status: a.status });
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  const slug = process.env.SUPABASE_ORG_SLUG;
  if (!token || !slug || !/^[a-z0-9-]{3,64}$/i.test(slug)) return Response.json({ configured: false });
  try {
    const r = await fetch(`https://api.supabase.com/v1/organizations/${slug}`, { headers: { Authorization: `Bearer ${token}` }, cache: "no-store" });
    if (!r.ok) return Response.json({ configured: true, error: `O Supabase respondeu ${r.status} ao consultar o plano.` }, { status: 502 });
    const j = await r.json();
    return Response.json({ configured: true, plan: j.plan });
  } catch {
    return Response.json({ configured: true, error: "Falha de conexão com a API do Supabase." }, { status: 502 });
  }
}
