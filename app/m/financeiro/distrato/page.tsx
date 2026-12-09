import Workspace from "@/components/Workspace";
import AcessoNegado from "@/components/AcessoNegado";
import Distrato from "@/components/apps/Distrato";
import { getModule } from "@/lib/modules";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";
import { getEmpresas, type EmpresaCadastro } from "@/lib/questor";

export const dynamic = "force-dynamic";
const APP = "Distrato";

export default async function Page({ searchParams }: { searchParams?: { codigoempresa?: string } }) {
  const m = getModule("financeiro")!;
  const user = await getCurrentUser().catch(() => null);
  const pode = podeAcessarApp(await obterNivelAcesso(user?.email), "financeiro", APP);
  let empresas: EmpresaCadastro[] = [];
  if (pode) { try { empresas = ((await getEmpresas(false)).dados ?? []).sort((a, b) => (a.nome ?? "").localeCompare(b.nome ?? "", "pt-BR")); } catch { /* segue só com o código */ } }
  const inicial = /^\d+$/.test(searchParams?.codigoempresa ?? "") ? Number(searchParams!.codigoempresa) : null;
  return (
    <Workspace moduleId="financeiro" appName={APP}>
      <div className="app-head">
        <div className="app-ic mono" style={{ background: m.color }}>DT</div>
        <div>
          <h1>Distrato de Prestação de Serviços</h1>
          <div className="desc">Gera o distrato (modelo do Paralegal System) com os dados da empresa, os serviços vigentes e os boletos em aberto do Questor.</div>
        </div>
      </div>
      {pode ? <Distrato inicial={inicial} empresas={empresas} /> : <AcessoNegado moduloNome="Financeiro" />}
    </Workspace>
  );
}
