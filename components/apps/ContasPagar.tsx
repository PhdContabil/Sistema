"use client";

// Financeiro › Contas a Pagar: faturas lidas pelo código de barras (linha digitada/colada ou PDF do boleto).
import { useEffect, useMemo, useState } from "react";

interface Conta {
  id: number; criado_em: string; criado_por: string; fornecedor: string; descricao: string | null; categoria: string | null;
  tipo: string; linha_digitavel: string | null; banco: string | null; valor: number | null; vencimento: string | null;
  status: "a_pagar" | "paga" | "cancelada"; pago_em: string | null; pago_por: string | null; anexo: string | null; anexo_nome: string | null;
}
interface Lido { tipo: string; linha: string; banco: string | null; bancoNome: string | null; valor: number | null; vencimento: string | null; dvOk: boolean; aviso?: string }

const brl = (v: number | null) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const dt = (v: string | null) => (v ? v.slice(0, 10).split("-").reverse().join("/") : "—");
const hoje = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const emDias = (n: number) => new Date(Date.now() - 3 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);
const fmtLinha = (l: string) => l.length === 47
  ? `${l.slice(0, 5)}.${l.slice(5, 10)} ${l.slice(10, 15)}.${l.slice(15, 21)} ${l.slice(21, 26)}.${l.slice(26, 32)} ${l[32]} ${l.slice(33)}`
  : l.length === 48 ? [0, 12, 24, 36].map((i) => `${l.slice(i, i + 11)}-${l[i + 11]}`).join(" ") : l;

function situacao(c: Conta): { txt: string; cor: string } {
  if (c.status === "paga") return { txt: `Paga${c.pago_em ? ` em ${dt(c.pago_em)}` : ""}`, cor: "#16a34a" };
  if (c.status === "cancelada") return { txt: "Cancelada", cor: "#6b7280" };
  if (c.vencimento && c.vencimento < hoje()) return { txt: "Vencida", cor: "#e5484d" };
  if (c.vencimento === hoje()) return { txt: "Vence hoje", cor: "#d97706" };
  return { txt: "A pagar", cor: "#3b82f6" };
}

