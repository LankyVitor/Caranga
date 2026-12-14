import { driveFetch, driveFolderId, googleConfigured, requireManager } from "../_lib";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const a = await requireManager(req);
  if ("error" in a) return Response.json({ error: a.error }, { status: a.status });
  if (!googleConfigured()) return Response.json({ configured: false, files: [] });
  try {
    const folder = await driveFolderId(a.sb);
    if (!folder) return Response.json({ configured: true, files: [] });
    const q = encodeURIComponent(`'${folder}' in parents and trashed=false`);
    const r = await driveFetch(`/drive/v3/files?q=${q}&fields=files(id,name,size,createdTime)&orderBy=createdTime%20desc&pageSize=200`);
    const j = await r.json();
    return Response.json({ configured: true, files: j.files || [] });
  } catch (e: any) {
    return Response.json({ configured: true, files: [], error: e.message }, { status: 502 });
  }
}
