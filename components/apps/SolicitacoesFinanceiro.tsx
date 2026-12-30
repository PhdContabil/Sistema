"use client";

// Financeiro › Solicitações Financeiras: qualquer pessoa abre e acompanha as suas;
// Financeiro (Débora, Graciele, Eloiza), T.I. e Diretoria veem todas e mudam o status.
import { useEffect, useMemo, useState } from "react";
import { EMPRESAS_PAGADORAS, nomeEmpresaCurto, type DadosRecibo } from "@/lib/financeiro/recibo";

const CATEGORIAS: Record<string, string> = { compra: "Compra", reembolso: "Reembolso", vt: "Vale-transporte", outros: "Outros" };
const STATUS: { id: string; nome: string; cor: string }[] = [
  { id: "aberta", nome: "Aberta", cor: "#3b82f6" },
  { id: "em_analise", nome: "Em análise", cor: "#d97706" },
  { id: "aprovada", nome: "Aprovada", cor: "#16a34a" },
  { id: "recusada", nome: "Recusada", cor: "#e5484d" },
  { id: "concluida", nome: "Concluída", cor: "#6b7280" },
];
const COR = Object.fromEntries(STATUS.map((s) => [s.id, s.cor]));
const NOME = Object.fromEntries(STATUS.map((s) => [s.id, s.nome]));

interface Solic {
  id: number; criado_em: string; atualizado_em: string; criado_por: string; criado_por_nome: string | null;
  categoria: string; item: string; descricao: string | null; valor: number | null; link: string | null;
  status: string; n_comentarios?: number; n_anexos?: number;
  itens?: { item: string; quantidade: number; valor: number | null; link: string | null; descricao: string | null }[];
  reembolso?: Reemb | null;
  recibo?: (DadosRecibo & { por?: string; em?: string }) | null;
}
type Reemb = { tipo_doc?: "cpf" | "cnpj"; forma: "pix" | "conta" | "vt" | "recibo"; pix_tipo?: string; pix_chave?: string; banco?: string; agencia?: string; conta?: string; titular?: string; documento?: string ; dados_pagamento?: boolean; pag?: Pag; pagamento?: Pag | null };
type Pag = { forma: "pix" | "conta"; pix_tipo?: string; pix_chave?: string; banco?: string; agencia?: string; conta?: string; titular?: string; documento?: string };
const PAG_VAZIO: Pag = { forma: "pix", pix_tipo: "cpf", pix_chave: "", banco: "", agencia: "", conta: "", titular: "", documento: "" };
const textoPag = (p: Pag) => p.forma === "conta" ? `${p.banco} · ag. ${p.agencia} · conta ${p.conta} · titular ${p.titular}${p.documento ? ` (${p.documento})` : ""}` : `Pix (${({ cpf: "CPF", email: "e-mail", telefone: "celular", aleatoria: "chave aleatória" } as Record<string, string>)[p.pix_tipo ?? ""] ?? p.pix_tipo}): ${p.pix_chave} · titular ${p.titular}${p.documento ? ` (${p.documento})` : ""}`;
const REEMB_VAZIO: Reemb = { forma: "pix", pix_tipo: "cpf", pix_chave: "", banco: "", agencia: "", conta: "", titular: "", documento: "" };
const textoReemb = (d: Reemb) => d.forma === "vt" || d.forma === "recibo" ? `${(d.tipo_doc ?? "cpf").toUpperCase()}: ${d.documento ?? ""}${d.titular ? ` · ${d.titular}` : ""}${d.pagamento ? ` · Pagamento: ${textoPag(d.pagamento)}` : ""}` : d.forma === "conta"
  ? `${d.banco} · agência ${d.agencia} · conta ${d.conta}`
  : `Pix (${({ cpf: "CPF", email: "e-mail", telefone: "celular", aleatoria: "chave aleatória" } as Record<string, string>)[d.pix_tipo ?? ""] ?? d.pix_tipo}): ${d.pix_chave}`;
interface Anexo { id: number; nome: string | null; tipo: string | null; criado_em: string; criado_por: string }
interface Coment { id: number; criado_em: string; autor: string; autor_nome: string | null; texto: string }

const brl = (v: number | null) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const dth = (v: string) => new Date(v).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
const Selo = ({ s }: { s: string }) => (
  <span style={{ fontSize: 11, padding: "2px 8px", borderRadius: 999, border: `1px solid ${COR[s] ?? "#888"}`, color: COR[s] ?? "#888", fontWeight: 600, whiteSpace: "nowrap" }}>{NOME[s] ?? s}</span>
);

async function enviarArquivos(id: number, arquivos: File[]) {
  const erros: string[] = [];
  for (const f of arquivos) {
    const fd = new FormData(); fd.append("arquivo", f);
    const r = await fetch(`/api/financeiro/solicitacoes/${id}/anexos`, { method: "POST", body: fd });
    if (!r.ok) erros.push(`${f.name}: ${(await r.json().catch(() => ({}))).error ?? r.status}`);
  }
  return erros;
}

