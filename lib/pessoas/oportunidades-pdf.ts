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
  regime?: string | null; modalidade?: string | null; horario?: string | null;
  local_trabalho?: string | null; remuneracao?: string | null;
  beneficios?: string[] | null; beneficios_obs?: string | null;
}

export type Icone = "calendario" | "relogio" | "documento" | "local" | "cifrao" | "presente"
  | "onibus" | "talheres" | "saude" | "dente" | "escudo" | "xicara" | "haltere" | "check";

/** Itens do bloco "Informações da Vaga" (só os preenchidos), na ordem do modelo. */
export function infoVaga(v: VagaPdf): [Icone, string, string][] {
  const it: [Icone, string, string | null | undefined][] = [
    ["calendario", "Modalidade", v.modalidade], ["relogio", "Horário", v.horario],
    ["documento", "Regime de contratação", v.regime], ["local", "Local", v.local_trabalho],
    ["cifrao", "Remuneração", v.remuneracao],
  ];
  return it.filter((x) => (x[2] ?? "").trim()).map(([a, b, c]) => [a, b, String(c).trim()]);
}

/** Ícone do benefício pelo texto. */
export function iconeBeneficio(b: string): Icone {
  const s = b.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  if (/odonto|dent/.test(s)) return "dente";
  if (/saude|medic/.test(s)) return "saude";
  if (/\bvt\b|transporte|onibus|fretado/.test(s)) return "onibus";
  if (/\bv[ra]\b|refei|alimenta/.test(s)) return "talheres";
  if (/seguro/.test(s)) return "escudo";
  if (/cafe|lanche/.test(s)) return "xicara";
  if (/plr|particip|bonus|lucro/.test(s)) return "cifrao";
  if (/gym|totalpass|academia|wellhub/.test(s)) return "haltere";
  return "check";
}

