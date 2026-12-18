// Cálculos e estados do painel de armazenamento. Funções puras: testadas em scripts/archive/test/storage.test.mjs.
export const MB = 1048576;

export type PanelState = {
  data: any | null;            // última consulta BEM-SUCEDIDA (nunca é inventada)
  fetchedAt: number | null;    // quando ela foi obtida (relógio do navegador)
  error: string | null;        // causa da falha mais recente
  stale: boolean;              // true = exibindo dado antigo porque a última consulta falhou
  status: "carregando" | "conectado" | "sem_conexao";
};
export const INITIAL: PanelState = { data: null, fetchedAt: null, error: null, stale: false, status: "carregando" };

// Porcentagem = (usado / capacidade) x 100, com os dois valores na MESMA unidade (bytes).
export function pct(used: number, total: number): number | null {
  if (!(total > 0) || !(used >= 0)) return null;
  return Math.round((used / total) * 1000) / 10;
}
export const level = (p: number) => (p >= 80 ? "red" : p >= 60 ? "amber" : "green");
export const fmtMB = (bytes: number) => (Number(bytes) / MB).toLocaleString("pt-BR", { maximumFractionDigits: 2 });

export function reduceFetch(prev: PanelState, r: { ok: true; data: any; at: number } | { ok: false; error: string }): PanelState {
  if (r.ok) return { data: r.data, fetchedAt: r.at, error: null, stale: false, status: "conectado" };
  return { ...prev, error: r.error, stale: prev.data !== null, status: "sem_conexao" };
}

// Traduz a causa técnica em algo que o gerente entende.
export function explainError(e: any): string {
  const m = String(e?.message || e || "").toLowerCase();
  const code = String(e?.code || "");
  if (m.includes("failed to fetch") || m.includes("networkerror") || m.includes("network request failed") || m.includes("load failed")) return "Sem conexão com o Supabase (verifique a internet e tente de novo).";
  if (m.includes("jwt") || m.includes("expired") || code === "PGRST301") return "Sua sessão expirou. Saia e entre novamente.";
  if (code === "42501" || m.includes("apenas gerentes") || m.includes("permission denied")) return "Sem permissão: apenas gerentes podem ver o armazenamento.";
  if (m.includes("capacidade do plano não configurada")) return "A capacidade do plano ainda não foi configurada.";
  if (m.includes("timeout") || m.includes("timed out") || code === "57014") return "O Supabase demorou demais para responder.";
  if (code === "PGRST202" || m.includes("could not find the function")) return "A função de métricas ainda não existe no banco.";
  return `Falha ao consultar: ${String(e?.message || e || "erro desconhecido").slice(0, 160)}`;
}

export function ageLabel(fetchedAt: number | null, now: number): string {
  if (fetchedAt == null) return "—";
  const s = Math.max(0, Math.round((now - fetchedAt) / 1000));
  if (s < 60) return `há ${s}s`;
  const m = Math.round(s / 60);
  return m < 60 ? `há ${m} min` : `há ${Math.round(m / 60)} h`;
}
