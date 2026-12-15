// Folder da surpresa "Kit Natalino" (vaga Papai/Mamãe Noel).
import { KIT_NATAL } from "@/lib/pessoas/surpresas";

export default function KitNatalFolder({ nome }: { nome?: string }) {
  const [abertura, ...resto] = KIT_NATAL.mensagem;
  return (
    <div className="kit-folder">
      <div className="kit-capa">
        <div className="kit-capa-texto">
          <span className="kit-kicker">Feliz Natal{nome ? `, ${nome}` : ""}!</span>
          <h2>Você ganhou um<br /><b>Kit Natalino</b></h2>
          <p>Um presente da PHD para curtir com a sua família.</p>
        </div>
        <div className="kit-laco" aria-hidden>
          <svg viewBox="0 0 120 120"><path d="M60 46 C 40 10, 6 22, 22 44 C 30 54, 50 52, 60 46 Z M60 46 C 80 10, 114 22, 98 44 C 90 54, 70 52, 60 46 Z" /><rect x="12" y="50" width="96" height="62" rx="6" /><rect x="52" y="50" width="16" height="62" className="kit-fita" /><rect x="12" y="64" width="96" height="12" className="kit-fita" /></svg>
        </div>
      </div>
      <div className="kit-vitrine">
        <img src={KIT_NATAL.imagem} alt="Kit natalino: bolsa térmica, Chester e panettone" />
        <div className="kit-tags">
          <span className="kit-itens-titulo">No seu kit</span>
          {KIT_NATAL.itens.map((i) => <span key={i} className="kit-tag">🎁 {i}</span>)}
        </div>
      </div>
      <div className="kit-texto">
        <p className="kit-abertura">{abertura}</p>
        {resto.map((t, i) => <p key={i}>{t}</p>)}
        <div className="kit-atencao"><strong>Atenção:</strong> {KIT_NATAL.atencao}</div>
        <div className="kit-atencao kit-aviso-cartao"><strong>Importante:</strong> {KIT_NATAL.cartao}</div>
        <p className="kit-fecho">{KIT_NATAL.fecho} 🎄</p>
        <p className="kit-assina">Manoel Júnior · PHD Contábil</p>
      </div>
    </div>
  );
}
