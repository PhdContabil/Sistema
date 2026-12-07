"use client";

// Fiscal › Notas Fiscais › Consultar notas: NFS-e emitidas e recebidas da empresa,
// lidas na hora do Portal Nacional (procuração para a PHD). Nada fica guardado.
// Seleciona para exportar os XML (zip), abrir o PDF ou importar no Q-Drive do Zen.
import { useEffect, useMemo, useState } from "react";
import JSZip from "jszip";
import { st, Campo, Tabela, Modal, brl, dt, fmtDoc } from "../mei/ui";

interface EmpresaCons { codigoempresa: number; nome: string; cnpj: string; cert_validade?: string | null; cert_titular?: string | null }
/** Certificado do cliente no prazo: a consulta usa ele; senão, a procuração da PHD. */
const certOk = (e: EmpresaCons) => !!e.cert_validade && Date.parse(e.cert_validade) > Date.now();
const fmtData = (v?: string | null) => (v ? new Date(v).toLocaleDateString("pt-BR") : "");
interface EmpresaLista { codigoempresa: number; nome: string; cnpj: string }
interface Nota {
  nsu: number; chave: string; numero: string; competencia: string; emissao: string;
  prestador_doc: string; prestador_nome: string; tomador_doc: string; tomador_nome: string;
  valor: number; descricao: string; tipo: "emitida" | "recebida"; cancelada: boolean; xml_gz: string;
  retencoes?: Retencoes;
}
interface Retencoes { iss: number; pis: number; cofins: number; csll: number; ir: number; inss: number; total: number; liquido: number }
const RET: [keyof Retencoes, string][] = [["iss", "ISS retido"], ["pis", "PIS"], ["cofins", "COFINS"], ["csll", "CSLL"], ["ir", "IR"], ["inss", "INSS"]];
const temRet = (n: Nota) => (n.retencoes?.total ?? 0) > 0;

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

async function xmlDe(gz: string): Promise<string> {
  const bin = Uint8Array.from(atob(gz), (c) => c.charCodeAt(0));
  const fluxo = new Blob([bin]).stream().pipeThrough(new DecompressionStream("gzip"));
  return await new Response(fluxo).text();
}
function baixar(nome: string, blob: Blob) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = nome; a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 5000);
}
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
/** Padrão: mês anterior inteiro. */
const mesAnterior = () => { const h = new Date(); return { de: iso(new Date(h.getFullYear(), h.getMonth() - 1, 1)), ate: iso(new Date(h.getFullYear(), h.getMonth(), 0)) }; };
const nomeXml = (n: Nota) => `NFSe-${n.tipo}-${n.numero || n.chave.slice(-10)}-${n.chave}.xml`;

