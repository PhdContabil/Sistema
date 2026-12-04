// Arte da vaga em PNG: renderiza o próprio PDF (gerarPdfVaga) com o mupdf (WASM, já usado
// no robô Zen e marcado como pacote externo no next.config) — o PNG fica idêntico ao PDF.
import { gerarPdfVaga, type VagaPdf } from "./oportunidades-pdf";

/** PNG da 1ª (e única) página do PDF; largura padrão 1240 px (A4 a ~150 dpi). */
export async function gerarPngVaga(v: VagaPdf, largura = 1240): Promise<Buffer> {
  const mupdf = await import("mupdf");
  const doc = mupdf.Document.openDocument(gerarPdfVaga(v), "application/pdf");
  try {
    const page = doc.loadPage(0);
    const [x0, , x1] = page.getBounds();
    const z = largura / Math.abs(x1 - x0);
    const pix = page.toPixmap(mupdf.Matrix.scale(z, z), mupdf.ColorSpace.DeviceRGB, false, true);
    const png = Buffer.from(pix.asPNG());
    pix.destroy(); page.destroy();
    return png;
  } finally {
    doc.destroy();
  }
}

/** Texto sugerido para o post do LinkedIn. */
export function textoLinkedin(titulo: string): string {
  return `A PHD Contábil está contratando: ${titulo}.\nInteressados: junior@phdcontabil.com.br | (11) 98787-0111\n#vagas #contabilidade #oportunidade`;
}
