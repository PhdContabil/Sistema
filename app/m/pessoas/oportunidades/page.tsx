import { unstable_noStore as semCache } from "next/cache";
import Workspace from "@/components/Workspace";
import AppIcon from "@/components/AppIcon";
import Oportunidades from "@/components/pessoas/Oportunidades";
import { getModule } from "@/lib/modules";
import { APP_OPV, listarRespostas, listarVagas, quemOpv } from "@/lib/pessoas/oportunidades";
import { EM_PREVIA, VAGA_DEMO } from "@/lib/pessoas/premio";

export const dynamic = "force-dynamic";
export const revalidate = 0;

export default async function Page({ searchParams }: { searchParams: { aba?: string; vaga?: string } }) {
  // Conteúdo confidencial: nunca de cache.
  semCache();
  const m = getModule("pessoas")!;
  const quem = await quemOpv();

  const [vagasAbertas, todasVagas, respostas] = quem.acesso
    ? await Promise.all([
        listarVagas(false),
        quem.gestor ? listarVagas(true) : Promise.resolve([]),
        quem.gestor ? listarRespostas() : Promise.resolve([]),
      ])
    : [[], [], []];

  return (
    <Workspace moduleId="pessoas" appName={APP_OPV}>
      <div className="app-head">
        <div className="app-ic" style={{ background: m.color }}><AppIcon nome={APP_OPV} /></div>
        <div>
          <h1>{APP_OPV}</h1>
          <div className="desc">Vagas internas: indique um profissional ou manifeste seu interesse — espaço confidencial.</div>
        </div>
      </div>
      {!quem.acesso ? (
        <p className="opv-vazio">Você não tem acesso a este aplicativo. Fale com a T.I.</p>
      ) : (
        <Oportunidades
          vagas={EM_PREVIA ? [VAGA_DEMO, ...vagasAbertas] : vagasAbertas}
          todasVagas={todasVagas}
          respostas={respostas}
          gestor={quem.gestor}
          vagaInicial={searchParams.vaga}
          nome={quem.nome}
          abaInicial={searchParams.aba === "respostas" || searchParams.aba === "vagas" ? searchParams.aba : "abertas"}
        />
      )}
    </Workspace>
  );
}
