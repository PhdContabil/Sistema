"use client";

// Financeiro › Contas a Pagar, ligado ao Questor Financeiro (módulo pagar, escritório 1).
// Lista e detalhe vêm do Questor; lançar, excluir (lançamento errado) e baixar (pagamento ou perda) gravam lá.
import { useCallback, useEffect, useMemo, useState } from "react";

interface Baixa { data: string; valor: number; juros: number; multa: number; desconto: number; conta_caixa: string | null; codigoconta_caixa: number | null }
interface Titulo {
  id: string; codigopagarcab: number; codigopagar: number; codigopessoafin: number; fornecedor: string; documento_fornecedor: string | null;
  documento: string | null; historico: string | null; parcela: number; parcelas: number; numeronf: number | null; emissao: string | null;
  vencimento: string; valor: number; saldo: number; situacao: string; dias_atraso: number; codigoconta: number;
  conta_classificacao: string | null; conta_nome: string | null; codigobarras: string | null; baixa: Baixa | null;
}
interface Resumo { abertos: { qtd: number; saldo: number }; vencidos: { qtd: number; saldo: number }; proximos_7_dias: { qtd: number; saldo: number } }
interface Fornecedor { codigopessoafin: number; nome: string; documento: string | null; tipo_documento?: string; titulos_abertos?: number; saldo_aberto?: number }
interface Conta { codigoconta: number; classificacao: string; nome: string; codigopessoaconta?: number; codigocontabanc?: number; conta_bancaria?: string; ultimo_uso?: string | null }
interface Lido { tipo: string; linha: string; codigoBarras: string; banco: string | null; bancoNome: string | null; valor: number | null; vencimento: string | null; dvOk: boolean; aviso?: string }

const brl = (v: number | null | undefined) => (v == null ? "—" : Number(v).toLocaleString("pt-BR", { style: "currency", currency: "BRL" }));
const dt = (v: string | null | undefined) => (v ? v.slice(0, 10).split("-").reverse().join("/") : "—");
const hoje = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
const emDias = (n: number) => new Date(Date.now() - 3 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);
const doc = (d: string | null | undefined) => {
  const x = (d ?? "").replace(/\D/g, "");
  if (x.length === 14) return x.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5");
  if (x.length === 11) return x.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4");
  return d ?? "";
};
const fmtLinha = (l: string) => l.length === 47
  ? `${l.slice(0, 5)}.${l.slice(5, 10)} ${l.slice(10, 15)}.${l.slice(15, 21)} ${l.slice(21, 26)}.${l.slice(26, 32)} ${l[32]} ${l.slice(33)}`
  : l.length === 48 ? [0, 12, 24, 36].map((i) => `${l.slice(i, i + 11)}-${l[i + 11]}`).join(" ") : l;
const num = (t: string) => { const s = t.trim(); return s ? Number(s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s) : 0; };

function situacao(t: Titulo): { txt: string; cor: string } {
  if (t.situacao === "QUITADO") return { txt: `Pago${t.baixa ? ` em ${dt(t.baixa.data)}` : ""}`, cor: "#16a34a" };
  const parcial = t.situacao === "PARCIAL";
  if (t.vencimento < hoje()) return { txt: parcial ? "Parcial · vencido" : "Vencido", cor: "#e5484d" };
  if (t.vencimento === hoje()) return { txt: "Vence hoje", cor: "#d97706" };
  return { txt: parcial ? "Parcial" : "Em aberto", cor: "#3b82f6" };
}

function Janela({ titulo, fechar, children, largura = 640 }: { titulo: string; fechar: () => void; children: React.ReactNode; largura?: number }) {
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", zIndex: 1000, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "40px 16px", overflowY: "auto" }}>
      <div style={{ background: "var(--surface, var(--bg))", color: "var(--text)", border: "1px solid var(--border)", borderRadius: 12, width: "100%", maxWidth: largura, padding: 20 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>{titulo}</h2>
          <button className="btn" onClick={fechar}>Fechar</button>
        </div>
        {children}
      </div>
    </div>
  );
}
const rot: React.CSSProperties = { display: "grid", gap: 4, fontSize: 12, color: "var(--muted)", minWidth: 0 };
const cabe: React.CSSProperties = { width: "100%", minWidth: 0, boxSizing: "border-box" };
const grade = (cols: string): React.CSSProperties => ({ display: "grid", gridTemplateColumns: cols, gap: 10 });

async function pegar<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(url, init);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j as { error?: string }).error ?? `Erro ${r.status}`);
  return j as T;
}

