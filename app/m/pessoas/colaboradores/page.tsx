import { notFound } from "next/navigation";
import AppIcon from "@/components/AppIcon";
import { getModule } from "@/lib/modules";
import Workspace from "@/components/Workspace";
import GerenciarColaboradores from "@/components/pessoas/GerenciarColaboradores";
import { FUNCOES_PHD, listarColaboradores, podeGerirColaboradores, SETORES_PHD } from "@/lib/pessoas/colaboradores";

export const dynamic = "force-dynamic";

// Só Júnior, Eduardo e T.I.: para os demais a página não existe.
export default async function ColaboradoresPage() {
  const { pode } = await podeGerirColaboradores();
  if (!pode) notFound();
  const lista = await listarColaboradores(true);
  return (
    <Workspace moduleId="pessoas" appName="Gerenciar colaboradores">
      <div className="app-head">
        <div className="app-ic" style={{ background: getModule("pessoas")!.color }}><AppIcon nome="Pessoas" /></div>
        <div>
          <h1>Gerenciar colaboradores</h1>
          <div className="desc">Inclua, edite ou exclua colaboradores(as). Visível só para Júnior, Eduardo e T.I.</div>
        </div>
      </div>
      <GerenciarColaboradores inicial={lista} setores={SETORES_PHD} funcoes={FUNCOES_PHD} />
    </Workspace>
  );
}
