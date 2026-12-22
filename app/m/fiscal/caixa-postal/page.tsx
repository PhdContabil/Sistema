import Workspace from "@/components/Workspace";
import CaixaPostal from "@/components/apps/fiscal/CaixaPostal";
import { getModule } from "@/lib/modules";

export const dynamic = "force-dynamic";

export default function Page() {
  const m = getModule("fiscal")!;
  return (
    <Workspace moduleId="fiscal" appName="Caixa Postal (DEC)">
      <div className="app-head">
        <div className="app-ic mono" style={{ background: m.color }}>CP</div>
        <div>
          <h1>Caixa Postal (DEC)</h1>
          <div className="desc">Mensagens dos domicílios eletrônicos (e-CAC, DEC SP e outros) recebidas pelo Questor Zen.</div>
        </div>
      </div>
      <CaixaPostal />
    </Workspace>
  );
}
