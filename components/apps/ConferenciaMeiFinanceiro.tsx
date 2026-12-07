"use client";

import { useEffect, useMemo, useState } from "react";

type Div = {
  chave: string; tipo: string; cod: number; nome: string; salaoCadastro: string; pagador: string; valor: number; detalhe: string;
  situacao: "pendente" | "ajustado" | "justificado"; nota: string | null; tratado_por: string | null; tratado_em: string | null;
};
type Resp = {
  competencia: string; edita: boolean; tipos: Record<string, { nome: string; explica: string }>;
  carteiraAtiva: number; cobrados: number; ok: boolean; ok_por: string | null; ok_em: string | null; obs: string | null;
  divergencias: Div[]; error?: string;
};

const SIT: Record<Div["situacao"], { nome: string; cor: string }> = {
  pendente: { nome: "Pendente", cor: "#e0a03a" },
  ajustado: { nome: "Ajustado", cor: "#2fa66a" },
  justificado: { nome: "Justificado", cor: "#5b8def" },
};
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataHora = (s: string | null) => (s ? new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "");
const nomeEmail = (e: string | null) => (e ? e.split("@")[0] : "");
const hojeComp = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 7);

/** modo "mei": setor MEI trata e dá o OK. modo "financeiro": espelho só leitura. */
export default function ConferenciaMeiFinanceiro({ modo }: { modo: "mei" | "financeiro" }) {
  const [comp, setComp] = useState(hojeComp());
  const [d, setD] = useState<Resp | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [filtroTipo, setFiltroTipo] = useState("todos");
  const [filtroSit, setFiltroSit] = useState("todos");
  const [msg, setMsg] = useState("");

  async function carregar() {
    setCarregando(true); setMsg("");
    try {
      const r = await fetch(`/api/mei/conferencia-financeiro?competencia=${comp}`, { cache: "no-store" });
      setD(await r.json());
    } catch { setMsg("Não foi possível carregar a conferência."); }
    setCarregando(false);
  }
  useEffect(() => { void carregar(); }, [comp]); // eslint-disable-line react-hooks/exhaustive-deps

  const podeEditar = modo === "mei" && !!d?.edita && !d?.ok;
  const lista = useMemo(() => (d?.divergencias ?? []).filter((x) =>
    (filtroTipo === "todos" || x.tipo === filtroTipo) && (filtroSit === "todos" || x.situacao === filtroSit)), [d, filtroTipo, filtroSit]);
  const pendentes = (d?.divergencias ?? []).filter((x) => x.situacao === "pendente").length;
  const porTipo = useMemo(() => {
    const m: Record<string, number> = {};
    for (const x of d?.divergencias ?? []) m[x.tipo] = (m[x.tipo] ?? 0) + 1;
    return m;
  }, [d]);

  async function post(body: object) {
    setMsg("");
    const r = await fetch("/api/mei/conferencia-financeiro", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ competencia: comp, ...body }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg(j.error ?? "Erro ao salvar."); return false; }
    return true;
  }
  async function tratar(x: Div, situacao: Div["situacao"]) {
    let obs = x.nota ?? "";
    if (situacao !== "pendente") {
      const t = window.prompt(situacao === "justificado" ? "Justificativa (obrigatória):" : "Observação (opcional):", obs);
      if (t === null) return;
      if (situacao === "justificado" && !t.trim()) { setMsg("Informe a justificativa."); return; }
      obs = t;
    }
    if (await post({ chave: x.chave, situacao, obs })) void carregar();
  }
  async function darOk(ok: boolean) {
    if (ok && pendentes > 0 && !window.confirm(`Ainda há ${pendentes} item(ns) pendente(s). Dar o OK mesmo assim?`)) return;
    const obs = ok ? window.prompt("Observação para o Financeiro (opcional):", "") : "";
    if (ok && obs === null) return;
    if (await post({ ok, obs })) void carregar();
  }

  const card: React.CSSProperties = { border: "1px solid var(--line, #2a3756)", borderRadius: 12, padding: 14, display: "flex", flexDirection: "column", gap: 4 };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <label style={{ fontSize: 13 }}>Competência <input type="month" className="search" value={comp} onChange={(e) => setComp(e.target.value)} style={{ marginLeft: 6 }} /></label>
        <button className="btn" onClick={() => void carregar()} disabled={carregando}>{carregando ? "Carregando…" : "Atualizar"}</button>
        {modo === "mei" && d?.edita && (d.ok
          ? <button className="btn" onClick={() => void darOk(false)}>Retirar OK</button>
          : <button className="btn primary" onClick={() => void darOk(true)}>Dar OK da competência</button>)}
        {msg && <span style={{ color: "#e0645c", fontSize: 13 }}>{msg}</span>}
      </div>

      {d?.error && <p style={{ color: "#e0645c" }}>{d.error}</p>}
      {d && !d.error && (
        <>
          <div style={{ ...card, flexDirection: "row", alignItems: "center", gap: 12, borderColor: d.ok ? "#2fa66a" : "#e0a03a" }}>
            <strong style={{ color: d.ok ? "#2fa66a" : "#e0a03a", fontSize: 16 }}>{d.ok ? "✓ OK do setor MEI" : "Aguardando OK do setor MEI"}</strong>
            <span style={{ fontSize: 13, opacity: 0.85 }}>
              {d.ok ? `por ${nomeEmail(d.ok_por)} em ${dataHora(d.ok_em)}${d.obs ? ` — ${d.obs}` : ""}. Lista congelada no momento do OK.` : `${pendentes} item(ns) pendente(s). A lista é calculada ao vivo com os dados do Questor.`}
            </span>
          </div>

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 10 }}>
            <div style={card}><span style={{ fontSize: 12, opacity: 0.7 }}>MEIs ATIVOS NO SETOR</span><strong style={{ fontSize: 22 }}>{d.carteiraAtiva}</strong></div>
            <div style={card}><span style={{ fontSize: 12, opacity: 0.7 }}>MEIs COM MENSALIDADE</span><strong style={{ fontSize: 22 }}>{d.cobrados}</strong></div>
            {Object.entries(d.tipos).map(([k, t]) => (
              <button key={k} title={t.explica} onClick={() => setFiltroTipo(filtroTipo === k ? "todos" : k)}
                style={{ ...card, textAlign: "left", cursor: "pointer", background: filtroTipo === k ? "rgba(91,141,239,.15)" : "transparent", color: "inherit" }}>
                <span style={{ fontSize: 12, opacity: 0.7 }}>{t.nome.toUpperCase()}</span><strong style={{ fontSize: 22 }}>{porTipo[k] ?? 0}</strong>
              </button>
            ))}
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            {["todos", "pendente", "ajustado", "justificado"].map((s) => (
              <button key={s} className={`btn ${filtroSit === s ? "primary" : ""}`} onClick={() => setFiltroSit(s)}>
                {s === "todos" ? "Todas" : SIT[s as Div["situacao"]].nome}
              </button>
            ))}
            <span style={{ fontSize: 13, opacity: 0.7, alignSelf: "center" }}>{lista.length} item(ns)</span>
          </div>

          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead><tr style={{ textAlign: "left", color: "var(--muted)" }}>
                {["Divergência", "MEI", "Salão no cadastro", "Quem paga", "Valor", "Detalhe", "Situação", ...(podeEditar ? ["Tratar"] : [])].map((h) => <th key={h} style={{ padding: "6px 8px", fontWeight: 500 }}>{h}</th>)}
              </tr></thead>
              <tbody>
                {lista.map((x) => (
                  <tr key={x.chave} style={{ borderTop: "1px solid var(--line, #2a3756)", verticalAlign: "top" }}>
                    <td style={{ padding: "6px 8px" }}>{d.tipos[x.tipo]?.nome ?? x.tipo}</td>
                    <td style={{ padding: "6px 8px" }}><b>{x.cod}</b> {x.nome}</td>
                    <td style={{ padding: "6px 8px" }}>{x.salaoCadastro}</td>
                    <td style={{ padding: "6px 8px" }}>{x.pagador}</td>
                    <td style={{ padding: "6px 8px", textAlign: "right" }}>{x.valor ? brl(x.valor) : "—"}</td>
                    <td style={{ padding: "6px 8px" }}>{x.detalhe}</td>
                    <td style={{ padding: "6px 8px" }}>
                      <span style={{ color: SIT[x.situacao].cor, fontWeight: 600 }}>{SIT[x.situacao].nome}</span>
                      {x.nota && <div style={{ opacity: 0.8 }}>{x.nota}</div>}
                      {x.tratado_por && x.situacao !== "pendente" && <div style={{ opacity: 0.6, fontSize: 11 }}>{nomeEmail(x.tratado_por)} · {dataHora(x.tratado_em)}</div>}
                    </td>
                    {podeEditar && (
                      <td style={{ padding: "6px 8px", whiteSpace: "nowrap" }}>
                        <button className="btn" onClick={() => void tratar(x, "ajustado")}>Ajustado</button>{" "}
                        <button className="btn" onClick={() => void tratar(x, "justificado")}>Justificar</button>{" "}
                        {x.situacao !== "pendente" && <button className="btn" onClick={() => void tratar(x, "pendente")}>Desfazer</button>}
                      </td>
                    )}
                  </tr>
                ))}
                {!lista.length && <tr><td colSpan={8} style={{ padding: 12, opacity: 0.7 }}>Nenhuma divergência neste filtro.</td></tr>}
              </tbody>
            </table>
          </div>
          {modo === "financeiro" && <p style={{ fontSize: 12, opacity: 0.6 }}>Tela espelho: quem trata os itens e dá o OK é o setor MEI.</p>}
        </>
      )}
    </div>
  );
}
