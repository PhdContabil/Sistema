// Gera o recibo em PDF (cliente), no mesmo layout do recibo do Questor.
import { jsPDF } from "jspdf";
import { EMPRESAS_PAGADORAS, valorPorExtenso, type DadosRecibo } from "@/lib/financeiro/recibo";

const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];

export function gerarReciboPdf(d: DadosRecibo): void {
  const emp = EMPRESAS_PAGADORAS.find((e) => e.codigo === d.pagadora) ?? EMPRESAS_PAGADORAS[0];
  const doc = new jsPDF({ unit: "mm", format: "a4" });
  const [a, m, dia] = d.data.split("-").map(Number);
  const dataExt = `${emp.cidade}, ${dia} de ${MESES[m - 1]} de ${a}`;
  const valor = d.valor.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  const vias = Math.max(1, Math.min(4, d.vias || 1));
  const H = 118, X = 12, W = 186;
  for (let v = 0; v < vias; v++) {
    const pos = v % 2;
    if (v > 0 && pos === 0) doc.addPage();
    const y0 = 10 + pos * (H + 18);
    doc.setDrawColor(0); doc.setLineWidth(0.3); doc.rect(X, y0, W, H);
    doc.setFont("times", "bold"); doc.setFontSize(14); doc.text("Recibo", 105, y0 + 6, { align: "center" });
    doc.setFontSize(9); doc.text(`${v + 1} ª Via`, X + W - 2, y0 + 10, { align: "right" });
    doc.rect(150, y0 + 14, 46, 7); doc.setFontSize(9); doc.text("R$", 152, y0 + 19);
    doc.setFontSize(11); doc.text(valor, 190, y0 + 19, { align: "right" });
    doc.setFont("times", "normal"); doc.setFontSize(10);
    doc.text("Recebemos", X + 4, y0 + 30); doc.text("CNPJ/CPF/CEI:", X + 4, y0 + 35);
    doc.setFont("times", "bold");
    doc.text(emp.nome, X + 30, y0 + 30); doc.text(emp.cnpj, X + 30, y0 + 35);
    doc.text(emp.endereco, X + 30, y0 + 40); doc.text(emp.cidade, X + 30, y0 + 45);
    doc.setFont("times", "normal"); doc.text("A importância Monetária no Valor de", X + 4, y0 + 55);
    doc.setFont("times", "bold"); doc.setFontSize(12);
    const ext = doc.splitTextToSize(`${valorPorExtenso(d.valor)} ${"*".repeat(30)}`, W - 70);
    doc.text(ext[0], X + 64, y0 + 55);
    if (ext[1]) doc.text(ext.slice(1).join(" ").slice(0, 120), X + 4, y0 + 61);
    doc.setFont("times", "normal"); doc.setFontSize(10); doc.text("Proveniente de:", X + 4, y0 + 69);
    doc.setFont("times", "bold");
    doc.text(doc.splitTextToSize(d.proveniente || "", W - 8).slice(0, 2), X + 4, y0 + 74);
    if (d.pagamento) {
      doc.setFont("times", "normal"); doc.setFontSize(9); doc.text("Dados para pagamento:", X + 4, y0 + 83);
      doc.setFont("times", "bold"); doc.text(doc.splitTextToSize(d.pagamento, W - 44)[0], X + 38, y0 + 83);
      doc.setFontSize(10);
    }
    doc.text(dataExt, 105, y0 + 90, { align: "center" });
    doc.line(110, y0 + 104, 186, y0 + 104);
    doc.text(d.colaborador.toUpperCase(), 148, y0 + 109, { align: "center" });
    doc.text(`CNPJ/CPF/CEI:   ${d.cpf || ""}`, 148, y0 + 114, { align: "center" });
  }
  const nome = d.colaborador.replace(/[^\p{L}\p{N} ]/gu, "").trim().replace(/\s+/g, "_");
  doc.save(`Recibo_${nome}_${d.data}.pdf`);
}
