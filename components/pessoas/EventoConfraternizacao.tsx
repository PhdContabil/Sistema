"use client";

// Festa de Confraternização 2026 (17/12, sítio em Juquitiba). Mesmo formato do
// Circuito, todo em HTML na paleta dourada: convite (com as fotos do sítio), recado e
// horários, como chegar (vídeo) e roteiro passo a passo.
// Sem confirmação de presença: é em dia de expediente e todos vão.

import { useCallback, useEffect, useState } from "react";
import type React from "react";

// Ícones de traço (no lugar de emojis, que cada aparelho desenha de um jeito).
type NomeIcone = "festa" | "relogio" | "presente" | "pin" | "van" | "carro" | "onibus" | "video" | "bussola" | "bandeira";
const TRACOS: Record<NomeIcone, string> = {
  festa: "M4 20l4.5-12L16 15.5 4 20zM13 3v2M18 6l-1.5 1.5M21 11h-2M15 8a3 3 0 0 1 3-3M9.5 10.5l4 4",
  relogio: "M12 7v5l3 2M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z",
  presente: "M4 11h16v10H4zM3 7h18v4H3zM12 7v14M12 7S10.5 3 8 3.5 7 7 12 7zm0 0s1.5-4 4-3.5S17 7 12 7z",
  pin: "M12 21s-7-6.2-7-11.5a7 7 0 0 1 14 0C19 14.8 12 21 12 21zM12 12a2.5 2.5 0 1 0 0-5 2.5 2.5 0 0 0 0 5z",
  van: "M3 16V8a2 2 0 0 1 2-2h10l5 5v5h-2M3 16h2m4 0h6M3 11h17M7 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm10 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  carro: "M3 16v-3l2-5h14l2 5v3h-2M3 16h2m4 0h6M5 13h14M7 18a2 2 0 1 0 0-4 2 2 0 0 0 0 4zm10 0a2 2 0 1 0 0-4 2 2 0 0 0 0 4z",
  onibus: "M5 17V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v12M5 17h14M5 11h14M7 20v-3m10 3v-3M8 14h.01M16 14h.01",
  video: "M3 6h12v12H3zM15 10l6-3v10l-6-3",
  bussola: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM15.5 8.5l-2 5-5 2 2-5 5-2z",
  bandeira: "M5 21V4M5 4h11l-2 4 2 4H5",
};
function Icone({ n, size = 16 }: { n: NomeIcone; size?: number }) {
  return (
    <svg className="evf-ic" width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={TRACOS[n]} />
    </svg>
  );
}
/** Título de seção padronizado: dourado, maiúsculo, com ícone. */
function Titulo({ ic, children, escuro = false }: { ic: NomeIcone; children: React.ReactNode; escuro?: boolean }) {
  return <span className={`evf-sec${escuro ? " escuro" : ""}`}><Icone n={ic} size={15} />{children}</span>;
}

const BASE = "/pessoas/eventos/confraternizacao-2026";
const VIDEO = "an7ypLLGuBs";
const ENDERECO = "Estrada Cachoeira do França, 6001 — Juquitiba/SP";
const MAPS = "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent("Estrada Cachoeira do França, 6001, Juquitiba - SP");
const TELEFONES = [{ n: "(11) 4684-1324", tel: "+551146841324" }, { n: "(15) 99788-6238", tel: "+5515997886238" }];

const HORARIOS = [
  { h: "7h", t: "Chegada na PHD" },
  { h: "7h10", t: "Saída pontual da PHD" },
  { h: "8h", t: "Chegada prevista ao sítio" },
  { h: "18h", t: "Saída da VAN do sítio" },
];
const TRANSPORTE = [
  { ic: "carro" as NomeIcone, t: "Vai direto de casa, com veículo próprio?", d: "Pode seguir direto para o sítio." },
  { ic: "van" as NomeIcone, t: "Usa a VAN normalmente?", d: "Aguarde no local de costume. Os horários serão informados no grupo." },
  { ic: "onibus" as NomeIcone, t: "Vem de ônibus e não tem veículo?", d: "Venha até a PHD e siga de VAN." },
];
const PASSOS = [
  { img: `${BASE}/roteiro-1.jpg`, t: "Pegue o acostamento", d: "Na Régis Bittencourt (sentido Curitiba), perto do km 336, vá para o acostamento." },
  { img: `${BASE}/roteiro-2.jpg`, t: "Vire à direita", d: "Já no acostamento, no pé da passarela, entre na primeira à direita." },
  { img: `${BASE}/roteiro-3.jpg`, t: "Siga pela lateral da casa verde", d: "Pegue a estrada de terra e siga as placas da Cachoeira do França." },
];
// Confetes do convite: gerados de forma fixa (mesma "semente"), concentrados do lado das fotos e
// só nas bordas de cima/baixo do lado do texto, para não atrapalhar a leitura.
const CORES = ["#d4af37", "#f3d98b", "#fff8e1", "#b8860b", "#e9c766"];
const FORMAS = ["ret", "bola", "estrela", "estrela", "ret", "bola"] as const; // sem "fita": parecia um risco solto
const CONFETES = (() => {
  let seed = 17122026;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  return Array.from({ length: 34 }, (_, k) => {
    const lado = k % 5 !== 0; // 4 de cada 5 do lado das fotos
    const x = lado ? 46 + rnd() * 53 : rnd() * 46;
    const y = lado ? rnd() * 100 : (rnd() < 0.5 ? rnd() * 11 : 89 + rnd() * 11);
    return { x, y, r: Math.round(rnd() * 180 - 90), c: CORES[Math.floor(rnd() * CORES.length)], f: FORMAS[Math.floor(rnd() * FORMAS.length)], d: (rnd() * 3).toFixed(2) };
  });
})();
const TITULOS = ["Convite", "Recado e horários", "Como chegar", "Roteiro passo a passo"];
const TOTAL = TITULOS.length;

