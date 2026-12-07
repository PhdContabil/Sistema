import Workspace from "@/components/Workspace";
import AcessoNegado from "@/components/AcessoNegado";
import ConferenciaMeiFinanceiro from "@/components/apps/ConferenciaMeiFinanceiro";
import { getModule } from "@/lib/modules";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";

export const dynamic = "force-dynamic";
const APP = "Conferência Financeiro";

export default async function Page() {
  const m = getModule("mei")!;
  const user = await getCurrentUser().catch(() => null);
  const pode = podeAcessarApp(await obterNivelAcesso(user?.email), "mei", APP);
  return (
    <Workspace moduleId="mei" appName={APP}>
      <div className="app-head">
        <div className="app-ic mono" style={{ background: m.color }}>CF</div>
        <div>
          <h1>{APP}</h1>
          <div className="desc">Mensalidades MEI no Financeiro x carteira do setor: o que diverge e o OK da competência.</div>
        </div>
      </div>
      {pode ? <ConferenciaMeiFinanceiro modo="mei" /> : <AcessoNegado moduloNome="MEI" />}
    </Workspace>
  );
}
