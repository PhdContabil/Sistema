"use client";

import { useEffect, useMemo, useState } from "react";

interface Baixa { seq: number; tipo: string; data: string; valor_recebido: number; juros: number; multa: number; desconto: number; tarifa: number; conta_bancaria: string | null; usuario: string | null; observacao: string | null }
interface Titulo {
  id: string; escritorio: number; codigocliente: number; cliente: string; cnpj: string; codigoempresa: number | null; documento: string; descricao: string;
  competencia: string; emissao: string; vencimento: string; valor_original: number; recebido: number; saldo: number; juros: number; multa: number;
  saldo_atualizado: number; dias_atraso: number; status: string; conta_caixa: string | null; nosso_numero: string | null; linha_digitavel: string | null; baixas: Baixa[];
}
interface Resumo { a_receber: { qtd: number; valor: number }; vencido: { qtd: number; valor: number }; recebido: { qtd: number; valor: number }; juros_multa_recebidos: number; perdas: { qtd: number; valor: number } }
interface Resp { total: number; pagina: number; limite: number; resumo: Resumo; titulos: Titulo[]; gravacaoLiberada: boolean; receitas: { codigo: number; nome: string }[]; error?: string }
interface Banco { codigoconta: number; nome: string; codigopessoaconta: number; codigocontabanc: number; conta_bancaria: string }

const brl = (n: number) => (n ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dt = (s: string | null) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "—");
const hoje = () => new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
const inicioMes = () => hoje().slice(0, 8) + "01";
const num = (s: string) => Number(String(s).replace(/\./g, "").replace(",", ".")) || 0;
const doc = (d: string) => { const x = (d ?? "").replace(/\D/g, ""); return x.length === 14 ? x.replace(/(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})/, "$1.$2.$3/$4-$5") : x.length === 11 ? x.replace(/(\d{3})(\d{3})(\d{3})(\d{2})/, "$1.$2.$3-$4") : d; };

type Aba = "aberto" | "vencido" | "recebido" | "perda" | "todos";
const ABAS: { id: Aba; nome: string }[] = [
  { id: "aberto", nome: "Em aberto" }, { id: "vencido", nome: "Vencidos" }, { id: "recebido", nome: "Recebidos no período" }, { id: "perda", nome: "Perdas" }, { id: "todos", nome: "Todos" },
];
const COR: Record<string, string> = { RECEBIDO: "#2fa66a", PERDA: "#a16207", ABERTO: "#5b8def", VENCIDO: "#e0645c", PARCIAL: "#e0a03a" };