/** Área de anexos: escolher arquivo ou colar (Ctrl+V) um print. */
function Anexador({ arquivos, setArquivos }: { arquivos: File[]; setArquivos: (f: File[]) => void }) {
  return (
    <div
      tabIndex={0}
      onPaste={(e) => {
        const fs = Array.from(e.clipboardData.files).filter((f) => f.type.startsWith("image/"));
        if (fs.length) { e.preventDefault(); setArquivos([...arquivos, ...fs.map((f, i) => new File([f], f.name && f.name !== "image.png" ? f.name : `print-${Date.now()}-${i}.png`, { type: f.type }))]); }
      }}
      style={{ border: "1px dashed var(--border)", borderRadius: 8, padding: 10, fontSize: 13, color: "var(--muted)" }}
    >
      <label style={{ cursor: "pointer", color: "var(--accent)" }}>
        Escolher imagem/PDF
        <input type="file" multiple accept="image/*,application/pdf" style={{ display: "none" }}
          onChange={(e) => { setArquivos([...arquivos, ...Array.from(e.target.files ?? [])]); e.target.value = ""; }} />
      </label>{" "}ou clique aqui e cole um print (Ctrl+V).
      {arquivos.length > 0 && (
        <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
          {arquivos.map((f, i) => (
            <li key={i}>{f.name} <button type="button" className="cd-link" onClick={() => setArquivos(arquivos.filter((_, j) => j !== i))}>remover</button></li>
          ))}
        </ul>
      )}
    </div>
  );
}

