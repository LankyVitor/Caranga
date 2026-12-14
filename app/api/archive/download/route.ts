import { driveFetch, driveFolderId, googleConfigured, requireManager, safeId } from "../_lib";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Entrega o arquivo (ainda criptografado) em partes de até 4 MB, para respeitar o limite de resposta da Vercel.
const MAX = 4_000_000;

export async function GET(req: Request) {
  const a = await requireManager(req);
  if ("error" in a) return Response.json({ error: a.error }, { status: a.status });
  if (!googleConfigured()) return Response.json({ error: "Google Drive não configurado" }, { status: 501 });
  const url = new URL(req.url);
  const id = safeId(url.searchParams.get("id"));
  if (!id) return Response.json({ error: "Arquivo inválido" }, { status: 400 });
  const start = Math.max(0, Number(url.searchParams.get("start") || 0));
  const length = Math.min(MAX, Math.max(1, Number(url.searchParams.get("length") || MAX)));
  try {
    const folder = await driveFolderId(a.sb);
    const meta = await (await driveFetch(`/drive/v3/files/${id}?fields=id,name,size,parents,trashed`)).json();
    if (!folder || meta.trashed || !(meta.parents || []).includes(folder)) return Response.json({ error: "Arquivo não pertence ao arquivo morto" }, { status: 404 });
    const total = Number(meta.size);
    if (start >= total) return Response.json({ error: "Posição fora do arquivo" }, { status: 416 });
    const end = Math.min(total, start + length) - 1;
    const r = await driveFetch(`/drive/v3/files/${id}?alt=media`, { headers: { Range: `bytes=${start}-${end}` } });
    return new Response(await r.arrayBuffer(), {
      headers: { "Content-Type": "application/octet-stream", "X-Total-Size": String(total), "X-File-Name": encodeURIComponent(meta.name), "Cache-Control": "no-store" },
    });
  } catch (e: any) {
    return Response.json({ error: e.message }, { status: 502 });
  }
}
