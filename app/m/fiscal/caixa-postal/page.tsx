import Workspace from "@/components/Workspace";
import CaixaPostal from "@/components/apps/fiscal/CaixaPostal";
import { getModule } from "@/lib/modules";

export const dynamic = "force-dynamic";

// Só funciona com o Questor Novo Zen (webhook da Caixa Postal), previsto para o início de 2027.
// Até lá a tela mostra o aviso; para ligar, DEC_CAIXA_POSTAL_ATIVA=sim na Vercel.
const ATIVA = process.env.DEC_CAIXA_POSTAL_ATIVA === "sim";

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
      {ATIVA ? (
        <CaixaPostal />
      ) : (
        <div className="card" style={{ padding: 24, maxWidth: 640 }}>
          <div style={{ fontSize: 16, fontWeight: 600, marginBottom: 8 }}>🚧 Em desenvolvimento</div>
          <div style={{ fontSize: 14, lineHeight: 1.5 }}>
            Esta tela está aguardando a liberação do <b>Questor Novo Zen</b>, previsto para o início de 2027.
            Quando ele for liberado, as mensagens da Caixa Postal (e-CAC, DEC Estadual SP, DEC São Paulo) vão aparecer aqui automaticamente.
          </div>
          <div style={{ fontSize: 13, color: "var(--muted)", marginTop: 10 }}>
            Até lá, consulte a Caixa Postal direto no Questor Zen.
          </div>
        </div>
      )}
    </Workspace>
  );
}
