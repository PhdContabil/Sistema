import Link from "next/link";
import { redirect } from "next/navigation";
import Workspace from "@/components/Workspace";
import Conteudo from "@/components/pessoas/Conteudo";
import Hierarquia from "@/components/pessoas/Hierarquia";
import Equipe from "@/components/pessoas/Equipe";
import LivroHistoria from "@/components/pessoas/LivroHistoria";
import CulturaEstrategia from "@/components/pessoas/CulturaEstrategia";
import { Suspense } from "react";
import EventosPHD from "@/components/pessoas/EventosPHD";
import { getArea, getSecao } from "@/lib/pessoas/conteudos";
import { appInitials } from "@/lib/modules";
import PremioFolder from "@/components/pessoas/PremioFolder";
import KitNatalFolder from "@/components/pessoas/KitNatalFolder";
import { premioLiberado, surpresaLiberada } from "@/lib/pessoas/premio";
import { quemOpv } from "@/lib/pessoas/oportunidades";

export const dynamic = "force-dynamic";

export default async function SecaoPage({ params, searchParams }: { params: { area: string; secao: string }; searchParams?: { item?: string } }) {
  const a = getArea(params.area);
  const s = a ? getSecao(a.id, params.secao) : undefined;
  if (!a || !s) redirect("/m/pessoas");
  if (s.especial === "premio" && !(await premioLiberado())) redirect(`/m/pessoas/${a.id}`);
  const nomePremio = s.especial === "premio" ? (await quemOpv()).nome.split(/[\s|]/)[0] : undefined;

  return (
    <Workspace moduleId="pessoas" appName={`${a.titulo} › ${s.titulo}`}>
      <div className="app-head">
        <div className="app-ic mono" style={{ background: a.cor }}>{appInitials(s.titulo)}</div>
        <div>
          <h1>{s.titulo}</h1>
          <div className="desc">{s.resumo}</div>
        </div>
      </div>

      {s.especial === "hierarquia" && <Hierarquia />}
      {s.especial === "pessoas" && <Equipe />}
      {s.especial === "livro" && <LivroHistoria />}
      {s.especial === "cultura" && <CulturaEstrategia />}
      {s.especial === "premio" && (await PremiosDoAno({ nome: nomePremio, item: searchParams?.item, base: `/m/pessoas/${a.id}/${s.id}` }))}
      {s.especial === "evento" && <Suspense fallback={null}><EventosPHD /></Suspense>}

      {/* Terceiro nível: sub-itens */}
      {s.itens?.length ? (
        <>
          <div className="section-label mono">Itens · {s.itens.length}</div>
          <div className="sub-lista">
            {s.itens.map((it) => (
              <article key={it.id} className="sub-item">
                <div className="sub-head">
                  <span className="sub-ic mono" style={{ color: a.cor }}>{appInitials(it.titulo)}</span>
                  <div>
                    <div className="sub-nome">{it.titulo}</div>
                    <div className="sub-desc">{it.resumo}</div>
                  </div>
                </div>
                <Conteudo secao={it} />
              </article>
            ))}
          </div>
        </>
      ) : (
        !s.especial && <Conteudo secao={s} />
      )}

    </Workspace>
  );
}


// Prêmios 2026: cada presente no seu próprio card; ao abrir, mostra só aquele.
async function PremiosDoAno({ nome, item, base }: { nome?: string; item?: string; base: string }) {
  const kit = await surpresaLiberada("kit-natal-2026");
  const itens = [
    { id: "vale", titulo: "Vale-presente", sub: "Cartão Pluxee Multibenefícios · Gift", icone: "💳", cor: "#1b1f3b" },
    ...(kit ? [{ id: "kit", titulo: "Kit Natalino", sub: "Bolsa térmica, Chester, panettone e mais", icone: "🎄", cor: "#b3191e" }] : []),
  ];
  if (item === "vale") return <><Link className="opv-voltar" href={base}>‹ Todos os prêmios</Link><div style={{ marginTop: 12 }}><PremioFolder nome={nome} /></div></>;
  if (item === "kit" && kit) return <><Link className="opv-voltar" href={base}>‹ Todos os prêmios</Link><div style={{ marginTop: 12 }}><KitNatalFolder nome={nome} /></div></>;
  return (
    <div className="prm-lista">
      {itens.map((i) => (
        <Link key={i.id} href={`${base}?item=${i.id}`} className="prm-item" style={{ ["--c" as string]: i.cor }}>
          <span className="prm-item-icone">{i.icone}</span>
          <strong>{i.titulo}</strong>
          <small>{i.sub}</small>
          <em>Abrir ›</em>
        </Link>
      ))}
    </div>
  );
}