export default function ContasReceber() {
  const [aba, setAba] = useState<Aba>("aberto");
  const [escritorio, setEscritorio] = useState("1");
  const [busca, setBusca] = useState("");
  const [de, setDe] = useState(inicioMes());
  const [ate, setAte] = useState(hoje());
  const [vde, setVde] = useState(""); // vencimento de (abertos / vencidos / todos)
  const [vate, setVate] = useState("");
  const [pagina, setPagina] = useState(1);
  const [d, setD] = useState<Resp | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [aberto, setAberto] = useState<Titulo | null>(null);
  const [envioDireto, setEnvioDireto] = useState(false);
  const [ordem, setOrdem] = useState<{ col: number; asc: boolean }>({ col: 0, asc: true });
  const [sitFiltro, setSitFiltro] = useState("");
  const [novo, setNovo] = useState(false);
  const [cobranca, setCobranca] = useState(false);
  const [bancos, setBancos] = useState<Banco[]>([]);

  async function excluirLinha(t: Titulo) {
    if (!window.confirm(`Excluir o título ${t.documento} de ${t.cliente}?${/^REC/i.test(t.documento) ? " A nota REC, o boleto e o serviço variável dela também serão excluídos." : ""} Só funciona sem baixa.`)) return;
    const r = await fetch(`/api/financeiro/contas-receber/${encodeURIComponent(t.id)}?escritorio=${t.escritorio}`, { method: "DELETE" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.ok === false) { window.alert(j.error ?? j.detail ?? "Não foi possível excluir."); return; }
    void carregar();
  }

  async function carregar(p = pagina) {
    setCarregando(true);
    const q = new URLSearchParams({ escritorio, pagina: String(p), limite: "100", situacao: aba === "vencido" ? "aberto" : aba === "perda" ? "recebido" : aba });
    // Vencidos: até ontem (ou até a data escolhida, se for antes).
    const ontem = new Date(Date.now() - 3 * 3600_000 - 86400_000).toISOString().slice(0, 10);
    if (aba !== "recebido") {
      if (vde) q.set("vencimento_inicial", vde);
      const fim = aba === "vencido" ? (vate && vate < ontem ? vate : ontem) : vate;
      if (fim) q.set("vencimento_final", fim);
    }
    if (aba === "recebido" || aba === "perda") { q.set("recebimento_inicial", de); q.set("recebimento_final", ate); }
    const t = busca.trim();
    if (t) { if (/^\d{1,6}$/.test(t)) q.set("codigocliente", t); else if (t.replace(/\D/g, "").length >= 11 && !/[a-z]/i.test(t)) q.set("cnpj", t.replace(/\D/g, "")); else if (/^[A-Z]{2,4}\d/i.test(t)) q.set("documento", t.toUpperCase()); else q.set("nome", t); }
    try { const r = await fetch(`/api/financeiro/contas-receber?${q}`, { cache: "no-store" }); setD(await r.json()); }
    catch { setD({ error: "Não foi possível consultar o Questor." } as Resp); }
    setCarregando(false);
  }
  useEffect(() => { setPagina(1); void carregar(1); }, [aba, escritorio]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { fetch("/api/financeiro/contas-receber/apoio?tipo=banco").then((r) => r.json()).then((j) => setBancos(j.contas ?? [])).catch(() => null); }, []);

  const card: React.CSSProperties = { border: "1px solid var(--border, #2a3756)", borderRadius: 12, padding: 14, display: "flex", flexDirection: "column", gap: 4 };
  const r = d?.resumo;
  const paginas = d && !d.error ? Math.max(1, Math.ceil(d.total / (d.limite || 100))) : 1;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {d && !d.error && !d.gravacaoLiberada && (
        <div className="banner">Modo de teste: baixas, estornos e títulos avulsos são só <b>simulados</b> (nada é gravado no Questor) até a validação com a Julia.</div>
      )}
      {r && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
          <button title="Clique para filtrar a tabela" onClick={() => setAba("aberto")} style={{ ...card, textAlign: "left", cursor: "pointer", color: "inherit", background: aba === "aberto" ? "rgba(91,141,239,.15)" : "transparent", borderColor: aba === "aberto" ? "#5b8def" : undefined }}><span style={{ fontSize: 12, opacity: 0.7 }}>A RECEBER</span><strong style={{ fontSize: 20 }}>{brl(r.a_receber.valor)}</strong><span style={{ fontSize: 12, opacity: 0.7 }}>{r.a_receber.qtd} título(s)</span></button>
          <button title="Clique para filtrar a tabela" onClick={() => setAba("vencido")} style={{ ...card, textAlign: "left", cursor: "pointer", color: "inherit", background: aba === "vencido" ? "rgba(91,141,239,.15)" : "transparent", borderColor: aba === "vencido" ? "#5b8def" : undefined }}><span style={{ fontSize: 12, opacity: 0.7 }}>VENCIDO</span><strong style={{ fontSize: 20, color: "#e0645c" }}>{brl(r.vencido.valor)}</strong><span style={{ fontSize: 12, opacity: 0.7 }}>{r.vencido.qtd} título(s)</span></button>
          <button title="Clique para filtrar a tabela" onClick={() => setAba("recebido")} style={{ ...card, textAlign: "left", cursor: "pointer", color: "inherit", background: aba === "recebido" ? "rgba(91,141,239,.15)" : "transparent", borderColor: aba === "recebido" ? "#5b8def" : undefined }}><span style={{ fontSize: 12, opacity: 0.7 }}>RECEBIDO{aba === "recebido" ? " NO PERÍODO" : ""}</span><strong style={{ fontSize: 20, color: "#2fa66a" }}>{brl(r.recebido.valor)}</strong><span style={{ fontSize: 12, opacity: 0.7 }}>{r.recebido.qtd} título(s) · juros/multa {brl(r.juros_multa_recebidos)}</span></button>
          <button title="Clique para filtrar a tabela" onClick={() => setAba("perda")} style={{ ...card, textAlign: "left", cursor: "pointer", color: "inherit", background: aba === "perda" ? "rgba(91,141,239,.15)" : "transparent", borderColor: aba === "perda" ? "#5b8def" : undefined }}><span style={{ fontSize: 12, opacity: 0.7 }}>PERDAS</span><strong style={{ fontSize: 20, color: "#a16207" }}>{brl(r.perdas.valor)}</strong><span style={{ fontSize: 12, opacity: 0.7 }}>{r.perdas.qtd} título(s)</span></button>
        </div>
      )}

      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {ABAS.map((a) => <button key={a.id} className={`btn ${aba === a.id ? "primary" : ""}`} onClick={() => setAba(a.id)}>{a.nome}</button>)}
        <span style={{ flex: 1 }} />
        <button className="btn" title="Título solto, sem nota REC e sem boleto" onClick={() => setNovo(true)}>Título sem boleto</button>
        <button className="btn primary" onClick={() => setCobranca(true)}>+ Nova cobrança</button>
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <select className="search" style={{ flex: "0 0 auto" }} value={escritorio} onChange={(e) => setEscritorio(e.target.value)}>
          <option value="1">PHD Contábil (1)</option><option value="893">PHD Digital (893)</option><option value="2">PHD Negócios (2)</option>
        </select>
        <input className="search" style={{ flex: "1 1 280px" }} placeholder="Cliente (código, nome ou CNPJ) ou documento (REC…, NFS…)" value={busca} onChange={(e) => setBusca(e.target.value)} onKeyDown={(e) => e.key === "Enter" && (setPagina(1), void carregar(1))} />
        {(aba === "recebido" || aba === "perda") && (<>
          <label style={{ fontSize: 13 }}>de <input className="search" type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
          <label style={{ fontSize: 13 }}>até <input className="search" type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
        </>)}
        {aba !== "recebido" && aba !== "perda" && (<>
          <label style={{ fontSize: 13 }}>Vencimento de <input className="search" type="date" value={vde} onChange={(e) => setVde(e.target.value)} /></label>
          <label style={{ fontSize: 13 }}>até <input className="search" type="date" value={vate} onChange={(e) => setVate(e.target.value)} /></label>
        </>)}
        <select className="search" value={sitFiltro} onChange={(e) => setSitFiltro(e.target.value)} title="Filtra a situação dos títulos desta página">
          <option value="">Situação: todas</option><option value="ABERTO">A vencer</option><option value="VENCIDO">Vencido</option><option value="RECEBIDO">Recebido</option><option value="PERDA">Perda</option>
        </select>
        <button className="btn" onClick={() => { setPagina(1); void carregar(1); }} disabled={carregando}>{carregando ? "Buscando…" : "Buscar"}</button>
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", fontSize: 12 }}>
        <span style={{ opacity: 0.7 }}>Atalhos:</span>
        {([["Este mês", 0], ["Mês passado", -1], ["Últimos 3 meses", -2], ["Este ano", 99]] as [string, number][]).map(([nome, m]) => (
          <button key={nome} className="btn" style={{ padding: "3px 10px", fontSize: 12 }} onClick={() => {
            const h = hoje(); const [a, mm] = h.split("-").map(Number);
            const ini = m === 99 ? `${a}-01-01` : new Date(a, mm - 1 + Math.min(m, 0), 1).toLocaleDateString("en-CA");
            const fim = m === -1 ? new Date(a, mm - 1, 0).toLocaleDateString("en-CA") : h.slice(0, 8) + String(new Date(a, mm, 0).getDate()).padStart(2, "0");
            if (aba === "recebido" || aba === "perda") { setDe(ini); setAte(m === -1 ? fim : h); } else { setVde(ini); setVate(fim); }
          }}>{nome}</button>
        ))}
        <button className="btn" style={{ padding: "3px 10px", fontSize: 12 }} onClick={() => { setVde(""); setVate(""); setDe(inicioMes()); setAte(hoje()); setBusca(""); }}>Limpar</button>
        <span style={{ opacity: 0.6 }}>Escolha o período e clique em Buscar.</span>
      </div>

      {d?.error && <div className="banner error">{d.error}</div>}
      {d && !d.error && (
        <div style={{ overflowX: "auto" }}>
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
            <thead><tr style={{ textAlign: "left", color: "var(--muted)" }}>
              {["Vencimento", "Cliente", "Documento", "Competência", "Valor", "Saldo atualizado", "Situação", "Ações"].map((h, i) => <th key={h} title={i < 7 ? "Clique para ordenar" : ""} onClick={() => i < 7 && setOrdem({ col: i, asc: ordem.col === i ? !ordem.asc : true })} style={{ padding: "6px 8px", fontWeight: 500, cursor: i < 7 ? "pointer" : "default", whiteSpace: "nowrap", textAlign: i >= 4 && i <= 5 ? "right" : "left" }}>{h}{ordem.col === i ? (ordem.asc ? " ▲" : " ▼") : ""}</th>)}
            </tr></thead>
            <tbody>
              {d.titulos.filter((t) => aba !== "perda" || t.status === "PERDA" || t.baixas.some((b) => b.tipo === "PERDA")).filter((t) => !sitFiltro || situacao(t) === sitFiltro).sort((a, b) => { const v = (t: Titulo) => [t.vencimento ?? "", t.cliente ?? "", t.documento ?? "", t.competencia ?? "", t.valor_original, t.saldo_atualizado, situacao(t) + String(9999 - (t.dias_atraso || 0)).padStart(4, "0")][ordem.col]; const x = v(a), y = v(b); const c = typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y), "pt-BR"); return ordem.asc ? c : -c; }).map((t) => {
                const st = t.status === "ABERTO" && t.dias_atraso > 0 ? "VENCIDO" : t.status;
                return (
                  <tr key={`${t.escritorio}-${t.id}`} onClick={() => { setEnvioDireto(false); setAberto(t); }} style={{ borderTop: "1px solid var(--border, #2a3756)", cursor: "pointer" }}>
                    <td style={{ padding: "7px 8px" }}>{dt(t.vencimento)}</td>
                    <td style={{ padding: "7px 8px" }}><b>{t.codigocliente}</b> {t.cliente}</td>
                    <td style={{ padding: "7px 8px" }}>{t.documento}</td>
                    <td style={{ padding: "7px 8px" }}>{t.competencia?.split("-").reverse().join("/")}</td>
                    <td style={{ padding: "7px 8px", textAlign: "right" }}>{brl(t.valor_original)}</td>
                    <td style={{ padding: "7px 8px", textAlign: "right" }}>{t.saldo > 0 ? brl(t.saldo_atualizado) : "—"}</td>
                    <td style={{ padding: "7px 8px", color: COR[st] ?? "inherit", fontWeight: 600 }}>{st === "VENCIDO" ? `Vencido · ${t.dias_atraso} d` : st.charAt(0) + st.slice(1).toLowerCase()}</td>
                    <td style={{ padding: "4px 8px", whiteSpace: "nowrap" }} onClick={(e) => e.stopPropagation()}>
                      {t.linha_digitavel && <a className="btn" style={{ padding: "3px 10px", fontSize: 12 }} title="Abrir boleto em PDF" href={`/api/financeiro/contas-receber/${encodeURIComponent(t.id)}/boleto?formato=pdf&escritorio=${t.escritorio}`} target="_blank" rel="noreferrer">Boleto</a>}{" "}
                      {t.linha_digitavel && <button className="btn" style={{ padding: "3px 10px", fontSize: 12 }} title="Enviar o boleto por e-mail ao cliente" onClick={() => { setEnvioDireto(true); setAberto(t); }}>E-mail</button>}{" "}
                      {!t.baixas.length && <button className="btn" style={{ padding: "3px 10px", fontSize: 12 }} title="Excluir título" onClick={() => void excluirLinha(t)}>Excluir</button>}
                    </td>
                  </tr>
                );
              })}
              {!d.titulos.length && <tr><td colSpan={8} style={{ padding: 12, opacity: 0.7 }}>Nenhum título encontrado.</td></tr>}
            </tbody>
          </table>
          <div style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "flex-end", marginTop: 8, fontSize: 13 }}>
            <span style={{ opacity: 0.7 }}>{d.total} título(s) · página {pagina} de {paginas}</span>
            <button className="btn" disabled={pagina <= 1} onClick={() => { const p = pagina - 1; setPagina(p); void carregar(p); }}>‹</button>
            <button className="btn" disabled={pagina >= paginas} onClick={() => { const p = pagina + 1; setPagina(p); void carregar(p); }}>›</button>
          </div>
        </div>
      )}

      {aberto && <Detalhe t={aberto} abrirEnvio={envioDireto} bancos={bancos} liberado={!!d?.gravacaoLiberada} fechar={(mudou) => { setAberto(null); if (mudou) void carregar(); }} />}
      {cobranca && <NovaCobranca escritorio={escritorio} liberado={!!d?.gravacaoLiberada} fechar={(mudou) => { setCobranca(false); if (mudou) void carregar(); }} />}
      {novo && <NovoTitulo receitas={d?.receitas ?? []} escritorio={escritorio} liberado={!!d?.gravacaoLiberada} fechar={(mudou) => { setNovo(false); if (mudou) void carregar(); }} />}
    </div>
  );
}

