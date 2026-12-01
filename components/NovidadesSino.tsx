"use client";

// Sino de novidades da tela inicial: avisos de atualização de cada setor, em linguagem simples.
import Link from "next/link";
import { useEffect, useRef, useState } from "react";

interface Novidade { id: number; criado_em: string; setor: string; setor_nome: string; titulo: string; resumo: string; link: string | null; lida: boolean }

const SETORES: Record<string, string> = {
  todos: "Todos", contabil: "Contábil", fiscal: "Fiscal", trabalhista: "Trabalhista", financeiro: "Financeiro",
  paralegal: "Paralegal", mei: "MEI", ti: "T.I.",
};
const quando = (v: string) => new Date(v).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" });

export default function NovidadesSino() {
  const [lista, setLista] = useState<Novidade[]>([]);
  const [podePublicar, setPodePublicar] = useState(false);
  const [aberto, setAberto] = useState(false);
  const [vendo, setVendo] = useState<Novidade | null>(null);
  const [publicar, setPublicar] = useState(false);
  const caixa = useRef<HTMLDivElement>(null);

  async function carregar() {
    try {
      const r = await fetch("/api/novidades", { cache: "no-store" });
      if (!r.ok) return;
      const j = await r.json();
      setLista(j.novidades ?? []); setPodePublicar(!!j.podePublicar);
    } catch { /* sem novidades */ }
  }
  useEffect(() => { void carregar(); }, []);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (caixa.current && !caixa.current.contains(e.target as Node)) setAberto(false); };
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, [aberto]);

  const naoLidas = lista.filter((n) => !n.lida);
  async function marcar(ids: number[]) {
    if (!ids.length) return;
    setLista((l) => l.map((n) => (ids.includes(n.id) ? { ...n, lida: true } : n)));
    await fetch("/api/novidades", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids }) }).catch(() => {});
  }
  function abrir(n: Novidade) { setVendo(n); setAberto(false); void marcar([n.id]); }

  return (
    <div ref={caixa} style={{ position: "relative" }}>
      <button type="button" className="icon-btn" aria-label={`Novidades${naoLidas.length ? ` (${naoLidas.length} nova(s))` : ""}`} title="Novidades do Núcleo"
        onClick={() => setAberto(!aberto)}
        style={{ position: "relative", width: 36, height: 36, borderRadius: 999, border: "1px solid var(--border)", background: "transparent", color: "var(--text)", cursor: "pointer", display: "inline-flex", alignItems: "center", justifyContent: "center" }}>
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9" /><path d="M10.3 21a1.94 1.94 0 0 0 3.4 0" />
        </svg>
        {naoLidas.length > 0 && (
          <span style={{ position: "absolute", top: -4, right: -4, minWidth: 18, height: 18, padding: "0 5px", borderRadius: 999, background: "#e5484d", color: "#fff", fontSize: 11, fontWeight: 700, display: "flex", alignItems: "center", justifyContent: "center" }}>
            {naoLidas.length > 9 ? "9+" : naoLidas.length}
          </span>
        )}
      </button>

      {aberto && (
        <div style={{ position: "absolute", right: 0, top: 44, width: "min(360px, calc(100vw - 32px))", maxHeight: 440, overflowY: "auto", zIndex: 50, background: "var(--surface, var(--bg))", color: "var(--text)", border: "1px solid var(--border)", borderRadius: 12, boxShadow: "0 12px 32px rgba(0,0,0,.18)" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", padding: "10px 12px", borderBottom: "1px solid var(--border)", gap: 8 }}>
            <b style={{ fontSize: 14 }}>Novidades</b>
            <span style={{ display: "flex", gap: 10, fontSize: 12 }}>
              {naoLidas.length > 0 && <button type="button" className="cd-link" onClick={() => void marcar(naoLidas.map((n) => n.id))}>Marcar todas como lidas</button>}
              {podePublicar && <button type="button" className="cd-link" onClick={() => { setPublicar(true); setAberto(false); }}>+ Publicar</button>}
            </span>
          </div>
          {lista.length === 0 && <div style={{ padding: 16, fontSize: 13, color: "var(--muted)" }}>Nenhuma novidade por enquanto.</div>}
          {lista.map((n) => (
            <button key={n.id} type="button" onClick={() => abrir(n)}
              style={{ display: "grid", gap: 2, width: "100%", textAlign: "left", padding: "10px 12px", border: "none", borderBottom: "1px solid var(--border)", background: n.lida ? "transparent" : "rgba(59,130,246,.08)", color: "var(--text)", cursor: "pointer" }}>
              <span style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 11, color: "var(--muted)" }}>
                {!n.lida && <span style={{ width: 7, height: 7, borderRadius: 999, background: "#3b82f6", flex: "0 0 auto" }} />}
                Atualização no {n.setor === "todos" ? "Núcleo" : `módulo ${n.setor_nome}`} · {quando(n.criado_em)}
              </span>
              <span style={{ fontSize: 14, fontWeight: n.lida ? 500 : 700, overflowWrap: "anywhere" }}>{n.titulo}</span>
            </button>
          ))}
        </div>
      )}

      {vendo && (
        <Janela titulo={vendo.titulo} fechar={() => setVendo(null)}>
          <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 10 }}>
            Atualização no {vendo.setor === "todos" ? "Núcleo" : `módulo ${vendo.setor_nome}`} · {quando(vendo.criado_em)}
          </div>
          <div style={{ fontSize: 14, lineHeight: 1.55, whiteSpace: "pre-wrap" }}>{vendo.resumo}</div>
          {vendo.link && (
            <div style={{ marginTop: 14, display: "flex", justifyContent: "flex-end" }}>
              <Link className="btn primary" href={vendo.link} onClick={() => setVendo(null)}>Ver agora</Link>
            </div>
          )}
        </Janela>
      )}

      {publicar && <Publicar fechar={() => setPublicar(false)} feito={() => { setPublicar(false); void carregar(); }} />}
    </div>
  );
}

