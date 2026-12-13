// Google Drive via OAuth (refresh token da sua conta). Escopo drive.file: o app só enxerga o que ele mesmo criou.
const FOLDER_MIME = "application/vnd.google-apps.folder";
const TAG = { app: "caranguejo-arquivo" };

export function makeDrive({ clientId, clientSecret, refreshToken, folderName = "Caranguejo do Messias - Arquivo" }) {
  let token = null;
  let exp = 0;

  async function access() {
    if (token && Date.now() < exp - 60000) return token;
    const r = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }),
    });
    const j = await r.json();
    if (!r.ok) throw new Error(`Falha ao renovar o token do Google (${j.error}): ${j.error_description || ""}`.trim());
    token = j.access_token;
    exp = Date.now() + j.expires_in * 1000;
    return token;
  }

  async function api(path, opts = {}) {
    const t = await access();
    const r = await fetch(`https://www.googleapis.com${path}`, { ...opts, headers: { ...(opts.headers || {}), Authorization: `Bearer ${t}` } });
    if (!r.ok) throw new Error(`Google Drive respondeu ${r.status}: ${(await r.text()).slice(0, 400)}`);
    return r;
  }

  return {
    // Retorna o ID da pasta privada (cria na primeira vez).
    async ensureFolder(knownId) {
      if (knownId) {
        try {
          const j = await (await api(`/drive/v3/files/${knownId}?fields=id,trashed`)).json();
          if (!j.trashed) return j.id;
        } catch { /* pasta apagada ou sem acesso: procura/cria outra */ }
      }
      const q = encodeURIComponent(`mimeType='${FOLDER_MIME}' and trashed=false and appProperties has { key='app' and value='${TAG.app}' }`);
      const found = await (await api(`/drive/v3/files?q=${q}&fields=files(id,name)&spaces=drive`)).json();
      if (found.files?.length) return found.files[0].id;
      const created = await (await api(`/drive/v3/files?fields=id`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: folderName, mimeType: FOLDER_MIME, appProperties: TAG }),
      })).json();
      return created.id;
    },

    // Envio resumível; devolve {id,size,md5} confirmados pelo próprio Google.
    async upload(folderId, name, buffer) {
      const init = await api(`/upload/drive/v3/files?uploadType=resumable&fields=id,name,size,md5Checksum`, {
        method: "POST",
        headers: { "Content-Type": "application/json; charset=UTF-8", "X-Upload-Content-Type": "application/octet-stream", "X-Upload-Content-Length": String(buffer.length) },
        body: JSON.stringify({ name, parents: [folderId], appProperties: TAG }),
      });
      const loc = init.headers.get("location");
      if (!loc) throw new Error("O Google não devolveu o endereço de envio");
      const up = await fetch(loc, { method: "PUT", headers: { "Content-Type": "application/octet-stream" }, body: buffer });
      if (!up.ok) throw new Error(`Falha no envio ao Drive (${up.status}): ${(await up.text()).slice(0, 300)}`);
      const j = await up.json();
      return { id: j.id, size: Number(j.size), md5: j.md5Checksum };
    },

    async list(folderId) {
      const q = encodeURIComponent(`'${folderId}' in parents and trashed=false`);
      const j = await (await api(`/drive/v3/files?q=${q}&fields=files(id,name,size,createdTime,md5Checksum)&orderBy=createdTime desc&pageSize=200`)).json();
      return j.files || [];
    },

    async download(id) {
      return Buffer.from(await (await api(`/drive/v3/files/${id}?alt=media`)).arrayBuffer());
    },
  };
}
