// Integração · Painel de Integração (onboarding de clientes).
import Workspace from "@/components/Workspace";
import AcessoNegado from "@/components/AcessoNegado";
import PainelIntegracao from "@/components/apps/PainelIntegracao";
import { getModule } from "@/lib/modules";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";

export const dynamic = "force-dynamic";

export default async function Page() {
  const m = getModule("integracao")!;
  const user = await getCurrentUser().catch(() => null);
  const nivel = await obterNivelAcesso(user?.email);
  const liberado = podeAcessarApp(nivel, "integracao", "Painel de Integração");

  return (
    <Workspace moduleId="integracao" appName="Painel de Integração">
      <div className="app-head">
        <div className="app-ic mono" style={{ background: m.color }}>IN</div>
        <div>
          <h1>Painel de Integração</h1>
          <div className="desc">Onboarding de clientes: abertura, troca de contador, reenquadramento, reintegração, saída e prospecção — checklist por departamento, CRM e serviços.</div>
        </div>
      </div>
      {liberado ? <PainelIntegracao /> : <AcessoNegado moduloNome="Integração" />}
    </Workspace>
  );
}