function situacao(t: Titulo) { return t.status === "ABERTO" && t.dias_atraso > 0 ? "VENCIDO" : t.status; }

function Modal({ titulo, fechar, children }: { titulo: string; fechar: () => void; children: React.ReactNode }) {
  return (
    <div onClick={fechar} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.55)", display: "grid", placeItems: "center", zIndex: 50, padding: 16 }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "var(--surface, #111a2e)", border: "1px solid var(--border, #2a3756)", borderRadius: 14, padding: 18, width: "min(760px, 100%)", maxHeight: "90vh", overflowY: "auto", overflowX: "hidden", boxSizing: "border-box", display: "grid", gap: 14 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}><h3 style={{ margin: 0 }}>{titulo}</h3><button className="btn" onClick={fechar}>Fechar</button></div>
        {children}
      </div>
    </div>
  );
}

const campo: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 6, fontSize: 12, minWidth: 0 };
const inp: React.CSSProperties = { width: "100%", minWidth: 0, boxSizing: "border-box" };

/** Resultado (simulação ou gravação) mostrado de forma curta. */
function Resultado({ r }: { r: Record<string, unknown> | null }) {
  if (!r) return null;
  const sim = r.simulado === true || r.dry_run === true;
  const avisos = (r.avisos as string[] | undefined) ?? [];
  return (
    <div className={`banner ${r.ok === false ? "error" : ""}`} style={{ fontSize: 13 }}>
      <b>{sim ? "Simulação (nada gravado)" : "Gravado no Questor"}</b>
      {avisos.filter((a) => !/dry_run/.test(a)).slice(0, 6).map((a, i) => <div key={i}>• {a}</div>)}
    </div>
  );
}

