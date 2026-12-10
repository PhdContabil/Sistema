import Workspace from "@/components/Workspace";
import AcessoNegado from "@/components/AcessoNegado";
import ContasReceber from "@/components/apps/ContasReceber";
import { getModule } from "@/lib/modules";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";

export const dynamic = "force-dynamic";
const APP = "Contas a Receber";

export default async function Page() {
  const m = getModule("financeiro")!;
  const user = await getCurrentUser().catch(() => null);
  const pode = podeAcessarApp(await obterNivelAcesso(user?.email), "financeiro", APP);
  return (
    <Workspace moduleId="financeiro" appName={APP}>
      <div className="app-head">
        <div className="app-ic mono" style={{ background: m.color }}>CR</div>
        <div>
          <h1>{APP}</h1>
          <div className="desc">Títulos a receber do Questor Financeiro: consulte, dê baixa, estorne, prorrogue e crie títulos avulsos.</div>
        </div>
      </div>
      {pode ? <ContasReceber /> : <AcessoNegado moduloNome="Financeiro" />}
    </Workspace>
  );
}