export default function ConsultaNotas() {
  const [empresas, setEmpresas] = useState<EmpresaCons[]>([]);
  const [lista, setLista] = useState<EmpresaLista[]>([]);
  const [cadAberto, setCadAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const [buscaEmp, setBuscaEmp] = useState("");
  const [gerir, setGerir] = useState(false);
  const [abertoEmp, setAbertoEmp] = useState(false);
  const [emp, setEmp] = useState<EmpresaCons | null>(null);
  const [notas, setNotas] = useState<Nota[]>([]);
  const [carregando, setCarregando] = useState("");
  const [erro, setErro] = useState("");
  const [msg, setMsg] = useState("");
  const [sel, setSel] = useState<Set<string>>(new Set());
  const [ocupado, setOcupado] = useState("");
  const [per, setPer] = useState({ campo: "competencia", ...mesAnterior() });
  /** Período da última consulta (o que está na tela). */
  const [perConsultado, setPerConsultado] = useState<typeof per | null>(null);
  const [f, setF] = useState({ tipo: "", texto: "", situacao: "validas", retencao: "" });
  const [detalhe, setDetalhe] = useState<Nota | null>(null);

  const carregarEmpresas = () => fetch("/api/fiscal/nfse/consulta?acao=empresas").then((r) => r.json()).then((j) => setEmpresas(j.empresas ?? [])).catch(() => setEmpresas([]));
  useEffect(() => { void carregarEmpresas(); }, []);
  useEffect(() => {
    if (cadAberto && !lista.length) fetch("/api/fiscal/nfse/empresas").then((r) => r.json()).then((j) => setLista(j.empresas ?? [])).catch(() => setLista([]));
  }, [cadAberto, lista.length]);

  async function cadastrar(e: EmpresaLista) {
    setErro("");
    const r = await fetch("/api/fiscal/nfse/consulta", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "cadastrar", ...e }) });
    const j = await r.json();
    if (!r.ok) { setErro(j.error ?? "Falha ao cadastrar."); return; }
    setEmpresas(j.empresas ?? []); setCadAberto(false); setBusca("");
  }
  async function remover(e: EmpresaCons) {
    if (!confirm(`Tirar ${e.nome} da consulta de notas?`)) return;
    const r = await fetch("/api/fiscal/nfse/consulta", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "remover", codigoempresa: e.codigoempresa }) });
    const j = await r.json();
    if (r.ok) { setEmpresas(j.empresas ?? []); if (emp?.codigoempresa === e.codigoempresa) { setEmp(null); setNotas([]); } }
  }

  const [certPara, setCertPara] = useState<EmpresaCons | null>(null);
  const [certSenha, setCertSenha] = useState("");
  const [certArq, setCertArq] = useState<File | null>(null);
  const [certMsg, setCertMsg] = useState("");
  async function enviarCert() {
    if (!certPara || !certArq) return;
    setCertMsg("Conferindo o certificado…");
    const fd = new FormData();
    fd.append("codigoempresa", String(certPara.codigoempresa)); fd.append("arquivo", certArq); fd.append("senha", certSenha);
    const r = await fetch("/api/fiscal/nfse/consulta", { method: "POST", body: fd });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setCertMsg(j.error ?? "Falha ao enviar o certificado."); return; }
    atualizarEmpresas(j.empresas ?? []);
    setCertPara(null); setCertSenha(""); setCertArq(null); setCertMsg("");
    setMsg(`Certificado de ${j.cert?.titular ?? ""} guardado (vence ${fmtData(j.cert?.validade)}). As consultas dessa empresa passam a usar ele.`);
  }
  async function removerCert(e: EmpresaCons) {
    if (!confirm(`Remover o certificado de ${e.nome}? A consulta volta a usar a procuração da PHD.`)) return;
    const r = await fetch("/api/fiscal/nfse/consulta", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "remover_cert", codigoempresa: e.codigoempresa }) });
    const j = await r.json().catch(() => ({}));
    if (r.ok) atualizarEmpresas(j.empresas ?? []); else setErro(j.error ?? "Falha.");
  }
  function atualizarEmpresas(lst: EmpresaCons[]) {
    setEmpresas(lst);
    setEmp((atual) => (atual ? lst.find((x) => x.codigoempresa === atual.codigoempresa) ?? atual : atual));
  }
  const seloCert = (e: EmpresaCons) => certOk(e)
    ? <span style={{ fontSize: 12, color: "var(--ok)" }} title={e.cert_titular ?? ""}>certificado do cliente · vence {fmtData(e.cert_validade)}</span>
    : e.cert_validade ? <span style={{ fontSize: 12, color: "var(--div)" }}>certificado vencido em {fmtData(e.cert_validade)} · usando procuração PHD</span>
    : <span style={{ ...st.mut, fontSize: 12 }}>procuração PHD</span>;

  function escolher(e: EmpresaCons) { setEmp(e); setNotas([]); setPerConsultado(null); setSel(new Set()); setErro(""); setMsg(""); }

  async function consultar() {
    const e = emp;
    if (!e) return;
    if (!per.de || !per.ate || per.de > per.ate) { setErro("Informe o período (De e Até)."); return; }
    setPerConsultado(per); setNotas([]); setSel(new Set()); setErro(""); setMsg("");
    const todas: Nota[] = []; const canc = new Set<string>();
    let nsu = 0;
    try {
      for (let volta = 0; volta < 40; volta++) {
        setCarregando(`Lendo o Portal Nacional… ${todas.length} nota(s)`);
        const r = await fetch(`/api/fiscal/nfse/consulta?cnpj=${e.cnpj}&nsu=${nsu}&ate=${per.ate}`);
        const j = await r.json();
        if (!r.ok) { setErro(j.error ?? `Erro ${r.status}`); break; }
        todas.push(...(j.notas as Nota[]));
        if (volta === 0 && j.aviso) setMsg(j.aviso);
        (j.canceladas as string[]).forEach((c) => canc.add(c.replace(/\D/g, "")));
        setNotas(todas.map((n) => ({ ...n, cancelada: canc.has(n.chave) })));
        if (!j.incompleto) break;
        nsu = j.proximoNsu;
      }
    } catch (x) { setErro(x instanceof Error ? x.message : "Falha na consulta."); }
    finally { setCarregando(""); }
  }

  const filtradas = useMemo(() => notas.filter((n) => {
    if (f.tipo && n.tipo !== f.tipo) return false;
    if (f.situacao === "validas" && n.cancelada) return false;
    if (f.situacao === "canceladas" && !n.cancelada) return false;
    if (f.retencao === "com" && !temRet(n)) return false;
    if (f.retencao === "sem" && temRet(n)) return false;
    if (f.retencao === "iss" && !(n.retencoes?.iss ?? 0)) return false;
    if (perConsultado) {
      const ref = perConsultado.campo === "emissao" ? n.emissao : n.competencia;
      if (ref < perConsultado.de || ref > perConsultado.ate) return false;
    }
    const t = semAcento(f.texto.trim()), d = f.texto.replace(/\D/g, "");
    if (t && !(semAcento(n.prestador_nome).includes(t) || semAcento(n.tomador_nome).includes(t) || semAcento(n.descricao).includes(t)
      || (d.length >= 3 && (n.prestador_doc.includes(d) || n.tomador_doc.includes(d) || n.numero === d)))) return false;
    return true;
  }).sort((a, b) => (b.emissao + b.numero).localeCompare(a.emissao + a.numero)), [notas, f, perConsultado]);

  /**
   * Notas emitidas que o Portal Nacional não distribuiu: a numeração da NFS-e é
   * sequencial por emissor (município + ambiente gerador, início da chave), então
   * um buraco entre duas notas lidas é nota que existe mas não veio. Usa todas as
   * notas lidas (não só as do período) e mostra os buracos vizinhos do período.
   */
  const faltando = useMemo(() => {
    if (!perConsultado) return [] as { numero: number; antes?: Nota; depois?: Nota }[];
    const noPer = (n: Nota) => { const r = perConsultado.campo === "emissao" ? n.emissao : n.competencia; return r >= perConsultado.de && r <= perConsultado.ate; };
    const grupos = new Map<string, Nota[]>();
    for (const n of notas) {
      if (n.tipo !== "emitida" || !/^\d+$/.test(n.numero) || n.chave.length < 9) continue;
      const g = n.chave.slice(0, 8);
      grupos.set(g, [...(grupos.get(g) ?? []), n]);
    }
    const out: { numero: number; antes?: Nota; depois?: Nota }[] = [];
    for (const L of grupos.values()) {
      L.sort((a, b) => Number(a.numero) - Number(b.numero));
      for (let i = 1; i < L.length; i++) {
        const a = L[i - 1], b = L[i];
        if (!noPer(a) && !noPer(b)) continue;
        for (let k = Number(a.numero) + 1; k < Number(b.numero) && out.length < 50; k++) out.push({ numero: k, antes: a, depois: b });
      }
    }
    return out;
  }, [notas, perConsultado]);

  const soma = (L: Nota[]) =>L.reduce((a, n) => a + Number(n.valor || 0), 0);
  const emi = filtradas.filter((n) => n.tipo === "emitida" && !n.cancelada), rec = filtradas.filter((n) => n.tipo === "recebida" && !n.cancelada);
  const canceladas = filtradas.filter((n) => n.cancelada);
  const comRet = filtradas.filter((n) => !n.cancelada && temRet(n));
  const issRetRec = filtradas.filter((n) => !n.cancelada && n.tipo === "recebida" && (n.retencoes?.iss ?? 0) > 0);
  const somaRet = (L: Nota[], k: keyof Retencoes) => L.reduce((a, n) => a + Number(n.retencoes?.[k] ?? 0), 0);
  const selecionadas = filtradas.filter((n) => sel.has(n.chave));
  const todasMarcadas = filtradas.length > 0 && filtradas.every((n) => sel.has(n.chave));
  const marcar = (c: string) => setSel((s) => { const x = new Set(s); if (x.has(c)) x.delete(c); else x.add(c); return x; });
  const marcarTodas = () => setSel(todasMarcadas ? new Set() : new Set(filtradas.map((n) => n.chave)));

  async function exportarXml(L: Nota[]) {
    if (!L.length) return;
    setOcupado("xml");
    try {
      if (L.length === 1) { baixar(nomeXml(L[0]), new Blob([await xmlDe(L[0].xml_gz)], { type: "text/xml" })); return; }
      const zip = new JSZip();
      for (const n of L) zip.file(nomeXml(n), await xmlDe(n.xml_gz));
      baixar(`NFSe-${emp?.cnpj ?? ""}-${L.length}-notas.zip`, await zip.generateAsync({ type: "blob" }));
    } catch (x) { setErro(x instanceof Error ? x.message : "Falha ao exportar."); }
    finally { setOcupado(""); }
  }
  async function abrirPdf(n: Nota) {
    setOcupado(`pdf-${n.chave}`); setErro("");
    try {
      const r = await fetch("/api/fiscal/nfse/consulta/pdf", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ chave: n.chave, xml_gz: n.xml_gz }) });
      if (!r.ok) { const j = await r.json().catch(() => ({})); setErro(j.error ?? `Erro ${r.status}`); return; }
      if (r.headers.get("X-Danfse-Origem") === "local")
        setErro(`O Portal Nacional não entregou o PDF oficial; abri o gerado pelo Núcleo. Motivo: ${decodeURIComponent(r.headers.get("X-Danfse-Motivo") ?? "")}`);
      window.open(URL.createObjectURL(await r.blob()), "_blank");
    } finally { setOcupado(""); }
  }
  async function enviarZen(L: Nota[]) {
    const validas = L.filter((n) => !n.cancelada);
    if (!validas.length || !confirm(`Importar ${validas.length} NFS-e no Q-Drive do Questor Zen (emitidas como saída, recebidas como entrada)?${L.length > validas.length ? `\n\n${L.length - validas.length} cancelada(s) fica(m) de fora.` : ""}`)) return;
    setOcupado("zen"); setErro(""); setMsg("");
    let ok = 0; const falhas: string[] = [];
    try {
      for (let i = 0; i < validas.length; i += 20) {
        setMsg(`Enviando ao Zen… ${Math.min(i + 20, validas.length)} de ${validas.length}`);
        const lote = validas.slice(i, i + 20).map((n) => ({ chave: n.chave, numero: n.numero, tipo: n.tipo, xml_gz: n.xml_gz }));
        const r = await fetch("/api/fiscal/nfse/consulta/zen", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ itens: lote }) });
        const j = await r.json();
        if (!r.ok) { setErro(j.error ?? `Erro ${r.status}`); break; }
        for (const x of j.resultados as { chave: string; ok: boolean; mensagem?: string }[]) {
          if (x.ok) ok++; else falhas.push(`${validas.find((n) => n.chave === x.chave)?.numero ?? x.chave}: ${x.mensagem}`);
        }
      }
      setMsg(`Q-Drive: ${ok} nota(s) importada(s)${falhas.length ? `, ${falhas.length} com erro — ${falhas.slice(0, 3).join(" · ")}${falhas.length > 3 ? " …" : ""}` : ""}.`);
    } catch (x) { setErro(x instanceof Error ? x.message : "Falha ao enviar."); }
    finally { setOcupado(""); }
  }

  const card = (titulo: string, qtd: number, valor: number, cor: string) => (
    <div style={{ ...st.card, marginBottom: 0, borderLeft: `4px solid ${cor}` }}>
      <div style={{ ...st.mut, fontSize: 12, textTransform: "uppercase" }}>{titulo}</div>
      <div style={{ fontSize: 22, fontWeight: 700, color: cor }}>{brl(valor)}</div>
      <div style={st.mut}>{qtd} nota(s)</div>
    </div>
  );
  const tt = semAcento(busca.trim()), dd = busca.replace(/\D/g, "");
  const opcoes = lista.filter((e) => !empresas.some((x) => x.codigoempresa === e.codigoempresa))
    .filter((e) => !tt || String(e.codigoempresa) === dd || semAcento(e.nome).includes(tt) || (dd.length >= 4 && e.cnpj.includes(dd))).slice(0, 30);

  const tb = semAcento(buscaEmp.trim()), db = buscaEmp.replace(/D/g, "");
  const empFiltradas = empresas.filter((e) => !tb || String(e.codigoempresa) === db || semAcento(e.nome).includes(tb) || (db.length >= 4 && e.cnpj.includes(db)));

  return (
    <div>
      <div style={st.card}>
        <div style={{ display: "flex", alignItems: "flex-end", gap: 10, flexWrap: "wrap" }}>
          <Campo label={`Empresa (${empresas.length} cadastradas)`}>
            <div style={{ position: "relative" }}>
              <input style={{ ...st.input, width: 460, maxWidth: "100%" }} disabled={!!carregando}
                placeholder={emp ? `${emp.codigoempresa} - ${emp.nome}` : "Digite nome, código ou CNPJ"}
                value={abertoEmp ? buscaEmp : (emp ? `${emp.codigoempresa} - ${emp.nome}` : "")}
                onFocus={() => { setBuscaEmp(""); setAbertoEmp(true); }}
                onBlur={() => setTimeout(() => setAbertoEmp(false), 150)}
                onChange={(e) => setBuscaEmp(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter" && empFiltradas[0]) { escolher(empFiltradas[0]); setAbertoEmp(false); (e.target as HTMLInputElement).blur(); } if (e.key === "Escape") (e.target as HTMLInputElement).blur(); }} />
              {abertoEmp && (
                <div style={{ position: "absolute", top: "100%", left: 0, zIndex: 20, width: 460, maxWidth: "90vw", maxHeight: 300, overflowY: "auto", background: "var(--card, #fff)", border: "1px solid var(--border)", borderRadius: 8, boxShadow: "0 6px 20px rgba(0,0,0,.15)", marginTop: 4 }}>
                  {empFiltradas.length === 0 && <div style={{ padding: "8px 12px", ...st.mut }}>Nenhuma empresa encontrada.</div>}
                  {empFiltradas.map((e) => (
                    <div key={e.codigoempresa} onMouseDown={(ev) => { ev.preventDefault(); escolher(e); setAbertoEmp(false); (document.activeElement as HTMLElement)?.blur(); }}
                      style={{ padding: "7px 12px", cursor: "pointer", fontSize: 13, background: emp?.codigoempresa === e.codigoempresa ? "rgba(0,0,0,.06)" : undefined }}
                      onMouseEnter={(ev) => (ev.currentTarget.style.background = "rgba(0,0,0,.08)")} onMouseLeave={(ev) => (ev.currentTarget.style.background = emp?.codigoempresa === e.codigoempresa ? "rgba(0,0,0,.06)" : "")}>
                      <b>{e.codigoempresa}</b> - {e.nome} <span style={st.mut}>· {fmtDoc(e.cnpj)}</span>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </Campo>
          <span style={{ flex: 1 }} />
          <button style={st.btn} onClick={() => setGerir(!gerir)}>{gerir ? "Fechar lista" : `Gerenciar empresas (${empresas.length})`}</button>
          <button style={st.btnP} onClick={() => setCadAberto(true)}>+ Cadastrar empresa</button>
        </div>
        {gerir && <div style={{ marginTop: 12, maxHeight: 320, overflowY: "auto" }}><Tabela cab={["Cód.", "Empresa", "CNPJ", "Consulta por", ""]} linhas={empFiltradas.map((e) => [
          e.codigoempresa, e.nome, fmtDoc(e.cnpj), seloCert(e),
          <span key="a" style={{ display: "flex", gap: 6, whiteSpace: "nowrap" }}>
            <button style={{ ...st.btn, padding: "4px 10px" }} onClick={() => { setCertPara(e); setCertMsg(""); setCertSenha(""); setCertArq(null); }}>{e.cert_validade ? "Trocar certificado" : "Enviar certificado"}</button>
            {e.cert_validade && <button style={{ ...st.btn, padding: "4px 10px" }} onClick={() => removerCert(e)}>Tirar certificado</button>}
            <button style={{ ...(emp?.codigoempresa === e.codigoempresa ? st.btnP : st.btn), padding: "4px 10px" }} disabled={!!carregando} onClick={() => escolher(e)}>{emp?.codigoempresa === e.codigoempresa ? "Selecionada" : "Selecionar"}</button>
            <button style={{ ...st.btn, padding: "4px 10px" }} onClick={() => remover(e)}>Remover</button>
          </span>,
        ])} /></div>}
      </div>

      {emp && (
        <div style={st.card}>
          <div style={{ display: "flex", gap: 10, alignItems: "baseline", flexWrap: "wrap", margin: "0 0 10px" }}>
            <h3 style={{ margin: 0, fontSize: 15 }}>{emp.codigoempresa} - {emp.nome} · {fmtDoc(emp.cnpj)}</h3>
            {seloCert(emp)}
            <button style={{ ...st.btn, padding: "2px 8px", fontSize: 12 }} onClick={() => { setCertPara(emp); setCertMsg(""); setCertSenha(""); setCertArq(null); }}>{emp.cert_validade ? "Trocar certificado" : "Enviar certificado do cliente"}</button>
          </div>
          <div style={{ ...st.bar, paddingBottom: 12, borderBottom: "1px solid var(--border)" }}>
            <Campo label="Período por"><select style={st.input} value={per.campo} onChange={(e) => setPer({ ...per, campo: e.target.value })}>
              <option value="competencia">Data de competência</option><option value="emissao">Data de emissão</option></select></Campo>
            <Campo label="Competência (atalho)"><input type="month" style={st.input} value={per.de.slice(0, 7) === per.ate.slice(0, 7) ? per.de.slice(0, 7) : ""}
              onChange={(e) => { const [a, m] = e.target.value.split("-").map(Number); if (a && m) setPer({ ...per, de: iso(new Date(a, m - 1, 1)), ate: iso(new Date(a, m, 0)) }); }} /></Campo>
            <Campo label="De"><input type="date" style={st.input} value={per.de} onChange={(e) => setPer({ ...per, de: e.target.value })} /></Campo>
            <Campo label="Até"><input type="date" style={st.input} value={per.ate} onChange={(e) => setPer({ ...per, ate: e.target.value })} /></Campo>
            <button style={st.btnP} disabled={!!carregando} onClick={consultar}>{carregando ? "Consultando…" : "Consultar"}</button>
          </div>
          {carregando && <p style={st.mut}>{carregando}</p>}
          {!perConsultado && !carregando && <p style={st.mut}>Escolha o período e clique em Consultar.</p>}
          {erro && <p style={{ color: "var(--div)" }}>{erro}</p>}
          {perConsultado && <>
          <p style={{ ...st.mut, margin: "10px 0" }}>Período consultado: {perConsultado.campo === "emissao" ? "emissão" : "competência"} de {dt(perConsultado.de)} a {dt(perConsultado.ate)}</p>
          {!carregando && faltando.length > 0 && (
            <div style={{ border: "1px solid #e0a800", background: "rgba(224,168,0,0.10)", borderRadius: 8, padding: "10px 14px", margin: "0 0 12px" }}>
              <strong>⚠ {faltando.length === 1 ? "1 nota emitida não veio" : `${faltando.length} notas emitidas não vieram`} do Portal Nacional</strong>
              <div style={{ margin: "4px 0" }}>
                {faltando.map((x) => `nº ${x.numero}`).join(", ")}
                {faltando[0].antes?.emissao && faltando[0].depois?.emissao && <span style={st.mut}> · emitida(s) entre {dt(faltando[0].antes.emissao)} e {dt(faltando[faltando.length - 1].depois!.emissao)}</span>}
              </div>
              <div style={st.mut}>A numeração pulou: a nota existe, mas o ADN não a distribuiu para a consulta. Confira no portal da NFS-e e lance manualmente se precisar.</div>
            </div>
          )}
          <div style={{ ...st.grid, gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))" }}>
            {card("Emitidas", emi.length, soma(emi), "var(--ok)")}
            {card("Recebidas", rec.length, soma(rec), "var(--accent)")}
            {card("Canceladas", canceladas.length, soma(canceladas), "var(--div)")}
            {card("Retenções (total retido)", comRet.length, somaRet(comRet, "total"), "#b7791f")}
            {card("ISS retido nas recebidas", issRetRec.length, somaRet(issRetRec, "iss"), "#b7791f")}
          </div>
          <div style={st.bar}>
            <Campo label="Tipo"><select style={st.input} value={f.tipo} onChange={(e) => setF({ ...f, tipo: e.target.value })}>
              <option value="">Emitidas e recebidas</option><option value="emitida">Emitidas</option><option value="recebida">Recebidas</option></select></Campo>
            <Campo label="Situação"><select style={st.input} value={f.situacao} onChange={(e) => setF({ ...f, situacao: e.target.value })}>
              <option value="validas">Válidas</option><option value="canceladas">Canceladas</option><option value="">Todas</option></select></Campo>
            <Campo label="Retenção"><select style={st.input} value={f.retencao} onChange={(e) => setF({ ...f, retencao: e.target.value })}>
              <option value="">Todas</option><option value="com">Com retenção</option><option value="iss">Com ISS retido</option><option value="sem">Sem retenção</option></select></Campo>
            <Campo label="Busca" largura={220}><input style={st.input} placeholder="Nome, CNPJ, nº, descrição" value={f.texto} onChange={(e) => setF({ ...f, texto: e.target.value })} /></Campo>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 8 }}>
            <span style={st.mut}>{filtradas.length} nota(s) · {selecionadas.length} selecionada(s)</span>
            <button style={st.btn} disabled={!selecionadas.length || !!ocupado} onClick={() => exportarXml(selecionadas)}>{ocupado === "xml" ? "Gerando…" : `Exportar XML (${selecionadas.length})`}</button>
            <button style={st.btn} disabled={!selecionadas.length || !!ocupado} onClick={() => enviarZen(selecionadas)}>{ocupado === "zen" ? "Enviando…" : `Enviar ao Zen / Q-Drive (${selecionadas.length})`}</button>
            {msg && <span style={{ ...st.mut, fontSize: 13 }}>{msg}</span>}
          </div>
          <Tabela cab={["", "Tipo", "Nº", "Competência", "Emissão", "Prestador", "Tomador", "Valor", "Retenções", ""]} linhas={[
            [<input key="t" type="checkbox" checked={todasMarcadas} onChange={marcarTodas} title="Marcar todas da lista" />, "", "", "", "", "", "", "", "", ""],
            ...filtradas.map((n) => [
              <input key="c" type="checkbox" checked={sel.has(n.chave)} onChange={() => marcar(n.chave)} />,
              <span key="tp" style={{ color: n.tipo === "emitida" ? "var(--ok)" : "var(--accent)" }}>{n.tipo === "emitida" ? "Emitida" : "Recebida"}</span>,
              <span key="n">{n.numero || "—"}{n.cancelada && <><br /><span style={{ color: "var(--div)", fontSize: 12 }}>CANCELADA</span></>}</span>,
              dt(n.competencia), dt(n.emissao),
              <span key="p">{n.prestador_nome}<br /><span style={st.mut}>{fmtDoc(n.prestador_doc)}</span></span>,
              <span key="to">{n.tomador_nome || "—"}{n.tomador_doc && <><br /><span style={st.mut}>{fmtDoc(n.tomador_doc)}</span></>}</span>,
              <span key="v" style={n.cancelada ? { textDecoration: "line-through", opacity: 0.6 } : undefined}>{brl(n.valor)}</span>,
              temRet(n)
                ? <button key="r" style={{ ...st.btn, padding: "3px 8px", borderColor: "#b7791f", color: "#b7791f", whiteSpace: "nowrap" }} onClick={() => setDetalhe(n)} title="Ver retenções">{brl(n.retencoes!.total)}{(n.retencoes!.iss ?? 0) > 0 ? " · ISS" : ""} ›</button>
                : <span key="r" style={st.mut}>—</span>,
              <span key="a" style={{ display: "flex", gap: 6, whiteSpace: "nowrap" }}>
                <button style={{ ...st.btn, padding: "3px 8px" }} disabled={!!ocupado} onClick={() => abrirPdf(n)}>{ocupado === `pdf-${n.chave}` ? "Abrindo…" : "PDF"}</button>
                <button style={{ ...st.btn, padding: "3px 8px" }} disabled={!!ocupado} onClick={() => exportarXml([n])}>XML</button>
              </span>,
            ]),
          ]} />
          </>}
        </div>
      )}

      {detalhe && (
        <Modal titulo={`Retenções da NFS-e nº ${detalhe.numero}`} fechar={() => setDetalhe(null)}>
          <p style={{ ...st.mut, marginTop: 0 }}>{detalhe.prestador_nome} → {detalhe.tomador_nome || "—"} · emissão {dt(detalhe.emissao)} · competência {dt(detalhe.competencia)}</p>
          <Tabela cab={["Tributo", "Valor retido"]} linhas={[
            ...RET.map(([k, nome]) => [nome, <span key={k} style={Number(detalhe.retencoes?.[k] ?? 0) > 0 ? { fontWeight: 600 } : st.mut}>{brl(Number(detalhe.retencoes?.[k] ?? 0))}</span>]),
            [<strong key="t">Total retido</strong>, <strong key="tv">{brl(detalhe.retencoes?.total ?? 0)}</strong>],
            ["Valor do serviço", brl(detalhe.valor)],
            ["Valor líquido", brl(detalhe.retencoes?.liquido || detalhe.valor - (detalhe.retencoes?.total ?? 0))],
          ]} />
          {(detalhe.retencoes?.iss ?? 0) > 0 && <p style={{ ...st.mut, marginBottom: 0 }}>{detalhe.tipo === "recebida" ? "ISS retido pela empresa como tomadora: precisa ser recolhido em guia do município." : "ISS retido pelo tomador: não entra no DAS/guia da empresa."}</p>}
        </Modal>
      )}
      {certPara && (
        <Modal titulo={`Certificado A1 · ${certPara.nome}`} fechar={() => setCertPara(null)}>
          <p style={st.mut}>Com o certificado do próprio cliente, a consulta ao Portal Nacional é feita como a empresa e traz notas que pela procuração da PHD às vezes ficam de fora. Enquanto estiver no prazo, as consultas dessa empresa usam ele; vencido ou removido, voltam para a procuração da PHD. O arquivo e a senha ficam guardados cifrados.</p>
          <Campo label="Arquivo (.pfx ou .p12)"><input type="file" accept=".pfx,.p12" onChange={(e) => setCertArq(e.target.files?.[0] ?? null)} /></Campo>
          <Campo label="Senha do certificado"><input type="password" autoComplete="new-password" style={st.input} value={certSenha} onChange={(e) => setCertSenha(e.target.value)} /></Campo>
          {certMsg && <p style={{ color: /Conferindo/.test(certMsg) ? "var(--muted)" : "var(--div)" }}>{certMsg}</p>}
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", marginTop: 10 }}>
            <button style={st.btn} onClick={() => setCertPara(null)}>Cancelar</button>
            <button style={st.btnP} disabled={!certArq || !certSenha} onClick={enviarCert}>Salvar certificado</button>
          </div>
        </Modal>
      )}
      {cadAberto && (
        <Modal titulo="Cadastrar empresa para consulta de notas" fechar={() => setCadAberto(false)}>
          <Campo label="Buscar no cadastro de empresas"><input autoFocus style={st.input} placeholder="Código, nome ou CNPJ" value={busca} onChange={(e) => setBusca(e.target.value)} /></Campo>
          {!lista.length && <p style={st.mut}>Carregando empresas…</p>}
          <div style={{ marginTop: 10 }}>
            <Tabela cab={["Cód.", "Empresa", "CNPJ", ""]} linhas={opcoes.map((e) => [
              e.codigoempresa, e.nome, fmtDoc(e.cnpj),
              <button key="b" style={{ ...st.btnP, padding: "3px 10px" }} disabled={(e.cnpj ?? "").replace(/\D/g, "").length !== 14} onClick={() => cadastrar(e)}>Cadastrar</button>,
            ])} />
          </div>
          <p style={{ ...st.mut, fontSize: 12 }}>A consulta usa a procuração eletrônica do cliente para a PHD no Emissor Nacional. As notas não ficam guardadas no Núcleo.</p>
        </Modal>
      )}
    </div>
  );
}