function Detalhe({ t, bancos, liberado, fechar, abrirEnvio }: { t: Titulo; bancos: Banco[]; liberado: boolean; fechar: (mudou: boolean) => void; abrirEnvio?: boolean }) {
  const [envio, setEnvio] = useState(!!abrirEnvio);
  const [modo, setModo] = useState<"" | "baixa" | "prorrogar">("");
  const [tipo, setTipo] = useState<"recebimento" | "perda">("recebimento");
  const [f, setF] = useState({ data: hoje(), valor: t.saldo.toFixed(2).replace(".", ","), juros: t.juros.toFixed(2).replace(".", ","), multa: t.multa.toFixed(2).replace(".", ","), desconto: "0,00", tarifa: "0,00", banco: "", vencimento: t.vencimento?.slice(0, 10) ?? "", novoValor: "", motivo: "" });
  const [res, setRes] = useState<Record<string, unknown> | null>(null);
  const [simOk, setSimOk] = useState(false);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [mudou, setMudou] = useState(false);
  const banco = bancos.find((b) => String(b.codigoconta) === f.banco);
  const total = useMemo(() => num(f.valor) + num(f.juros) + num(f.multa) - num(f.tarifa), [f]);
  const qs = `?escritorio=${t.escritorio}`;

  async function chamar(url: string, metodo: string, corpo?: object) {
    setErro(""); setOcupado(true);
    try {
      const r = await fetch(url, { method: metodo, headers: { "Content-Type": "application/json" }, body: corpo ? JSON.stringify(corpo) : undefined });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Erro.");
      setRes(j); return j as Record<string, unknown>;
    } catch (e) { setErro((e as Error).message); return null; } finally { setOcupado(false); }
  }
  async function baixar(simular: boolean) {
    if (tipo === "recebimento" && !banco) return setErro("Escolha a conta bancária.");
    const corpo = { tipo, data: f.data, valor: num(f.valor), simular, ...(tipo === "recebimento" ? { juros: num(f.juros), multa: num(f.multa), desconto: num(f.desconto), tarifa: num(f.tarifa), codigopessoaconta: banco!.codigopessoaconta, codigocontabanc: banco!.codigocontabanc } : {}) };
    const j = await chamar(`/api/financeiro/contas-receber/${encodeURIComponent(t.id)}/baixa${qs}`, "POST", corpo);
    if (j) { if (simular) setSimOk(true); else if (j.simulado !== true) setMudou(true); }
  }
  async function estornar(seq: number) {
    if (!window.confirm(`Estornar a baixa ${seq} do título ${t.documento}?`)) return;
    const j = await chamar(`/api/financeiro/contas-receber/${encodeURIComponent(t.id)}/baixa/${seq}${qs}`, "DELETE");
    if (j && j.simulado !== true) setMudou(true);
  }
  async function prorrogar(simular: boolean) {
    if (!f.motivo.trim()) return setErro("Informe o motivo.");
    const j = await chamar(`/api/financeiro/contas-receber/${encodeURIComponent(t.id)}${qs}`, "PATCH", { vencimento: f.vencimento, valor: f.novoValor ? num(f.novoValor) : undefined, motivo: f.motivo, simular });
    if (j && !simular && j.simulado !== true) setMudou(true);
  }
  async function excluir() {
    if (!window.confirm(`Excluir o título ${t.documento}?${/^REC/i.test(t.documento) ? " A nota REC, o boleto e o serviço variável dela também serão excluídos." : ""} Só funciona sem baixa.`)) return;
    const j = await chamar(`/api/financeiro/contas-receber/${encodeURIComponent(t.id)}${qs}`, "DELETE");
    if (j && j.simulado !== true) setMudou(true);
  }

  return (
    <Modal titulo={`${t.documento} · ${t.cliente}`} fechar={() => fechar(mudou)}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(150px, 1fr))", gap: 8, fontSize: 13 }}>
        <div><span style={{ opacity: 0.6 }}>Cliente</span><br />{t.codigocliente} · {doc(t.cnpj)}</div>
        <div><span style={{ opacity: 0.6 }}>Competência</span><br />{t.competencia?.split("-").reverse().join("/")}</div>
        <div><span style={{ opacity: 0.6 }}>Emissão / vencimento</span><br />{dt(t.emissao)} · {dt(t.vencimento)}</div>
        <div><span style={{ opacity: 0.6 }}>Valor / recebido</span><br />{brl(t.valor_original)} · {brl(t.recebido)}</div>
        <div><span style={{ opacity: 0.6 }}>Saldo</span><br />{brl(t.saldo)}{t.saldo > 0 && (t.juros || t.multa) ? ` + ${brl(t.juros + t.multa)} = ${brl(t.saldo_atualizado)}` : ""}</div>
        <div><span style={{ opacity: 0.6 }}>Conta caixa</span><br />{t.conta_caixa ?? "—"}</div>
      </div>
      <div style={{ fontSize: 13 }}><span style={{ opacity: 0.6 }}>Descrição</span><br />{t.descricao}</div>
      {t.linha_digitavel ? (
        <div style={{ fontSize: 13, display: "grid", gap: 6 }}><span style={{ opacity: 0.6 }}>Boleto · nosso número {t.nosso_numero} · {t.conta_caixa ?? ""}</span>
          <code style={{ userSelect: "all", fontSize: 13 }}>{t.linha_digitavel}</code>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <a className="btn primary" href={`/api/financeiro/contas-receber/${encodeURIComponent(t.id)}/boleto?formato=pdf&escritorio=${t.escritorio}`} target="_blank" rel="noreferrer">Abrir boleto (PDF)</a>
            <button className="btn" onClick={() => void navigator.clipboard.writeText(t.linha_digitavel!.replace(/\D/g, ""))}>Copiar linha digitável</button>
            <button className="btn" onClick={() => setEnvio((v) => !v)}>Enviar por e-mail</button>
          </div>
          {envio && <EnviarBoleto t={t} />}
          <div style={{ fontSize: 11, opacity: 0.65 }}>Boleto novo só é aceito pelo banco depois da remessa de cobrança, que continua sendo feita pelo FIN. Boleto em PDF disponível para Itaú e Santander.</div>
        </div>
      ) : t.saldo > 0 ? <div style={{ fontSize: 12, opacity: 0.7 }}>Título sem boleto (lançado sem nota/faturamento).</div> : null}

      <div>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 6 }}>Baixas ({t.baixas.length})</div>
        {!t.baixas.length ? <div style={{ fontSize: 13, opacity: 0.7 }}>Nenhuma baixa.</div> : (
          <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
            <thead><tr style={{ color: "var(--muted)", textAlign: "left" }}>{["#", "Tipo", "Data", "Recebido", "Juros+multa", "Desconto", "Tarifa", "Conta", "Usuário", ""].map((h) => <th key={h} style={{ padding: 4, fontWeight: 500 }}>{h}</th>)}</tr></thead>
            <tbody>{t.baixas.map((b) => (
              <tr key={b.seq} style={{ borderTop: "1px solid var(--border, #2a3756)" }}>
                <td style={{ padding: 4 }}>{b.seq}</td><td style={{ padding: 4 }}>{b.tipo}</td><td style={{ padding: 4 }}>{dt(b.data)}</td>
                <td style={{ padding: 4 }}>{brl(b.valor_recebido)}</td><td style={{ padding: 4 }}>{brl(b.juros + b.multa)}</td><td style={{ padding: 4 }}>{brl(b.desconto)}</td><td style={{ padding: 4 }}>{brl(b.tarifa)}</td>
                <td style={{ padding: 4 }}>{b.conta_bancaria ?? "—"}</td><td style={{ padding: 4 }}>{b.usuario ?? "—"}</td>
                <td style={{ padding: 4 }}><button className="btn" disabled={ocupado} onClick={() => void estornar(b.seq)}>Estornar</button></td>
              </tr>
            ))}</tbody>
          </table>
        )}
      </div>

      {t.saldo > 0 && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className={`btn ${modo === "baixa" ? "primary" : ""}`} onClick={() => { setModo("baixa"); setRes(null); setSimOk(false); }}>Dar baixa</button>
          {!t.baixas.length && <button className={`btn ${modo === "prorrogar" ? "primary" : ""}`} onClick={() => { setModo("prorrogar"); setRes(null); }}>Prorrogar / ajustar valor</button>}
          {!t.baixas.length && <button className="btn" disabled={ocupado} onClick={() => void excluir()}>Excluir título</button>}
        </div>
      )}

      {modo === "baixa" && (
        <div style={{ border: "1px solid var(--border, #2a3756)", borderRadius: 10, padding: 10, display: "grid", gap: 8 }}>
          <div style={{ display: "flex", gap: 14, fontSize: 13 }}>
            <label><input type="radio" checked={tipo === "recebimento"} onChange={() => { setTipo("recebimento"); setSimOk(false); }} /> Recebimento</label>
            <label><input type="radio" checked={tipo === "perda"} onChange={() => { setTipo("perda"); setSimOk(false); }} /> Perda (não vai receber)</label>
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(140px, 1fr))", gap: 12 }}>
            <label style={campo}>Data<input className="search" style={inp} type="date" value={f.data} onChange={(e) => { setF({ ...f, data: e.target.value }); setSimOk(false); }} /></label>
            <label style={campo}>Valor (sem encargos)<input className="search" style={inp} value={f.valor} onChange={(e) => { setF({ ...f, valor: e.target.value }); setSimOk(false); }} /></label>
            {tipo === "recebimento" && (<>
              <label style={campo}>Juros<input className="search" style={inp} value={f.juros} onChange={(e) => { setF({ ...f, juros: e.target.value }); setSimOk(false); }} /></label>
              <label style={campo}>Multa<input className="search" style={inp} value={f.multa} onChange={(e) => { setF({ ...f, multa: e.target.value }); setSimOk(false); }} /></label>
              <label style={campo}>Desconto<input className="search" style={inp} value={f.desconto} onChange={(e) => { setF({ ...f, desconto: e.target.value }); setSimOk(false); }} /></label>
              <label style={campo}>Tarifa<input className="search" style={inp} value={f.tarifa} onChange={(e) => { setF({ ...f, tarifa: e.target.value }); setSimOk(false); }} /></label>
            </>)}
          </div>
          {tipo === "recebimento" && (
            <label style={campo}>Conta bancária (onde o dinheiro entrou)
              <select className="search" style={inp} value={f.banco} onChange={(e) => { setF({ ...f, banco: e.target.value }); setSimOk(false); }}>
                <option value="">Selecione…</option>
                {bancos.map((b) => <option key={b.codigoconta} value={b.codigoconta}>{b.nome} — {b.conta_bancaria}</option>)}
              </select>
            </label>
          )}
          <div style={{ fontSize: 13 }}>{tipo === "recebimento" ? <>Entra no banco: <b>{brl(total)}</b>{num(f.valor) < t.saldo - num(f.desconto) - 0.005 ? " · baixa parcial" : ""}</> : <>Baixa como perda de <b>{brl(num(f.valor))}</b> (conta 25011)</>}</div>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <button className="btn" disabled={ocupado} onClick={() => void baixar(true)}>Simular</button>
            <button className="btn primary" disabled={ocupado || !simOk} title={simOk ? "" : "Simule primeiro"} onClick={() => void baixar(false)}>{liberado ? "Confirmar baixa" : "Confirmar (modo teste)"}</button>
          </div>
        </div>
      )}

      {modo === "prorrogar" && (
        <div style={{ border: "1px solid var(--border, #2a3756)", borderRadius: 10, padding: 10, display: "grid", gap: 8 }}>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 8 }}>
            <label style={campo}>Novo vencimento<input className="search" style={inp} type="date" value={f.vencimento} onChange={(e) => setF({ ...f, vencimento: e.target.value })} /></label>
            <label style={campo}>Novo valor (opcional)<input className="search" style={inp} placeholder={t.valor_original.toFixed(2).replace(".", ",")} value={f.novoValor} onChange={(e) => setF({ ...f, novoValor: e.target.value })} /></label>
          </div>
          <label style={campo}>Motivo *<input className="search" style={inp} value={f.motivo} onChange={(e) => setF({ ...f, motivo: e.target.value })} /></label>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <button className="btn" disabled={ocupado} onClick={() => void prorrogar(true)}>Simular</button>
            <button className="btn primary" disabled={ocupado} onClick={() => void prorrogar(false)}>{liberado ? "Salvar" : "Salvar (modo teste)"}</button>
          </div>
        </div>
      )}

      {erro && <div className="banner error">{erro}</div>}
      <Resultado r={res} />
    </Modal>
  );
}

