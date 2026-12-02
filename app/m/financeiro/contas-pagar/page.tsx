import Workspace from "@/components/Workspace";
import AcessoNegado from "@/components/AcessoNegado";
import ContasPagar from "@/components/apps/ContasPagar";
import { getModule } from "@/lib/modules";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";
import { APP_CONTAS_PAGAR } from "@/lib/financeiro/contas-pagar";

export const dynamic = "force-dynamic";

export default async function Page() {
  const m = getModule("financeiro")!;
  const user = await getCurrentUser().catch(() => null);
  const pode = podeAcessarApp(await obterNivelAcesso(user?.email), "financeiro", APP_CONTAS_PAGAR);
  return (
    <Workspace moduleId="financeiro" appName={APP_CONTAS_PAGAR}>
      <div className="app-head">
        <div className="app-ic mono" style={{ background: m.color }}>CP</div>
        <div>
          <h1>{APP_CONTAS_PAGAR}</h1>
          <div className="desc">Contas a pagar do Questor Financeiro: consulte, lance pelo boleto e dê baixa.</div>
        </div>
      </div>
      {pode ? <ContasPagar /> : <AcessoNegado moduloNome="Financeiro" />}
    </Workspace>
  );
}
