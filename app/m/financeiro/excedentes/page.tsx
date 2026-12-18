import Workspace from "@/components/Workspace";
import AcessoNegado from "@/components/AcessoNegado";
import Tela from "@/components/apps/financeiro/Excedentes";
import { getModule } from "@/lib/modules";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";

export const dynamic = "force-dynamic";
const APP = "Excedentes da Folha";

export default async function Page() {
  const m = getModule("financeiro")!;
  const user = await getCurrentUser().catch(() => null);
  const pode = podeAcessarApp(await obterNivelAcesso(user?.email), "financeiro", APP);
  return (
    <Workspace moduleId="financeiro" appName={APP}>
      <div className="app-head">
        <div className="app-ic mono" style={{ background: m.color }}>EX</div>
        <div>
          <h1>{APP}</h1>
          <div className="desc">Funcionários processados na folha acima da franquia do contrato, com o valor a faturar por cliente.</div>
        </div>
      </div>
      {pode ? <Tela /> : <AcessoNegado moduloNome="Financeiro" />}
    </Workspace>
  );
}
