"use client";
// Abertura da "vaga surpresa": finge analisar a candidatura e revela o prêmio de fim de ano.
import Link from "next/link";
import { useEffect, useState } from "react";
import PremioFolder from "./PremioFolder";

const PASSOS = [
  "Verificando sua participação em 2026…",
  "Conferindo compromisso e dedicação…",
  "Somando as contribuições do ano…",
];

export default function RevelacaoPremio({ nome, voltar, inicial = 0 }: { nome?: string; voltar: () => void; inicial?: number }) {
  const [passo, setPasso] = useState(inicial); // 0..3 = análise; 4 = selecionado; 5 = prêmio
  useEffect(() => {
    if (passo >= 5) return;
    const t = setTimeout(() => setPasso((p) => p + 1), passo === 4 ? 1800 : 900);
    return () => clearTimeout(t);
  }, [passo]);
  const primeiro = nome?.split(/[\s|]/)[0];

  return (
    <div className="prm">
      <button className="opv-voltar" onClick={voltar}>‹ Voltar às vagas</button>
      {passo < 4 && (
        <div className="prm-analise">
          <span className="prm-kicker">Vaga temporária · fim de ano · URGENTE</span>
          <h2>Analisando seu perfil…</h2>
          <div className="prm-barra"><i style={{ width: `${(passo / 3) * 100}%` }} /></div>
          <ul>
            {PASSOS.map((t, i) => <li key={t} className={i < passo ? "ok" : i === passo ? "agora" : ""}>{i < passo ? "✓" : "•"} {t}</li>)}
          </ul>
        </div>
      )}
      {passo === 4 && (
        <div className="prm-selecionado">
          <div className="prm-confete" aria-hidden>{Array.from({ length: 28 }, (_, i) => <i key={i} style={{ left: `${(i * 37) % 100}%`, animationDelay: `${(i % 7) * 0.12}s` }} />)}</div>
          <span className="prm-kicker">Resultado</span>
          <h2>{primeiro ? `${primeiro}, você foi selecionado(a)!` : "Você foi selecionado(a)!"}</h2>
          <p>Na verdade, a vaga era só desculpa…</p>
        </div>
      )}
      {passo >= 5 && (
        <>
          <PremioFolder nome={primeiro} />
          <div className="prm-acoes">
            <Link className="btn" href="/m/pessoas/remuneracao/premio-fim-de-ano">Fica guardado em Remuneração ›</Link>
          </div>
        </>
      )}
    </div>
  );
}
