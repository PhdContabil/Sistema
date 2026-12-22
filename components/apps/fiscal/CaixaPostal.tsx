"use client";

// Caixa Postal (DEC): mensagens dos domicílios eletrônicos que o Questor Novo Zen manda pelo webhook.
import { useEffect, useState } from "react";
import { th, td, campo, Aviso } from "../financeiro/lote-ui";

interface Msg {
  id_documento: number; cnpj: string | null; empresa: string | null; domicilio: string | null; assunto: string | null;
  lido: boolean | null; relevante: boolean | null; enviada_em: string | null; exibida_ate: string | null;
  link: string | null; protocolo: string | null; setor: string | null; recebido_em: string;
}

const dia = (s: string | null) => (s ? s.slice(0, 10).split("-").reverse().join("/") : "—");
const cnpjFmt = (c: string | null) =>
  !c ? "" : c.length === 14 ? c.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : c.length === 11 ? c.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4") : c;
const simNao = (v: boolean | null) => (v === null ? "—" : v ? "Sim" : "Não");

export default function CaixaPostal() {
  const [f, setF] = useState({ cliente: "", assunto: "", de: "", ate: "", domicilio: "", lido: "", relevante: "" });
  const [itens, setItens] = useState<Msg[]>([]);
  const [total, setTotal] = useState(0);
  const [doms, setDoms] = useState<string[]>([]);
  const [pagina, setPagina] = useState(1);
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const LIM = 100;

  async function carregar(pg = 1) {
    setCarregando(true); setErro(null);
    try {
      const qs = new URLSearchParams({ ...f, pagina: String(pg), limite: String(LIM) });
      const r = await fetch(`/api/fiscal/caixa-postal?${qs}`, { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Falha ao buscar as mensagens.");
      setItens(j.itens); setTotal(j.total); setDoms(j.domicilios); setPagina(pg);
    } catch (e) {
      setErro(e instanceof Error ? e.message : String(e));
    } finally {
      setCarregando(false);
    }
  }
  useEffect(() => { carregar(1); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const limpar = () => setF({ cliente: "", assunto: "", de: "", ate: "", domicilio: "", lido: "", relevante: "" });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const paginas = Math.max(1, Math.ceil(total / LIM));

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <form className="card" style={{ padding: 14, display: "flex", flexWrap: "wrap", gap: 10, alignItems: "flex-end" }}
        onSubmit={(e) => { e.preventDefault(); carregar(1); }}>
        <label style={{ ...campo, flex: 2, minWidth: 220 }}>Cliente<input className="search" placeholder="Nome ou CNPJ" value={f.cliente} onChange={set("cliente")} /></label>
        <label style={{ ...campo, flex: 2, minWidth: 200 }}>Assunto<input className="search" value={f.assunto} onChange={set("assunto")} /></label>
        <label style={campo}>Envio de<input type="date" className="search" value={f.de} onChange={set("de")} /></label>
        <label style={campo}>até<input type="date" className="search" value={f.ate} onChange={set("ate")} /></label>
        <label style={{ ...campo, minWidth: 180 }}>Domicílio
          <select className="search" value={f.domicilio} onChange={set("domicilio")}>
            <option value="">Todos</option>
            {doms.map((d) => <option key={d} value={d}>{d}</option>)}
          </select>
        </label>
        <label style={campo}>Foi lido
          <select className="search" value={f.lido} onChange={set("lido")}><option value="">Todos</option><option value="sim">Sim</option><option value="nao">Não</option></select>
        </label>
        <label style={campo}>Relevante
          <select className="search" value={f.relevante} onChange={set("relevante")}><option value="">Todos</option><option value="sim">Sim</option><option value="nao">Não</option></select>
        </label>
        <button type="button" className="btn" onClick={limpar}>Limpar</button>
        <button type="submit" className="btn primary" disabled={carregando}>{carregando ? "Buscando…" : "Filtrar"}</button>
      </form>

      <Aviso erro={erro ?? undefined} />

      <div style={{ color: "var(--muted)", fontSize: 12 }}>
        {total} mensage{total === 1 ? "m" : "ns"} · as mensagens chegam do Questor Zen automaticamente, quando ele consulta a Caixa Postal das empresas.
      </div>

      <div style={{ overflowX: "auto" }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead><tr>
            <th style={th}>Cliente</th><th style={th}>Domicílio</th><th style={th}>Assunto</th>
            <th style={th}>Relevante</th><th style={th}>Lido</th><th style={th}>Data envio</th><th style={th}>Exibição até</th><th style={th}></th>
          </tr></thead>
          <tbody>
            {itens.map((m) => (
              <tr key={m.id_documento} style={m.relevante ? { background: "rgba(220,38,38,.06)" } : undefined}>
                <td style={td}><b>{m.empresa ?? "—"}</b><div style={{ color: "var(--muted)", fontSize: 11 }}>{cnpjFmt(m.cnpj)}</div></td>
                <td style={td}>{m.domicilio ?? "—"}</td>
                <td style={td}>{m.assunto ?? "—"}{m.protocolo ? <div style={{ color: "var(--muted)", fontSize: 11 }}>Protocolo {m.protocolo}</div> : null}</td>
                <td style={{ ...td, color: m.relevante ? "#dc2626" : undefined, fontWeight: m.relevante ? 600 : 400 }}>{simNao(m.relevante)}</td>
                <td style={td}>{simNao(m.lido)}</td>
                <td style={td}>{dia(m.enviada_em)}</td>
                <td style={td}>{dia(m.exibida_ate)}</td>
                <td style={td}>{m.link ? <a className="btn" href={m.link} target="_blank" rel="noreferrer">Abrir</a> : null}</td>
              </tr>
            ))}
            {!itens.length && !carregando && (
              <tr><td style={{ ...td, color: "var(--muted)" }} colSpan={8}>Nenhuma mensagem encontrada.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {paginas > 1 && (
        <div style={{ display: "flex", gap: 8, alignItems: "center", justifyContent: "flex-end" }}>
          <button className="btn" disabled={pagina <= 1 || carregando} onClick={() => carregar(pagina - 1)}>‹ Anterior</button>
          <span style={{ fontSize: 12 }}>Página {pagina} de {paginas}</span>
          <button className="btn" disabled={pagina >= paginas || carregando} onClick={() => carregar(pagina + 1)}>Próxima ›</button>
        </div>
      )}
    </div>
  );
}
