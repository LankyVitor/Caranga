export const UNITS = ["kg", "g", "unidade", "litro", "caixa", "pacote", "bandeja", "dz"];
export const INT_UNITS = ["unidade", "caixa", "pacote", "bandeja"];

export const fmtQty = (n: any) =>
  Number(n ?? 0).toLocaleString("pt-BR", { maximumFractionDigits: 3 });

// Dúzia (dz): 1 dz = 12 unidades. Apenas informativo: nunca converte saldo nem preço.
export const unitOption = (u: string) => (u === "dz" ? "Dúzia (dz)" : u);
export const unitName = (u: string) => (u === "dz" ? "dúzia" : u);
export const equiv = (u: string, q: any) => {
  if (u !== "dz") return "";
  const n = Math.round(Number(q) * 12 * 1000) / 1000;
  return `${fmtQty(n)} ${n === 1 ? "unidade" : "unidades"}`;
};

export const fmtDate = (s: string) =>
  new Date(s).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });

export const typeLabel = (t: string) => (t === "entrada" ? "Entrada" : t === "saida" ? "Saída" : t === "ajuste" ? "Ajuste" : "Estorno");
export const typeTone = (t: string) => (t === "entrada" ? "green" : t === "saida" ? "red" : t === "ajuste" ? "blue" : "amber");

export function stockStatus(p: { current_stock: any; min_stock: any; stock_controlled?: boolean }) {
  if (p.stock_controlled === false || p.current_stock == null) return { key: "nc", label: "Não controlado", tone: "slate" };
  const s = Number(p.current_stock), m = Number(p.min_stock);
  if (s <= 0) return { key: "zerado", label: "Zerado", tone: "red" };
  if (s <= m) return { key: "baixo", label: "Baixo", tone: "amber" };
  return { key: "normal", label: "Normal", tone: "green" };
}

export const PERIODS: [string, string][] = [
  ["hoje", "Hoje"], ["7d", "Últimos 7 dias"], ["30d", "Últimos 30 dias"],
  ["mes", "Este mês"], ["mes_ant", "Mês anterior"], ["custom", "Período personalizado"],
];

export function periodRange(k: string, from?: string, to?: string) {
  const now = new Date();
  const sod = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const day = 86400000;
  const tomorrow = new Date(sod.getTime() + day);
  if (k === "hoje") return { from: sod, to: tomorrow };
  if (k === "7d") return { from: new Date(sod.getTime() - 6 * day), to: tomorrow };
  if (k === "30d") return { from: new Date(sod.getTime() - 29 * day), to: tomorrow };
  if (k === "mes") return { from: new Date(now.getFullYear(), now.getMonth(), 1), to: tomorrow };
  if (k === "mes_ant")
    return { from: new Date(now.getFullYear(), now.getMonth() - 1, 1), to: new Date(now.getFullYear(), now.getMonth(), 1) };
  const f = from ? new Date(from + "T00:00:00") : sod;
  const t = to ? new Date(new Date(to + "T00:00:00").getTime() + day) : tomorrow;
  return { from: f, to: t };
}

// O comunicado é relevante para este usuário? (usado para o contador de não lidos)
export function relevant(a: any, p: { id: string; role: string }) {
  if (a.audience === "todos") return true;
  if (a.audience === "gerentes") return p.role === "gerente";
  if (a.audience === "funcionarios") return p.role === "funcionario";
  if (a.audience === "usuarios") return (a.target_users || []).includes(p.id);
  return false;
}

export const ACTION_LABELS: Record<string, string> = {
  primeiro_gerente_criado: "Primeiro gerente criado",
  cadastro_com_codigo: "Novo cadastro com código",
  codigo_gerado: "Código de cadastro gerado",
  codigo_revogado: "Código revogado",
  usuario_alterado: "Usuário alterado",
  mercadoria_cadastrada: "Mercadoria cadastrada",
  mercadoria_editada: "Mercadoria editada",
  movimentacao_entrada: "Entrada registrada",
  movimentacao_saida: "Saída registrada",
  movimentacao_estornada: "Movimentação estornada",
  login: "Login",
  arquivamento_manual_solicitado: "Arquivamento manual solicitado",
  controle_estoque_ativado: "Estoque passou a ser controlado",
  controle_estoque_desativado: "Estoque deixou de ser controlado",
  cliente_corrigido: "Cliente da saída corrigido",
  estorno_sem_ajuste_saldo: "Estorno sem ajuste de saldo",
  exportacao_dados: "Exportação de dados",
  controle_lotes_ativado: "Controle de lotes ativado",
  controle_lotes_desativado: "Controle de lotes desativado",
  ajuste_lote: "Ajuste de lote",
  usuario_ativo: "Usuário reativado",
  usuario_inativo: "Usuário desativado",
  usuario_bloqueado: "Usuário bloqueado",
  mercadoria_desativada: "Mercadoria desativada",
  mercadoria_reativada: "Mercadoria reativada",
  preco_alterado: "Preço de venda alterado",
  comunicado_publicado: "Comunicado publicado",
  comunicado_editado: "Comunicado editado",
  comunicado_excluido: "Comunicado excluído",
  ajuste_estoque: "Ajuste de estoque",
  inventario_iniciado: "Inventário iniciado",
  inventario_concluido: "Inventário concluído",
  inventario_cancelado: "Inventário cancelado",
  configuracao_alterada: "Configuração alterada",
};

export const fmtBRL = (n: any) =>
  n == null ? "—" : Number(n).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

// Aceita "50", "50,5", "50.50", "1.250,00" e "R$ 50,00"; no máximo 2 casas decimais.
export function parsePrice(s: string): number {
  let t = String(s ?? "").trim().replace(/^R\$\s*/, "");
  if (!t) return NaN;
  if (t.includes(",")) t = t.replace(/\./g, "").replace(",", ".");
  return /^\d+(\.\d{1,2})?$/.test(t) ? Number(t) : NaN;
}
