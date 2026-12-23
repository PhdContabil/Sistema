"use client";

// Excedentes da Folha (ticket #1464): franquia de funcionários por cliente x processados na folha.
import { useEffect, useMemo, useState } from "react";
import { brl, th, td, campo, Aviso } from "./lote-ui";

interface Contrato {
  id: string; codigoempresa: number | null; codigocliente: number | null; nome: string;
  franquia: number; valor: number; filial: boolean; codigoestab: number | null; qtdManual: number | null; obs: string;
}
interface Linha extends Contrato { processados: number | null; origem: "questor" | "manual" | "sem_dado"; excedente: number; total: number; aviso: string | null }
interface Resultado { competencia: string; folha: string; linhas: Linha[]; total: number; falhas: number }
interface Lanc { id: string; codigocliente?: number | null; nome: string; valor: number; ok: boolean; situacao: string; mensagem: string }

const mesAtual = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 7);
const mmaaaa = (c: string) => c.split("-").reverse().join("/");
const vazio: Contrato = { id: "", codigoempresa: null, codigocliente: null, nome: "", franquia: 0, valor: 0, filial: false, codigoestab: null, qtdManual: null, obs: "" };

export default function Excedentes() {
  const [comp, setComp] = useState(mesAtual());
  const [res, setRes] = useState<Resultado | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [busca, setBusca] = useState("");
  const [soExcedente, setSoExcedente] = useState(true);
  const [edit, setEdit] = useState<Contrato | null>(null);
  const [salvando, setSalvando] = useState(false);
  const [lancando, setLancando] = useState(false);
  const [lancs, setLancs] = useState<{ simulado: boolean; resultados: Lanc[] } | null>(null);
  const [confirmar, setConfirmar] = useState(false);

  async function lancar(simular: boolean) {
    setLancando(true); setErro(null); setConfirmar(false);
    try {
      const r = await fetch("/api/financeiro/excedentes", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ competencia: comp, simular }) });
      const j = await r.json();
      if (!r.ok) { setErro(j.error ?? "Falha ao lançar."); return; }
      setLancs(j);
    } catch { setErro("Falha de rede."); } finally { setLancando(false); }
  }

  async function carregar() {
    setCarregando(true); setErro(null);
    try {
      const r = await fetch(`/api/financeiro/excedentes?competencia=${comp}`, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) { setErro(j.error ?? "Falha ao calcular."); return; }
      setRes(j);
    } catch { setErro("Falha de rede."); } finally { setCarregando(false); }
  }
  useEffect(() => { setLancs(null); void carregar(); /* eslint-disable-next-line react-hooks/exhaustive-deps */ }, [comp]);

  const linhas = useMemo(() => {
    const b = busca.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().trim();
    return (res?.linhas ?? [])
      .filter((l) => !soExcedente || l.excedente > 0 || l.aviso)
      .filter((l) => !b || `${l.codigoempresa ?? ""} ${l.codigocliente ?? ""} ${l.nome}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(b))
      .sort((a, b2) => b2.total - a.total || a.nome.localeCompare(b2.nome));
  }, [res, busca, soExcedente]);

  async function salvar() {
    if (!edit) return;
    setSalvando(true); setErro(null);
    try {
      const r = await fetch("/api/financeiro/excedentes", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ contrato: edit }) });
      const j = await r.json();
      if (!r.ok) { setErro(j.error ?? "Falha ao salvar."); return; }
      setEdit(null); await carregar();
    } finally { setSalvando(false); }
  }
  async function excluir(id: string) {
    const r = await fetch(`/api/financeiro/excedentes?id=${encodeURIComponent(id)}`, { method: "DELETE" });
    if (!r.ok) { const j = await r.json().catch(() => ({})); setErro(j.error ?? "Falha ao excluir."); return; }
    setEdit(null); await carregar();
  }

  function csv() {
    if (!res) return;
    const cab = ["Cod Financeiro", "Cod Questor", "Cliente", "Franquia", "Processados", "Origem", "Valor unit.", "Excedente", "Total", "Aviso"];
    const rows = res.linhas.map((l) => [l.codigocliente ?? "", l.codigoempresa ?? "", l.nome, l.franquia, l.processados ?? "", l.origem, String(l.valor).replace(".", ","), l.excedente, String(l.total).replace(".", ","), l.aviso ?? ""]);
    const txt = [cab, ...rows].map((r) => r.map((c) => `"${String(c).replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff" + txt], { type: "text/csv;charset=utf-8" }));
    a.download = `excedentes_${comp}.csv`; a.click();
  }

  const comExc = (res?.linhas ?? []).filter((l) => l.excedente > 0).length;
  const comAviso = (res?.linhas ?? []).filter((l) => l.aviso).length;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <p style={{ fontSize: 13, color: "var(--muted)", margin: 0 }}>
        Escolha a competência da folha. Excedente = empregados no cálculo mensal (sem pró-labore e sem estagiário) − franquia do contrato, × valor por excedente.
        “Lançar no faturamento” lança o serviço 59 (Excedentes) com essa competência; ele entra no boleto do mês seguinte. Quem já tem o 59 lançado no mês é pulado.
        Os processados vêm do cálculo Mensal do Questor, por estabelecimento (matriz e filial separadas).
      </p>
      <div style={{ display: "flex", gap: 8, alignItems: "flex-end", flexWrap: "wrap" }}>
        <label style={campo}>Competência da folha<input type="month" className="search" value={comp} onChange={(e) => setComp(e.target.value)} /></label>
        <label style={{ ...campo, flex: 1, minWidth: 200 }}>Buscar<input className="search" placeholder="Código ou nome" value={busca} onChange={(e) => setBusca(e.target.value)} /></label>
        <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}><input type="checkbox" checked={soExcedente} onChange={(e) => setSoExcedente(e.target.checked)} />Só com excedente ou aviso</label>
        <button className="btn" onClick={carregar} disabled={carregando}>{carregando ? "Consultando o Questor…" : "Recalcular"}</button>
        <button className="btn" onClick={csv} disabled={!res}>↓ CSV</button>
        <button className="btn" onClick={() => setEdit({ ...vazio })}>+ Cliente</button>
        <button className="btn" onClick={() => lancar(true)} disabled={lancando || !res}>{lancando ? "Processando…" : "Simular lançamento"}</button>
        {confirmar
          ? <button className="btn primary" style={{ background: "#dc2626", borderColor: "#dc2626" }} onClick={() => lancar(false)} disabled={lancando}>Confirmar lançamento no Questor</button>
          : <button className="btn primary" onClick={() => setConfirmar(true)} disabled={lancando || !res}>Lançar no faturamento</button>}
      </div>
      <Aviso erro={erro ?? undefined} />
      {lancs && (
        <div className="card" style={{ padding: 12 }}>
          <b>{lancs.simulado ? "Simulação (nada gravado)" : "Lançamento no Questor"}</b>
          {" · "}{lancs.resultados.filter((r) => r.situacao === (lancs.simulado ? "simulado" : "lancado")).length} {lancs.simulado ? "seriam lançados" : "lançados"}
          {" · "}{lancs.resultados.filter((r) => r.situacao === "ja_lancado").length} já lançados
          {" · "}{lancs.resultados.filter((r) => !r.ok).length} com problema
          <div style={{ maxHeight: 220, overflowY: "auto", marginTop: 8, fontSize: 12 }}>
            {lancs.resultados.map((r) => (
              <div key={r.id} style={{ color: r.ok ? (r.situacao === "ja_lancado" ? "var(--muted)" : "inherit") : "#dc2626" }}>
                {r.ok ? (r.situacao === "ja_lancado" ? "• " : "✓ ") : "✗ "}{r.codigocliente ? `${r.codigocliente} - ` : ""}{r.nome} · {brl(r.valor)} · {r.mensagem}
              </div>
            ))}
          </div>
        </div>
      )}
      {res && (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          {[["Folha", mmaaaa(res.folha)], ["Clientes no controle", String(res.linhas.length)], ["Com excedente", String(comExc)], ["Com aviso", String(comAviso)], ["Total de excedentes", brl(res.total)]].map(([k, v]) => (
            <div key={k} className="card" style={{ padding: "8px 14px", minWidth: 130 }}>
              <div style={{ fontSize: 11, color: "var(--muted)", textTransform: "uppercase" }}>{k}</div>
              <div style={{ fontSize: 20, fontWeight: 600 }}>{v}</div>
            </div>
          ))}
        </div>
      )}
      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead><tr>
            <th style={th}>Cód. financeiro · Cliente</th><th style={{ ...th, textAlign: "right" }}>Franquia</th><th style={{ ...th, textAlign: "right" }}>Processados</th>
            <th style={{ ...th, textAlign: "right" }}>Valor unit.</th><th style={{ ...th, textAlign: "right" }}>Excedente</th><th style={{ ...th, textAlign: "right" }}>Total</th><th style={th}>Aviso</th><th style={th}></th>
          </tr></thead>
          <tbody>
            {linhas.map((l) => (
              <tr key={l.id}>
                <td style={td}><b title="Código financeiro">{l.codigocliente ?? "—"}</b> {l.nome}{l.codigoempresa ? <span style={{ color: "var(--muted)", fontSize: 11 }}> · Questor {l.codigoempresa}{l.codigoestab ? `-${l.codigoestab}` : ""}</span> : null}</td>
                <td style={{ ...td, textAlign: "right" }}>{l.franquia}</td>
                <td style={{ ...td, textAlign: "right" }}>{l.processados ?? "—"}{l.origem === "manual" ? <span title="informado à mão" style={{ color: "var(--muted)" }}> ✎</span> : null}</td>
                <td style={{ ...td, textAlign: "right" }}>{brl(l.valor)}</td>
                <td style={{ ...td, textAlign: "right", fontWeight: l.excedente ? 600 : 400 }}>{l.excedente}</td>
                <td style={{ ...td, textAlign: "right", fontWeight: l.total ? 600 : 400 }}>{brl(l.total)}</td>
                <td style={{ ...td, color: "#d97706", fontSize: 12 }}>{l.aviso ?? ""}</td>
                <td style={td}><button className="btn" onClick={() => setEdit({ ...l })}>Editar</button></td>
              </tr>
            ))}
            {!linhas.length && <tr><td style={td} colSpan={8}>{carregando ? "Consultando…" : "Nada para mostrar."}</td></tr>}
          </tbody>
        </table>
      </div>

      {edit && (
        <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 50 }} onClick={() => setEdit(null)}>
          <div className="card" style={{ padding: 20, width: 460, display: "flex", flexDirection: "column", gap: 10 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ margin: 0 }}>{edit.id ? "Editar cliente" : "Novo cliente no controle"}</h3>
            <label style={campo}>Nome<input className="search" value={edit.nome} onChange={(e) => setEdit({ ...edit, nome: e.target.value })} /></label>
            <div style={{ display: "flex", gap: 8 }}>
              <label style={{ ...campo, flex: 1 }}>Cód. Questor<input className="search" inputMode="numeric" value={edit.codigoempresa ?? ""} onChange={(e) => setEdit({ ...edit, codigoempresa: e.target.value ? Number(e.target.value) : null })} /></label>
              <label style={{ ...campo, flex: 1 }}>Cód. financeiro<input className="search" inputMode="numeric" value={edit.codigocliente ?? ""} onChange={(e) => setEdit({ ...edit, codigocliente: e.target.value ? Number(e.target.value) : null })} /></label>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <label style={{ ...campo, flex: 1 }}>Franquia (func.)<input className="search" inputMode="numeric" value={edit.franquia} onChange={(e) => setEdit({ ...edit, franquia: Number(e.target.value) || 0 })} /></label>
              <label style={{ ...campo, flex: 1 }}>Valor por excedente<input className="search" inputMode="decimal" value={edit.valor} onChange={(e) => setEdit({ ...edit, valor: Number(e.target.value.replace(",", ".")) || 0 })} /></label>
            </div>
            <label style={campo}>Estabelecimento (1 = matriz; vazio = soma todos)<input className="search" inputMode="numeric" value={edit.codigoestab ?? ""} onChange={(e) => setEdit({ ...edit, codigoestab: e.target.value ? Number(e.target.value) : null })} /></label>
            <label style={campo}>Quantidade à mão (só filial ou exceção)<input className="search" inputMode="numeric" placeholder="vazio = pega do Questor" value={edit.qtdManual ?? ""} onChange={(e) => setEdit({ ...edit, qtdManual: e.target.value === "" ? null : Number(e.target.value) })} /></label>
            <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 13 }}><input type="checkbox" checked={edit.filial} onChange={(e) => setEdit({ ...edit, filial: e.target.checked })} />É filial</label>
            <label style={campo}>Observação<input className="search" value={edit.obs} onChange={(e) => setEdit({ ...edit, obs: e.target.value })} /></label>
            <div style={{ display: "flex", gap: 8, justifyContent: "space-between" }}>
              {edit.id ? <button className="btn" onClick={() => excluir(edit.id)}>Tirar do controle</button> : <span />}
              <div style={{ display: "flex", gap: 8 }}>
                <button className="btn" onClick={() => setEdit(null)}>Cancelar</button>
                <button className="btn primary" onClick={salvar} disabled={salvando}>{salvando ? "Salvando…" : "Salvar"}</button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
