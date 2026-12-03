// Pessoas > Oportunidade de Emprego e Desenvolvimento: PDF de divulgação da vaga.
// Porte fiel do modelo aprovado (reportlab, A4). Coordenadas do modelo usam origem
// embaixo/esquerda; aqui convertemos com Y(y) = H - y (jsPDF: origem em cima/esquerda).
import { jsPDF } from "jspdf";
import { LOGO_BRANCO_H, LOGO_BRANCO_PNG_B64, LOGO_BRANCO_W } from "./oportunidades-logo";

export const CONTATO_EMAIL = "junior@phdcontabil.com.br";
export const CONTATO_FONE = "(11) 98787-0111";

export interface VagaPdf {
  titulo: string; area?: string | null; nivel?: string | null;
  atribuicoes?: string[] | null; conhecimentos?: string[] | null; habilidades?: string[] | null;
}

const AZ = "#1F4E9E", AZE = "#0F2D5C", CL = "#EEF3FB", TX = "#1F2937", CI = "#6B7280";

/** Nome do arquivo: Vaga_<titulo-sanitizado>_PHD.pdf */
export function nomeArquivoVaga(titulo: string): string {
  const s = titulo.normalize("NFD").replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9]+/g, "_").replace(/^_+|_+$/g, "").slice(0, 80);
  return `Vaga_${s || "PHD"}_PHD.pdf`;
}

/** Pontuação dos bullets como no modelo: ";" nos itens e "." no último. */
function pontuar(itens: string[]): string[] {
  return itens.map((t, i) => {
    const s = t.trim().replace(/^[-–—•*·]+\s*/, "").replace(/\s{2,}/g, " ").replace(/[;.,]+$/, "");
    return s + (i === itens.length - 1 ? "." : ";");
  });
}

/** Sempre 1 página: se o conteúdo não couber, reduz fontes e espaços até caber. */
export function gerarPdfVaga(v: VagaPdf): Buffer {
  for (let k = 1; k >= 0.6; k -= 0.04) {
    const r = desenhar(v, k);
    if (r.cabe) return r.buf;
  }
  return desenhar(v, 0.6).buf;
}

