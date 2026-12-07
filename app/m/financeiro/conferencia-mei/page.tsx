import Workspace from "@/components/Workspace";
import AcessoNegado from "@/components/AcessoNegado";
import ConferenciaMeiFinanceiro from "@/components/apps/ConferenciaMeiFinanceiro";
import { getModule } from "@/lib/modules";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";

export const dynamic = "force-dynamic";
const APP = "Conferência MEI";

export default async function Page() {
  const m = getModule("financeiro")!;
  const user = await getCurrentUser().catch(() => null);
  const pode = podeAcessarApp(await obterNivelAcesso(user?.email), "financeiro", APP);
  return (
    <Workspace moduleId="financeiro" appName={APP}>
      <div className="app-head">
        <div className="app-ic mono" style={{ background: m.color }}>CM</div>
        <div>
          <h1>{APP}</h1>
          <div className="desc">Espelho da conferência do setor MEI: divergências e o OK da Carla (somente leitura).</div>
        </div>
      </div>
      {pode ? <ConferenciaMeiFinanceiro modo="financeiro" /> : <AcessoNegado moduloNome="Financeiro" />}
    </Workspace>
  );
}
