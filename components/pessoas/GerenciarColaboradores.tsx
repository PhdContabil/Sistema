"use client";
// Tela de gestão de colaboradores (Júnior, Eduardo e T.I.).
import { useMemo, useState } from "react";

interface Colab { id: number; slug: string; nome: string; email: string | null; setor: string; funcao: string | null; ativo: boolean; foto_url: string | null }
const VAZIO = { nome: "", email: "", setor: "", funcao: "" };

function iniciais(n: string) {
  const w = n.replace(/^(Sra?\.)\s*/i, "").trim().split(/\s+/);
  return ((w[0]?.[0] || "") + (w[1]?.[0] || "")).toUpperCase();
}

export default function GerenciarColaboradores({ inicial, setores, funcoes }: { inicial: Colab[]; setores: string[]; funcoes: string[] }) {
  const [lista, setLista] = useState(inicial);
  const [novo, setNovo] = useState<typeof VAZIO | null>(null);
  const [ed, setEd] = useState<(Colab & { funcao: string }) | null>(null);
  const [busca, setBusca] = useState("");
  const [verInativos, setVerInativos] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; t: string } | null>(null);
  const [salvando, setSalvando] = useState(false);

  async function recarregar() {
    const r = await fetch("/api/pessoas/colaboradores", { cache: "no-store" });
    const j = await r.json(); if (j.colaboradores) setLista(j.colaboradores);
  }
  async function enviar(metodo: "POST" | "PATCH", corpo: object, ok: string) {
    setSalvando(true); setMsg(null);
    const r = await fetch("/api/pessoas/colaboradores", { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
    const j = await r.json().catch(() => ({}));
    setSalvando(false);
    if (!r.ok) { setMsg({ ok: false, t: j.error || "Não foi possível salvar." }); return false; }
    setMsg({ ok: true, t: ok }); await recarregar(); return true;
  }

  const filtrada = useMemo(() => {
    const b = busca.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    return lista.filter((c) => (verInativos ? !c.ativo : c.ativo) && (!b || `${c.nome} ${c.email} ${c.setor} ${c.funcao}`.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(b)));
  }, [lista, busca, verInativos]);
  const porSetor = setores.map((s) => ({ s, itens: filtrada.filter((c) => c.setor === s) })).filter((g) => g.itens.length);
  const outros = filtrada.filter((c) => !setores.includes(c.setor));
  const ativos = lista.filter((c) => c.ativo).length;

  return (
    <div className="gcol">
      <div className="gcol-barra">
        <input className="gcol-busca" placeholder="Buscar por nome, e-mail, setor ou função…" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <div className="gcol-abas">
          <button className={!verInativos ? "on" : ""} onClick={() => setVerInativos(false)}>Ativos · {ativos}</button>
          <button className={verInativos ? "on" : ""} onClick={() => setVerInativos(true)}>Excluídos · {lista.length - ativos}</button>
        </div>
        <button className="btn gcol-novo" onClick={() => { setNovo({ ...VAZIO }); setEd(null); setMsg(null); }}>+ Incluir colaborador(a)</button>
      </div>
      {msg && <div className={`gcol-msg ${msg.ok ? "ok" : "erro"}`}>{msg.t}</div>}

      {novo && (
        <form className="gcol-form" onSubmit={async (e) => { e.preventDefault(); if (await enviar("POST", novo, `${novo.nome} incluído(a).`)) setNovo(null); }}>
          <h3>Incluir colaborador(a)</h3>
          <div className="gcol-campos">
            <label>Nome<input required value={novo.nome} onChange={(e) => setNovo({ ...novo, nome: e.target.value })} placeholder="Como aparece no Núcleo" /></label>
            <label>E-mail da PHD<input required type="email" value={novo.email} onChange={(e) => setNovo({ ...novo, email: e.target.value })} placeholder="nome@phdcontabil.com.br" /></label>
            <label>Setor<select required value={novo.setor} onChange={(e) => setNovo({ ...novo, setor: e.target.value })}><option value="">Escolha…</option>{setores.map((s) => <option key={s}>{s}</option>)}</select></label>
            <label>Função<select value={novo.funcao} onChange={(e) => setNovo({ ...novo, funcao: e.target.value })}><option value="">—</option>{funcoes.map((f) => <option key={f}>{f}</option>)}</select></label>
          </div>
          <p className="gcol-dica">Sem função, a pessoa aparece em Pessoas mas fica fora da Hierarquia. Foto, formação e histórico ela mesma completa em "Meu perfil".</p>
          <div className="gcol-acoes"><button type="button" className="btn ghost" onClick={() => setNovo(null)}>Cancelar</button><button className="btn" disabled={salvando}>{salvando ? "Salvando…" : "Incluir"}</button></div>
        </form>
      )}

      {[...porSetor, ...(outros.length ? [{ s: "Outros", itens: outros }] : [])].map(({ s, itens }) => (
        <section key={s} className="gcol-setor">
          <div className="gcol-setor-head">{s}<span className="mono">{itens.length}</span></div>
          <ul>
            {itens.map((c) => ed?.id === c.id ? (
              <li key={c.id} className="gcol-item editando">
                <div className="gcol-campos">
                  <label>Nome<input value={ed.nome} onChange={(e) => setEd({ ...ed, nome: e.target.value })} /></label>
                  <label>E-mail<input value={ed.email ?? ""} onChange={(e) => setEd({ ...ed, email: e.target.value })} /></label>
                  <label>Setor<select value={ed.setor} onChange={(e) => setEd({ ...ed, setor: e.target.value })}>{setores.map((x) => <option key={x}>{x}</option>)}</select></label>
                  <label>Função<select value={ed.funcao} onChange={(e) => setEd({ ...ed, funcao: e.target.value })}><option value="">—</option>{[...new Set([...(ed.funcao && !funcoes.includes(ed.funcao) ? [ed.funcao] : []), ...funcoes])].map((f) => <option key={f}>{f}</option>)}</select></label>
                </div>
                <div className="gcol-acoes">
                  <button className="btn ghost" onClick={() => setEd(null)}>Cancelar</button>
                  <button className="btn" disabled={salvando} onClick={async () => { if (await enviar("PATCH", { id: ed.id, nome: ed.nome, email: ed.email, setor: ed.setor, funcao: ed.funcao }, "Alterações salvas.")) setEd(null); }}>Salvar</button>
                </div>
              </li>
            ) : (
              <li key={c.id} className={`gcol-item ${c.ativo ? "" : "inativo"}`}>
                {c.foto_url ? <img className="gcol-av" src={c.foto_url} alt="" /> : <span className="gcol-av mono">{iniciais(c.nome)}</span>}
                <div className="gcol-txt"><strong>{c.nome}</strong><span>{c.funcao || "Sem função (fora da Hierarquia)"} · {c.email || "sem e-mail"}</span></div>
                <div className="gcol-botoes">
                  {c.ativo ? (
                    <>
                      <button className="btn ghost sm" onClick={() => { setEd({ ...c, funcao: c.funcao || "" }); setNovo(null); setMsg(null); }}>Editar</button>
                      <button className="btn ghost sm gcol-excluir" onClick={() => { if (confirm(`Excluir ${c.nome} do Núcleo?\n\nEla(e) deixa de aparecer em Pessoas, na Hierarquia e nas listas. O histórico (férias, ausências etc.) fica guardado e dá para reativar depois.`)) enviar("PATCH", { id: c.id, ativo: false }, `${c.nome} excluído(a).`); }}>Excluir</button>
                    </>
                  ) : (
                    <button className="btn ghost sm" onClick={() => enviar("PATCH", { id: c.id, ativo: true }, `${c.nome} reativado(a).`)}>Reativar</button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {!filtrada.length && <p className="gcol-dica">Ninguém encontrado.</p>}
    </div>
  );
}