/** Busca de fornecedor no Questor (nome ou CNPJ/CPF, mínimo 3 caracteres). */
function EscolherFornecedor({ valor, mudar, sugestao }: { valor: Fornecedor | null; mudar: (f: Fornecedor | null) => void; sugestao?: string }) {
  const [termo, setTermo] = useState("");
  const [lista, setLista] = useState<Fornecedor[]>([]);
  const [carregando, setCarregando] = useState(false);
  useEffect(() => { if (sugestao && !valor) setTermo(sugestao.slice(0, 40)); }, [sugestao]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (valor || termo.trim().length < 3) { setLista([]); return; }
    const t = setTimeout(() => {
      setCarregando(true);
      pegar<{ fornecedores: Fornecedor[] }>(`/api/financeiro/contas-pagar/questor/apoio?tipo=fornecedores&nome=${encodeURIComponent(termo.trim())}`)
        .then((j) => setLista(j.fornecedores ?? [])).catch(() => setLista([])).finally(() => setCarregando(false));
    }, 350);
    return () => clearTimeout(t);
  }, [termo, valor]);
  if (valor) {
    return (
      <div style={{ display: "flex", gap: 8, alignItems: "center", border: "1px solid var(--border)", borderRadius: 8, padding: "6px 10px", fontSize: 13, color: "var(--text)" }}>
        <span style={{ flex: 1, minWidth: 0, overflowWrap: "anywhere" }}><b>{valor.codigopessoafin}</b> · {valor.nome}{valor.documento ? ` · ${doc(valor.documento)}` : ""}</span>
        <button type="button" className="btn" onClick={() => { mudar(null); setTermo(""); }}>Trocar</button>
      </div>
    );
  }
  return (
    <div style={{ display: "grid", gap: 4 }}>
      <input className="search" style={cabe} placeholder="Digite o nome ou CNPJ/CPF do fornecedor" value={termo} onChange={(e) => setTermo(e.target.value)} />
      {carregando && <span style={{ fontSize: 12 }}>Buscando no Questor…</span>}
      {lista.length > 0 && (
        <div style={{ border: "1px solid var(--border)", borderRadius: 8, maxHeight: 200, overflowY: "auto" }}>
          {lista.map((f) => (
            <button key={f.codigopessoafin} type="button" onClick={() => mudar(f)}
              style={{ display: "block", width: "100%", textAlign: "left", background: "none", border: 0, borderBottom: "1px solid var(--border)", padding: "6px 10px", color: "var(--text)", cursor: "pointer", fontSize: 13 }}>
              <b>{f.codigopessoafin}</b> · {f.nome}{f.documento ? ` · ${doc(f.documento)}` : ""}
              {f.titulos_abertos ? <span style={{ color: "var(--muted)" }}> · {f.titulos_abertos} em aberto</span> : null}
            </button>
          ))}
        </div>
      )}
      {!carregando && termo.trim().length >= 3 && lista.length === 0 && <span style={{ fontSize: 12 }}>Nenhum fornecedor encontrado. Ele precisa estar cadastrado no Questor.</span>}
    </div>
  );
}