function NovoTitulo({ receitas, escritorio, liberado, fechar }: { receitas: { codigo: number; nome: string }[]; escritorio: string; liberado: boolean; fechar: (mudou: boolean) => void }) {
  const [busca, setBusca] = useState("");
  const [clientes, setClientes] = useState<{ codigocliente: number; nome: string; inscrfederal: string }[]>([]);
  const [cliente, setCliente] = useState<{ codigocliente: number; nome: string } | null>(null);
  const [f, setF] = useState({ descricao: "", competencia: hoje().slice(0, 7), vencimento: "", valor: "", parcelas: "1", receita: String(receitas[0]?.codigo ?? "") });
  const [res, setRes] = useState<Record<string, unknown> | null>(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [mudou, setMudou] = useState(false);

  useEffect(() => {
    if (busca.trim().length < 3 || cliente) return;
    const t = setTimeout(() => { fetch(`/api/financeiro/contas-receber/apoio?tipo=clientes&nome=${encodeURIComponent(busca.trim())}`).then((r) => r.json()).then((j) => {
      const ds = (j.dados ?? []) as { codigocliente: number; nome: string; inscrfederal: string }[];
      setClientes(ds);
      // Digitou o código exato (ou só uma empresa bate): já escolhe.
      const exato = ds.find((c) => String(c.codigocliente) === busca.trim());
      if (exato) setCliente(exato); else if (ds.length === 1) setCliente(ds[0]);
    }).catch(() => null); }, 350);
    return () => clearTimeout(t);
  }, [busca, cliente]);

  async function salvar(simular: boolean) {
    setErro("");
    if (!cliente) return setErro("Escolha o cliente na lista abaixo do campo (clique no nome).");
    setOcupado(true);
    try {
      const r = await fetch("/api/financeiro/contas-receber", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codigocliente: cliente.codigocliente, descricao: f.descricao, competencia: f.competencia, vencimento: f.vencimento, valor: num(f.valor), parcelas: Number(f.parcelas), codigocaixaplano: Number(f.receita), escritorio: Number(escritorio), simular }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Erro.");
      setRes(j); if (!simular && j.simulado !== true) setMudou(true);
    } catch (e) { setErro((e as Error).message); } finally { setOcupado(false); }
  }

  return (
    <Modal titulo="Título sem boleto (avulso)" fechar={() => fechar(mudou)}>
      <div className="banner" style={{ fontSize: 12 }}>Este título NÃO gera nota REC nem boleto. Para cobrar o cliente com boleto, use <b>+ Nova cobrança</b>.</div>
      <label style={campo}>Cliente (código, nome ou CNPJ)
        {cliente
          ? <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}><b>{cliente.codigocliente}</b> {cliente.nome} <button className="btn" onClick={() => { setCliente(null); setBusca(""); }}>Trocar</button></div>
          : <input className="search" style={inp} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="ex.: 56999 ou FOCASP" />}
      </label>
      {!cliente && clientes.length > 0 && (
        <div style={{ display: "grid", maxHeight: 180, overflow: "auto", border: "1px solid var(--border, #2a3756)", borderRadius: 8 }}>
          {clientes.slice(0, 20).map((c) => <button key={c.codigocliente} className="cd-link" style={{ textAlign: "left", padding: "6px 10px" }} onClick={() => setCliente(c)}>{c.codigocliente} · {c.nome} · {doc(c.inscrfederal)}</button>)}
        </div>
      )}
      <label style={campo}>Descrição *<input className="search" style={inp} value={f.descricao} maxLength={200} onChange={(e) => setF({ ...f, descricao: e.target.value })} placeholder="ex.: Reembolso de taxa de abertura" /></label>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 }}>
        <label style={campo}>Competência<input className="search" style={inp} type="month" value={f.competencia} onChange={(e) => setF({ ...f, competencia: e.target.value })} /></label>
        <label style={campo}>Conta de receita
          <select className="search" style={inp} value={f.receita} onChange={(e) => setF({ ...f, receita: e.target.value })}>{receitas.map((r) => <option key={r.codigo} value={r.codigo}>{r.codigo} · {r.nome}</option>)}</select>
        </label>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 14 }}>
        <label style={campo}>{Number(f.parcelas) > 1 ? "Valor total (R$) *" : "Valor (R$) *"}<input className="search" style={inp} value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} placeholder="0,00" /></label>
        <label style={campo}>Parcelas
          <select className="search" style={inp} value={f.parcelas} onChange={(e) => setF({ ...f, parcelas: e.target.value })}>
            <option value="1">À vista</option><option value="2">2x</option><option value="3">3x</option>
          </select>
        </label>
        <label style={campo}>{Number(f.parcelas) > 1 ? "1º vencimento *" : "Vencimento *"}<input className="search" style={inp} type="date" value={f.vencimento} onChange={(e) => setF({ ...f, vencimento: e.target.value })} /></label>
      </div>
      {Number(f.parcelas) > 1 && num(f.valor) > 0 && f.vencimento && (
        <div style={{ fontSize: 12, opacity: 0.8 }}>
          {Number(f.parcelas)} parcelas mensais de ~{brl(num(f.valor) / Number(f.parcelas))}, a 1ª em {dt(f.vencimento)} (uma por mês, mesmo dia). Cada parcela vira um título no Questor.
        </div>
      )}
      {erro && <div className="banner error">{erro}</div>}
      <Resultado r={res} />
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <button className="btn" disabled={ocupado} onClick={() => void salvar(true)}>Simular</button>
        <button className="btn primary" disabled={ocupado} onClick={() => void salvar(false)}>{liberado ? "Criar título" : "Criar (modo teste)"}</button>
      </div>
    </Modal>
  );
}

