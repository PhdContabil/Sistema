import { exigirFiscal } from "../../dare-sp/_auth";
import { db } from "@/lib/nfse/procuracao";
import { baixarPdfGuardado } from "@/lib/fiscal/iss-sp";

export const dynamic = "force-dynamic";
// A Prefeitura de SP derruba conexões vindas de fora do Brasil (ECONNRESET
// na região padrão, EUA): estas rotas rodam em São Paulo.
export const preferredRegion = "gru1";

/** GET ?id= — PDF do DAMSP guardado. */
export async function GET(req: Request) {
  if (!(await exigirFiscal())) return new Response("Sem acesso.", { status: 403 });
  const id = Number(new URL(req.url).searchParams.get("id"));
  const { data } = await db().from("iss_sp_guias").select("pdf_path,numero_guia").eq("id", id).maybeSingle();
  const g = data as { pdf_path: string | null; numero_guia: string } | null;
  if (!g?.pdf_path) return new Response("Guia sem PDF.", { status: 404 });
  const pdf = await baixarPdfGuardado(g.pdf_path);
  return new Response(new Uint8Array(pdf), { headers: { "Content-Type": "application/pdf", "Content-Disposition": `inline; filename="DAMSP_${g.numero_guia}.pdf"` } });
}
