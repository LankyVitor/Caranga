import { createClient } from "@supabase/supabase-js";

// Confirma, com o token de login de quem chamou, que ele é gerente ativo. Tudo aqui roda só no servidor.
export async function requireManager(req: Request) {
  const auth = req.headers.get("authorization") || "";
  const token = auth.startsWith("Bearer ") ? auth.slice(7) : "";
  if (!token) return { error: "Não autenticado", status: 401 } as const;
  const sb = createClient(process.env.NEXT_PUBLIC_SUPABASE_URL as string, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY as string, {
    global: { headers: { Authorization: `Bearer ${token}` } },
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await sb.rpc("is_manager");
  if (error || data !== true) return { error: "Acesso restrito a gerentes", status: 403 } as const;
  return { sb } as const;
}

export const googleConfigured = () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET && process.env.GOOGLE_REFRESH_TOKEN);

let cached: { token: string; exp: number } | null = null;
async function googleToken() {
  if (cached && Date.now() < cached.exp - 60000) return cached.token;
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      client_id: process.env.GOOGLE_CLIENT_ID as string,
      client_secret: process.env.GOOGLE_CLIENT_SECRET as string,
      refresh_token: process.env.GOOGLE_REFRESH_TOKEN as string,
      grant_type: "refresh_token",
    }),
  });
  const j = await r.json();
  if (!r.ok) throw new Error(`Falha ao renovar o acesso ao Google (${j.error || r.status})`);
  cached = { token: j.access_token, exp: Date.now() + j.expires_in * 1000 };
  return cached.token;
}

export async function driveFetch(path: string, init: RequestInit = {}) {
  const t = await googleToken();
  const r = await fetch(`https://www.googleapis.com${path}`, { ...init, headers: { ...(init.headers || {}), Authorization: `Bearer ${t}` }, cache: "no-store" });
  if (!r.ok) throw new Error(`Google Drive respondeu ${r.status}`);
  return r;
}

export const safeId = (s: string | null) => (s && /^[A-Za-z0-9_-]{10,100}$/.test(s) ? s : null);

export async function driveFolderId(sb: any): Promise<string | null> {
  const { data } = await sb.from("app_settings").select("value").eq("key", "drive_folder_id").maybeSingle();
  return safeId(typeof data?.value === "string" ? data.value : null);
}