export default function EventoConfraternizacao({ inicial = 0 }: { inicial?: number }) {
  const [i, setI] = useState(inicial);
  const ir = useCallback((n: number) => setI(Math.max(0, Math.min(TOTAL - 1, n))), []);
  useEffect(() => {
    const k = (e: KeyboardEvent) => {
      if (e.key === "ArrowRight") ir(i + 1);
      if (e.key === "ArrowLeft") ir(i - 1);
    };
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [i, ir]);

  return (
    <div className="evc evf">
      <div className="evc-topo">
        <div className="evc-chips">
          <span className="evc-chip evf-chip-ouro">Festa de Confraternização 2026</span>
          <span className="evc-chip">Qui, 17/12 · 7h às 18h</span>
          <span className="evc-chip">Sítio em Juquitiba</span>
        </div>
        <div className="evc-acoes">
          <button className="btn" onClick={() => ir(2)}>Como chegar</button>
          <a className="btn" href={`${BASE}/Festa%20de%20Confraternizacao%20PHD%202026.pdf`} download="Festa de Confraternizacao PHD 2026.pdf">Baixar convite (PDF)</a>
        </div>
      </div>

      <div className="evc-palco">
        <button className="evc-seta esq" onClick={() => ir(i - 1)} disabled={i === 0} aria-label="Anterior">‹</button>
        <div className="evc-quadro">
          {i === 0 && (
            <div className="evf-slide evf-capa">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img className="evf-logo-canto" src="/phd-logo-branco.png" alt="PHD Contábil" />
              <div className="evf-confetes" aria-hidden="true">
                {CONFETES.map((c, k) => (
                  <span key={k} className={`evf-confete ${c.f}`}
                        style={{ left: `${c.x}%`, top: `${c.y}%`, transform: `rotate(${c.r}deg)`, ["--cor" as string]: c.c, animationDelay: `${c.d}s` }} />
                ))}
              </div>
              <div className="evf-capa-txt">
                <div className="evf-capa-logo">✦ Fim de ano 2026 ✦</div>
                <span className="evf-pill">Festa de Confraternização 2026</span>
                <h2><span>Sítio Temporada</span><strong className="evf-ouro">Juquitiba</strong></h2>
                <div className="evf-traco" />
                <p className="evf-capa-sub">Um momento especial para celebrarmos <em>juntos!</em></p>
                <p style={{ margin: 0, opacity: .85 }}>Confraternização, lazer e muita diversão em um ambiente incrível.</p>
                <div className="evf-capa-info">
                  <div><b>17/12</b><small>quinta-feira</small></div>
                  <div><b>7h às 18h</b><small>saída da PHD às 7h10</small></div>
                  <div><b>Todos</b><small>os colaboradores</small></div>
                </div>
              </div>
              <div className="evf-fotos">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <figure className="f1"><img src={`${BASE}/foto-1.jpg`} alt="Jardim e piscina do sítio" /></figure>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <figure className="f2"><img src={`${BASE}/foto-2.jpg`} alt="Piscina com espreguiçadeiras" /></figure>
              </div>
            </div>
          )}

          {i === 1 && (
            <div className="evf-slide evf-recado">
              <div className="evf-col-texto">
                <Titulo ic="festa">Festa de Confraternização 2026</Titulo>
                <h2 className="evf-titulo">Olá, equipe PHD!</h2>
                <p className="evf-destaque">Está chegando o grande dia de celebrarmos e confraternizarmos o encerramento de mais um ano!</p>
                <p>Não foi e não tem sido um ano fácil. Enfrentamos inúmeros desafios, especialmente diante das constantes mudanças na legislação e de tantas outras demandas do nosso dia a dia.</p>
                <p>Por isso, este é um momento preparado com muito carinho, reservado especialmente para cada um de nós. Uma oportunidade de deixar um pouco de lado a rotina, celebrar nossas conquistas, fortalecer nossos laços e, acima de tudo, estarmos juntos!</p>
                <p>Em nome dos gestores da PHD, convidamos vocês a participarem desse dia especial de confraternização.</p>
                <p className="evf-convite">Contamos com a presença de todos!</p>
              </div>
              <aside className="evf-card">
                <div className="evf-data">
                  <span>Quinta-feira</span>
                  <strong>17</strong>
                  <span>dezembro · 2026</span>
                </div>
                <div className="evf-card-tit"><Titulo ic="relogio" escuro>Horários</Titulo></div>
                <ol className="evf-linha">
                  {HORARIOS.map((x) => <li key={x.h}><b>{x.h}</b><span>{x.t}</span></li>)}
                </ol>
                <div className="evf-amigo"><span className="evf-amigo-ic"><Icone n="presente" size={20} /></span><div><b>Teremos amigo secreto!</b>Não esqueça de levar o seu presente.</div></div>
                <p className="evf-fecho">Mais do que encerrar um ano de trabalho, é hora de celebrar as pessoas que fazem a PHD acontecer! ✨</p>
              </aside>
            </div>
          )}

          {i === 2 && (
            <div className="evf-slide evf-chegar">
              <div className="evf-col-texto">
                <div className="evf-local">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={`${BASE}/logo-temporada.png`} alt="Temporada Juquitiba" />
                  <div>
                    <Titulo ic="pin">Local</Titulo>
                    <h3>Sítio Temporada Juquitiba</h3>
                    <p>{ENDERECO}</p>
                    <small>No portão: <b>Sítio Brucutu, nº 6001</b> · Tel.: {TELEFONES.map((t, k) => <span key={t.tel}>{k ? " ou " : ""}<a href={`tel:${t.tel}`}>{t.n}</a></span>)} (falar com Penha)</small>
                  </div>
                </div>
                <div className="evf-botoes">
                  <a className="btn primary" href={MAPS} target="_blank" rel="noopener noreferrer">Abrir no Google Maps ↗</a>
                  <button className="btn" onClick={() => ir(3)}>Ver roteiro passo a passo</button>
                </div>
                <div className="evf-card-tit evf-claro"><Titulo ic="van">Orientações sobre o transporte</Titulo></div>
                <ul className="evf-transporte">
                  {TRANSPORTE.map((x) => <li key={x.ic}><span className="evf-tr-ic"><Icone n={x.ic} size={20} /></span><div><b>{x.t}</b><small>{x.d}</small></div></li>)}
                </ul>
              </div>
              <div className="evf-video">
                <div className="evf-video-quadro">
                  <iframe
                    src={`https://www.youtube-nocookie.com/embed/${VIDEO}?rel=0`}
                    title="Vídeo do caminho até o sítio"
                    allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                    allowFullScreen
                    loading="lazy"
                  />
                </div>
                <small><Icone n="video" size={14} /> Vídeo do caminho até o sítio · <a href={`https://www.youtube.com/watch?v=${VIDEO}`} target="_blank" rel="noopener noreferrer">abrir no YouTube ↗</a></small>
              </div>
            </div>
          )}

          {i === 3 && (
            <div className="evf-slide evf-roteiro">
              <div className="evf-roteiro-topo">
                <Titulo ic="bussola">Roteiro para chegar</Titulo>
                <p><b>Rodovia Régis Bittencourt, km 336, sentido Curitiba.</b> No pé da passarela, primeira entrada à direita. Siga sempre em frente pelas placas da <b>Cachoeira do França</b> ou da <b>Pousada Marina</b>, sempre mantendo a direita.</p>
              </div>
              <ol className="evf-passos">
                {PASSOS.map((p, k) => (
                  <li key={p.img}>
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p.img} alt={p.t} loading="lazy" />
                    <div><b><em>{k + 1}</em>{p.t}</b><small>{p.d}</small></div>
                  </li>
                ))}
              </ol>
              <div className="evf-roteiro-fim">
                <span className="evf-fim-ic"><Icone n="bandeira" size={20} /></span>
                <p>Ponto de referência: <b>passando o Sítio MATISA, vire à esquerda</b>. A 200 m você verá a chácara com o nome <b>Sítio Brucutu, nº 6001</b>.</p>
              </div>
            </div>
          )}
        </div>
        <button className="evc-seta dir" onClick={() => ir(i + 1)} disabled={i === TOTAL - 1} aria-label="Próximo">›</button>
      </div>

      <div className="evc-dots">
        {TITULOS.map((t, k) => <button key={t} className={k === i ? "on" : ""} onClick={() => ir(k)} aria-label={t} />)}
        <span className="evc-cont">{TITULOS[i]}</span>
      </div>
    </div>
  );
}
