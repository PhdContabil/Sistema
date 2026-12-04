import { bearerConfere } from "@/lib/seguranca";
import { NextResponse } from "next/server";
import { listarOS, listarOSDesde } from "@/lib/paralegal/os";

// Fila de "Nome das pastas" — substitui a automação do Access (Salvar da OS
// em formostroca) que gravava em T:\Nome pastas\nome_pastas.xlsx. O Núcleo roda
// na nuvem e não enxerga o T:, então um script agendado no phddc01
// (scripts/phddc01/nome-pastas.ps1) chama esta rota e escreve na planilha.
//
// Mesma regra do Access: OS do tipo Abertura ou Troca, com código Questor e
// documento CNPJ. Nome = razão sem " LTDA" + "_" + questor, em "Proper Case".
//
// GET ?desde=<nº OS>  -> OS com Nº maior que esse.  Sem "desde": só devolve o
// maior Nº OS atual (o script usa na 1ª execução pra não reprocessar o histórico).
// Autenticação: header Authorization: Bearer <PARALEGAL_PASTAS_TOKEN>.
export const dynamic = "force-dynamic";

function properCase(s: string): string {
  return s.toLowerCase().replace(/(^|[\s])(\S)/g, (_m, sep: string, ch: string) => sep + ch.toUpperCase());
}

function horaDeConsultar(agora = new Date()): boolean {
  const p = Object.fromEntries(
    new Intl.DateTimeFormat("en-US", { timeZone: "America/Sao_Paulo", weekday: "short", hour: "numeric", minute: "numeric", hourCycle: "h23" })
      .formatToParts(agora).map((x) => [x.type, x.value]),
  );
  const util = !["Sat", "Sun"].includes(String(p.weekday));
  const hora = Number(p.hour), minuto = Number(p.minute);
  return util && hora >= 7 && hora < 20 && minuto % 5 === 0;
}

export async function GET(req: Request) {
  if (!bearerConfere(req, process.env.PARALEGAL_PASTAS_TOKEN)) {
    return NextResponse.json({ error: "Não autorizado." }, { status: 401 });
  }

  const desdeParam = new URL(req.url).searchParams.get("desde");
  if (desdeParam === null || desdeParam === "") {
    // 1ª execução do script: só o maior Nº atual (lê a lista inteira, uma vez).
    const todas = await listarOS();
    return NextResponse.json({ maxNos: todas.reduce((m, o) => Math.max(m, Number(o.id) || 0), 0), itens: [] });
  }
  const desde = Number(desdeParam) || 0;
  // Economia de CPU: o script do phddc01 chama a cada minuto, 24h. Só consulta o SharePoint
  // em dia útil, das 7h às 20h (horário de Brasília), e no máximo a cada 5 minutos. Nos outros
  // casos responde "nada novo" sem custo; nada se perde, pois o script guarda o último Nº
  // e as OS novas entram na próxima consulta.
  // A trava de horário (dia útil, minuto múltiplo de 5) foi retirada: com a tarefa do phddc01
  // rodando em horários que não caíam na janela, a fila voltava vazia sem ninguém perceber
  // (de 16/11 a 04/12 nenhuma pasta foi criada). A busca só lê as OS dos últimos 60 dias.
  void horaDeConsultar;
  let lista;
  try { lista = await listarOSDesde(desde); }
  catch (e) { console.error("pastas-fila: listarOSDesde falhou, usando a lista inteira:", e); lista = await listarOS(); }
  const maxNos = lista.reduce((m, o) => Math.max(m, Number(o.id) || 0), desde);

  const itens = lista
    .filter((o) => Number(o.id) > desde)
    .filter((o) => ["abertura", "troca"].includes((["mensal","avulso",""].includes(String(o.tipo ?? "").trim().toLowerCase()) ? String(o.titulo ?? "") : String(o.tipo ?? "")).trim().toLowerCase()))
    .filter((o) => Number(String(o.questor ?? "").replace(/\D/g, "")) > 0)
    .filter((o) => String(o.cnpj ?? "").replace(/\D/g, "").length === 14)
    .sort((a, b) => Number(a.id) - Number(b.id))
    .map((o) => {
      const questor = String(o.questor).replace(/\D/g, "");
      const razao = String(o.razao ?? "").split(" LTDA").join("");
      // Tira caracteres que o Windows não aceita em nome de pasta (ex.: "S/A") --
      // o criador de pastas (python no phddc01) usa o nome direto no MD.
      const nome = properCase(`${razao}_${questor}`).replace(/[\\/:*?"<>|]/g, " ").replace(/\s+/g, " ").trim();
      return { nos: Number(o.id), nome, tipo: "Empresa" };
    });

  return NextResponse.json({ maxNos, itens });
}