function Modal({ titulo, fechar, children, fixo }: { titulo: string; fechar: () => void; children: React.ReactNode; fixo?: boolean }) {
  return (
    <div onClick={fixo ? undefined : fechar} style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", zIndex: 1000, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "40px 16px", overflowY: "auto" }}>
      <div onClick={(e) => e.stopPropagation()} style={{ background: "var(--surface, var(--bg))", color: "var(--text)", border: "1px solid var(--border)", borderRadius: 12, width: "100%", maxWidth: 640, padding: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>{titulo}</h2>
          <button className="btn" onClick={fechar}>Fechar</button>
        </div>
        {children}
      </div>
    </div>
  );
}

const campo: React.CSSProperties = { display: "grid", gap: 4, fontSize: 12, color: "var(--muted)" };
/** Input que cabe na coluna do grid (o .search tem largura mínima própria). */
const cabe: React.CSSProperties = { width: "100%", minWidth: 0, boxSizing: "border-box" };

type ItemForm = { item: string; quantidade: string; valor: string; link: string; descricao: string };
const ITEM_VAZIO: ItemForm = { item: "", quantidade: "1", valor: "", link: "", descricao: "" };
const num = (t: string) => { const v = Number(t.includes(",") ? t.replace(/\./g, "").replace(",", ".") : t); return Number.isFinite(v) ? v : 0; };

const RASCUNHO = "fin-solic-rascunho";
function lerRascunho(): { categoria: string; itens: ItemForm[]; reembolso?: Reemb } | null {
  try { const j = JSON.parse(localStorage.getItem(RASCUNHO) ?? "null"); return j && Array.isArray(j.itens) && j.itens.length ? j : null; } catch { return null; }
}

function Nova({ fechar, criada, editar }: { fechar: () => void; criada: (id: number) => void; editar?: Solic }) {
  // Rascunho da nova solicitação: se a pessoa fechar sem querer ou trocar de tela, volta preenchido.
  const [rascunho] = useState(() => (editar ? null : lerRascunho()));
  const [categoria, setCategoria] = useState(editar?.categoria ?? rascunho?.categoria ?? "compra");
  const [itens, setItens] = useState<ItemForm[]>(editar
    ? (editar.itens?.length ? editar.itens : [{ item: editar.item, quantidade: 1, valor: editar.valor, link: editar.link, descricao: editar.descricao }])
        .map((x) => ({ item: x.item, quantidade: String(x.quantidade ?? 1).replace(".", ","), valor: x.valor == null ? "" : x.valor.toFixed(2).replace(".", ","), link: x.link ?? "", descricao: x.descricao ?? "" }))
    : rascunho?.itens ?? [{ ...ITEM_VAZIO }]);
  const [reemb, setReemb] = useState<Reemb>(() => { const r = editar?.reembolso ?? rascunho?.reembolso ?? REEMB_VAZIO; return r.pagamento ? { ...r, dados_pagamento: true, pag: r.pagamento } : r; });
  const pag = reemb.pag ?? PAG_VAZIO;
  const setPag = (p: Partial<Pag>) => setReemb({ ...reemb, pag: { ...pag, ...p } });
  const [arquivos, setArquivos] = useState<File[]>([]);
  const preenchido = itens.some((x) => x.item.trim() || x.valor.trim() || x.link.trim() || x.descricao.trim());
  useEffect(() => {
    if (editar) return;
    try { if (preenchido) localStorage.setItem(RASCUNHO, JSON.stringify({ categoria, itens, reembolso: reemb })); else localStorage.removeItem(RASCUNHO); } catch { /* sem rascunho */ }
  }, [categoria, itens, reemb, preenchido, editar]);
  useEffect(() => {
    if (!preenchido) return;
    const aviso = (e: BeforeUnloadEvent) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", aviso);
    return () => window.removeEventListener("beforeunload", aviso);
  }, [preenchido]);
  const descartar = () => {
    if (preenchido && !editar && !confirm("Descartar esta solicitação? O que você preencheu será apagado.")) return;
    if (!editar) { try { localStorage.removeItem(RASCUNHO); } catch { /* */ } }
    fechar();
  };
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  const mexer = (i: number, k: keyof ItemForm, v: string) => setItens(itens.map((x, j) => (j === i ? { ...x, [k]: v } : x)));
  const total = itens.reduce((a, x) => a + num(x.valor || "0") * (num(x.quantidade || "1") || 1), 0);
  async function salvar() {
    if (!itens.some((x) => x.item.trim())) { setErro("Informe o nome de pelo menos um item."); return; }
    setEnviando(true); setErro("");
    try {
      const r = await fetch(editar ? `/api/financeiro/solicitacoes/${editar.id}` : "/api/financeiro/solicitacoes", { method: editar ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ categoria, itens, reembolso: reemb }) });
      const j = await r.json();
      if (!r.ok) { setErro(j.error ?? `Erro ${r.status}`); return; }
      if (editar) j.id = editar.id;
      else { try { localStorage.removeItem(RASCUNHO); } catch { /* */ } }
      const erros = await enviarArquivos(j.id, arquivos);
      if (!editar) {
        // Avisa o Financeiro por e-mail (com os anexos já enviados).
        const em = await fetch(`/api/financeiro/solicitacoes/${j.id}/email`, { method: "POST" }).catch(() => null);
        if (!em?.ok) erros.push("o e-mail para o Financeiro não foi enviado (a solicitação ficou salva no Núcleo)");
      }
      if (erros.length) alert(`Solicitação ${editar ? "salva" : "criada"}, mas:\n${erros.join("\n")}`);
      criada(j.id);
    } catch (e) { setErro(e instanceof Error ? e.message : "Falha."); } finally { setEnviando(false); }
  }
  return (
    <Modal titulo={editar ? "Editar solicitação" : "Nova solicitação"} fechar={fechar} fixo>
      {rascunho && <div className="banner" style={{ marginBottom: 10 }}>Recuperamos o que você estava preenchendo.</div>}
      <div style={{ display: "grid", gap: 10 }}>
        <label style={campo}>Tipo
          <select className="search" value={categoria} onChange={(e) => setCategoria(e.target.value)}>
            {Object.entries(CATEGORIAS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
          </select>
        </label>
        {itens.map((x, i) => (
          <div key={i} style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 10, display: "grid", gap: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13, fontWeight: 600 }}>
              Item {i + 1}
              {itens.length > 1 && <button type="button" className="cd-link" onClick={() => setItens(itens.filter((_, j) => j !== i))}>Remover item</button>}
            </div>
            <label style={campo}>Nome do item *<input className="search" value={x.item} maxLength={200} onChange={(e) => mexer(i, "item", e.target.value)} /></label>
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,1fr)", gap: 8 }}>
              <label style={campo}>Quantidade<input className="search" inputMode="decimal" value={x.quantidade} onChange={(e) => mexer(i, "quantidade", e.target.value)} /></label>
              <label style={campo}>Valor unitário (R$)<input className="search" inputMode="decimal" placeholder="0,00" value={x.valor} onChange={(e) => mexer(i, "valor", e.target.value)} /></label>
            </div>
            <label style={campo}>Link da compra<input className="search" placeholder="https://…" value={x.link} onChange={(e) => mexer(i, "link", e.target.value)} /></label>
            <label style={campo}>Descrição<textarea className="search" style={{ minHeight: 60 }} value={x.descricao} onChange={(e) => mexer(i, "descricao", e.target.value)} /></label>
          </div>
        ))}
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="btn" onClick={() => setItens([...itens, { ...ITEM_VAZIO }])}>+ Adicionar outro item</button>
          <span style={{ fontSize: 13 }}>Total: <b>{brl(total)}</b></span>
        </div>
        {categoria !== "reembolso" && (
          <div style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 10, display: "grid", gap: 8 }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Dados para o recibo</div>
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0,2fr) minmax(0,0.7fr) minmax(0,1.2fr)", gap: 8 }}>
              <label style={campo}>{reemb.tipo_doc === "cnpj" ? "Razão social" : "Nome completo"}<input className="search" style={cabe} value={reemb.titular ?? ""} onChange={(e) => setReemb({ ...reemb, titular: e.target.value })} /></label>
              <label style={campo}>Documento
                <select className="search" style={cabe} value={reemb.tipo_doc ?? "cpf"} onChange={(e) => { const tipo = e.target.value as "cpf" | "cnpj"; setReemb({ ...reemb, tipo_doc: tipo, documento: mascaraDoc(reemb.documento ?? "", tipo) }); }}>
                  <option value="cpf">CPF</option><option value="cnpj">CNPJ</option>
                </select>
              </label>
              <label style={campo}>{reemb.tipo_doc === "cnpj" ? "CNPJ" : "CPF"} *<input className="search" style={cabe} inputMode="numeric" placeholder={reemb.tipo_doc === "cnpj" ? "00.000.000/0000-00" : "000.000.000-00"} value={reemb.documento ?? ""} maxLength={reemb.tipo_doc === "cnpj" ? 18 : 14} onChange={(e) => setReemb({ ...reemb, documento: mascaraDoc(e.target.value, reemb.tipo_doc ?? "cpf") })} /></label>
            </div>
          </div>
        )}
        {(categoria === "compra" || categoria === "outros") && (
          <div style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 10, display: "grid", gap: 8 }}>
            <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap", fontSize: 13 }}>
              <b>Dados para pagamento</b>
              <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="radio" checked={!!reemb.dados_pagamento} onChange={() => setReemb({ ...reemb, dados_pagamento: true, pag: reemb.pag ?? { ...PAG_VAZIO, titular: reemb.titular ?? "", documento: reemb.documento ?? "" } })} /> Sim</label>
              <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="radio" checked={!reemb.dados_pagamento} onChange={() => setReemb({ ...reemb, dados_pagamento: false })} /> Não</label>
            </div>
            {reemb.dados_pagamento && (<>
              <div style={{ display: "flex", gap: 14, fontSize: 13 }}>
                <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="radio" checked={pag.forma === "pix"} onChange={() => setPag({ forma: "pix" })} /> Pix</label>
                <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="radio" checked={pag.forma === "conta"} onChange={() => setPag({ forma: "conta" })} /> Conta bancária</label>
              </div>
              {pag.forma === "pix" ? (
                <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,2fr)", gap: 8 }}>
                  <label style={campo}>Tipo de chave
                    <select className="search" style={cabe} value={pag.pix_tipo} onChange={(e) => setPag({ pix_tipo: e.target.value })}>
                      <option value="cpf">CPF</option><option value="telefone">Celular</option><option value="email">E-mail</option><option value="aleatoria">Chave aleatória</option>
                    </select>
                  </label>
                  <label style={campo}>Chave Pix *<input className="search" style={cabe} value={pag.pix_chave} onChange={(e) => setPag({ pix_chave: e.target.value })} /></label>
                </div>
              ) : (
                <div style={{ display: "grid", gridTemplateColumns: "minmax(0,2fr) minmax(0,1fr) minmax(0,1fr)", gap: 8 }}>
                  <label style={campo}>Banco *<input className="search" style={cabe} value={pag.banco} onChange={(e) => setPag({ banco: e.target.value })} /></label>
                  <label style={campo}>Agência *<input className="search" style={cabe} value={pag.agencia} onChange={(e) => setPag({ agencia: e.target.value })} /></label>
                  <label style={campo}>Conta *<input className="search" style={cabe} value={pag.conta} onChange={(e) => setPag({ conta: e.target.value })} /></label>
                </div>
              )}
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0,2fr) minmax(0,1fr)", gap: 8 }}>
                <label style={campo}>Nome do titular *<input className="search" style={cabe} value={pag.titular} onChange={(e) => setPag({ titular: e.target.value })} /></label>
                <label style={campo}>CPF/CNPJ do titular<input className="search" style={cabe} value={pag.documento} maxLength={18} onChange={(e) => setPag({ documento: mascaraDoc(e.target.value) })} /></label>
              </div>
            </>)}
          </div>
        )}
        {categoria === "reembolso" && (
          <div style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 10, display: "grid", gap: 8 }}>
            <div style={{ fontSize: 13, fontWeight: 600 }}>Para onde o Financeiro deve devolver o dinheiro</div>
            <div style={{ display: "flex", gap: 14, fontSize: 13 }}>
              <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="radio" checked={reemb.forma === "pix"} onChange={() => setReemb({ ...reemb, forma: "pix" })} /> Pix</label>
              <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="radio" checked={reemb.forma === "conta"} onChange={() => setReemb({ ...reemb, forma: "conta" })} /> Conta bancária</label>
            </div>
            {reemb.forma === "pix" ? (
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0,1fr) minmax(0,2fr)", gap: 8 }}>
                <label style={campo}>Tipo de chave
                  <select className="search" style={cabe} value={reemb.pix_tipo} onChange={(e) => setReemb({ ...reemb, pix_tipo: e.target.value })}>
                    <option value="cpf">CPF</option><option value="telefone">Celular</option><option value="email">E-mail</option><option value="aleatoria">Chave aleatória</option>
                  </select>
                </label>
                <label style={campo}>Chave Pix *<input className="search" style={cabe} value={reemb.pix_chave} onChange={(e) => setReemb({ ...reemb, pix_chave: e.target.value })} /></label>
              </div>
            ) : (
              <div style={{ display: "grid", gridTemplateColumns: "minmax(0,2fr) minmax(0,1fr) minmax(0,1fr)", gap: 8 }}>
                <label style={campo}>Banco *<input className="search" style={cabe} value={reemb.banco} onChange={(e) => setReemb({ ...reemb, banco: e.target.value })} /></label>
                <label style={campo}>Agência *<input className="search" style={cabe} value={reemb.agencia} onChange={(e) => setReemb({ ...reemb, agencia: e.target.value })} /></label>
                <label style={campo}>Conta *<input className="search" style={cabe} value={reemb.conta} onChange={(e) => setReemb({ ...reemb, conta: e.target.value })} /></label>
              </div>
            )}
            <div style={{ display: "grid", gridTemplateColumns: "minmax(0,2fr) minmax(0,1fr)", gap: 8 }}>
              <label style={campo}>Nome do titular *<input className="search" style={cabe} value={reemb.titular} onChange={(e) => setReemb({ ...reemb, titular: e.target.value })} /></label>
              <label style={campo}>CPF/CNPJ do titular<input className="search" style={cabe} value={reemb.documento} maxLength={18} onChange={(e) => { const v = mascaraDoc(e.target.value); setReemb({ ...reemb, documento: v, tipo_doc: v.replace(/\D/g, "").length > 11 ? "cnpj" : "cpf" }); }} /></label>
            </div>
          </div>
        )}
        <div style={campo}>Imagem, print ou comprovante<Anexador arquivos={arquivos} setArquivos={setArquivos} /></div>
        {erro && <div className="banner error">{erro}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" onClick={descartar}>{editar ? "Cancelar" : "Descartar"}</button>
          <button className="btn primary" disabled={enviando} onClick={() => void salvar()}>{enviando ? "Salvando…" : editar ? "Salvar alterações" : "Enviar solicitação"}</button>
        </div>
      </div>
    </Modal>
  );
}

