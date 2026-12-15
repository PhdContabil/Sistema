"use client";
// Financeiro › Faturamento em lote: gera de uma vez as notas REC + boletos das mensalidades da competência.
import { useMemo, useState } from "react";
import { api, Aviso, brl, campo, dt, ESCRITORIOS, td, th } from "./lote-ui";

interface Item { tipo: "fixo" | "variavel"; descricao: string; valor: number }
interface Cliente { codigocliente: number; nome: string; itens: Item[]; total: number; vencimento: string; ja_faturado?: boolean; documento?: string | null; alerta?: string | null }
interface Res { codigocliente: number; ok: boolean; documento?: string; valor?: number; erro?: string }
const proxMes = () => { const d = new Date(); d.setMonth(d.getMonth() + 1); return d.toISOString().slice(0, 7); };

export default function FaturamentoLote() {
  const [comp, setComp] = useState(new Date().toISOString().slice(0, 7));
  const [esc, setEsc] = useState(1);
  const [venc, setVenc] = useState(""); // vazio = dia de vencimento do cadastro de cada cliente
  const [lista, setLista] = useState<Cliente[] | null>(null);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [busca, setBusca] = useState("");
  const [aberto, setAberto] = useState<number | null>(null);
  const [erro, setErro] = useState<{ t?: string; ag?: boolean }>({});
  const [ocupado, setOcupado] = useState(false);
  const [simOk, setSimOk] = useState(false);
  const [res, setRes] = useState<Res[]>([]);
  const [prog, setProg] = useState("");

  async function previa() {
    setOcupado(true); setRes([]); setSimOk(false); setProg("");
    const j = await api<{ dados?: Cliente[] }>("lote-previa", { query: { competencia: comp, escritorio: esc } });
    setOcupado(false);
    if (j.error) { setErro({ t: j.error, ag: j.aguardandoApi }); setLista(null); return; }
    setErro({}); const d = j.dados ?? []; setLista(d); setSel(new Set(d.filter((c) => !c.ja_faturado && !c.alerta).map((c) => c.codigocliente)));
  }
  const vis = useMemo(() => (lista ?? []).filter((c) => { const b = busca.trim().toLowerCase(); return !b || c.nome.toLowerCase().includes(b) || String(c.codigocliente) === b; }), [lista, busca]);
  const marcados = (lista ?? []).filter((c) => sel.has(c.codigocliente));
  const total = marcados.reduce((s, c) => s + c.total, 0);

  async function faturar(simular: boolean) {
    if (!simular && !window.confirm(`Faturar ${marcados.length} cliente(s) da competência ${comp.split("-").reverse().join("/")}, total ${brl(total)}? Serão geradas as notas REC, os títulos e os boletos.`)) return;
    setOcupado(true); setRes([]); setErro({});
    const lotes: number[][] = []; const cods = marcados.map((c) => c.codigocliente);
    for (let i = 0; i < cods.length; i += 25) lotes.push(cods.slice(i, i + 25));
    const todos: Res[] = [];
    for (const [i, l] of lotes.entries()) {
      setProg(`${simular ? "Simulando" : "Faturando"} lote ${i + 1} de ${lotes.length}…`);
      const j = await api<{ resultados?: Res[] }>("lote-faturar", { query: { escritorio: esc }, corpo: { competencia: comp, clientes: l, ...(venc ? { vencimento: venc } : {}), simular } });
      if (j.error) { setErro({ t: j.error, ag: j.aguardandoApi }); break; }
      todos.push(...(j.resultados ?? [])); setRes([...todos]);
    }
    setProg(""); setOcupado(false);
    if (simular && todos.length) setSimOk(true);
    if (!simular) { setSimOk(false); void previa(); }
  }
  const resDe = (c: number) => res.find((r) => r.codigocliente === c);

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ fontSize: 13, opacity: 0.8 }}>Monta a lista de quem tem mensalidade (serviços fixos vigentes) e lançamentos variáveis na competência e ainda não foi faturado. Confira, desmarque quem não deve entrar, simule e fature.</div>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
        <label style={campo}>Competência<input className="search" type="month" value={comp} onChange={(e) => { setComp(e.target.value); setLista(null); }} /></label>
        <label style={campo}>Escritório<select className="search" value={esc} onChange={(e) => { setEsc(Number(e.target.value)); setLista(null); }}>{ESCRITORIOS.map((e) => <option key={e.v} value={e.v}>{e.n}</option>)}</select></label>
        <label style={campo}>Vencimento (opcional)<input className="search" type="date" value={venc} onChange={(e) => { setVenc(e.target.value); setSimOk(false); }} title="Vazio = dia de vencimento do cadastro de cada cliente, no mês seguinte à competência" /></label>
        <button className="btn primary" disabled={ocupado} onClick={() => void previa()}>{ocupado && !prog ? "Carregando…" : "Carregar prévia"}</button>
        <button className="btn" style={{ fontSize: 12 }} onClick={() => setComp(proxMes())}>Próxima competência</button>
      </div>
      <Aviso erro={erro.t} aguardando={erro.ag} />
      {lista && (<>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}>
          <input className="search" placeholder="Buscar cliente" value={busca} onChange={(e) => setBusca(e.target.value)} style={{ width: 240 }} />
          <span>{lista.length} cliente(s) · {lista.filter((c) => c.ja_faturado).length} já faturado(s) · {lista.filter((c) => c.alerta).length} com alerta</span>
        </div>
        <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead><tr><th style={th}><input type="checkbox" checked={marcados.length > 0 && marcados.length === lista.filter((c) => !c.ja_faturado).length} onChange={(e) => { setSel(new Set(e.target.checked ? lista.filter((c) => !c.ja_faturado).map((c) => c.codigocliente) : [])); setSimOk(false); }} /></th>
            {["Cliente", "Itens", "Vencimento", "Total", "Situação"].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
          <tbody>{vis.map((c) => { const r = resDe(c.codigocliente); return (
            <tr key={c.codigocliente} style={{ opacity: c.ja_faturado ? 0.55 : 1 }}>
              <td style={td}><input type="checkbox" disabled={!!c.ja_faturado} checked={sel.has(c.codigocliente)} onChange={(e) => { const n = new Set(sel); if (e.target.checked) n.add(c.codigocliente); else n.delete(c.codigocliente); setSel(n); setSimOk(false); }} /></td>
              <td style={td}><b>{c.codigocliente}</b> {c.nome}</td>
              <td style={td}><button className="cd-link" onClick={() => setAberto(aberto === c.codigocliente ? null : c.codigocliente)}>{c.itens.length} item(ns)</button>
                {aberto === c.codigocliente && <div style={{ fontSize: 12, marginTop: 4 }}>{c.itens.map((i, k) => <div key={k}>{i.tipo === "fixo" ? "Mensal" : "Variável"} · {i.descricao} · {brl(i.valor)}</div>)}</div>}</td>
              <td style={td}>{dt(venc || c.vencimento)}</td>
              <td style={{ ...td, textAlign: "right" }}>{brl(c.total)}</td>
              <td style={td}>{c.ja_faturado ? `Já faturado ${c.documento ?? ""}` : r ? (r.ok ? <span style={{ color: "#16a34a" }}>{r.documento ? `${r.documento} ✓` : "OK na simulação"}</span> : <span style={{ color: "#e5484d" }}>{r.erro}</span>) : c.alerta ? <span style={{ color: "#d97706" }}>{c.alerta}</span> : "—"}</td>
            </tr>); })}
            {!vis.length && <tr><td style={td} colSpan={6}>Ninguém a faturar nesta competência.</td></tr>}</tbody>
        </table></div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "flex-end", flexWrap: "wrap" }}>
          {prog && <span style={{ fontSize: 13 }}>{prog}</span>}
          <span style={{ fontSize: 13 }}>{marcados.length} cliente(s) · <b>{brl(total)}</b></span>
          <button className="btn" disabled={ocupado || !marcados.length} onClick={() => void faturar(true)}>Simular</button>
          <button className="btn primary" disabled={ocupado || !simOk} title={simOk ? "" : "Simule primeiro"} onClick={() => void faturar(false)}>Faturar</button>
        </div>
        <div style={{ fontSize: 12, opacity: 0.7 }}>Os boletos gerados entram na próxima remessa (Financeiro › Cobrança Bancária).</div>
      </>)}
    </div>
  );
}
