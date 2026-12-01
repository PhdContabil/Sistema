import Workspace from "@/components/Workspace";
import SolicitacoesFinanceiro from "@/components/apps/SolicitacoesFinanceiro";
import { getModule } from "@/lib/modules";

export const dynamic = "force-dynamic";

const APP = "Solicitações Financeiras";

// Aberto a todos da PHD (ver `livre` em lib/modules.ts): quem não é do Financeiro,
// T.I. ou Diretoria só vê as próprias solicitações — o filtro é feito na API.
export default function Page() {
  const m = getModule("financeiro")!;
  return (
    <Workspace moduleId="financeiro" appName={APP}>
      <div className="app-head">
        <div className="app-ic mono" style={{ background: m.color }}>SF</div>
        <div>
          <h1>{APP}</h1>
          <div className="desc">Pedidos de compra, reembolso, VT e outros para o Financeiro, com histórico e comentários.</div>
        </div>
      </div>
      <SolicitacoesFinanceiro />
    </Workspace>
  );
}