function Janela({ titulo, fechar, children }: { titulo: string; fechar: () => void; children: React.ReactNode }) {
  return (
    <div onClick={fechar} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", zIndex: 1000, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "60px 16px", overflowY: "auto" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "var(--surface, var(--bg))", color: "var(--text)", border: "1px solid var(--border)", borderRadius: 12, width: "100%", maxWidth: 520, padding: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, marginBottom: 8 }}>
          <h2 style={{ margin: 0, fontSize: 18, overflowWrap: "anywhere" }}>{titulo}</h2>
          <button className="btn" onClick={fechar}>Fechar</button>
        </div>
        {children}
      </div>
    </div>
  );
}

function Publicar({ fechar, feito }: { fechar: () => void; feito: () => void }) {
  const [f, setF] = useState({ setor: "todos", titulo: "", resumo: "", link: "" });
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const rot: React.CSSProperties = { display: "grid", gap: 4, fontSize: 12, color: "var(--muted)" };
  async function enviar() {
    setEnviando(true); setErro("");
    const r = await fetch("/api/novidades", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
    const j = await r.json().catch(() => ({}));
    setEnviando(false);
    if (!r.ok) setErro(j.error ?? `Erro ${r.status}`); else feito();
  }
  return (
    <Janela titulo="Publicar novidade" fechar={fechar}>
      <div style={{ display: "grid", gap: 10 }}>
        <label style={rot}>Quem vai receber
          <select className="search" value={f.setor} onChange={(e) => setF({ ...f, setor: e.target.value })}>
            {Object.entries(SETORES).map(([k, v]) => <option key={k} value={k}>{k === "todos" ? "Todos os setores" : v}</option>)}
          </select>
        </label>
        <label style={rot}>Título (curto)<input className="search" maxLength={150} value={f.titulo} onChange={(e) => setF({ ...f, titulo: e.target.value })} /></label>
        <label style={rot}>Resumo (linguagem simples)<textarea className="search" style={{ minHeight: 120 }} value={f.resumo} onChange={(e) => setF({ ...f, resumo: e.target.value })} /></label>
        <label style={rot}>Endereço da tela (opcional, ex.: /m/financeiro/solicitacoes)<input className="search" value={f.link} onChange={(e) => setF({ ...f, link: e.target.value })} /></label>
        <p style={{ fontSize: 12, color: "var(--muted)", margin: 0 }}>A T.I. e a Diretoria recebem todas as novidades.</p>
        {erro && <div className="banner error">{erro}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" onClick={fechar}>Cancelar</button>
          <button className="btn primary" disabled={enviando || !f.titulo.trim() || !f.resumo.trim()} onClick={() => void enviar()}>{enviando ? "Publicando…" : "Publicar"}</button>
        </div>
      </div>
    </Janela>
  );
}