type Cli = { codigocliente: number; nome: string; inscrfederal?: string };

/** Busca de cliente por código, nome ou CNPJ (o código exato ou um único resultado já seleciona). */
function ClientePicker({ cliente, setCliente }: { cliente: Cli | null; setCliente: (c: Cli | null) => void }) {
  const [busca, setBusca] = useState("");
  const [lista, setLista] = useState<Cli[]>([]);
  useEffect(() => {
    if (busca.trim().length < 3 || cliente) return;
    const tm = setTimeout(() => {
      fetch(`/api/financeiro/contas-receber/apoio?tipo=clientes&nome=${encodeURIComponent(busca.trim())}`).then((r) => r.json()).then((j) => {
        const ds = (j.dados ?? []) as Cli[]; setLista(ds);
        const exato = ds.find((c) => String(c.codigocliente) === busca.trim());
        if (exato) setCliente(exato); else if (ds.length === 1) setCliente(ds[0]);
      }).catch(() => null);
    }, 350);
    return () => clearTimeout(tm);
  }, [busca, cliente]); // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <div style={{ display: "grid", gap: 6 }}>
      <label style={campo}>Cliente (código, nome ou CNPJ) *
        {cliente
          ? <div style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}><b>{cliente.codigocliente}</b> {cliente.nome} <button className="btn" onClick={() => { setCliente(null); setBusca(""); setLista([]); }}>Trocar</button></div>
          : <input className="search" style={inp} value={busca} onChange={(e) => setBusca(e.target.value)} placeholder="ex.: 413 ou NY ACADEMY" />}
      </label>
      {!cliente && lista.length > 0 && (
        <div style={{ display: "grid", maxHeight: 180, overflow: "auto", border: "1px solid var(--border, #2a3756)", borderRadius: 8 }}>
          {lista.slice(0, 20).map((c) => <button key={c.codigocliente} className="cd-link" style={{ textAlign: "left", padding: "6px 10px" }} onClick={() => setCliente(c)}>{c.codigocliente} · {c.nome}{c.inscrfederal ? ` · ${doc(c.inscrfederal)}` : ""}</button>)}
        </div>
      )}
    </div>
  );
}

type Var = { codigoservicoescrit: number; servico: string; competencia: string; seqservvar: number; valor: number; observacao: string | null; documento: string | null };

