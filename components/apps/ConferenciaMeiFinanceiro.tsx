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
// Prioridade por tipo de divergência (tag na lista e filtro).
type Prio = "urgente" | "atencao" | "verificar";
const PRIO: Record<Prio, { nome: string; cor: string; bg: string; explica: string; ordem: number }> = {
  urgente: { nome: "Urgente", cor: "#fff", bg: "#d9433b", explica: "Cliente cobrado a mais ou por MEI encerrado.", ordem: 0 },
  atencao: { nome: "Atenção", cor: "#1d1d1d", bg: "#f0b429", explica: "Receita que pode estar deixando de ser cobrada.", ordem: 1 },
  verificar: { nome: "Verificar", cor: "#fff", bg: "#5b8def", explica: "Cadastro e cobrança não batem; conferir com o salão.", ordem: 2 },
};
const PRIO_TIPO: Record<string, Prio> = {
  cobranca_encerrado: "urgente", cobranca_duplicada: "urgente",
  sem_cobranca: "atencao", cobranca_fora_carteira: "atencao",
  pagador_diferente: "verificar",
};
const prioDe = (tipo: string): Prio => PRIO_TIPO[tipo] ?? "verificar";
const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
function Tag({ p }: { p: Prio }) {
  return <span title={PRIO[p].explica} style={{ background: PRIO[p].bg, color: PRIO[p].cor, borderRadius: 999, padding: "2px 8px", fontSize: 11, fontWeight: 700, whiteSpace: "nowrap" }}>{PRIO[p].nome}</span>;
}
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataHora = (s: string | null) => (s ? new Date(s).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" }) : "");
const nomeEmail = (e: string | null) => (e ? e.split("@")[0] : "");
const hojeComp = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 7);

/** Filtro inicial ao abrir pela tela Início do Sistema MEI (cartão / tipo clicado). */
export const filtroDivergencia = { tipo: "todos" };