function NovoTitulo({ despesas, fechar, salvo }: { despesas: Conta[]; fechar: () => void; salvo: (id: string) => void }) {
  const [linha, setLinha] = useState("");
  const [lido, setLido] = useState<Lido | null>(null);
  const [benef, setBenef] = useState("");
  const [forn, setForn] = useState<Fornecedor | null>(null);
  const [contaTxt, setContaTxt] = useState("");
  const [f, setF] = useState({ valor: "", vencimento: "", emissao: hoje(), documento: "", historico: "" });
  const [msg, setMsg] = useState<{ ok: boolean; txt: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const rotuloConta = (c: Conta) => `${c.codigoconta} · ${c.classificacao} · ${c.nome}`;
  const conta = despesas.find((c) => rotuloConta(c) === contaTxt) ?? null;

  function aplicar(b: Lido | null) {
    setLido(b);
    if (!b) return;
    setLinha(fmtLinha(b.linha));
    setF((x) => ({ ...x, valor: b.valor != null ? b.valor.toFixed(2).replace(".", ",") : x.valor, vencimento: b.vencimento ?? x.vencimento }));
    setMsg(b.dvOk ? (b.aviso ? { ok: true, txt: b.aviso } : null) : { ok: false, txt: "Os números do código de barras não conferem. Confira se digitou certo." });
  }
  async function lerLinha(t: string) {
    const d = t.replace(/\D/g, "");
    if (![44, 47, 48].includes(d.length)) { setLido(null); return; }
    try { aplicar((await pegar<{ boleto: Lido }>("/api/financeiro/contas-pagar/ler", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ linha: d }) })).boleto); }
    catch (e) { setMsg({ ok: false, txt: (e as Error).message }); setLido(null); }
  }
  async function lerPdf(arq: File) {
    setOcupado(true); setMsg({ ok: true, txt: "Lendo o boleto…" });
    try {
      const fd = new FormData(); fd.append("arquivo", arq);
      const j = await pegar<{ boleto: Lido | null; fornecedor: string | null; aviso?: string }>("/api/financeiro/contas-pagar/ler", { method: "POST", body: fd });
      if (j.fornecedor) setBenef(j.fornecedor);
      if (j.boleto) { aplicar(j.boleto); if (j.boleto.dvOk && !j.boleto.aviso) setMsg({ ok: true, txt: "Boleto lido. Confira os dados e escolha o fornecedor e a conta." }); }
      else setMsg({ ok: false, txt: j.aviso ?? "Não consegui ler o boleto." });
    } catch (e) { setMsg({ ok: false, txt: (e as Error).message }); } finally { setOcupado(false); }
  }
  async function salvar() {
    if (!forn) return setMsg({ ok: false, txt: "Escolha o fornecedor." });
    if (!conta) return setMsg({ ok: false, txt: "Escolha a conta de despesa da lista." });
    if (!(num(f.valor) > 0)) return setMsg({ ok: false, txt: "Informe o valor." });
    if (!f.vencimento) return setMsg({ ok: false, txt: "Informe o vencimento." });
    if (!f.historico.trim()) return setMsg({ ok: false, txt: "Informe o histórico (o que está sendo pago)." });
    setOcupado(true); setMsg(null);
    try {
      const j = await pegar<{ id: string }>("/api/financeiro/contas-pagar/questor", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({
        codigopessoafin: forn.codigopessoafin, codigoconta: conta.codigoconta, valor: num(f.valor), vencimento: f.vencimento,
        emissao: f.emissao, documento: f.documento, historico: f.historico, linha: lido?.dvOk ? lido.linha : null,
      }) });
      salvo(j.id);
    } catch (e) { setMsg({ ok: false, txt: (e as Error).message }); } finally { setOcupado(false); }
  }

  return (
    <Janela titulo="Nova conta a pagar" fechar={fechar}>
      <div style={{ display: "grid", gap: 10 }}>
        <label style={rot}>Linha do boleto (opcional: cole, digite ou use o leitor)
          <input className="search mono" style={cabe} placeholder="00000.00000 00000.000000 00000.000000 0 00000000000000" value={linha}
            onChange={(e) => { setLinha(e.target.value); void lerLinha(e.target.value); }} />
        </label>
        <div style={{ fontSize: 12, color: "var(--muted)" }}>
          ou{" "}
          <label style={{ color: "var(--accent)", cursor: "pointer" }}>envie o PDF do boleto
            <input type="file" accept="application/pdf" style={{ display: "none" }} onChange={(e) => { const a = e.target.files?.[0]; e.target.value = ""; if (a) void lerPdf(a); }} />
          </label>
          {benef && <> · beneficiário no boleto: <b style={{ color: "var(--text)" }}>{benef}</b></>}
        </div>
        {lido && (
          <div style={{ fontSize: 13, border: "1px solid var(--border)", borderRadius: 8, padding: "8px 10px" }}>
            {lido.tipo === "bancario" ? `Boleto ${lido.bancoNome ?? `banco ${lido.banco}`}` : "Conta de consumo / tributo"} · valor {brl(lido.valor)} · vencimento {dt(lido.vencimento)}
          </div>
        )}
        <div style={rot}>Fornecedor *<EscolherFornecedor valor={forn} mudar={setForn} sugestao={benef} /></div>
        <label style={rot}>Plano de despesa *
          <input className="search" style={cabe} list="cp-despesas" placeholder="Digite parte do nome ou o código" value={contaTxt} onChange={(e) => setContaTxt(e.target.value)} />
          <datalist id="cp-despesas">{despesas.map((c) => <option key={c.codigoconta} value={rotuloConta(c)} />)}</datalist>
        </label>
        <div style={grade("minmax(0,1fr) minmax(0,1fr) minmax(0,1fr)")}>
          <label style={rot}>Valor (R$) *<input className="search" style={cabe} inputMode="decimal" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} /></label>
          <label style={rot}>Vencimento *<input className="search" style={cabe} type="date" value={f.vencimento} onChange={(e) => setF({ ...f, vencimento: e.target.value })} /></label>
          <label style={rot}>Emissão<input className="search" style={cabe} type="date" value={f.emissao} onChange={(e) => setF({ ...f, emissao: e.target.value })} /></label>
        </div>
        <div style={grade("minmax(0,1fr) minmax(0,2fr)")}>
          <label style={rot}>Documento / Nº NF<input className="search" style={cabe} maxLength={30} value={f.documento} onChange={(e) => setF({ ...f, documento: e.target.value })} /></label>
          <label style={rot}>Histórico (observação) *<input className="search" style={cabe} maxLength={100} value={f.historico} onChange={(e) => setF({ ...f, historico: e.target.value })} /></label>
        </div>
        {msg && <div className={msg.ok ? "banner" : "banner error"}>{msg.txt}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" onClick={fechar}>Cancelar</button>
          <button className="btn primary" disabled={ocupado} onClick={() => void salvar()}>{ocupado ? "Lançando…" : "Lançar no Questor"}</button>
        </div>
      </div>
    </Janela>
  );
}

