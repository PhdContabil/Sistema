import Workspace from "@/components/Workspace";
import AcessoNegado from "@/components/AcessoNegado";
import Tela from "@/components/apps/financeiro/FaturamentoLote";
import { getModule } from "@/lib/modules";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";

export const dynamic = "force-dynamic";
const APP = "Faturamento em Lote";

export default async function Page() {
  const m = getModule("financeiro")!;
  const user = await getCurrentUser().catch(() => null);
  const pode = podeAcessarApp(await obterNivelAcesso(user?.email), "financeiro", APP);
  return (
    <Workspace moduleId="financeiro" appName={APP}>
      <div className="app-head">
        <div className="app-ic mono" style={{ background: m.color }}>FL</div>
        <div>
          <h1>{APP}</h1>
          <div className="desc">Gera de uma vez as notas REC, títulos e boletos das mensalidades da competência, com prévia antes de gravar.</div>
        </div>
      </div>
      {pode ? <Tela /> : <AcessoNegado moduloNome="Financeiro" />}
    </Workspace>
  );
}
