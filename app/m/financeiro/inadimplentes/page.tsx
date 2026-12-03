import Workspace from "@/components/Workspace";
import AcessoNegado from "@/components/AcessoNegado";
import Inadimplentes from "@/components/apps/Inadimplentes";
import { getModule } from "@/lib/modules";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";

export const dynamic = "force-dynamic";
const APP = "Controle de Inadimplentes";

export default async function Page() {
  const m = getModule("financeiro")!;
  const user = await getCurrentUser().catch(() => null);
  const pode = podeAcessarApp(await obterNivelAcesso(user?.email), "financeiro", APP);
  return (
    <Workspace moduleId="financeiro" appName={APP}>
      <div className="app-head">
        <div className="app-ic mono" style={{ background: m.color }}>IN</div>
        <div>
          <h1>{APP}</h1>
          <div className="desc">Clientes com honorários vencidos no Questor, com juros e multa, por faixa de atraso.</div>
        </div>
      </div>
      {pode ? <Inadimplentes /> : <AcessoNegado moduloNome="Financeiro" />}
    </Workspace>
  );
}
