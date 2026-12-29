import Link from "next/link";
import AppIcon from "@/components/AppIcon";
import { podeGerirColaboradores } from "@/lib/pessoas/colaboradores";

/** Atalho na home de Pessoas: só existe para Júnior, Eduardo e T.I. (para os demais não aparece nem bloqueado). */
export default async function AtalhoColaboradores({ cor }: { cor: string }) {
  const { pode } = await podeGerirColaboradores().catch(() => ({ pode: false }));
  if (!pode) return null;
  return (
    <Link className="destaque" href="/m/pessoas/colaboradores">
      <span className="destaque-ic" style={{ background: cor }}><AppIcon nome="Pessoas" /></span>
      <span className="destaque-txt">
        <span className="destaque-nome">Gerenciar colaboradores</span>
        <span className="destaque-desc">Inclua, edite ou exclua colaboradores(as) do Núcleo.</span>
      </span>
      <span className="destaque-go mono">ABRIR ›</span>
    </Link>
  );
}
