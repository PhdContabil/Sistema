"use client";
// Financeiro › Reajuste de Honorários: aplica o reajuste anual em lote nos serviços fixos
// (encerra a linha antiga no mês anterior e cria a nova com o valor reajustado a partir da competência escolhida).
import { useMemo, useState } from "react";
import { api, Aviso, brl, campo, dt, ESCRITORIOS, td, th } from "./lote-ui";

interface Linha { id: string; codigocliente: number; cliente: string; codigoservico: number; descricao: string; valor_atual: number; valor_novo: number; vigente_desde: string; ultimo_reajuste?: string | null; alerta?: string | null }
const num = (s: string) => Number(String(s).replace(/\./g, "").replace(",", ".")) || 0;

export default function ReajusteHonorarios() {
  const [pct, setPct] = useState("5,00");
  const [inicio, setInicio] = useState(`${new Date().getFullYear() + 1}-01`);
  const [esc, setEsc] = useState(1);
  const [servico, setServico] = useState("");
  const [lista, setLista] = useState<Linha[] | null>(null);
  const [novo, setNovo] = useState<Record<string, string>>({});
  const [fora, setFora] = useState<Set<string>>(new Set());
  const [busca, setBusca] = useState("");
  const [erro, setErro] = useState<{ t?: string; ag?: boolean }>({});
  const [ocupado, setOcupado] = useState(false);
  const [sim, setSim] = useState<Record<string, unknown> | null>(null);
  const [msg, setMsg] = useState("");

  async function previa() {
    setOcupado(true); setSim(null); setMsg("");
    const j = await api<{ dados?: Linha[] }>("reajuste-previa", { query: { percentual: num(pct), competencia_inicio: inicio, escritorio: esc, ...(servico ? { servico } : {}) } });
    setOcupado(false);
    if (j.error) { setErro({ t: j.error, ag: j.aguardandoApi }); setLista(null); return; }
    setErro({}); const d = j.dados ?? []; setLista(d); setNovo({}); setFora(new Set(d.filter((l) => l.alerta).map((l) => l.id)));
  }
  const valorNovo = (l: Linha) => (novo[l.id] !== undefined ? num(novo[l.id]) : l.valor_novo);
  const vis = useMemo(() => (lista ?? []).filter((l) => { const b = busca.trim().toLowerCase(); return !b || l.cliente.toLowerCase().includes(b) || String(l.codigocliente) === b || l.descricao.toLowerCase().includes(b); }), [lista, busca]);
  const aplicar = (lista ?? []).filter((l) => !fora.has(l.id));
  const totAntes = aplicar.reduce((s, l) => s + l.valor_atual, 0), totDepois = aplicar.reduce((s, l) => s + valorNovo(l), 0);

  async function enviar(simular: boolean) {
    if (!simular && !window.confirm(`Aplicar o reajuste em ${aplicar.length} serviço(s) a partir de ${inicio.split("-").reverse().join("/")}? Mensal passa de ${brl(totAntes)} para ${brl(totDepois)}.`)) return;
    setOcupado(true); setMsg("");
    const j = await api<Record<string, unknown>>("reajuste-aplicar", { query: { escritorio: esc }, corpo: { competencia_inicio: inicio, itens: aplicar.map((l) => ({ id: l.id, valor_novo: valorNovo(l) })), simular } });
    setOcupado(false);
    if (j.error) { setErro({ t: j.error, ag: j.aguardandoApi }); return; }
    setErro({}); setSim(simular ? j : null);
    if (!simular) { setMsg(`Reajuste aplicado em ${aplicar.length} serviço(s).`); void previa(); }
  }

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ fontSize: 13, opacity: 0.8 }}>Para cada serviço fixo vigente, encerra a linha atual no mês anterior ao início e cria a nova com o valor reajustado (como é feito à mão no FIN). Dá para ajustar o valor de cada um ou tirar da lista antes de aplicar.</div>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
        <label style={campo}>Reajuste (%)<input className="search" style={{ width: 90 }} inputMode="decimal" value={pct} onChange={(e) => setPct(e.target.value)} /></label>
        <label style={campo}>A partir da competência<input className="search" type="month" value={inicio} onChange={(e) => setInicio(e.target.value)} /></label>
        <label style={campo}>Escritório<select className="search" value={esc} onChange={(e) => setEsc(Number(e.target.value))}>{ESCRITORIOS.map((e) => <option key={e.v} value={e.v}>{e.n}</option>)}</select></label>
        <label style={campo}>Só o serviço (código, opcional)<input className="search" style={{ width: 120 }} value={servico} onChange={(e) => setServico(e.target.value.replace(/\D/g, ""))} /></label>
        <button className="btn primary" disabled={ocupado} onClick={() => void previa()}>{ocupado ? "Carregando…" : "Carregar prévia"}</button>
      </div>
      <Aviso erro={erro.t} aguardando={erro.ag} />
      {msg && <div className="banner" style={{ fontSize: 13 }}>{msg}</div>}
      {lista && (<>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}>
          <input className="search" placeholder="Buscar cliente ou serviço" value={busca} onChange={(e) => setBusca(e.target.value)} style={{ width: 260 }} />
          <span>{lista.length} serviço(s) · {fora.size} fora do reajuste</span>
        </div>
        <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead><tr><th style={th}>Aplicar</th>{["Cliente", "Serviço", "Vigente desde", "Último reajuste", "Valor atual", "Valor novo", ""].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
          <tbody>{vis.map((l) => (
            <tr key={l.id} style={{ opacity: fora.has(l.id) ? 0.5 : 1 }}>
              <td style={td}><input type="checkbox" checked={!fora.has(l.id)} onChange={(e) => { const n = new Set(fora); if (e.target.checked) n.delete(l.id); else n.add(l.id); setFora(n); setSim(null); }} /></td>
              <td style={td}><b>{l.codigocliente}</b> {l.cliente}</td><td style={td}>{l.codigoservico} · {l.descricao}</td>
              <td style={td}>{dt(l.vigente_desde)}</td><td style={td}>{dt(l.ultimo_reajuste)}</td>
              <td style={{ ...td, textAlign: "right" }}>{brl(l.valor_atual)}</td>
              <td style={td}><input className="search" style={{ width: 110, textAlign: "right" }} inputMode="decimal" value={novo[l.id] ?? l.valor_novo.toFixed(2).replace(".", ",")} onChange={(e) => { setNovo({ ...novo, [l.id]: e.target.value }); setSim(null); }} /></td>
              <td style={{ ...td, color: "#d97706", fontSize: 12 }}>{l.alerta ?? ""}</td>
            </tr>))}
            {!vis.length && <tr><td style={td} colSpan={8}>Nenhum serviço fixo vigente.</td></tr>}</tbody>
        </table></div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "flex-end", flexWrap: "wrap" }}>
          <span style={{ fontSize: 13 }}>{aplicar.length} serviço(s) · mensal {brl(totAntes)} → <b>{brl(totDepois)}</b> (+{brl(totDepois - totAntes)})</span>
          <button className="btn" disabled={ocupado || !aplicar.length} onClick={() => void enviar(true)}>Simular</button>
          <button className="btn primary" disabled={ocupado || !sim} title={sim ? "" : "Simule primeiro"} onClick={() => void enviar(false)}>Aplicar reajuste</button>
        </div>
        {sim && <div className="banner" style={{ fontSize: 13 }}>Simulação OK: {String(sim.encerradas ?? aplicar.length)} linha(s) encerrada(s) e {String(sim.criadas ?? aplicar.length)} criada(s).{((sim.avisos as string[]) ?? []).map((a) => <div key={a}>• {a}</div>)}</div>}
      </>)}
    </div>
  );
}