/** modo "mei": lista o que diverge (some quando o cadastro é corrigido). modo "financeiro": espelho só leitura. */
export default function ConferenciaMeiFinanceiro({ modo }: { modo: "mei" | "financeiro" }) {
  const [comp, setComp] = useState(hojeComp());
  const [d, setD] = useState<Resp | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [filtroTipo, setFiltroTipo] = useState(() => { const t = filtroDivergencia.tipo; filtroDivergencia.tipo = "todos"; return t; });
  const [filtroSit, setFiltroSit] = useState("todos");
  const [filtroPrio, setFiltroPrio] = useState("todos");
  const [filtroSalao, setFiltroSalao] = useState("todos");
  const [busca, setBusca] = useState("");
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

  const podeEditar = false; // tratamento item a item removido: o item some quando o cadastro é corrigido
  const comStatus = modo === "financeiro";
  const lista = useMemo(() => {
    const b = semAcento(busca.trim());
    return (d?.divergencias ?? []).filter((x) =>
      (filtroTipo === "todos" || x.tipo === filtroTipo) && (filtroSit === "todos" || x.situacao === filtroSit)
      && (filtroPrio === "todos" || prioDe(x.tipo) === filtroPrio)
      && (filtroSalao === "todos" || x.salaoCadastro === filtroSalao)
      && (!b || semAcento(`${x.cod} ${x.nome} ${x.salaoCadastro} ${x.pagador} ${x.detalhe} ${x.nota ?? ""}`).includes(b)))
      .sort((a, c) => (a.situacao === "pendente" ? 0 : 1) - (c.situacao === "pendente" ? 0 : 1)
        || PRIO[prioDe(a.tipo)].ordem - PRIO[prioDe(c.tipo)].ordem || a.nome.localeCompare(c.nome));
  }, [d, filtroTipo, filtroSit, filtroPrio, filtroSalao, busca]);
  const saloes = useMemo(() => [...new Set((d?.divergencias ?? []).map((x) => x.salaoCadastro).filter((x) => x && x !== "—"))].sort(), [d]);
  const porPrio = useMemo(() => {
    const m: Record<string, number> = {};
    for (const x of d?.divergencias ?? []) if (x.situacao === "pendente") m[prioDe(x.tipo)] = (m[prioDe(x.tipo)] ?? 0) + 1;
    return m;
  }, [d]);
  const limpar = () => { setFiltroTipo("todos"); setFiltroSit("todos"); setFiltroPrio("todos"); setFiltroSalao("todos"); setBusca(""); };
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

  const nomeMes = (c: string) => { const [a, m] = c.split("-").map(Number); return new Date(a, m - 1, 1).toLocaleDateString("pt-BR", { month: "long", year: "numeric" }); };
  const meisComProblema = new Set((d?.divergencias ?? []).map((x) => x.cod)).size;
  const filtrando = filtroTipo !== "todos" || filtroPrio !== "todos" || filtroSalao !== "todos" || !!busca || filtroSit !== "todos";
  const chip = (ativo: boolean): React.CSSProperties => ({
    display: "inline-flex", alignItems: "center", gap: 8, padding: "6px 12px", borderRadius: 999, cursor: "pointer", fontSize: 13, color: "inherit",
    border: ativo ? "1px solid #5b8def" : "1px solid var(--line, #2a3756)", background: ativo ? "rgba(91,141,239,.18)" : "transparent",
  });

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Cabeçalho: o que é e de quando são os dados */}
      <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", justifyContent: "space-between" }}>
        <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
          <strong style={{ fontSize: 16 }}>
            {d && !d.error ? `${meisComProblema} MEI${meisComProblema === 1 ? "" : "s"} com divergência entre o cadastro e o Financeiro` : "Divergências entre o cadastro MEI e o Financeiro"}
          </strong>
          <span style={{ fontSize: 12, opacity: 0.7 }}>
            {modo === "mei"
              ? "Situação de agora: compara a carteira do setor MEI com as mensalidades ativas no Questor Financeiro. Corrigiu o cadastro? O MEI sai da lista ao atualizar."
              : `Mês de referência da conferência: ${nomeMes(comp)}${d?.ok ? " (lista congelada no OK do setor MEI)" : " (dados de agora do Questor)"}.`}
          </span>
        </div>
        <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
          {modo === "financeiro" && (
            <label style={{ fontSize: 13, display: "flex", alignItems: "center", gap: 6 }}>Mês de referência
              <input type="month" className="search" value={comp} onChange={(e) => setComp(e.target.value)} />
            </label>
          )}
          <button className="btn" onClick={() => void carregar()} disabled={carregando}>{carregando ? "Atualizando…" : "Atualizar"}</button>
        </div>
      </div>
      {msg && <span style={{ color: "#e0645c", fontSize: 13 }}>{msg}</span>}

      {d?.error && <p style={{ color: "#e0645c" }}>{d.error}</p>}
      {d && !d.error && (
        <>
          {comStatus && <div style={{ ...card, flexDirection: "row", alignItems: "center", gap: 12, borderColor: d.ok ? "#2fa66a" : "#e0a03a" }}>
            <strong style={{ color: d.ok ? "#2fa66a" : "#e0a03a", fontSize: 15 }}>{d.ok ? "✓ OK do setor MEI" : "Sem OK do setor MEI neste mês"}</strong>
            {d.ok && <span style={{ fontSize: 13, opacity: 0.85 }}>por {nomeEmail(d.ok_por)} em {dataHora(d.ok_em)}{d.obs ? ` — ${d.obs}` : ""}</span>}
          </div>}

          {/* Um filtro por tipo de problema, com a prioridade na cor */}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button style={chip(filtroTipo === "todos")} onClick={() => setFiltroTipo("todos")}>Todos <b>{d.divergencias.length}</b></button>
            {Object.entries(d.tipos).filter(([k]) => porTipo[k]).sort((x, y) => PRIO[prioDe(x[0])].ordem - PRIO[prioDe(y[0])].ordem).map(([k, t]) => (
              <button key={k} title={t.explica} style={chip(filtroTipo === k)} onClick={() => setFiltroTipo(filtroTipo === k ? "todos" : k)}>
                <span style={{ width: 8, height: 8, borderRadius: 999, background: PRIO[prioDe(k)].bg }} />
                {t.nome} <b>{porTipo[k]}</b>
              </button>
            ))}
          </div>

          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <input className="search" style={{ flex: "1 1 280px" }} placeholder="Buscar MEI, código, salão ou quem paga…" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <select className="search" style={{ flex: "0 1 300px" }} value={filtroSalao} onChange={(e) => setFiltroSalao(e.target.value)}>
              <option value="todos">Todos os salões</option>
              {saloes.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            {comStatus && (
              <select className="search" style={{ flex: "0 0 auto" }} value={filtroSit} onChange={(e) => setFiltroSit(e.target.value)}>
                <option value="todos">Todas as situações</option>
                {(["pendente", "ajustado", "justificado"] as const).map((x) => <option key={x} value={x}>{SIT[x].nome}</option>)}
              </select>
            )}
            {filtrando && <button className="btn" onClick={limpar}>Limpar</button>}
            <span style={{ fontSize: 12, opacity: 0.7 }}>{lista.length} de {d.divergencias.length}</span>
          </div>
          <div style={{ display: "flex", gap: 14, fontSize: 12, opacity: 0.8 }}>
            {(Object.keys(PRIO) as Prio[]).map((p) => (
              <span key={p} title={PRIO[p].explica} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                <span style={{ width: 8, height: 8, borderRadius: 999, background: PRIO[p].bg }} />{PRIO[p].nome}: {PRIO[p].explica}
              </span>
            ))}
          </div>

          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead><tr style={{ textAlign: "left", color: "var(--muted)" }}>
                {["", "MEI", "Problema", "Salão no cadastro → quem paga", "Valor", ...(comStatus ? ["Situação"] : []), ...(podeEditar ? ["Tratar"] : [])].map((h) => <th key={h} style={{ padding: "6px 8px", fontWeight: 500 }}>{h}</th>)}
              </tr></thead>
              <tbody>
                {lista.map((x) => (
                  <tr key={x.chave} style={{ borderTop: "1px solid var(--line, #2a3756)", verticalAlign: "top" }}>
                    <td style={{ padding: "8px" }}><Tag p={prioDe(x.tipo)} /></td>
                    <td style={{ padding: "8px" }}><b>{x.cod}</b> {x.nome}</td>
                    <td style={{ padding: "8px" }}><div style={{ fontWeight: 600 }}>{d.tipos[x.tipo]?.nome ?? x.tipo}</div><div style={{ opacity: 0.7, fontSize: 12 }}>{x.detalhe}</div></td>
                    <td style={{ padding: "8px", fontSize: 12 }}><div>{x.salaoCadastro}</div><div style={{ opacity: 0.7 }}>→ {x.pagador}</div></td>
                    <td style={{ padding: "8px", textAlign: "right", whiteSpace: "nowrap" }}>{x.valor ? brl(x.valor) : "—"}</td>
                    {comStatus && <td style={{ padding: "6px 8px" }}>
                      <span style={{ color: SIT[x.situacao].cor, fontWeight: 600 }}>{SIT[x.situacao].nome}</span>
                      {x.nota && <div style={{ opacity: 0.8 }}>{x.nota}</div>}
                      {x.tratado_por && x.situacao !== "pendente" && <div style={{ opacity: 0.6, fontSize: 11 }}>{nomeEmail(x.tratado_por)} · {dataHora(x.tratado_em)}</div>}
                    </td>}
                    {podeEditar && (
                      <td style={{ padding: "6px 8px", whiteSpace: "nowrap" }}>
                        <button className="btn" onClick={() => void tratar(x, "ajustado")}>Ajustado</button>{" "}
                        <button className="btn" onClick={() => void tratar(x, "justificado")}>Justificar</button>{" "}
                        {x.situacao !== "pendente" && <button className="btn" onClick={() => void tratar(x, "pendente")}>Desfazer</button>}
                      </td>
                    )}
                  </tr>
                ))}
                {!lista.length && <tr><td colSpan={7} style={{ padding: 12, opacity: 0.7 }}>Nenhuma divergência neste filtro.</td></tr>}
              </tbody>
            </table>
          </div>
          {modo === "financeiro" && <p style={{ fontSize: 12, opacity: 0.6 }}>Tela espelho: quem trata os itens e dá o OK é o setor MEI.</p>}
        </>
      )}
    </div>
  );
}
