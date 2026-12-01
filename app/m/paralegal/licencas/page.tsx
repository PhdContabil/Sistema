// Paralegal · Painel de Licenças — VISA, C.L.I. e licença Municipal por empresa.
// Mesma regra de acesso do resto do Paralegal.
import Workspace from "@/components/Workspace";
import AcessoNegado from "@/components/AcessoNegado";
import PainelLicencas from "@/components/apps/PainelLicencas";
import { getModule } from "@/lib/modules";
import { getCurrentUser } from "@/lib/societario/supabase-server";
import { obterNivelAcesso, podeAcessarApp } from "@/lib/acesso";

export const dynamic = "force-dynamic";

export default async function Page() {
  const m = getModule("paralegal")!;
  const user = await getCurrentUser().catch(() => null);
  const nivel = await obterNivelAcesso(user?.email);
  const liberado = podeAcessarApp(nivel, "paralegal", "Painel de Licenças");

  return (
    <Workspace moduleId="paralegal" appName="Painel de Licenças">
      <div className="app-head">
        <div className="app-ic mono" style={{ background: m.color }}>LI</div>
        <div>
          <h1>Painel de Licenças</h1>
          <div className="desc">VISA, C.L.I., licença Municipal e conselho de classe por empresa: o que tem, o que falta e o que precisa renovar. O controle é feito aqui, pelo Núcleo.</div>
        </div>
      </div>
      {liberado ? <PainelLicencas /> : <AcessoNegado moduloNome="Paralegal" />}
    </Workspace>
  );
}
