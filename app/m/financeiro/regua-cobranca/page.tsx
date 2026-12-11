import Workspace from "@/components/Workspace";
import AcessoNegado from "@/components/AcessoNegado";
import ReguaCobranca from "@/components/apps/ReguaCobranca";
import { getModule } from "@/lib/modules";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";

export const dynamic = "force-dynamic";
const APP = "Régua de Cobrança";

export default async function Page() {
  const m = getModule("financeiro")!;
  const user = await getCurrentUser().catch(() => null);
  const pode = podeAcessarApp(await obterNivelAcesso(user?.email), "financeiro", APP);
  return (
    <Workspace moduleId="financeiro" appName={APP}>
      <div className="app-head">
        <div className="app-ic mono" style={{ background: m.color }}>RC</div>
        <div>
          <h1>{APP}</h1>
          <div className="desc">Cobrança automática dos inadimplentes por WhatsApp: veja quem recebe mensagem hoje, edite os textos, pause clientes (ex.: em acordo) e acompanhe o histórico de envios.</div>
        </div>
      </div>
      {pode ? <ReguaCobranca /> : <AcessoNegado moduloNome="Financeiro" />}
    </Workspace>
  );
}
