// IRPF · Sistema IRPF — migração do IRPF_Sistema.accdb. Módulo oculto: só a T.I. por enquanto.
import { notFound } from "next/navigation";
import Workspace from "@/components/Workspace";
import ModuloIcon from "@/components/ModuloIcon";
import SistemaIrpf from "@/components/apps/irpf/SistemaIrpf";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarModulo } from "@/lib/acesso";
import { getModule } from "@/lib/modules";

export const dynamic = "force-dynamic";

export default async function Page() {
  const user = await getCurrentUser().catch(() => null);
  const nivel = await obterNivelAcesso(user?.email);
  if (!podeAcessarModulo(nivel, "irpf")) notFound();
  const m = getModule("irpf")!;
  return (
    <Workspace moduleId="irpf" appName="Sistema IRPF">
      <div className="app-head">
        <div className="app-ic" style={{ background: m.color }}><ModuloIcon id="irpf" /></div>
        <div>
          <h1>Sistema IRPF</h1>
          <div className="desc">Controle das declarações de IRPF — mesmas listas do SharePoint que o Access usa.</div>
        </div>
      </div>
      <SistemaIrpf />
    </Workspace>
  );
}