interface Simulacao { valor_baixado: number; juros: number; multa: number; desconto: number; credito_contrapartida: number; conta_contrapartida: number; triggers?: { depois?: { saldo: number } } }

function Baixar({ t, bancos, fechar, feito }: { t: Titulo; bancos: Conta[]; fechar: () => void; feito: () => void }) {
  const [tipo, setTipo] = useState<"pagamento" | "perda">("pagamento");
  const [banco, setBanco] = useState("");
  const [f, setF] = useState({ data: hoje(), valor: t.saldo.toFixed(2).replace(".", ","), juros: "", multa: "", desconto: "" });
  const [sim, setSim] = useState<Simulacao | null>(null);
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const b = bancos.find((x) => String(x.codigoconta) === banco);
  const corpo = (simular: boolean) => JSON.stringify({
    tipo, simular, data: f.data, valor: num(f.valor),
    ...(tipo === "pagamento" ? { juros: num(f.juros), multa: num(f.multa), desconto: num(f.desconto), codigopessoaconta: b?.codigopessoaconta, codigocontabanc: b?.codigocontabanc } : {}),
  });
  useEffect(() => { setSim(null); }, [tipo, banco, f]);
  async function simular() {
    setErro("");
    if (tipo === "pagamento" && !b) return setErro("Escolha a conta bancária de saída.");
    setOcupado(true);
    try { setSim(await pegar<Simulacao>(`/api/financeiro/contas-pagar/questor/${t.id}/baixa`, { method: "POST", headers: { "Content-Type": "application/json" }, body: corpo(true) })); }
    catch (e) { setErro((e as Error).message); } finally { setOcupado(false); }
  }
  async function confirmar() {
    setOcupado(true); setErro("");
    try { await pegar(`/api/financeiro/contas-pagar/questor/${t.id}/baixa`, { method: "POST", headers: { "Content-Type": "application/json" }, body: corpo(false) }); feito(); }
    catch (e) { setErro((e as Error).message); } finally { setOcupado(false); }
  }
  return (
    <Janela titulo={`Baixar · ${t.fornecedor}`} fechar={fechar} largura={560}>
      <div style={{ display: "grid", gap: 10 }}>
        <div style={{ fontSize: 13 }}>{t.historico} · vencimento {dt(t.vencimento)} · saldo <b>{brl(t.saldo)}</b></div>
        <div style={{ display: "flex", gap: 14, fontSize: 13, flexWrap: "wrap" }}>
          <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="radio" checked={tipo === "pagamento"} onChange={() => setTipo("pagamento")} /> Pagamento</label>
          <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="radio" checked={tipo === "perda"} onChange={() => setTipo("perda")} /> Pago errado (baixar como perda)</label>
        </div>
        {tipo === "perda" && <div className="banner">Baixa como perda: o título é quitado sem sair dinheiro do banco (conta 25011 - Perdas). Use só quando o pagamento foi feito errado.</div>}
        {tipo === "pagamento" && (
          <label style={rot}>Conta bancária de saída *
            <select className="search" style={cabe} value={banco} onChange={(e) => setBanco(e.target.value)}>
              <option value="">Selecione…</option>
              {bancos.map((x) => <option key={x.codigoconta} value={x.codigoconta}>{x.nome}{x.conta_bancaria ? ` · ${x.conta_bancaria}` : ""}</option>)}
            </select>
          </label>
        )}
        <div style={grade("minmax(0,1fr) minmax(0,1fr)")}>
          <label style={rot}>Data da baixa<input className="search" style={cabe} type="date" value={f.data} onChange={(e) => setF({ ...f, data: e.target.value })} /></label>
          <label style={rot}>Valor baixado (R$)<input className="search" style={cabe} inputMode="decimal" value={f.valor} onChange={(e) => setF({ ...f, valor: e.target.value })} /></label>
        </div>
        {tipo === "pagamento" && (
          <div style={grade("minmax(0,1fr) minmax(0,1fr) minmax(0,1fr)")}>
            <label style={rot}>Juros<input className="search" style={cabe} inputMode="decimal" placeholder="0,00" value={f.juros} onChange={(e) => setF({ ...f, juros: e.target.value })} /></label>
            <label style={rot}>Multa<input className="search" style={cabe} inputMode="decimal" placeholder="0,00" value={f.multa} onChange={(e) => setF({ ...f, multa: e.target.value })} /></label>
            <label style={rot}>Desconto<input className="search" style={cabe} inputMode="decimal" placeholder="0,00" value={f.desconto} onChange={(e) => setF({ ...f, desconto: e.target.value })} /></label>
          </div>
        )}
        {sim && (
          <div style={{ border: "1px solid var(--border)", borderRadius: 8, padding: "8px 10px", fontSize: 13, display: "grid", gap: 2 }}>
            <b>Confira antes de confirmar</b>
            <span>Baixa de {brl(sim.valor_baixado)}{sim.juros ? ` + juros ${brl(sim.juros)}` : ""}{sim.multa ? ` + multa ${brl(sim.multa)}` : ""}{sim.desconto ? ` − desconto ${brl(sim.desconto)}` : ""}</span>
            <span>{tipo === "pagamento" ? `Sai do banco: ${brl(sim.credito_contrapartida)} (${b?.nome})` : `Contrapartida: ${brl(sim.credito_contrapartida)} na conta 25011`}</span>
            <span>Saldo do título depois: {brl(sim.triggers?.depois?.saldo ?? null)}</span>
          </div>
        )}
        {erro && <div className="banner error">{erro}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn" onClick={fechar}>Cancelar</button>
          {!sim
            ? <button className="btn primary" disabled={ocupado} onClick={() => void simular()}>{ocupado ? "Conferindo…" : "Continuar"}</button>
            : <button className="btn primary" disabled={ocupado} onClick={() => void confirmar()}>{ocupado ? "Baixando…" : "Confirmar baixa no Questor"}</button>}
        </div>
      </div>
    </Janela>
  );
}

function Detalhe({ t, fechar, baixar, excluido }: { t: Titulo; fechar: () => void; baixar: () => void; excluido: () => void }) {
  const [ocupado, setOcupado] = useState(false);
  const [erro, setErro] = useState("");
  const s = situacao(t);
  async function excluir() {
    if (!window.confirm(`Excluir no Questor o título ${t.id} (${t.fornecedor}, ${brl(t.valor)})?\nUse só para lançamento errado. Não dá para desfazer.`)) return;
    setOcupado(true); setErro("");
    try { await pegar(`/api/financeiro/contas-pagar/questor/${t.id}`, { method: "DELETE" }); excluido(); }
    catch (e) { setErro((e as Error).message); } finally { setOcupado(false); }
  }
  const L = ({ r, v }: { r: string; v: React.ReactNode }) => (
    <div style={{ display: "grid", gridTemplateColumns: "150px minmax(0,1fr)", gap: 8, fontSize: 13, padding: "3px 0", borderBottom: "1px solid var(--border)" }}>
      <span style={{ color: "var(--muted)" }}>{r}</span><span style={{ overflowWrap: "anywhere" }}>{v || "—"}</span>
    </div>
  );
  return (
    <Janela titulo={`Conta a pagar ${t.codigopagarcab}`} fechar={fechar}>
      <div style={{ display: "grid", gap: 12 }}>
        <div>
          <div style={{ fontSize: 12, color: "var(--accent)", marginBottom: 4 }}>Cabeçalho</div>
          <L r="Chave" v={`${t.codigopagarcab} (parcela ${t.codigopagar})`} />
          <L r="Fornecedor" v={`${t.codigopessoafin} · ${t.fornecedor}${t.documento_fornecedor ? ` · ${doc(t.documento_fornecedor)}` : ""}`} />
          <L r="Data emissão" v={dt(t.emissao)} />
          <L r="Nº NF" v={t.numeronf ? String(t.numeronf) : ""} />
          <L r="Documento" v={t.documento ?? ""} />
          <L r="Plano despesa" v={`${t.codigoconta} · ${t.conta_classificacao ?? ""} · ${t.conta_nome ?? ""}`} />
          <L r="Observação" v={t.historico ?? ""} />
          {t.codigobarras && <L r="Código de barras" v={<span className="mono">{t.codigobarras}</span>} />}
        </div>
        <div>
          <div style={{ fontSize: 12, color: "var(--accent)", marginBottom: 4 }}>Parcela</div>
          <L r="Parcela" v={`${t.parcela} de ${t.parcelas}`} />
          <L r="Vencimento" v={`${dt(t.vencimento)}${t.dias_atraso > 0 && t.saldo > 0 ? ` · ${t.dias_atraso} dias de atraso` : ""}`} />
          <L r="Valor" v={brl(t.valor)} />
          <L r="Saldo" v={brl(t.saldo)} />
          <L r="Situação" v={<b style={{ color: s.cor }}>{s.txt}</b>} />
        </div>
        {t.baixa && (
          <div>
            <div style={{ fontSize: 12, color: "var(--accent)", marginBottom: 4 }}>Pagamento</div>
            <L r="Data" v={dt(t.baixa.data)} />
            <L r="Valor" v={brl(t.baixa.valor)} />
            {(t.baixa.juros || t.baixa.multa || t.baixa.desconto) ? <L r="Juros / multa / desconto" v={`${brl(t.baixa.juros)} / ${brl(t.baixa.multa)} / ${brl(t.baixa.desconto)}`} /> : null}
            <L r="Saiu de" v={t.baixa.conta_caixa ?? ""} />
          </div>
        )}
        {erro && <div className="banner error">{erro}</div>}
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8, flexWrap: "wrap" }}>
          {!t.baixa && t.saldo === t.valor && (
            <button className="btn" style={{ color: "#e5484d", borderColor: "#e5484d" }} disabled={ocupado} onClick={() => void excluir()}>Excluir (lançamento errado)</button>
          )}
          {t.saldo > 0 && <button className="btn primary" onClick={baixar}>Baixar</button>}
        </div>
      </div>
    </Janela>
  );
}