/** Ícones de linha azuis (primitivas do jsPDF). (x, y) = canto superior esquerdo, s = lado. */
function icone(doc: jsPDF, nome: Icone, x: number, y: number, s: number, k: number) {
  doc.setDrawColor(AZ); doc.setLineWidth(1.1 * k);
  const cx = x + s / 2, cy = y + s / 2;
  const poli = (p: [number, number][], fechar = false) => {
    const q = fechar ? [...p, p[0]] : p;
    for (let i = 1; i < q.length; i++) doc.line(x + q[i - 1][0] * s, y + q[i - 1][1] * s, x + q[i][0] * s, y + q[i][1] * s);
  };
  switch (nome) {
    case "calendario":
      doc.roundedRect(x, y + s * 0.12, s, s * 0.88, s * 0.1, s * 0.1, "S");
      poli([[0, 0.38], [1, 0.38]]); poli([[0.28, 0], [0.28, 0.24]]); poli([[0.72, 0], [0.72, 0.24]]);
      break;
    case "relogio":
      doc.circle(cx, cy, s / 2, "S"); poli([[0.5, 0.2], [0.5, 0.5], [0.72, 0.62]]);
      break;
    case "documento":
      poli([[0.15, 0], [0.62, 0], [0.85, 0.24], [0.85, 1], [0.15, 1]], true);
      poli([[0.62, 0], [0.62, 0.24], [0.85, 0.24]]);
      poli([[0.3, 0.45], [0.7, 0.45]]); poli([[0.3, 0.62], [0.7, 0.62]]); poli([[0.3, 0.79], [0.58, 0.79]]);
      break;
    case "local":
      doc.circle(cx, y + s * 0.37, s * 0.33, "S"); doc.circle(cx, y + s * 0.37, s * 0.11, "S");
      poli([[0.21, 0.52], [0.5, 1], [0.79, 0.52]]);
      break;
    case "cifrao":
      doc.circle(cx, cy, s / 2, "S");
      doc.setTextColor(AZ); doc.setFont("helvetica", "bold"); doc.setFontSize(s * 0.78);
      doc.text("$", cx, cy + s * 0.27, { align: "center" });
      break;
    case "presente":
      doc.rect(x + s * 0.08, y + s * 0.42, s * 0.84, s * 0.58, "S");
      doc.rect(x, y + s * 0.24, s, s * 0.18, "S");
      poli([[0.5, 0.24], [0.5, 1]]);
      doc.circle(x + s * 0.36, y + s * 0.12, s * 0.12, "S"); doc.circle(x + s * 0.64, y + s * 0.12, s * 0.12, "S");
      break;
    case "onibus":
      doc.roundedRect(x + s * 0.1, y, s * 0.8, s * 0.82, s * 0.12, s * 0.12, "S");
      poli([[0.1, 0.45], [0.9, 0.45]]); poli([[0.1, 0.18], [0.9, 0.18]]);
      doc.circle(x + s * 0.3, y + s * 0.64, s * 0.06, "S"); doc.circle(x + s * 0.7, y + s * 0.64, s * 0.06, "S");
      poli([[0.22, 0.82], [0.22, 1]]); poli([[0.78, 0.82], [0.78, 1]]);
      break;
    case "talheres":
      poli([[0.15, 0], [0.15, 0.3], [0.45, 0.3], [0.45, 0]]); poli([[0.3, 0], [0.3, 1]]);
      poli([[0.75, 1], [0.75, 0], [0.88, 0.2], [0.88, 0.55], [0.75, 0.55]]);
      break;
    case "saude":
      poli([[0.5, 0.95], [0.08, 0.5], [0.04, 0.3], [0.12, 0.12], [0.3, 0.06], [0.5, 0.22], [0.7, 0.06], [0.88, 0.12], [0.96, 0.3], [0.92, 0.5]], true);
      poli([[0.22, 0.48], [0.38, 0.48], [0.45, 0.34], [0.55, 0.62], [0.62, 0.48], [0.78, 0.48]]);
      break;
    case "dente":
      poli([[0.12, 0.12], [0.32, 0.02], [0.5, 0.1], [0.68, 0.02], [0.88, 0.12], [0.88, 0.45], [0.72, 1], [0.6, 1], [0.5, 0.62], [0.4, 1], [0.28, 1], [0.12, 0.45]], true);
      break;
    case "escudo":
      poli([[0.5, 0], [0.92, 0.16], [0.86, 0.6], [0.5, 1], [0.14, 0.6], [0.08, 0.16]], true);
      poli([[0.3, 0.5], [0.45, 0.65], [0.72, 0.36]]);
      break;
    case "xicara":
      poli([[0.08, 0.35], [0.7, 0.35], [0.64, 0.85], [0.14, 0.85]], true);
      doc.circle(x + s * 0.76, y + s * 0.52, s * 0.12, "S");
      poli([[0, 1], [0.86, 1]]); poli([[0.3, 0], [0.3, 0.22]]); poli([[0.48, 0], [0.48, 0.22]]);
      break;
    case "haltere":
      poli([[0.22, 0.5], [0.78, 0.5]]);
      doc.rect(x + s * 0.06, y + s * 0.2, s * 0.16, s * 0.6, "S"); doc.rect(x + s * 0.78, y + s * 0.2, s * 0.16, s * 0.6, "S");
      poli([[0, 0.38], [0, 0.62]]); poli([[1, 0.38], [1, 0.62]]);
      break;
    default:
      doc.circle(cx, cy, s / 2, "S"); poli([[0.28, 0.52], [0.44, 0.68], [0.74, 0.36]]);
  }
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
  for (let k = 1; k >= 0.5; k -= 0.04) {
    const r = desenhar(v, k);
    if (r.cabe) return r.buf;
  }
  return desenhar(v, 0.5).buf;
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
  y = H - 262;
  // Informações da vaga (5 itens lado a lado)
  const info = infoVaga(v);
  if (info.length) {
    doc.setTextColor(AZ); doc.setFont("helvetica", "bold"); doc.setFontSize(11.5 * k);
    doc.text("INFORMAÇÕES DA VAGA", 40, Y(y));
    doc.setDrawColor(AZ); doc.setLineWidth(1.2); doc.line(40, Y(y - 5), 68, Y(y - 5));
    const t = Y(y - 18 * k), cw = (W - 80) / info.length, s = 16 * k;
    let hMax = s;
    info.forEach(([ic, rot, val], i) => {
      const x = 40 + i * cw;
      icone(doc, ic, x, t, s, k);
      doc.setTextColor(AZE); doc.setFont("helvetica", "bold"); doc.setFontSize(9.5 * k);
      const rs = doc.splitTextToSize(rot, cw - s - 10 * k) as string[];
      rs.forEach((l, j) => doc.text(l, x + s + 6 * k, t + 8 * k + j * 11 * k));
      doc.setTextColor(TX); doc.setFont("helvetica", "normal"); doc.setFontSize(9 * k);
      const ls = doc.splitTextToSize(val, cw - s - 10 * k) as string[];
      const v0 = t + 21 * k + (rs.length - 1) * 11 * k;
      ls.forEach((l, j) => doc.text(l, x + s + 6 * k, v0 + j * 11 * k));
      hMax = Math.max(hMax, v0 - t + (ls.length - 1) * 11 * k + 4 * k);
    });
    y = y - 18 * k - hMax - 16 * k;
  }
  // Benefícios (fundo azul claro, grade de 4 colunas)
  const ben = (v.beneficios ?? []).map((b) => b.trim()).filter(Boolean);
  if (ben.length) {
    const t0 = Y(y), pad = 12 * k, cols = 4, gap = 8 * k;
    const cw = (W - 80 - 2 * pad - (cols - 1) * gap) / cols, s = 14 * k;
    doc.setFont("helvetica", "normal"); doc.setFontSize(9 * k);
    const linhas = ben.map((b) => doc.splitTextToSize(b, cw - s - 8 * k) as string[]);
    const rows: number[] = [];
    for (let r = 0; r * cols < ben.length; r++) {
      const n = Math.max(...linhas.slice(r * cols, r * cols + cols).map((l) => l.length));
      rows.push(Math.max(s, 10 * k + (n - 1) * 11 * k) + 9 * k);
    }
    const obs = (v.beneficios_obs ?? "").trim();
    const topo = pad + (obs ? 32 * k : 20 * k) + 6 * k;
    const bh = topo + rows.reduce((a, b) => a + b, 0) + pad - 9 * k;
    doc.setFillColor(CL); doc.roundedRect(40, t0, W - 80, bh, 10, 10, "F");
    icone(doc, "presente", 40 + pad, t0 + pad, s, k);
    doc.setTextColor(AZE); doc.setFont("helvetica", "bold"); doc.setFontSize(11.5 * k);
    doc.text("BENEFÍCIOS", 40 + pad + s + 8 * k, t0 + pad + 11 * k);
    if (obs) {
      doc.setTextColor(CI); doc.setFont("helvetica", "italic"); doc.setFontSize(9 * k);
      doc.text(obs.replace(/\.?$/, "."), 40 + pad + s + 8 * k, t0 + pad + 24 * k);
    }
    let rt = t0 + topo;
    rows.forEach((rh, r) => {
      for (let c = 0; c < cols; c++) {
        const i = r * cols + c;
        if (i >= ben.length) break;
        const x = 40 + pad + c * (cw + gap);
        icone(doc, iconeBeneficio(ben[i]), x, rt, s, k);
        doc.setTextColor(TX); doc.setFont("helvetica", "normal"); doc.setFontSize(9 * k);
        linhas[i].forEach((l, j) => doc.text(l, x + s + 7 * k, rt + 10 * k + j * 11 * k));
      }
      rt += rh;
    });
    y = y - bh - 26 * k;
  } else y -= 8 * k;
  if (atr.length) y = secao("Atribuições do cargo", atr, y);
  if (con.length && hab.length) {
    const cw = (W - 100) / 2;
    const y1 = secao("Conhecimentos necessários", con, y, 40, cw);
    const y2 = secao("Habilidades e atitudes", hab, y, 60 + cw, cw);
    y = Math.min(y1, y2);
  } else if (con.length) y = secao("Conhecimentos necessários", con, y);
  else if (hab.length) y = secao("Habilidades e atitudes", hab, y);
  y -= 5;

  const cabe = y - 62 >= 42;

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

  // rodapé (em todas as páginas)
  {
    doc.setFillColor(AZ); doc.rect(0, H - 28, W, 28, "F");
    doc.setTextColor("#FFFFFF"); doc.setFont("helvetica", "normal"); doc.setFontSize(8.5);
    doc.text("PHD Contábil  •  www.phdcontabil.com.br", 40, Y(10));
    doc.text("Pessoas & Desenvolvimento", W - 40, Y(10), { align: "right" });
  }
  return { cabe, buf: Buffer.from(doc.output("arraybuffer")) };
}
