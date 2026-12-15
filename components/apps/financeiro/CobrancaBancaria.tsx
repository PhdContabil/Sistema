"use client";
// Financeiro › Cobrança Bancária: remessa (envia boletos ao banco) e retorno (baixa automática dos pagos).
import { useState } from "react";
import { Abas, api, Aviso, baixarBase64, brl, campo, dt, ESCRITORIOS, lerArquivoBase64, td, th } from "./lote-ui";

interface Pendente { titulo: string; codigocliente: number; cliente: string; valor: number; vencimento: string; nosso_numero: string; ocorrencia: string; conta: number | string; conta_nome?: string }
interface LinhaRetorno { nosso_numero: string; titulo?: string | null; cliente?: string | null; ocorrencia: string; situacao: string; valor_pago?: number; juros_multa?: number; tarifa?: number; desconto?: number; data_credito?: string; motivo?: string | null }
interface Hist { id: number | string; data: string; usuario?: string; banco?: string; sequencial?: number; quantidade?: number; valor?: number; arquivo?: string; nome?: string }
const OCORRENCIA: Record<string, string> = { entrada: "Entrada (boleto novo)", alteracao_vencimento: "Alteração de vencimento", alteracao_valor: "Alteração de valor", baixa: "Pedido de baixa" };

export default function CobrancaBancaria() {
  const [aba, setAba] = useState<"remessa" | "retorno" | "historico">("remessa");
  const [esc, setEsc] = useState(1);
  const [erro, setErro] = useState<{ t?: string; ag?: boolean }>({});
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState("");
  // Remessa
  const [pend, setPend] = useState<Pendente[] | null>(null);
  const [conta, setConta] = useState<string>("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [simRem, setSimRem] = useState<Record<string, unknown> | null>(null);
  // Retorno
  const [arq, setArq] = useState<File | null>(null);
  const [ret, setRet] = useState<{ linhas: LinhaRetorno[]; banco?: string; sequencial?: number; resumo?: Record<string, number> } | null>(null);
  const [retSim, setRetSim] = useState(true);
  // Histórico
  const [hist, setHist] = useState<{ remessas: Hist[]; retornos: Hist[] } | null>(null);

  const falhou = (j: { error?: string; aguardandoApi?: boolean }) => { if (j.error) { setErro({ t: j.error, ag: j.aguardandoApi }); return true; } setErro({}); return false; };

  async function carregarPendentes() {
    setOcupado(true); setMsg(""); setSimRem(null);
    const j = await api<{ dados?: Pendente[] }>("remessa-pendentes", { query: { escritorio: esc } });
    setOcupado(false);
    if (falhou(j)) return setPend(null);
    const d = j.dados ?? []; setPend(d);
    const contas = [...new Set(d.map((x) => String(x.conta)))]; setConta(contas[0] ?? "");
    setSel(new Set(d.filter((x) => String(x.conta) === (contas[0] ?? "")).map((x) => x.titulo)));
  }
  const daConta = (pend ?? []).filter((x) => String(x.conta) === conta);
  const marcados = daConta.filter((x) => sel.has(x.titulo));

  async function gerarRemessa(simular: boolean) {
    if (!simular && !window.confirm(`Gerar o arquivo de remessa com ${marcados.length} boleto(s), total ${brl(marcados.reduce((s, x) => s + x.valor, 0))}? Os títulos ficam marcados como enviados ao banco.`)) return;
    setOcupado(true); setMsg("");
    const j = await api<{ arquivo_base64?: string; nome?: string; sequencial?: number; quantidade?: number; valor_total?: number; avisos?: string[]; simulado?: boolean }>("remessa-gerar", { query: { escritorio: esc, conta }, corpo: { titulos: marcados.map((x) => x.titulo), simular } });
    setOcupado(false);
    if (falhou(j)) return;
    setSimRem(j);
    if (!simular && j.arquivo_base64) { baixarBase64(j.arquivo_base64, j.nome ?? `remessa-${j.sequencial ?? ""}.rem`); setMsg(`Remessa ${j.sequencial ?? ""} gerada (${j.quantidade} boleto(s)). Suba o arquivo no internet banking.`); void carregarPendentes(); }
  }

  async function processarRetorno(simular: boolean) {
    if (!arq) return;
    if (!simular && !window.confirm("Dar baixa nos boletos pagos deste arquivo de retorno?")) return;
    setOcupado(true); setMsg("");
    const b64 = await lerArquivoBase64(arq);
    const j = await api<{ linhas?: LinhaRetorno[]; banco?: string; sequencial?: number; resumo?: Record<string, number> }>("retorno-processar", { query: { escritorio: esc }, corpo: { arquivo_base64: b64, nome: arq.name, simular } });
    setOcupado(false);
    if (falhou(j)) return;
    setRet({ linhas: j.linhas ?? [], banco: j.banco, sequencial: j.sequencial, resumo: j.resumo }); setRetSim(simular);
    if (!simular) setMsg("Retorno processado: as baixas foram gravadas no Questor.");
  }

  async function carregarHist() {
    setOcupado(true);
    const [a, b] = await Promise.all([api<{ dados?: Hist[] }>("remessa-historico", { query: { escritorio: esc } }), api<{ dados?: Hist[] }>("retorno-historico", { query: { escritorio: esc } })]);
    setOcupado(false);
    if (falhou(a) || falhou(b)) return setHist(null);
    setHist({ remessas: a.dados ?? [], retornos: b.dados ?? [] });
  }

  const corSit = (s: string) => (/baix|liquid/i.test(s) ? "#16a34a" : /rejei|erro|n[aã]o encontr/i.test(s) ? "#e5484d" : "var(--text)");

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "flex-end", flexWrap: "wrap" }}>
        <label style={campo}>Escritório<select className="search" value={esc} onChange={(e) => { setEsc(Number(e.target.value)); setPend(null); setRet(null); setHist(null); }}>{ESCRITORIOS.map((e) => <option key={e.v} value={e.v}>{e.n}</option>)}</select></label>
      </div>
      <Abas abas={[["remessa", "Remessa (enviar ao banco)"], ["retorno", "Retorno (baixar pagos)"], ["historico", "Histórico"]]} atual={aba} set={(a) => { setAba(a); setErro({}); setMsg(""); if (a === "historico") void carregarHist(); }} />
      <Aviso erro={erro.t} aguardando={erro.ag} />
      {msg && <div className="banner" style={{ fontSize: 13 }}>{msg}</div>}

      {aba === "remessa" && (<>
        <div style={{ fontSize: 13, opacity: 0.8 }}>Boletos novos, prorrogados, com valor alterado ou com pedido de baixa que ainda não foram enviados ao banco. Gere o arquivo e suba no internet banking do banco da conta.</div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button className="btn primary" disabled={ocupado} onClick={() => void carregarPendentes()}>{ocupado ? "Carregando…" : "Buscar pendentes de remessa"}</button>
          {pend && [...new Set(pend.map((x) => String(x.conta)))].map((c) => { const q = pend.filter((x) => String(x.conta) === c); return <button key={c} className={conta === c ? "btn primary" : "btn"} onClick={() => { setConta(c); setSel(new Set(q.map((x) => x.titulo))); setSimRem(null); }}>{q[0]?.conta_nome ?? `Conta ${c}`} · {q.length}</button>; })}
        </div>
        {pend && (<>
          <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr><th style={th}><input type="checkbox" checked={marcados.length === daConta.length && daConta.length > 0} onChange={(e) => setSel(new Set(e.target.checked ? daConta.map((x) => x.titulo) : []))} /></th>{["Título", "Cliente", "Ocorrência", "Vencimento", "Nosso número", "Valor"].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
            <tbody>
              {daConta.map((x) => (
                <tr key={x.titulo}><td style={td}><input type="checkbox" checked={sel.has(x.titulo)} onChange={(e) => { const n = new Set(sel); if (e.target.checked) n.add(x.titulo); else n.delete(x.titulo); setSel(n); setSimRem(null); }} /></td>
                  <td style={td}>{x.titulo}</td><td style={td}><b>{x.codigocliente}</b> {x.cliente}</td><td style={td}>{OCORRENCIA[x.ocorrencia] ?? x.ocorrencia}</td><td style={td}>{dt(x.vencimento)}</td><td style={td}>{x.nosso_numero}</td><td style={{ ...td, textAlign: "right" }}>{brl(x.valor)}</td></tr>
              ))}
              {!daConta.length && <tr><td style={td} colSpan={7}>Nenhum boleto pendente de remessa.</td></tr>}
            </tbody>
          </table></div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "flex-end", flexWrap: "wrap" }}>
            <span style={{ fontSize: 13 }}>{marcados.length} boleto(s) · <b>{brl(marcados.reduce((s, x) => s + x.valor, 0))}</b></span>
            <button className="btn" disabled={ocupado || !marcados.length} onClick={() => void gerarRemessa(true)}>Simular</button>
            <button className="btn primary" disabled={ocupado || !simRem || !marcados.length} title={simRem ? "" : "Simule primeiro"} onClick={() => void gerarRemessa(false)}>Gerar arquivo de remessa</button>
          </div>
          {simRem && <div className="banner" style={{ fontSize: 13 }}>{simRem.simulado ? "Simulação: " : ""}remessa nº {String(simRem.sequencial ?? "?")} com {String(simRem.quantidade ?? marcados.length)} boleto(s), total {brl(Number(simRem.valor_total ?? 0))}.{((simRem.avisos as string[]) ?? []).map((a) => <div key={a}>• {a}</div>)}</div>}
        </>)}
      </>)}

      {aba === "retorno" && (<>
        <div style={{ fontSize: 13, opacity: 0.8 }}>Baixe o arquivo de retorno no internet banking e envie aqui. Primeiro o Núcleo mostra o que vai fazer; as baixas só são gravadas quando você confirmar.</div>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <input type="file" accept=".ret,.txt,.RET,.TXT,.crt,.CRT" onChange={(e) => { setArq(e.target.files?.[0] ?? null); setRet(null); }} />
          <button className="btn" disabled={ocupado || !arq} onClick={() => void processarRetorno(true)}>{ocupado ? "Lendo…" : "Ler arquivo (prévia)"}</button>
          <button className="btn primary" disabled={ocupado || !ret || !retSim} onClick={() => void processarRetorno(false)}>Confirmar baixas</button>
        </div>
        {ret && (<>
          <div style={{ fontSize: 13 }}>{ret.banco ?? ""} {ret.sequencial ? `· retorno nº ${ret.sequencial}` : ""} {ret.resumo ? "· " + Object.entries(ret.resumo).map(([k, v]) => `${k}: ${v}`).join(" · ") : ""}</div>
          <div style={{ overflowX: "auto" }}><table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr>{["Nosso número", "Título", "Cliente", "Ocorrência", "Crédito", "Pago", "Juros/multa", "Tarifa", "Situação"].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
            <tbody>{ret.linhas.map((l, i) => (
              <tr key={i}><td style={td}>{l.nosso_numero}</td><td style={td}>{l.titulo ?? "—"}</td><td style={td}>{l.cliente ?? "—"}</td><td style={td}>{l.ocorrencia}</td><td style={td}>{dt(l.data_credito)}</td>
                <td style={{ ...td, textAlign: "right" }}>{l.valor_pago != null ? brl(l.valor_pago) : "—"}</td><td style={{ ...td, textAlign: "right" }}>{l.juros_multa ? brl(l.juros_multa) : "—"}</td><td style={{ ...td, textAlign: "right" }}>{l.tarifa ? brl(l.tarifa) : "—"}</td>
                <td style={{ ...td, color: corSit(l.situacao), fontWeight: 600 }}>{l.situacao}{l.motivo ? <div style={{ fontWeight: 400, fontSize: 11 }}>{l.motivo}</div> : null}</td></tr>
            ))}{!ret.linhas.length && <tr><td style={td} colSpan={9}>Arquivo sem linhas de títulos.</td></tr>}</tbody>
          </table></div>
        </>)}
      </>)}

      {aba === "historico" && hist && (
        <div style={{ display: "grid", gap: 16 }}>
          {([["Remessas geradas", hist.remessas, true], ["Retornos processados", hist.retornos, false]] as const).map(([titulo, lista, baixa]) => (
            <div key={titulo}><div style={{ fontWeight: 600, marginBottom: 6 }}>{titulo}</div>
              <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
                <thead><tr>{["Data", "Banco", "Nº", "Qtd.", "Valor", "Por", ""].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
                <tbody>{lista.map((h) => <tr key={h.id}><td style={td}>{dt(h.data)}</td><td style={td}>{h.banco}</td><td style={td}>{h.sequencial}</td><td style={td}>{h.quantidade}</td><td style={td}>{brl(h.valor)}</td><td style={td}>{h.usuario?.split("@")[0]}</td>
                  <td style={td}>{baixa && h.arquivo && <button className="btn" style={{ padding: "2px 8px", fontSize: 12 }} onClick={() => baixarBase64(h.arquivo!, h.nome ?? `remessa-${h.sequencial}.rem`)}>Baixar de novo</button>}</td></tr>)}
                  {!lista.length && <tr><td style={td} colSpan={7}>Nada ainda.</td></tr>}</tbody>
              </table></div>
          ))}
        </div>
      )}
    </div>
  );
}
