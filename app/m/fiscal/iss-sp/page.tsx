// Fiscal · ISS SP — guias de ISS (DAMSP) da Prefeitura de São Paulo, pelo robô da Senha Web.
import Workspace from "@/components/Workspace";
import AcessoNegado from "@/components/AcessoNegado";
import IssSp from "@/components/apps/fiscal/IssSp";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarModulo } from "@/lib/acesso";
import { getModule } from "@/lib/modules";

export const dynamic = "force-dynamic";

export default async function Page() {
  const user = await getCurrentUser().catch(() => null);
  const nivel = await obterNivelAcesso(user?.email);
  const m = getModule("fiscal")!;
  const liberado = !!nivel && podeAcessarModulo(nivel, "fiscal");
  return (
    <Workspace moduleId="fiscal" appName="ISS SP">
      <div className="app-head">
        <div className="app-ic mono" style={{ background: m.color }}>IS</div>
        <div>
          <h1>ISS SP</h1>
          <div className="desc">Guias de ISS (DAMSP) da Prefeitura de São Paulo: o robô entra com a Senha Web todo dia 6, emite as pendentes, guarda o PDF e envia ao Zen e ao Tareffa.</div>
        </div>
      </div>
      {liberado ? <IssSp /> : <AcessoNegado moduloNome="ISS SP" />}
    </Workspace>
  );
}
