import { BRAND } from "./brand";
import { LOGO_PNG } from "./logo";

export const fileBase = "caranguejo-do-messias";

// Cabeçalho dos PDFs: logo + nome + título. Retorna o Y onde a tabela pode começar.
export function pdfHeader(doc: any, title: string, sub?: string) {
  doc.addImage(LOGO_PNG, "PNG", 14, 8, 18, 18);
  doc.setFontSize(14); doc.setTextColor(23, 33, 61); doc.text(BRAND.name, 36, 15);
  doc.setFontSize(9); doc.setTextColor(41, 41, 41); doc.text(BRAND.subtitle, 36, 21);
  doc.setFontSize(12); doc.setTextColor(23, 33, 61); doc.text(title, 14, 34);
  if (sub) { doc.setFontSize(9); doc.setTextColor(41, 41, 41); doc.text(sub, 14, 40); }
  doc.setTextColor(0, 0, 0);
  return sub ? 45 : 39;
}
export const PDF_TABLE = {
  styles: { fontSize: 9 },
  headStyles: { fillColor: [23, 33, 61], textColor: 255 },
  alternateRowStyles: { fillColor: [242, 242, 242] },
};

// Planilhas: aba inicial com a identificação do Caranguejo do Messias.
export function brandSheet(XLSX: any, wb: any, title: string, extra: string[][] = []) {
  const ws = XLSX.utils.aoa_to_sheet([
    [BRAND.name], [BRAND.subtitle], [title], ["Gerado em", new Date().toLocaleString("pt-BR")], ...extra,
  ]);
  ws["!cols"] = [{ wch: 28 }, { wch: 40 }];
  XLSX.utils.book_append_sheet(wb, ws, "Caranguejo do Messias");
}