/** Só números, no máximo 11 (CPF) ou 14 (CNPJ) dígitos, já com a máscara. Sem tipo: decide pelo tamanho. */
function mascaraDoc(v: string, tipo?: "cpf" | "cnpj"): string {
  const d = v.replace(/\D/g, "").slice(0, tipo === "cpf" ? 11 : 14);
  if (tipo === "cnpj" || (!tipo && d.length > 11))
    return d.replace(/^(\d{2})(\d)/, "$1.$2").replace(/^(\d{2})\.(\d{3})(\d)/, "$1.$2.$3").replace(/\.(\d{3})(\d)/, ".$1/$2").replace(/(\d{4})(\d)/, "$1-$2");
  return d.replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d)/, "$1.$2").replace(/(\d{3})(\d{1,2})$/, "$1-$2");
}

const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();

/** Recibo da solicitação: o Financeiro escolhe o colaborador (Questor 725/893) e a empresa pagadora e baixa o PDF. */
function Recibo({ s, salvo }: { s: Solic; salvo: () => void }) {
  const hoje = new Date().toLocaleDateString("sv-SE", { timeZone: "America/Sao_Paulo" });
  const r0 = s.recibo;
  const [colabs, setColabs] = useState<{ nome: string; codigoempresa: number }[]>([]);
  const [aviso, setAviso] = useState("");
  const [f, setF] = useState<DadosRecibo>({
    colaborador: r0?.colaborador ?? s.reembolso?.titular ?? s.criado_por_nome ?? "",
    empresa_colaborador: r0?.empresa_colaborador ?? null,
    cpf: r0?.cpf ?? s.reembolso?.documento ?? "",
    pagadora: r0?.pagadora ?? 0,
    valor: r0?.valor ?? Number(s.valor ?? 0),
    data: r0?.data ?? hoje,
    // Proveniente de: a referência que o colaborador escreveu na descrição do item (ou o nome do item).
    proveniente: r0?.proveniente ?? `${CATEGORIAS[s.categoria] ?? "Solicitação"} - ${(s.itens?.length ? s.itens : [{ item: s.item, descricao: s.descricao }]).map((x) => (x.descricao ?? "").trim() || x.item).join("; ")}`.slice(0, 300),
    // Dados para reembolso/pagamento no recibo (ticket #1489): facilita achar a chave Pix na hora de pagar.
    pagamento: r0?.pagamento ?? (s.reembolso?.forma === "pix" || s.reembolso?.forma === "conta" ? textoPag(s.reembolso as Pag) : s.reembolso?.pagamento ? textoPag(s.reembolso.pagamento) : ""),
    vias: r0?.vias ?? 1,
  });
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  useEffect(() => {
    fetch("/api/financeiro/solicitacoes/colaboradores").then((r) => r.json()).then((j) => {
      setColabs(j.colaboradores ?? []); if (j.error) setAviso(j.error);
    }).catch(() => setAviso("Não foi possível buscar os colaboradores no Questor."));
  }, []);
  // Identificação automática: nome igual (sem acento/maiúsculas) ao de um funcionário ativo da 725 ou 893.
  useEffect(() => {
    if (!colabs.length) return;
    const n = semAcento(f.colaborador);
    const achados = colabs.filter((c) => semAcento(c.nome) === n);
    const emp = achados.length === 1 ? achados[0].codigoempresa : null;
    if (emp !== (f.empresa_colaborador ?? null)) setF((x) => ({ ...x, empresa_colaborador: emp }));
  }, [f.colaborador, colabs]); // eslint-disable-line react-hooks/exhaustive-deps
  /** A empresa pagadora fica gravada assim que o Financeiro escolhe, mesmo sem gerar o recibo. */
  async function escolherPagadora(pagadora: number) {
    const novo = { ...f, pagadora };
    setF(novo); setErro("");
    if (pagadora !== 725 && pagadora !== 893) return;
    const r = await fetch(`/api/financeiro/solicitacoes/${s.id}/recibo`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...novo, colaborador: novo.colaborador || s.criado_por_nome || s.criado_por }) });
    if (!r.ok) setErro((await r.json().catch(() => ({}))).error ?? "Erro ao salvar a empresa pagadora.");
    else salvo();
  }
  async function gerar() {
    setErro("");
    if (!f.colaborador.trim()) return setErro("Informe o colaborador.");
    if (f.pagadora !== 725 && f.pagadora !== 893) return setErro("Escolha a empresa pagadora.");
    if (!(f.valor > 0)) return setErro("Informe o valor do recibo.");
    setOcupado(true);
    try {
      const r = await fetch(`/api/financeiro/solicitacoes/${s.id}/recibo`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error ?? "Erro ao salvar o recibo.");
      const { gerarReciboPdf } = await import("./recibo-pdf");
      gerarReciboPdf(f);
      salvo();
    } catch (e) { setErro((e as Error).message); } finally { setOcupado(false); }
  }
  const tag = nomeEmpresaCurto(f.empresa_colaborador);
  // Recibo vale para todas as categorias (Eloiza, 09/12/2026).
  return (
    <div style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 10, display: "grid", gap: 8 }}>
      <div style={{ fontSize: 13, fontWeight: 600 }}>Pagamento e recibo <span style={{ fontWeight: 400, color: "var(--muted)" }}>· só Financeiro e T.I.</span></div>
      {aviso && <div className="banner">{aviso}</div>}
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,2fr) minmax(0,1fr)", gap: 8 }}>
        <label style={campo}>Colaborador
          <input className="search" style={cabe} list="fin-colabs" value={f.colaborador} onChange={(e) => setF({ ...f, colaborador: e.target.value })} />
          <datalist id="fin-colabs">{colabs.map((c) => <option key={`${c.codigoempresa}-${c.nome}`} value={c.nome}>{nomeEmpresaCurto(c.codigoempresa)}</option>)}</datalist>
          <span style={{ fontSize: 12, color: tag ? "var(--text)" : "var(--muted)" }}>{tag ? `Registrado na ${tag} (${f.empresa_colaborador})` : "Não encontrado entre os funcionários da PHD Contábil/Digital"}</span>
        </label>
        <label style={campo}>CPF/CNPJ<input className="search" style={cabe} maxLength={18} value={f.cpf} onChange={(e) => setF({ ...f, cpf: mascaraDoc(e.target.value) })} /></label>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "minmax(0,2fr) minmax(0,1fr) minmax(0,1fr) minmax(0,0.6fr)", gap: 8 }}>
        <label style={campo}>Empresa pagadora *
          <select className="search" style={cabe} value={f.pagadora || ""} onChange={(e) => void escolherPagadora(Number(e.target.value))}>
            <option value="">Selecione…</option>
            {EMPRESAS_PAGADORAS.map((e) => <option key={e.codigo} value={e.codigo}>{nomeEmpresaCurto(e.codigo)} ({e.codigo})</option>)}
          </select>
        </label>
        <label style={campo}>Valor (R$)<input className="search" style={cabe} type="number" step="0.01" value={f.valor} onChange={(e) => setF({ ...f, valor: Number(e.target.value) })} /></label>
        <label style={campo}>Data<input className="search" style={cabe} type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></label>
        <label style={campo}>Vias<input className="search" style={cabe} type="number" min={1} max={4} value={f.vias} onChange={(e) => setF({ ...f, vias: Number(e.target.value) })} /></label>
      </div>
      <label style={campo}>Proveniente de<input className="search" style={cabe} value={f.proveniente} onChange={(e) => setF({ ...f, proveniente: e.target.value })} /></label>
      <label style={campo}>Dados para pagamento (saem no recibo)<input className="search" style={cabe} placeholder="Pix ou conta bancária" value={f.pagamento ?? ""} onChange={(e) => setF({ ...f, pagamento: e.target.value })} /></label>
      {erro && <div className="banner error">{erro}</div>}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <span style={{ fontSize: 12, color: "var(--muted)" }}>{r0?.em ? `Atualizado em ${dth(r0.em)}` : ""}</span>
        <button type="button" className="btn primary" disabled={ocupado} onClick={() => void gerar()}>{ocupado ? "Gerando…" : "Gerar recibo (PDF)"}</button>
      </div>
    </div>
  );
}