/** Nova cobrança: lança serviço variável (até 3x) e já fatura (nota REC + título + boleto). */
function NovaCobranca({ escritorio, liberado, fechar }: { escritorio: string; liberado: boolean; fechar: (mudou: boolean) => void }) {
  const [cliente, setCliente] = useState<Cli | null>(null);
  const [servicos, setServicos] = useState<{ codigo: number; descricao: string }[]>([]);
  const [servBusca, setServBusca] = useState("");
  const [servTodos, setServTodos] = useState(false);
  const proxMes = (() => { const [a, m] = hoje().split("-").map(Number); return new Date(a, m, 1).toLocaleDateString("en-CA").slice(0, 7); })();
  const [f, setF] = useState({ competencia: hoje().slice(0, 7), valor: "", parcelas: "1", vencimento: proxMes + "-10", descricao: "", faturar: true, mesmaEmissao: true, especie: "REC" });
  const [pend, setPend] = useState<Var[]>([]);
  const [vencPend, setVencPend] = useState<Record<string, string>>({});
  const [res, setRes] = useState<Record<string, unknown> | null>(null);
  const [simOk, setSimOk] = useState(false);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [mudou, setMudou] = useState(false);
  const serv = servicos.find((x) => `${x.codigo} - ${x.descricao}` === servBusca);

  useEffect(() => { fetch(`/api/financeiro/contas-receber/apoio?tipo=servicos${servTodos ? "&todos=1" : ""}`).then((r) => r.json()).then((j) => setServicos(j.dados ?? [])).catch(() => null); }, [servTodos]);
  async function carregarPend(c = cliente) {
    if (!c) return setPend([]);
    const r = await fetch(`/api/financeiro/contas-receber/variaveis?codigocliente=${c.codigocliente}&situacao=pendente&escritorio=${escritorio}`).then((x) => x.json()).catch(() => ({}));
    setPend(r.itens ?? []);
  }
  useEffect(() => { void carregarPend(); setSimOk(false); }, [cliente]); // eslint-disable-line react-hooks/exhaustive-deps

  const mexe = (k: string, v: string | boolean) => { setF({ ...f, [k]: v }); setSimOk(false); };
  async function lancar(simular: boolean) {
    setErro("");
    if (!cliente) return setErro("Escolha o cliente.");
    if (!serv) return setErro("Escolha o serviço na lista.");
    // Já há lançamento pendente do mesmo serviço na competência: lançar outro gera cobrança em dobro (caso Kolping 415, NF14011 + NF14012).
    const mesmo = pend.filter((v) => Number(v.codigoservicoescrit) === Number(serv.codigo) && String(v.competencia ?? "").slice(0, 7) === f.competencia);
    if (!simular && mesmo.length && !window.confirm(`Já existe ${mesmo.length} lançamento pendente de "${serv.descricao}" em ${f.competencia.split("-").reverse().join("/")} para este cliente (abaixo, em Variáveis pendentes).\n\nPara cobrar o que já existe, use o botão Faturar dele. Lançar OUTRO mesmo assim?`)) return;
    setOcupado(true);
    try {
      const r = await fetch("/api/financeiro/contas-receber/variaveis", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codigocliente: cliente.codigocliente, codigoservicoescrit: serv.codigo, competencia: f.competencia, valorTotal: num(f.valor), parcelas: Number(f.parcelas), vencimento: f.vencimento, descricao: f.descricao, escritorio: Number(escritorio), faturar: f.faturar, mesmaEmissao: f.mesmaEmissao, especie: f.especie, simular }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Erro.");
      setRes(j);
      if (simular) setSimOk(true); else if (j.simulado !== true) { setMudou(true); setSimOk(false); void carregarPend(); }
    } catch (e) { setErro((e as Error).message); } finally { setOcupado(false); }
  }
  async function faturar(competencia: string) {
    if (!cliente) return;
    setErro(""); setOcupado(true);
    try {
      const r = await fetch("/api/financeiro/contas-receber/faturar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codigocliente: cliente.codigocliente, competencia, vencimento: vencPend[competencia] || undefined, escritorio: Number(escritorio), especie: f.especie }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Erro.");
      setRes(j); if (j.simulado !== true) { setMudou(true); void carregarPend(); }
    } catch (e) { setErro((e as Error).message); } finally { setOcupado(false); }
  }
  const total = num(f.valor);
  const nP = Number(f.parcelas), baseC = Math.floor(Math.round(total * 100) / nP), p1 = (Math.round(total * 100) - baseC * (nP - 1)) / 100;
  const porComp = pend.reduce<Record<string, Var[]>>((a, v) => { (a[v.competencia] ??= []).push(v); return a; }, {});

  return (
    <Modal titulo="Nova cobrança" fechar={() => fechar(mudou)}>
      <div style={{ fontSize: 12, opacity: 0.75 }}>Lança o serviço variável no Questor e, com "Faturar agora", já gera a nota REC, o título e o boleto de cada parcela.</div>
      <ClientePicker cliente={cliente} setCliente={setCliente} />
      <label style={campo}>Serviço *
        <input className="search" style={inp} list="cr-servicos" value={servBusca} onChange={(e) => { setServBusca(e.target.value); setSimOk(false); }} placeholder="Digite para buscar (ex.: Regularização, Acordo de Dívidas)" />
        <datalist id="cr-servicos">{servicos.map((x) => <option key={x.codigo} value={`${x.codigo} - ${x.descricao}`} />)}</datalist>
        <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 11, opacity: 0.8 }}><input type="checkbox" checked={servTodos} onChange={(e) => setServTodos(e.target.checked)} /> Mostrar todos os serviços do catálogo (padrão: só os usados pelo Financeiro)</label>
      </label>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 14 }}>
        <label style={campo}>Competência (igual em todas as parcelas)<input className="search" style={inp} type="month" value={f.competencia} onChange={(e) => mexe("competencia", e.target.value)} /></label>
        <label style={campo}>Valor total (R$) *<input className="search" style={inp} value={f.valor} onChange={(e) => mexe("valor", e.target.value)} placeholder="0,00" /></label>
        <label style={campo}>Parcelas
          <select className="search" style={inp} value={f.parcelas} onChange={(e) => mexe("parcelas", e.target.value)}><option value="1">À vista</option><option value="2">2x</option><option value="3">3x</option></select>
        </label>
        <label style={campo}>{Number(f.parcelas) > 1 ? "1º vencimento *" : "Vencimento *"}<input className="search" style={inp} type="date" value={f.vencimento} onChange={(e) => mexe("vencimento", e.target.value)} /></label>
      </div>
      <label style={campo}>Descrição (vai na nota)<input className="search" style={inp} maxLength={180} value={f.descricao} onChange={(e) => mexe("descricao", e.target.value)} placeholder="ex.: Contabilidade retroativa" /></label>
      <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}><input type="checkbox" checked={f.faturar} onChange={(e) => mexe("faturar", e.target.checked)} /> Faturar agora (gera a nota, título e boleto)</label>
      {f.faturar && <div style={{ display: "flex", gap: 16, alignItems: "center", fontSize: 13 }}><span style={{ opacity: 0.8 }}>Tipo de nota:</span>{(["REC", "NF"] as const).map((x) => <label key={x} style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="radio" name="especie-nota" checked={f.especie === x} onChange={() => mexe("especie", x)} /> {x === "REC" ? "REC (recibo)" : "NF (nota fiscal de serviço)"}</label>)}</div>}
      {f.faturar && f.especie === "NF" && <div className="banner" style={{ fontSize: 12 }}>A NF fica registrada no Questor (RPS). A NFS-e na prefeitura sai pela emissão de NFS-e do Núcleo, como as demais NFs.</div>}
      {f.faturar && Number(f.parcelas) > 1 && <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}><input type="checkbox" checked={f.mesmaEmissao} onChange={(e) => mexe("mesmaEmissao", e.target.checked)} /> Mesma data de emissão da 1ª parcela ({f.competencia.split("-").reverse().join("/")}) nas {f.parcelas} parcelas, para identificar o parcelamento</label>}
      {num(f.valor) > 0 && <div style={{ fontSize: 12, opacity: 0.8 }}>{nP > 1 ? `${brl(total)} em ${nP}x: ${p1 === baseC / 100 ? `${nP} parcelas de ${brl(p1)}` : `1ª de ${brl(p1)} + ${nP - 1}x de ${brl(baseC / 100)}`}, uma por mês, mesmo dia de vencimento.` : `Total ${brl(total)}.`}</div>}
      {erro && <div className="banner error">{erro}</div>}
      <Resultado r={res} />
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
        <button className="btn" disabled={ocupado} onClick={() => void lancar(true)}>Simular</button>
        <button className="btn primary" disabled={ocupado || !simOk} title={simOk ? "" : "Simule primeiro"} onClick={() => void lancar(false)}>{ocupado ? "Gravando…" : liberado ? (f.faturar ? "Lançar e faturar" : "Lançar") : "Lançar (modo teste)"}</button>
      </div>

      {cliente && Object.keys(porComp).length > 0 && (
        <div style={{ borderTop: "1px solid var(--border, #2a3756)", paddingTop: 10, display: "grid", gap: 6 }}>
          <div style={{ fontSize: 13, fontWeight: 600 }}>Variáveis pendentes de faturar deste cliente</div>
          {porComp[f.competencia] && <div className="banner" style={{ fontSize: 12 }}>Atenção: já existem {porComp[f.competencia].length} lançamento(s) pendente(s) em {f.competencia.split("-").reverse().join("/")} para este cliente. A Nova cobrança fatura só o que você lançar agora; os pendentes continuam aqui até alguém faturar ou excluir.</div>}
          {Object.entries(porComp).sort().map(([comp, vs]) => (
            <div key={comp} style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "space-between", fontSize: 13, flexWrap: "wrap" }}>
              <span><b>{comp.split("-").reverse().join("/")}</b> · {vs.map((v) => `${v.servico} ${brl(v.valor)}${v.observacao ? ` (${v.observacao})` : ""}`).join("; ")}</span>
              <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
                <input className="search" type="date" title="Vencimento do boleto (obrigatório se o lançamento foi feito fora do Núcleo)" value={vencPend[comp] ?? ""} onChange={(e) => setVencPend({ ...vencPend, [comp]: e.target.value })} />
                <button className="btn" disabled={ocupado} onClick={() => void faturar(comp)}>Faturar {comp.split("-").reverse().join("/")}</button>
              </span>
            </div>
          ))}
        </div>
      )}
    </Modal>
  );
}

