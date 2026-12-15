"use client";
// Abertura da "vaga surpresa": finge analisar a candidatura e revela o prêmio de fim de ano.
import Link from "next/link";
import { useEffect, useState } from "react";
import PremioFolder from "./PremioFolder";
import KitNatalFolder from "./KitNatalFolder";
import { SURPRESAS, type ChaveSurpresa } from "@/lib/pessoas/surpresas";


export default function RevelacaoPremio({ nome, voltar, inicial = 0, chave = "premio-2026" }: { nome?: string; voltar: () => void; inicial?: number; chave?: ChaveSurpresa }) {
  const sp = SURPRESAS[chave];
  const PASSOS = sp.passos;
  const [passo, setPasso] = useState(inicial); // 0..3 = análise; 4 = selecionado; 5 = prêmio
  useEffect(() => {
    if (passo >= 5) return;
    const t = setTimeout(() => setPasso((p) => p + 1), passo === 4 ? 2800 : 900);
    return () => clearTimeout(t);
  }, [passo]);
  const primeiro = nome?.split(/[\s|]/)[0];

  return (
    <div className={`prm prm-${sp.tema}`}>
      <button className="opv-voltar" onClick={voltar}>‹ Voltar às vagas</button>
      {passo < 4 && (
        <div className="prm-analise">
          <span className="prm-kicker">{sp.kicker}</span>
          <h2>Analisando seu perfil…</h2>
          <div className="prm-barra"><i style={{ width: `${(passo / 3) * 100}%` }} /></div>
          <ul>
            {PASSOS.map((t, i) => <li key={t} className={i < passo ? "ok" : i === passo ? "agora" : ""}>{i < passo ? "✓" : "•"} {t}</li>)}
          </ul>
        </div>
      )}
      {passo === 4 && (
        <div className="prm-selecionado">
          <div className="prm-confete prm-confete-forte" aria-hidden>{Array.from({ length: 70 }, (_, i) => <i key={i} style={{ left: `${(i * 37 + (i % 5) * 11) % 100}%`, animationDelay: `${(i % 10) * 0.12}s`, animationDuration: `${2.2 + (i % 6) * 0.25}s`, ["--r" as string]: `${(i % 2 ? 1 : -1) * (360 + (i % 4) * 180)}deg` }} />)}</div>
          <span className="prm-kicker">Resultado</span>
          <h2>{sp.selecionado(primeiro)}</h2>
          <p>{sp.sub}</p>
        </div>
      )}
      {passo >= 5 && (
        <>
          {sp.tema === "natal" ? <KitNatalFolder nome={primeiro} /> : <PremioFolder nome={primeiro} />}
          {sp.tema === "premio" && (
            <div className="prm-acoes">
              <Link className="btn" href="/m/pessoas/remuneracao/premio-fim-de-ano?item=vale">Fica guardado em Remuneração ›</Link>
            </div>
          )}
        </>
      )}
    </div>
  );
}