function Detalhe({ id, gestor, fechar, mudou }: { id: number; gestor: boolean; fechar: () => void; mudou: () => void }) {
  const [d, setD] = useState<{ solicitacao: Solic; anexos: Anexo[]; comentarios: Coment[]; podeEditar?: boolean } | null>(null);
  const [editando, setEditando] = useState(false);
  const [erro, setErro] = useState("");
  const [texto, setTexto] = useState("");
  const [arquivos, setArquivos] = useState<File[]>([]);
  const [ocupado, setOcupado] = useState(false);
  async function carregar() {
    const r = await fetch(`/api/financeiro/solicitacoes/${id}`);
    const j = await r.json();
    if (!r.ok) setErro(j.error ?? `Erro ${r.status}`); else setD(j);
  }
  useEffect(() => { void carregar(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  async function mudarStatus(status: string) {
    setOcupado(true);
    const r = await fetch(`/api/financeiro/solicitacoes/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status }) });
    if (!r.ok) setErro((await r.json().catch(() => ({}))).error ?? "Falha.");
    await carregar(); mudou(); setOcupado(false);
  }
  async function excluir() {
    if (!confirm(`Excluir esta solicitação? Os itens, anexos e comentários serão apagados e não dá para desfazer.`)) return;
    setOcupado(true);
    const r = await fetch(`/api/financeiro/solicitacoes/${id}`, { method: "DELETE" });
    setOcupado(false);
    if (!r.ok) { setErro((await r.json().catch(() => ({}))).error ?? "Falha ao excluir."); return; }
    mudou(); fechar();
  }
  async function comentar() {
    if (!texto.trim() && !arquivos.length) return;
    setOcupado(true); setErro("");
    if (texto.trim()) {
      const r = await fetch(`/api/financeiro/solicitacoes/${id}/comentarios`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ texto }) });
      if (!r.ok) setErro((await r.json().catch(() => ({}))).error ?? "Falha.");
    }
    if (arquivos.length) { const e = await enviarArquivos(id, arquivos); if (e.length) setErro(e.join(" · ")); }
    setTexto(""); setArquivos([]); await carregar(); mudou(); setOcupado(false);
  }
  const s = d?.solicitacao;
  return (
    <Modal titulo={s ? (gestor ? `#${s.id} · ${s.item}` : s.item) : "Solicitação"} fechar={fechar}>
      {erro && <div className="banner error">{erro}</div>}
      {!s ? <p style={{ color: "var(--muted)" }}>Carregando…</p> : (
        <div style={{ display: "grid", gap: 12 }}>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", fontSize: 13, color: "var(--muted)" }}>
            <Selo s={s.status} /> {CATEGORIAS[s.categoria] ?? s.categoria} · aberto por <b style={{ color: "var(--text)" }}>{s.criado_por_nome ?? s.criado_por}</b> em {dth(s.criado_em)}
            {d!.podeEditar && (
              <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>
                <button type="button" className="btn" onClick={() => setEditando(true)}>✎ Editar</button>
                <button type="button" className="btn" style={{ color: "#e5484d", borderColor: "#e5484d" }} disabled={ocupado} onClick={() => void excluir()}>Excluir</button>
              </span>
            )}
          </div>
          {editando && <Nova editar={s} fechar={() => setEditando(false)} criada={() => { setEditando(false); void carregar(); mudou(); }} />}
          {gestor && (
            <label style={campo}>Status
              <select className="search" value={s.status} disabled={ocupado} onChange={(e) => void mudarStatus(e.target.value)}>
                {STATUS.map((x) => <option key={x.id} value={x.id}>{x.nome}</option>)}
              </select>
            </label>
          )}
          <div style={campo}>Itens ({(s.itens?.length ? s.itens : [{ item: s.item, quantidade: 1, valor: s.valor, link: s.link, descricao: s.descricao }]).length})
            {(s.itens?.length ? s.itens : [{ item: s.item, quantidade: 1, valor: s.valor, link: s.link, descricao: s.descricao }]).map((x, i) => (
              <div key={i} style={{ border: "1px solid var(--border)", borderRadius: 8, padding: "8px 10px", color: "var(--text)", display: "grid", gap: 2 }}>
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", justifyContent: "space-between" }}>
                  <b style={{ overflowWrap: "anywhere" }}>{x.item}</b>
                  <span style={{ fontSize: 13 }}>{x.quantidade} × {brl(x.valor)} = <b>{x.valor == null ? "—" : brl(x.valor * x.quantidade)}</b></span>
                </div>
                {x.link && <a href={x.link} target="_blank" rel="noreferrer" style={{ wordBreak: "break-all", fontSize: 12 }}>{x.link}</a>}
                {x.descricao && <div style={{ fontSize: 13, whiteSpace: "pre-wrap", color: "var(--muted)" }}>{x.descricao}</div>}
              </div>
            ))}
            <div style={{ textAlign: "right", color: "var(--text)", fontSize: 14 }}>Total: <b>{brl(s.valor)}</b></div>
          </div>
          {s.reembolso && (
            <div style={campo}>Dados para o reembolso
              <div style={{ border: "1px solid var(--border)", borderRadius: 8, padding: "8px 10px", color: "var(--text)", fontSize: 14, overflowWrap: "anywhere" }}>
                {textoReemb(s.reembolso)}<br /><span style={{ fontSize: 13, color: "var(--muted)" }}>Titular: {s.reembolso.titular}{s.reembolso.documento ? ` · ${s.reembolso.documento}` : ""}</span>
              </div>
            </div>
          )}
          {/* key com valor/edição: ao editar a solicitação, o formulário do recibo recarrega com o valor novo. */}
          {gestor && <Recibo key={`${s.id}-${s.valor}-${s.atualizado_em}`} s={s} salvo={() => void carregar()} />}
          <div style={campo}>Anexos ({d!.anexos.length})
            {d!.anexos.length === 0 ? <span>Nenhum anexo.</span> : (
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                {d!.anexos.map((a) => (
                  <a key={a.id} href={`/api/financeiro/solicitacoes/anexo?id=${a.id}`} target="_blank" rel="noreferrer" title={a.nome ?? ""}
                    style={{ border: "1px solid var(--border)", borderRadius: 8, overflow: "hidden", width: 110, height: 80, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, textAlign: "center" }}>
                    {a.tipo?.startsWith("image/")
                      ? <img src={`/api/financeiro/solicitacoes/anexo?id=${a.id}`} alt={a.nome ?? "anexo"} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
                      : <span style={{ padding: 4, wordBreak: "break-all" }}>📄 {a.nome}</span>}
                  </a>
                ))}
              </div>
            )}
          </div>
          <div style={campo}>Histórico e comentários ({d!.comentarios.length})
            {d!.comentarios.length === 0 && <span>Nenhum comentário ainda.</span>}
            {d!.comentarios.map((c) => (
              <div key={c.id} style={{ border: "1px solid var(--border)", borderRadius: 8, padding: "6px 10px" }}>
                <div style={{ fontSize: 11 }}>{c.autor_nome ?? c.autor} · {dth(c.criado_em)}</div>
                <div style={{ color: "var(--text)", fontSize: 14, whiteSpace: "pre-wrap" }}>{c.texto}</div>
              </div>
            ))}
            <textarea className="search" style={{ minHeight: 60 }} placeholder="Escreva um comentário ou justificativa…" value={texto} onChange={(e) => setTexto(e.target.value)} />
            <Anexador arquivos={arquivos} setArquivos={setArquivos} />
            <div style={{ display: "flex", justifyContent: "flex-end" }}>
              <button className="btn primary" disabled={ocupado || (!texto.trim() && !arquivos.length)} onClick={() => void comentar()}>{ocupado ? "Enviando…" : "Comentar"}</button>
            </div>
          </div>
        </div>
      )}
    </Modal>
  );
}

export default function SolicitacoesFinanceiro() {
  const [lista, setLista] = useState<Solic[] | null>(null);
  const [gestor, setGestor] = useState(false);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("abertas");
  const [nova, setNova] = useState(false);
  const [aberta, setAberta] = useState<number | null>(null);
  const [temRascunho, setTemRascunho] = useState(false);
  useEffect(() => { if (!nova) setTemRascunho(!!lerRascunho()); }, [nova]);
  async function carregar() {
    const r = await fetch("/api/financeiro/solicitacoes");
    const j = await r.json();
    if (!r.ok) { setErro(j.error ?? `Erro ${r.status}`); setLista([]); return; }
    setLista(j.solicitacoes); setGestor(!!j.gestor);
  }
  useEffect(() => { void carregar(); }, []);
  const filtradas = useMemo(() => (lista ?? []).filter((s) => {
    if (filtro === "abertas" && ["concluida", "recusada"].includes(s.status)) return false;
    if (filtro !== "abertas" && filtro !== "todas" && s.status !== filtro) return false;
    const q = busca.trim().toLowerCase();
    return !q || `${s.id} ${s.item} ${s.descricao ?? ""} ${s.criado_por_nome ?? ""} ${s.criado_por}`.toLowerCase().includes(q);
  }), [lista, busca, filtro]);
  const total = filtradas.reduce((a, s) => a + Number(s.valor ?? 0), 0);

  return (
    <>
      {!gestor && <div className="banner">Aqui aparecem só as suas solicitações. O Financeiro acompanha e responde pelos comentários.</div>}
      {erro && <div className="banner error">{erro}</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", margin: "12px 0" }}>
        <input className="search" style={{ flex: "1 1 220px", minWidth: 0 }} type="search" placeholder="Buscar por item, descrição ou solicitante" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <select className="search" value={filtro} onChange={(e) => setFiltro(e.target.value)}>
          <option value="abertas">Em andamento</option>
          <option value="todas">Todas</option>
          {STATUS.map((s) => <option key={s.id} value={s.id}>{s.nome}</option>)}
        </select>
        <button className="btn primary" onClick={() => setNova(true)}>{temRascunho ? "Continuar solicitação" : "+ Nova solicitação"}</button>
      </div>
      <div style={{ fontSize: 12, color: "var(--muted)", marginBottom: 8 }}>{filtradas.length} solicitação(ões) · total {brl(total)}</div>
      {lista === null ? <p style={{ color: "var(--muted)" }}>Carregando…</p> : filtradas.length === 0 ? (
        <p style={{ color: "var(--muted)" }}>Nenhuma solicitação{busca || filtro !== "todas" ? " com esse filtro" : ""}.</p>
      ) : (
        <div style={{ display: "grid", gap: 8 }}>
          {filtradas.map((s) => (
            <button key={s.id} onClick={() => setAberta(s.id)}
              style={{ textAlign: "left", background: "var(--surface, transparent)", color: "var(--text)", border: "1px solid var(--border)", borderRadius: 10, padding: "10px 12px", cursor: "pointer", display: "grid", gap: 4 }}>
              <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                {gestor && <span style={{ fontSize: 12, color: "var(--muted)" }}>#{s.id}</span>}
                <b style={{ flex: "1 1 160px", minWidth: 0, overflowWrap: "anywhere" }}>{s.item}</b>
                <b>{brl(s.valor)}</b>
                <Selo s={s.status} />
              </div>
              <div style={{ fontSize: 12, color: "var(--muted)" }}>
                {CATEGORIAS[s.categoria] ?? s.categoria}{gestor ? ` · ${s.criado_por_nome ?? s.criado_por}` : ""} · {dth(s.criado_em)}
                {s.n_comentarios ? ` · ${s.n_comentarios} comentário(s)` : ""}{s.n_anexos ? ` · ${s.n_anexos} anexo(s)` : ""}
              </div>
            </button>
          ))}
        </div>
      )}
      {nova && <Nova fechar={() => setNova(false)} criada={(id) => { setNova(false); void carregar(); setAberta(id); }} />}
      {aberta !== null && <Detalhe id={aberta} gestor={gestor} fechar={() => setAberta(null)} mudou={() => void carregar()} />}
    </>
  );
}
