import { requireManager } from "../_lib";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Dispara o workflow do GitHub Actions. O token do GitHub existe só aqui no servidor.
export async function POST(req: Request) {
  const a = await requireManager(req);
  if ("error" in a) return Response.json({ error: a.error }, { status: a.status });
  const token = process.env.GITHUB_ACTIONS_TOKEN;
  const repo = process.env.GITHUB_REPO;
  if (!token || !repo) return Response.json({ error: "O botão manual ainda não foi configurado (faltam GITHUB_ACTIONS_TOKEN e GITHUB_REPO na Vercel)." }, { status: 501 });
  const body = await req.json().catch(() => ({}));
  const force = body?.force !== false;

  const since = new Date(Date.now() - 2 * 3600 * 1000).toISOString();
  const { data: running } = await a.sb.from("archive_runs").select("id").eq("status", "executando").gte("started_at", since).limit(1);
  if (running && running.length) return Response.json({ error: "Já existe um arquivamento em andamento." }, { status: 409 });

  await a.sb.rpc("log_archive_request", { p_force: force });
  const r = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/arquivamento.yml/dispatches`, {
    method: "POST",
    headers: { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28", "User-Agent": "caranguejo-do-messias" },
    body: JSON.stringify({ ref: process.env.GITHUB_REF_NAME || "main", inputs: { force: force ? "true" : "false" } }),
  });
  if (r.status !== 204) {
    const hint = r.status === 404 || r.status === 403 ? " Confira o token (permissão Actions: Read and write no repositório) e se o workflow arquivamento.yml existe." : "";
    return Response.json({ error: `O GitHub recusou o pedido (${r.status}).${hint}` }, { status: 502 });
  }
  return Response.json({ ok: true });
}
