import Link from "next/link";
import AppIcon from "@/components/AppIcon";
import { APP_OPV, quemOpv } from "@/lib/pessoas/oportunidades";

/** Atalho na home de Pessoas — só aparece para quem tem acesso ao app (T.I. + liberação individual). */
export default async function AtalhoOportunidades({ cor }: { cor: string }) {
  const quem = await quemOpv().catch(() => null);
  if (!quem?.acesso) return null;
  return (
    <Link className="destaque" href="/m/pessoas/oportunidades">
      <span className="destaque-ic" style={{ background: cor }}><AppIcon nome={APP_OPV} /></span>
      <span className="destaque-txt">
        <span className="destaque-nome">{APP_OPV}</span>
        <span className="destaque-desc">Vagas internas: indique um profissional ou manifeste seu interesse.</span>
      </span>
      <span className="destaque-go mono">ABRIR ›</span>
    </Link>
  );
}