function desenhar(v: VagaPdf, k: number): { cabe: boolean; buf: Buffer } {
  const doc = new jsPDF({ unit: "pt", format: "a4" });
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight();
  const Y = (y: number) => H - y;
  doc.setProperties({ title: `Oportunidade PHD - ${v.titulo}` });

  // cabeçalho
  doc.setFillColor(AZE); doc.rect(0, 0, W, 170, "F");
  doc.setFillColor(AZ); doc.circle(W - 40, 20, 130, "F");
  const lw = 95, lh = lw * LOGO_BRANCO_H / LOGO_BRANCO_W;
  doc.addImage(`data:image/png;base64,${LOGO_BRANCO_PNG_B64}`, "PNG", 40, 40, lw, lh);
  doc.setTextColor("#FFFFFF");
  doc.setFont("helvetica", "normal"); doc.setFontSize(10);
  doc.text("OPORTUNIDADE DE EMPREGO E DESENVOLVIMENTO", 40, Y(H - 122));
  doc.setFont("helvetica", "bold"); doc.setFontSize(26);
  doc.text("Estamos contratando!", 40, Y(H - 152));

  // cartão da vaga
  let y = H - 235;
  doc.setFillColor(CL); doc.roundedRect(40, Y(y + 50), W - 80, 50, 10, 10, "F");
  doc.setFillColor(AZ); doc.roundedRect(40, Y(y + 50), 6, 50, 3, 3, "F");
  doc.setTextColor(TX); doc.setFont("helvetica", "bold");
  let fs = 17; doc.setFontSize(fs);
  while (fs > 11 && doc.getTextWidth(v.titulo) > W - 110) { fs -= 0.5; doc.setFontSize(fs); }
  const meta = [v.area ? `Área: ${v.area}` : "", v.nivel ? `Nível: ${v.nivel}` : ""].filter(Boolean).join("     •     ");
  doc.text(v.titulo, 60, Y(meta ? y + 28 : y + 21));
  if (meta) {
    doc.setTextColor(CI); doc.setFont("helvetica", "normal"); doc.setFontSize(10.5);
    doc.text(meta, 60, Y(y + 11));
  }

  const secao = (t: string, itens: string[], y0: number, x = 40, w = W - 80): number => {
    let yy = y0;
    doc.setTextColor(AZ); doc.setFont("helvetica", "bold"); doc.setFontSize(11.5 * k);
    doc.text(t.toUpperCase(), x, Y(yy));
    doc.setDrawColor(AZ); doc.setLineWidth(1.2); doc.line(x, Y(yy - 5), x + 28, Y(yy - 5));
    yy -= 26 * k;
    doc.setFont("helvetica", "normal"); doc.setFontSize(10.5 * k);
    for (const it of pontuar(itens)) {
      const ls = doc.splitTextToSize(it, w - 16) as string[];
      doc.setFillColor(AZ); doc.circle(x + 4, Y(yy + 3.5 * k), 2.4 * k, "F");
      doc.setTextColor(TX);
      for (const l of ls) { doc.text(l, x + 14, Y(yy)); yy -= 16 * k; }
      yy -= 6 * k;
    }
    return yy - 22 * k;
  };

  const atr = v.atribuicoes ?? [], con = v.conhecimentos ?? [], hab = v.habilidades ?? [];
  y = H - 275;
  if (atr.length) y = secao("Atribuições do cargo", atr, y);
  if (con.length && hab.length) {
    const cw = (W - 100) / 2;
    const y1 = secao("Conhecimentos necessários", con, y, 40, cw);
    const y2 = secao("Habilidades e atitudes", hab, y, 60 + cw, cw);
    y = Math.min(y1, y2);
  } else if (con.length) y = secao("Conhecimentos necessários", con, y);
  else if (hab.length) y = secao("Habilidades e atitudes", hab, y);
  y -= 5;

  const cabe = y - 100 >= 36;

  // contato (bloco claro, borda azul fina)
  const bh = 62;
  doc.setFillColor("#F7F9FD"); doc.setDrawColor(AZ); doc.setLineWidth(0.8);
  doc.roundedRect(40, Y(y), W - 80, bh, 10, 10, "FD");
  doc.setTextColor(AZE); doc.setFont("helvetica", "bold"); doc.setFontSize(12.5);
  doc.text("Interessou? Indique alguém ou fale com a gente:", 58, Y(y - 22));
  // ícone e-mail (envelope)
  const iy = y - 34, ix = 58;
  doc.setDrawColor(AZ); doc.setLineWidth(1);
  doc.rect(ix, Y(iy), 14, 10, "S");
  doc.line(ix, Y(iy), ix + 7, Y(iy - 6)); doc.line(ix + 14, Y(iy), ix + 7, Y(iy - 6));
  doc.setTextColor(CI); doc.setFont("helvetica", "normal"); doc.setFontSize(8.5);
  doc.text("E-mail", ix + 20, Y(iy - 3));
  doc.setTextColor(TX); doc.setFont("helvetica", "bold"); doc.setFontSize(11);
  doc.text(CONTATO_EMAIL, ix + 20, Y(iy - 15));
  doc.link(ix, Y(iy), 200, 22, { url: `mailto:${CONTATO_EMAIL}` });
  // ícone telefone (aparelho)
  const fx = 320;
  doc.roundedRect(fx + 3, Y(iy), 8, 13, 1.5, 1.5, "S");
  doc.line(fx + 5.5, Y(iy - 11), fx + 8.5, Y(iy - 11));
  doc.setTextColor(CI); doc.setFont("helvetica", "normal"); doc.setFontSize(8.5);
  doc.text("WhatsApp", fx + 20, Y(iy - 3));
  doc.setTextColor(TX); doc.setFont("helvetica", "bold"); doc.setFontSize(11);
  doc.text(CONTATO_FONE, fx + 20, Y(iy - 15));
  doc.link(fx, Y(iy), 150, 22, { url: "https://wa.me/5511987870111" });
  doc.setTextColor(CI); doc.setFont("helvetica", "italic"); doc.setFontSize(9);
  doc.text("Espaço confidencial: manifestar interesse não significa remanejamento imediato ou futuro, mas ajuda a PHD", 40, Y(y - bh - 16));
  doc.text("a conhecer seus interesses, habilidades e objetivos de desenvolvimento profissional.", 40, Y(y - bh - 28));

  // rodapé (em todas as páginas)
  {
    doc.setFillColor(AZ); doc.rect(0, H - 28, W, 28, "F");
    doc.setTextColor("#FFFFFF"); doc.setFont("helvetica", "normal"); doc.setFontSize(8.5);
    doc.text("PHD Contábil  •  www.phdcontabil.com.br", 40, Y(10));
    doc.text("Pessoas & Desenvolvimento", W - 40, Y(10), { align: "right" });
  }
  return { cabe, buf: Buffer.from(doc.output("arraybuffer")) };
}