const ABAS = [
  { id: "abertos", nome: "Em aberto" },
  { id: "vencidos", nome: "Vencidos" },
  { id: "pagos", nome: "Pagos" },
  { id: "todos", nome: "Todos" },
] as const;

export default function ContasPagar() {
  const [aba, setAba] = useState<(typeof ABAS)[number]["id"]>("abertos");
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [forn, setForn] = useState<Fornecedor | null>(null);
  const [busca, setBusca] = useState("");
  const [titulos, setTitulos] = useState<Titulo[]>([]);
  const [total, setTotal] = useState(0);
  const [pagina, setPagina] = useState(1);
  const [resumo, setResumo] = useState<Resumo | null>(null);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [aviso, setAviso] = useState("");
  const [despesas, setDespesas] = useState<Conta[]>([]);
  const [bancos, setBancos] = useState<Conta[]>([]);
  const [novo, setNovo] = useState(false);
  const [aberto, setAberto] = useState<Titulo | null>(null);
  const [baixando, setBaixando] = useState<Titulo | null>(null);

  useEffect(() => {
    pegar<{ contas: Conta[] }>("/api/financeiro/contas-pagar/questor/apoio?tipo=despesa").then((j) => setDespesas(j.contas ?? [])).catch(() => {});
    pegar<{ contas: Conta[] }>("/api/financeiro/contas-pagar/questor/apoio?tipo=banco").then((j) => setBancos(j.contas ?? [])).catch(() => {});
  }, []);
  // Pagos: por padrão só os últimos 30 dias (o histórico tem milhares de títulos).
  useEffect(() => { if (aba === "pagos" && !de && !ate) { setDe(emDias(-30)); setAte(hoje()); } }, [aba]); // eslint-disable-line react-hooks/exhaustive-deps

  const carregar = useCallback(async (pg = 1) => {
    setCarregando(true); setErro("");
    try {
      const q = new URLSearchParams({ situacao: aba, pagina: String(pg) });
      if (de) q.set("data_inicial", de);
      if (ate) q.set("data_final", ate);
      if (forn) q.set("codigopessoafin", String(forn.codigopessoafin));
      const j = await pegar<{ total: number; resumo: Resumo; titulos: Titulo[] }>(`/api/financeiro/contas-pagar/questor?${q}`);
      setResumo(j.resumo); setTotal(j.total); setPagina(pg);
      setTitulos((x) => (pg === 1 ? j.titulos : [...x, ...j.titulos]));
    } catch (e) { setErro((e as Error).message); } finally { setCarregando(false); }
  }, [aba, de, ate, forn]);
  useEffect(() => { void carregar(1); }, [carregar]);

  const filtrados = useMemo(() => {
    const t = busca.trim().toLowerCase();
    const l = t ? titulos.filter((x) => `${x.fornecedor} ${x.historico ?? ""} ${x.documento ?? ""} ${x.conta_nome ?? ""} ${x.codigopagarcab}`.toLowerCase().includes(t)) : titulos;
    return [...l].sort((a, b) => (aba === "pagos" ? (b.baixa?.data ?? b.vencimento).localeCompare(a.baixa?.data ?? a.vencimento) : a.vencimento.localeCompare(b.vencimento)));
  }, [titulos, busca, aba]);

  const Card = ({ r, q, v, cor }: { r: string; q?: number; v?: number; cor: string }) => (
    <div style={{ border: "1px solid var(--border)", borderRadius: 10, padding: "10px 12px", minWidth: 0 }}>
      <div style={{ fontSize: 12, color: "var(--muted)" }}>{r}</div>
      <div style={{ fontSize: 20, fontWeight: 700, color: cor }}>{brl(v ?? 0)}</div>
      <div style={{ fontSize: 12, color: "var(--muted)" }}>{q ?? 0} título(s)</div>
    </div>
  );

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
        <Card r="Em aberto" q={resumo?.abertos.qtd} v={resumo?.abertos.saldo} cor="var(--text)" />
        <Card r="Vencidos" q={resumo?.vencidos.qtd} v={resumo?.vencidos.saldo} cor="#e5484d" />
        <Card r="Vencem nos próximos 7 dias" q={resumo?.proximos_7_dias.qtd} v={resumo?.proximos_7_dias.saldo} cor="#d97706" />
      </div>
      {aviso && <div className="banner">{aviso}</div>}
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        {ABAS.map((a) => (
          <button key={a.id} className={aba === a.id ? "btn primary" : "btn"} onClick={() => setAba(a.id)}>{a.nome}</button>
        ))}
        <span style={{ flex: 1 }} />
        <button className="btn" disabled={carregando} onClick={() => void carregar(1)}>{carregando ? "Atualizando…" : "Atualizar"}</button>
        <button className="btn primary" onClick={() => setNovo(true)}>+ Nova conta</button>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", gap: 8, alignItems: "end" }}>
        <label style={rot}>Vencimento de<input className="search" style={cabe} type="date" value={de} onChange={(e) => setDe(e.target.value)} /></label>
        <label style={rot}>até<input className="search" style={cabe} type="date" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
        <div style={{ ...rot, gridColumn: "span 2" }}>Fornecedor<EscolherFornecedor valor={forn} mudar={setForn} /></div>
        <label style={rot}>Filtrar na lista<input className="search" style={cabe} placeholder="histórico, documento…" value={busca} onChange={(e) => setBusca(e.target.value)} /></label>
      </div>
      {erro && <div className="banner error">{erro}</div>}
      <div style={{ overflowX: "auto", border: "1px solid var(--border)", borderRadius: 10 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr style={{ textAlign: "left", color: "var(--muted)", fontSize: 12 }}>
              {["Vencimento", "Fornecedor", "Histórico", "Plano despesa", "Valor", "Saldo", "Situação"].map((h) => (
                <th key={h} style={{ padding: "8px 10px", borderBottom: "1px solid var(--border)", whiteSpace: "nowrap", textAlign: h === "Valor" || h === "Saldo" ? "right" : "left" }}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtrados.map((t) => {
              const s = situacao(t);
              return (
                <tr key={t.id} onClick={() => setAberto(t)} style={{ cursor: "pointer", borderBottom: "1px solid var(--border)" }}>
                  <td style={{ padding: "7px 10px", whiteSpace: "nowrap" }}>{dt(t.vencimento)}</td>
                  <td style={{ padding: "7px 10px", minWidth: 180 }}>{t.fornecedor}</td>
                  <td style={{ padding: "7px 10px", minWidth: 200, color: "var(--muted)" }}>{t.historico}{t.parcelas > 1 ? ` (${t.parcela}/${t.parcelas})` : ""}</td>
                  <td style={{ padding: "7px 10px", minWidth: 160, color: "var(--muted)" }}>{t.conta_nome}</td>
                  <td style={{ padding: "7px 10px", textAlign: "right", whiteSpace: "nowrap" }}>{brl(t.valor)}</td>
                  <td style={{ padding: "7px 10px", textAlign: "right", whiteSpace: "nowrap" }}>{brl(t.saldo)}</td>
                  <td style={{ padding: "7px 10px", whiteSpace: "nowrap", color: s.cor, fontWeight: 600 }}>{s.txt}</td>
                </tr>
              );
            })}
            {!carregando && filtrados.length === 0 && (
              <tr><td colSpan={7} style={{ padding: 16, textAlign: "center", color: "var(--muted)" }}>Nenhum título encontrado.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 12, color: "var(--muted)", flexWrap: "wrap", gap: 8 }}>
        <span>{titulos.length} de {total} título(s) · dados do Questor Financeiro (escritório 1)</span>
        {titulos.length < total && <button className="btn" disabled={carregando} onClick={() => void carregar(pagina + 1)}>Carregar mais</button>}
      </div>

      {novo && <NovoTitulo despesas={despesas} fechar={() => setNovo(false)} salvo={(id) => { setNovo(false); setAviso(`Título ${id} lançado no Questor.`); void carregar(1); }} />}
      {aberto && <Detalhe t={aberto} fechar={() => setAberto(null)} baixar={() => { setBaixando(aberto); setAberto(null); }}
        excluido={() => { setAviso(`Título ${aberto.id} excluído no Questor.`); setAberto(null); void carregar(1); }} />}
      {baixando && <Baixar t={baixando} bancos={bancos} fechar={() => setBaixando(null)} feito={() => { setAviso(`Baixa do título ${baixando.id} registrada no Questor.`); setBaixando(null); void carregar(1); }} />}
    </div>
  );
}
