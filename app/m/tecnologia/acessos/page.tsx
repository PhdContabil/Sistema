import Workspace from "@/components/Workspace";
import AcessosNucleo from "@/components/apps/AcessosNucleo";
import { getModule } from "@/lib/modules";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso } from "@/lib/acesso";

export const dynamic = "force-dynamic";

export default async function Page() {
  const m = getModule("tecnologia")!;
  const user = await getCurrentUser().catch(() => null);
  const nivel = await obterNivelAcesso(user?.email);

  return (
    <Workspace moduleId="tecnologia" appName="Acessos ao Núcleo">
      <div className="app-head">
        <div className="app-ic mono" style={{ background: m.color }}>AC</div>
        <div>
          <h1>Acessos ao Núcleo</h1>
          <div className="desc">Módulos e submódulos mais abertos, e por quem. Visível só para T.I. e Diretoria.</div>
        </div>
      </div>
      {nivel.acessoTotal ? <AcessosNucleo /> : <p style={{ opacity: 0.8 }}>Esta tela é restrita à T.I. e à Diretoria.</p>}
    </Workspace>
  );
}
