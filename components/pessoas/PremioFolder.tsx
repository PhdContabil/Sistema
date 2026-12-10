// Folder do prêmio de fim de ano: cartão-presente (cores inspiradas no cartão Pluxee gift) + mensagem.
import { PREMIO } from "@/lib/pessoas/premio";

export function CartaoPresente({ nome }: { nome?: string }) {
  return (
    <div className="prm-cartao" aria-label="Cartão-presente PHD">
      <div className="prm-cartao-topo">
        <span>{PREMIO.selo}</span>
        <b>PHD<small>contábil</small></b>
      </div>
      <svg className="prm-presente" viewBox="0 0 100 100" aria-hidden>
        <path d="M30 14 C 18 2, 6 16, 22 24 L 46 28 Z M70 14 C 82 2, 94 16, 78 24 L 54 28 Z" />
        <rect x="6" y="30" width="40" height="18" /><rect x="54" y="30" width="40" height="18" />
        <rect x="12" y="54" width="34" height="40" /><rect x="54" y="54" width="34" height="40" />
      </svg>
      <div className="prm-cartao-base">
        <span>{nome ? <>Para: <b>{nome}</b></> : "Para você"}</span>
        <em>com gratidão</em>
      </div>
    </div>
  );
}

export default function PremioFolder({ nome }: { nome?: string }) {
  const [abertura, ...resto] = PREMIO.mensagem;
  const fecho = resto.pop();
  return (
    <div className="prm-folder">
      <div className="prm-folder-capa">
        <div className="prm-folder-titulo">
          <span className="prm-kicker">{PREMIO.titulo}</span>
          <h2>Você foi premiado(a)!</h2>
          <p>Crédito no seu cartão Pluxee Multibenefícios, modalidade Gift, para usar como quiser.</p>
        </div>
        <CartaoPresente nome={nome} />
      </div>
      <div className="prm-folder-texto">
        <p className="prm-abertura">{abertura}</p>
        {resto.map((t, i) => <p key={i}>{t}</p>)}
        <p className="prm-fecho">{fecho}</p>
        <p className="prm-assina">Manoel Júnior · PHD Contábil</p>
      </div>
    </div>
  );
}