function Janela({ titulo, fechar, children }: { titulo: string; fechar: () => void; children: React.ReactNode }) {
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", zIndex: 1000, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "40px 16px", overflowY: "auto" }}>
      <div style={{ background: "var(--surface, var(--bg))", color: "var(--text)", border: "1px solid var(--border)", borderRadius: 12, width: "100%", maxWidth: 600, padding: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>{titulo}</h2>
          <button className="btn" onClick={fechar}>Fechar</button>
        </div>
        {children}
      </div>
    </div>
  );
}
const rot: React.CSSProperties = { display: "grid", gap: 4, fontSize: 12, color: "var(--muted)" };

function NovaFatura({ fechar, salva }: { fechar: () => void; salva: () => void }) {
  const [linha, setLinha] = useState("");
  const [lido, setLido] = useState<Lido | null>(null);
  const [f, setF] = useState({ fornecedor: "", descricao: "", categoria: "", valor: "", vencimento: "" });
  const [anexo, setAnexo] = useState<{ caminho: string; nome: string } | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; txt: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);

  function aplicar(b: Lido | null, fornecedor?: string | null) {
    setLido(b);
    if (!b) return;
    setLinha(fmtLinha(b.linha));
    setF((x) => ({ ...x, fornecedor: x.fornecedor || fornecedor || "", valor: b.valor != null ? b.valor.toFixed(2).replace(".", ",") : x.valor, vencimento: b.vencimento ?? x.vencimento }));
    setMsg(b.dvOk ? (b.aviso ? { ok: true, txt: b.aviso } : null) : { ok: false, txt: "Os números do código de barras não conferem. Confira se digitou certo." });
  }
  async function lerLinha(t: string) {
    const d = t.replace(/\D/g, "");
    if (![44, 47, 48].includes(d.length)) { setLido(null); return; }
    const r = await fetch("/api/financeiro/contas-pagar/ler", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ linha: d }) });
    const j = await r.json();
    if (!r.ok) { setMsg({ ok: false, txt: j.error }); setLido(null); return; }
    aplicar(j.boleto);
  }
  async function lerPdf(arq: File) {
    setOcupado(true); setMsg({ ok: true, txt: "Lendo o boleto…" });
    try {
      const fd = new FormData(); fd.append("arquivo", arq);
      const r = await fetch("/api/financeiro/contas-pagar/ler", { method: "POST", body: fd });
      const j = await r.json();
      if (!r.ok) { setMsg({ ok: false, txt: j.error }); return; }
      if (j.anexo) setAnexo({ caminho: j.anexo, nome: j.anexo_nome });
      if (j.boleto) { aplicar(j.boleto, j.fornecedor); if (j.boleto.dvOk && !j.boleto.aviso) setMsg({ ok: true, txt: "Boleto lido. Confira os dados abaixo." }); }
      else setMsg({ ok: false, txt: j.aviso });
    } finally { setOcupado(false); }
  }
  async function salvar() {
    if (!f.fornecedor.trim()) { setMsg({ ok: false, txt: "Informe o fornecedor." }); return; }
    setOcupado(true);
    const r = await fetch("/api/financeiro/contas-pagar", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ ...f, linha: lido?.linha ?? null, anexo: anexo?.caminho, anexo_nome: anexo?.nome }) });
    const j = await r.json(); setOcupado(false);
    if (!r.ok) { setMsg({ ok: false, txt: j.error }); return; }
    salva();
  }

  return (
    <Janela titulo="Nova fatura" fechar={fechar}>
      <div style={{ display: "grid", gap: 10 }}>
        <label style={rot}>Linha do boleto (cole, digite ou use o leitor)
          <input className="search mono" autoFocus placeholder="00000.00000 00000.000000 00000.000000 0 00000000000000" value={linha}
            onChange={(e) => { setLinha(e.target.value); void lerLinha(e.target.value); }} />
        </label>
        <div style={{ fontSize: 12, color: "var(--muted)" }}>
          ou{" "}
          <label style={{ color: "var(--accent)", cursor: "pointer" }}>envie o PDF do boleto
            <input type="file" accept="application/pdf" style={{ display: "none" }} onChange={(e) => { const a = e.target.files?.[0]; e.target.value = ""; if (a) void lerPdf(a); }} />
          </label>
          {anexo && <> · anexado: {anexo.nome}</>}
        </div>
        {msg && <div className={msg.ok ? "banner" : "banner error"}>{msg.txt}</div>}
        {lido && (
          <div style={{ fontSize: 13, border: "1px solid var(--border)", borderRadius: 8, padding: "8px 10px" }}>
            {lido.tipo === "bancario" ? `Boleto ${lido.bancoNome ?? `banco ${lido.banco}`}` : "Conta de consumo / tributo"} · valor {brl(lido.valor)} · vencimento {dt(lido.vencimento)}
          </div>
        )}
        <label style={rot}>Fornecedor *<input className="search" value={f.fornecedor} onChange={(e) => setF({ ...f, fornecedor: e.target.value })} /></label>
        <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 10 }}>
          <label style={rot}>Valor (R$)<input className="search" inputMode="decimal" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} /></label>
          <label style={rot}>Vencimento<input className="search" type="date" value={f.vencimento} onChange={(e) => setF({ ...f, vencimento: e.target.value })} /></label>
        </div>
        <label style={rot}>Categoria (ex.: Aluguel, Energia, Internet)<input className="search" value={f.categoria} onChange={(e) => setF({ ...f, categoria: e.target.value })} /></label>
        <label style={rot}>Descrição<textarea className="search" style={{ minHeight: 60 }} value={f.descricao} onChange={(e) => setF({ ...f, descricao: e.target.value })} /></label>
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" onClick={fechar}>Cancelar</button>
          <button className="btn primary" disabled={ocupado} onClick={() => void salvar()}>{ocupado ? "Aguarde…" : "Salvar fatura"}</button>
        </div>
      </div>
    </Janela>
  );
}