/** Envio do boleto por e-mail ao cliente (como o e-Doc do FIN): sugere o e-mail do cadastro do Questor. */
function EnviarBoleto({ t }: { t: Titulo }) {
  const [para, setPara] = useState("");
  const [msg, setMsg] = useState("");
  const [estado, setEstado] = useState<"" | "carregando" | "enviando">("carregando");
  const [res, setRes] = useState<{ ok: boolean; texto: string } | null>(null);
  useEffect(() => {
    fetch(`/api/financeiro/contas-receber/${encodeURIComponent(t.id)}/enviar?codigocliente=${t.codigocliente}&escritorio=${t.escritorio}`)
      .then((r) => r.json()).then((j) => setPara((j.emails ?? []).join("; "))).catch(() => null).finally(() => setEstado(""));
  }, [t.id, t.codigocliente, t.escritorio]);
  async function enviar() {
    if (!window.confirm(`Enviar o boleto ${t.documento} para ${para}?`)) return;
    setEstado("enviando"); setRes(null);
    try {
      const r = await fetch(`/api/financeiro/contas-receber/${encodeURIComponent(t.id)}/enviar`, { method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ para, mensagem: msg, escritorio: t.escritorio, cliente: t.cliente, documento: t.documento, valor: t.saldo > 0 ? t.saldo : t.valor_original, vencimento: t.vencimento }) });
      const j = await r.json();
      setRes(r.ok ? { ok: true, texto: `Enviado para ${(j.para ?? []).join(", ")} (saiu de ${j.de}).` } : { ok: false, texto: j.error ?? "Falha ao enviar." });
    } catch { setRes({ ok: false, texto: "Falha ao enviar." }); }
    setEstado("");
  }
  return (
    <div style={{ display: "grid", gap: 8, padding: 10, border: "1px solid var(--border, #2a3756)", borderRadius: 10 }}>
      <label style={campo}>Para (separe vários e-mails com ;)
        <input className="search" style={inp} value={para} onChange={(e) => setPara(e.target.value)} placeholder={estado === "carregando" ? "Buscando e-mail do cadastro…" : "email@cliente.com.br"} />
      </label>
      <label style={campo}>Mensagem (opcional)
        <textarea className="search" style={{ ...inp, minHeight: 60 }} value={msg} onChange={(e) => setMsg(e.target.value)} placeholder="Segue em anexo o boleto referente aos nossos serviços." />
      </label>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <button className="btn primary" disabled={!para.trim() || estado !== ""} onClick={() => void enviar()}>{estado === "enviando" ? "Enviando…" : "Enviar boleto"}</button>
        <span style={{ fontSize: 11, opacity: 0.65 }}>Vai com o PDF anexo, saindo do seu e-mail. O cliente pode responder direto para você.</span>
      </div>
      {res && <div className={`banner ${res.ok ? "" : "error"}`} style={{ fontSize: 13 }}>{res.texto}</div>}
    </div>
  );
}
