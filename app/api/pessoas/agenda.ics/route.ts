// Pessoas · agenda de aniversários e tempo de casa em formato iCalendar (.ics),
// para assinar no Outlook ("Adicionar calendário > Assinar da Web").
// O Outlook busca este endereço sozinho de tempos em tempos, então a agenda se
// atualiza quando alguém entra, sai ou tem a data corrigida no Núcleo.
//
// Sem login (o Outlook não tem sessão): protegido por um token secreto na URL,
// guardado em app_config.pessoas_agenda_ics_token. Para invalidar links antigos,
// basta trocar o token.
import { timingSafeEqual } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import { admin } from "@/lib/pessoas/ferias";
import { carregarPessoasDatas } from "@/lib/pessoas/datas-marcos-dados";
import { eventosDoMes, hojeSP, partes, somaDias } from "@/lib/pessoas/datas-marcos";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function iguais(a: string, b: string) {
  const x = Buffer.from(a), y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}

/** Texto de propriedade iCalendar: escapa e quebra linhas longas (RFC 5545). */
function prop(nome: string, valor: string) {
  const v = valor.replace(/\\/g, "\\\\").replace(/;/g, "\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");
  const linha = `${nome}:${v}`;
  const partesLinha: string[] = [];
  let resto = linha;
  while (Buffer.byteLength(resto) > 74) {
    let corte = 74;
    while (Buffer.byteLength(resto.slice(0, corte)) > 74) corte--;
    partesLinha.push(resto.slice(0, corte));
    resto = " " + resto.slice(corte);
  }
  partesLinha.push(resto);
  return partesLinha.join("\r\n");
}

const data8 = (iso: string) => iso.replace(/-/g, "");

export async function GET(req: NextRequest) {
  const sb = admin();
  if (!sb) return NextResponse.json({ error: "Indisponível." }, { status: 503 });
  const { data: cfg } = await sb.from("app_config").select("valor").eq("chave", "pessoas_agenda_ics_token").maybeSingle();
  const token = String(cfg?.valor ?? "");
  const enviado = req.nextUrl.searchParams.get("t") ?? "";
  if (!token || !iguais(enviado, token)) return new NextResponse("Não autorizado.", { status: 401 });

  const pessoas = await carregarPessoasDatas();
  const ctx = { pessoas, datas: [], formaturas: [] };

  // Janela: 3 meses para trás e 15 para frente (o Outlook atualiza sozinho com o tempo).
  const hoje = hojeSP();
  const { a, m } = partes(hoje);
  const eventos = [];
  for (let i = -3; i <= 15; i++) {
    const t = new Date(Date.UTC(a, m - 1 + i, 1));
    eventos.push(...eventosDoMes(t.getUTCFullYear(), t.getUTCMonth() + 1, ctx).filter((e) => e.tipo === "aniversario"));
  }

  const agora = new Date().toISOString().replace(/[-:]/g, "").replace(/\.\d+Z$/, "Z");
  const linhas = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//PHD Contabil//Nucleo Pessoas//PT-BR", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    prop("X-WR-CALNAME", "PHD · Aniversários e tempo de casa"), "X-WR-TIMEZONE:America/Sao_Paulo",
    "REFRESH-INTERVAL;VALUE=DURATION:PT12H", "X-PUBLISHED-TTL:PT12H",
  ];
  for (const e of eventos) {
    linhas.push(
      "BEGIN:VEVENT",
      prop("UID", `${e.id.replace(/[^a-zA-Z0-9:-]/g, "")}@nucleo.phdcontabil.com.br`),
      `DTSTAMP:${agora}`,
      `DTSTART;VALUE=DATE:${data8(e.inicio)}`,
      `DTEND;VALUE=DATE:${data8(somaDias(e.fim, 1))}`,
      prop("SUMMARY", e.titulo),
      ...(e.detalhe ? [prop("DESCRIPTION", `${e.detalhe}${e.destaque ? " (marco)" : ""}`)] : []),
      "TRANSP:TRANSPARENT",
      "END:VEVENT",
    );
  }
  linhas.push("END:VCALENDAR");

  return new NextResponse(linhas.join("\r\n") + "\r\n", {
    headers: {
      "Content-Type": "text/calendar; charset=utf-8",
      "Content-Disposition": 'inline; filename="phd-aniversarios.ics"',
      "Cache-Control": "no-store",
    },
  });
}
