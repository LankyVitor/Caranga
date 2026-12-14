// Armazenamento: "drive" (produção) ou "local" (testes automatizados, sem internet).
import crypto from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { makeDrive } from "./drive.mjs";

const md5 = (b) => crypto.createHash("md5").update(b).digest("hex");

export function makeStorage(env) {
  if (env.ARCHIVE_STORAGE === "local") {
    const dir = env.ARCHIVE_LOCAL_DIR || "/tmp/arquivo-local";
    return {
      kind: "local",
      async ensureFolder() { await fs.mkdir(dir, { recursive: true }); return dir; },
      async upload(folder, name, buf) {
        if (env.ARCHIVE_LOCAL_FAIL === "1") throw new Error("Falha simulada no envio (teste automatizado)");
        await fs.writeFile(path.join(folder, name), buf);
        const back = await fs.readFile(path.join(folder, name));
        return { id: path.join(folder, name), size: back.length, md5: md5(back) };
      },
    };
  }
  for (const k of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN"]) {
    if (!env[k]) throw new Error(`Variável obrigatória ausente: ${k}`);
  }
  const drive = makeDrive({ clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET, refreshToken: env.GOOGLE_REFRESH_TOKEN });
  return { kind: "drive", ensureFolder: (known) => drive.ensureFolder(known), upload: (f, n, b) => drive.upload(f, n, b) };
}

export { md5 };
