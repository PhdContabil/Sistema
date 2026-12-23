import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";
import { getEmpresaCadastroDetalhado, QuestorError } from "@/lib/questor";

// Sócios da empresa no Questor para o devedor do Termo de Confissão de Dívida.
// A tela sugere o primeiro e deixa escolher outro; nacionalidade e profissão são digitadas,
// e o endereço do sócio vem só como sugestão (conferir antes de gerar).
export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const user = await getCurrentUser().catch(() => null);
  if (!user?.email) return NextResponse.json({ error: "Não autenticado." }, { status: 401 });
  const nivel = await obterNivelAcesso(user.email);
  if (!podeAcessarApp(nivel, "financeiro", "Termo de Confissão de Dívida")) {
    return NextResponse.json({ error: "Sem acesso ao Financeiro." }, { status: 403 });
  }

  const cod = new URL(req.url).searchParams.get("codigoempresa")?.trim() ?? "";
  if (!/^\d+$/.test(cod)) return NextResponse.json({ error: "Empresa inválida." }, { status: 400 });

  try {
    // Inclui encerradas: por padrão a API só devolve ativas e o devedor pode já ter sido baixado.
    const d = await getEmpresaCadastroDetalhado(cod, true);
    const lista = ((d.socios || d.quadrosocietario || []) as Record<string, unknown>[]);
    const t = (x: Record<string, unknown>, k: string) => String(x[k] ?? "").trim();
    // Todos os sócios, para a pessoa escolher quando houver mais de um. Endereço vem como sugestão (editável na tela).
    const socios = lista.map((x) => {
      const cep = t(x, "cependersocio").replace(/\D/g, "");
      const endereco = [
        [t(x, "tipologradouro"), t(x, "enderecosocio")].filter(Boolean).join(" ") + (t(x, "numendersocio") ? `, ${t(x, "numendersocio")}` : "") + (t(x, "complendersocio") ? ` ${t(x, "complendersocio")}` : ""),
        t(x, "bairroendersocio"), [t(x, "nomemunic"), t(x, "siglaestado")].filter(Boolean).join("/"), cep.length === 8 ? `CEP ${cep.slice(0, 5)}-${cep.slice(5)}` : "",
      ].filter((p) => p && p.trim() && p.trim() !== ",").join(" – ");
      return { nome: t(x, "nomesocio") || t(x, "nome"), cpf: t(x, "inscrfederal"), endereco, ativo: x.ativo !== false && !t(x, "datafimsocio") };
    }).filter((x) => x.nome).sort((a, b) => Number(b.ativo) - Number(a.ativo));
    return NextResponse.json({ nome: socios[0]?.nome ?? "", socios });
  } catch (e) {
    const status = e instanceof QuestorError ? e.status : 502;
    return NextResponse.json({ error: e instanceof Error ? e.message : "Falha ao consultar o Questor." }, { status });
  }
}