export default function ContasPagar() {
  const [contas, setContas] = useState<Conta[] | null>(null);
  const [erro, setErro] = useState("");
  const [filtro, setFiltro] = useState("abertas");
  const [busca, setBusca] = useState("");
  const [nova, setNova] = useState(false);
  const [copiado, setCopiado] = useState<number | null>(null);

  async function carregar() {
    const r = await fetch("/api/financeiro/contas-pagar", { cache: "no-store" });
    const j = await r.json();
    if (!r.ok) { setErro(j.error ?? `Erro ${r.status}`); setContas([]); return; }
    setContas(j.contas);
  }
  useEffect(() => { void carregar(); }, []);

  async function mudar(c: Conta, corpo: Record<string, unknown>) {
    const r = await fetch(`/api/financeiro/contas-pagar/${c.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    if (!r.ok) setErro((await r.json().catch(() => ({}))).error ?? "Falha."); else void carregar();
  }
  async function excluir(c: Conta) {
    if (!confirm(`Excluir a fatura de ${c.fornecedor} (${brl(c.valor)})? Não dá para desfazer.`)) return;
    const r = await fetch(`/api/financeiro/contas-pagar/${c.id}`, { method: "DELETE" });
    if (!r.ok) setErro((await r.json().catch(() => ({}))).error ?? "Falha."); else void carregar();
  }

  const abertas = (contas ?? []).filter((c) => c.status === "a_pagar");
  const vencidas = abertas.filter((c) => c.vencimento && c.vencimento < hoje());
  const semana = abertas.filter((c) => c.vencimento && c.vencimento >= hoje() && c.vencimento <= emDias(7));
  const soma = (l: Conta[]) => l.reduce((a, c) => a + Number(c.valor ?? 0), 0);

  const lista = useMemo(() => (contas ?? []).filter((c) => {
    if (filtro === "abertas" && c.status !== "a_pagar") return false;
    if (filtro === "vencidas" && !(c.status === "a_pagar" && c.vencimento && c.vencimento < hoje())) return false;
    if (filtro === "semana" && !(c.status === "a_pagar" && c.vencimento && c.vencimento >= hoje() && c.vencimento <= emDias(7))) return false;
    if (filtro === "pagas" && c.status !== "paga") return false;
    const q = busca.trim().toLowerCase();
    return !q || `${c.fornecedor} ${c.descricao ?? ""} ${c.categoria ?? ""} ${c.banco ?? ""}`.toLowerCase().includes(q);
  }), [contas, filtro, busca]);

  const card = (titulo: string, l: Conta[], cor: string, f: string) => (
    <button type="button" onClick={() => setFiltro(f)} className="card" style={{ textAlign: "left", cursor: "pointer", borderColor: filtro === f ? cor : undefined }}>
      <div className="k">{titulo}</div>
      <div className="v" style={{ color: cor }}>{brl(soma(l))}</div>
      <div style={{ fontSize: 12, color: "var(--muted)" }}>{l.length} fatura(s)</div>
    </button>
  );

  return (
    <>
      {erro && <div className="banner error">{erro}</div>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10, marginBottom: 12 }}>
        {card("Vencidas", vencidas, "#e5484d", "vencidas")}
        {card("Vencem em até 7 dias", semana, "#d97706", "semana")}
        {card("Total a pagar", abertas, "#3b82f6", "abertas")}
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
        <input className="search" style={{ flex: "1 1 220px", minWidth: 0 }} type="search" placeholder="Buscar por fornecedor, descrição ou categoria" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select className="search" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
          <option value="abertas">A pagar</option>
          <option value="vencidas">Vencidas</option>
          <option value="semana">Vencem em até 7 dias</option>
          <option value="pagas">Pagas</option>
          <option value="todas">Todas</option>
        </select>
        <button className="btn primary" onClick={() => setNova(true)}>+ Nova fatura</button>
      </div>
      {contas === null ? <p style={{ color: "var(--muted)" }}>Carregando…</p> : lista.length === 0 ? <p style={{ color: "var(--muted)" }}>Nenhuma fatura com esse filtro.</p> : (
        <div style={{ display: "grid", gap: 8 }}>
          {lista.map((c) => {
            const s = situacao(c);
            return (
              <div key={c.id} style={{ border: "1px solid var(--border)", borderRadius: 10, padding: "10px 12px", display: "grid", gap: 6 }}>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                  <b style={{ flex: "1 1 180px", minWidth: 0, overflowWrap: "anywhere" }}>{c.fornecedor}</b>
                  <span style={{ fontSize: 13, color: "var(--muted)" }}>vence {dt(c.vencimento)}</span>
                  <b>{brl(c.valor)}</b>
                  <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 999, border: `1px solid ${s.cor}`, color: s.cor, fontWeight: 600 }}>{s.txt}</span>
                </div>
                <div style={{ fontSize: 12, color: "var(--muted)", overflowWrap: "anywhere" }}>
                  {[c.categoria, c.banco, c.descricao].filter(Boolean).join(" · ") || "—"}
                </div>
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  {c.linha_digitavel && (
                    <button className="btn" onClick={() => { void navigator.clipboard.writeText(c.linha_digitavel!); setCopiado(c.id); setTimeout(() => setCopiado(null), 1500); }}>
                      {copiado === c.id ? "Copiado!" : "Copiar código de barras"}
                    </button>
                  )}
                  {c.anexo && <a className="btn" href={`/api/financeiro/contas-pagar/anexo?id=${c.id}`} target="_blank" rel="noreferrer">Ver boleto</a>}
                  {c.status === "a_pagar" && <button className="btn primary" onClick={() => void mudar(c, { status: "paga" })}>Marcar como paga</button>}
                  {c.status === "paga" && <button className="btn" onClick={() => void mudar(c, { status: "a_pagar" })}>Desfazer pagamento</button>}
                  {c.status === "a_pagar" && <button className="btn" onClick={() => void mudar(c, { status: "cancelada" })}>Cancelar</button>}
                  <button className="btn" style={{ color: "#e5484d", borderColor: "#e5484d" }} onClick={() => void excluir(c)}>Excluir</button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {nova && <NovaFatura fechar={() => setNova(false)} salva={() => { setNova(false); void carregar(); }} />}
    </>
  );
}
