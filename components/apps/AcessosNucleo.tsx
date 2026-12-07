"use client";

import { useEffect, useState } from "react";

type Linha = { chave: string; acessos: number; pessoas: number };
type Resp = {
  dias: number; total: number; pessoasUnicas: number;
  modulos: (Linha & { nome: string })[];
  apps: (Linha & { modulo: string; app: string })[];
  pessoas: { email: string; acessos: number }[];
  porDia: { dia: string; acessos: number; pessoas: number }[];
  error?: string;
};

const PERIODOS = [7, 30, 90];

function Barras({ itens }: { itens: { rotulo: string; sub?: string; valor: number; pessoas?: number }[] }) {
  const max = Math.max(1, ...itens.map((i) => i.valor));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      {itens.map((i) => (
        <div key={i.rotulo + (i.sub ?? "")} style={{ display: "grid", gridTemplateColumns: "minmax(160px, 34%) 1fr 110px", alignItems: "center", gap: 10, fontSize: 13 }}>
          <span>{i.rotulo}{i.sub && <span style={{ opacity: 0.6 }}> · {i.sub}</span>}</span>
          <span style={{ background: "var(--line, #2a3756)", borderRadius: 6, height: 12, overflow: "hidden" }}>
            <span style={{ display: "block", height: "100%", width: `${(i.valor / max) * 100}%`, background: "#5b8def", borderRadius: 6 }} />
          </span>
          <span style={{ textAlign: "right", fontVariantNumeric: "tabular-nums" }}>
            {i.valor}{i.pessoas !== undefined && <span style={{ opacity: 0.6 }}> · {i.pessoas} pess.</span>}
          </span>
        </div>
      ))}
      {itens.length === 0 && <span style={{ opacity: 0.6, fontSize: 13 }}>Sem acessos no período.</span>}
    </div>
  );
}

export default function AcessosNucleo() {
  const [dias, setDias] = useState(30);
  const [d, setD] = useState<Resp | null>(null);
  const [carregando, setCarregando] = useState(false);

  useEffect(() => {
    setCarregando(true);
    fetch(`/api/acessos?dias=${dias}`, { cache: "no-store" })
      .then((r) => r.json()).then(setD).catch(() => setD(null)).finally(() => setCarregando(false));
  }, [dias]);

  const card: React.CSSProperties = { border: "1px solid var(--line, #2a3756)", borderRadius: 12, padding: 16, display: "flex", flexDirection: "column", gap: 12 };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        {PERIODOS.map((p) => (
          <button key={p} className={`btn ${p === dias ? "primary" : ""}`} onClick={() => setDias(p)}>Últimos {p} dias</button>
        ))}
        {carregando && <span style={{ opacity: 0.7, fontSize: 13 }}>carregando…</span>}
      </div>
      {d?.error && <p style={{ color: "#e0645c" }}>{d.error}</p>}
      {d && !d.error && (
        <>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 12 }}>
            <div style={card}><span style={{ opacity: 0.7, fontSize: 12 }}>TELAS ABERTAS</span><strong style={{ fontSize: 26 }}>{d.total}</strong></div>
            <div style={card}><span style={{ opacity: 0.7, fontSize: 12 }}>PESSOAS QUE USARAM</span><strong style={{ fontSize: 26 }}>{d.pessoasUnicas}</strong></div>
            <div style={card}><span style={{ opacity: 0.7, fontSize: 12 }}>MÓDULO MAIS USADO</span><strong style={{ fontSize: 20 }}>{d.modulos[0]?.nome ?? "—"}</strong></div>
            <div style={card}><span style={{ opacity: 0.7, fontSize: 12 }}>SUBMÓDULO MAIS USADO</span><strong style={{ fontSize: 20 }}>{d.apps[0]?.app ?? "—"}</strong></div>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(420px, 1fr))", gap: 16 }}>
            <div style={card}><h3 style={{ margin: 0 }}>Módulos</h3>
              <Barras itens={d.modulos.map((m) => ({ rotulo: m.nome, valor: m.acessos, pessoas: m.pessoas }))} /></div>
            <div style={card}><h3 style={{ margin: 0 }}>Submódulos (top 40)</h3>
              <Barras itens={d.apps.map((a) => ({ rotulo: a.app, sub: a.modulo, valor: a.acessos, pessoas: a.pessoas }))} /></div>
            <div style={card}><h3 style={{ margin: 0 }}>Pessoas que mais usam</h3>
              <Barras itens={d.pessoas.map((p) => ({ rotulo: p.email.split("@")[0], valor: p.acessos }))} /></div>
            <div style={card}><h3 style={{ margin: 0 }}>Por dia</h3>
              <Barras itens={d.porDia.slice(-31).map((x) => ({ rotulo: x.dia.split("-").reverse().join("/"), valor: x.acessos, pessoas: x.pessoas }))} /></div>
          </div>
          <p style={{ opacity: 0.6, fontSize: 12 }}>Cada abertura de tela conta uma vez. A contagem começou quando esta tela foi publicada.</p>
        </>
      )}
    </div>
  );
}
