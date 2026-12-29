"use client";

// Ficha do cliente IRPF: abre ao clicar no nome. Abas no padrão do Núcleo.
import { useCallback, useEffect, useMemo, useState } from "react";
import { st, Tabela, Campo, Mensagem } from "@/components/apps/mei/ui";
import {
  CAMPOS_APLICACOES, CAMPOS_ORIGENS, DOCUMENTOS, RESULTADOS, RISCOS, STATUS_IRPF, quotas, variacao,
  type Aplicacoes, type Origens,
} from "@/lib/irpf/regras";
import { acao, brl, Chip, dt, type Cliente, type Declaracao, type Responsavel } from "./comum";

interface FichaDados {
  cpf: string; cliente: Cliente | null; declaracoes: Declaracao[];
  aplicacoes: { id: string; ano: string; valores: Aplicacoes }[];
  origens: { id: string; ano: string; valores: Origens }[];
  linhaDoTempo: { ano: string; evento: string; valor: string; data: string; responsavel: string }[];
  recibos: { ano: string; recibo: string }[]; procuracoes: { id: string; validade: string | null }[];
  responsaveis: Responsavel[]; senhas: { govbr: boolean; b3: boolean };
}

const ABAS = ["Declaração do ano", "Dados do cliente", "Histórico de anos", "Variação patrimonial", "Senhas e procuração", "Linha do tempo"];

export default function Ficha({ cpf, anoInicial, voltar, mudou }: { cpf: string; anoInicial?: string; voltar: () => void; mudou: () => void }) {
  const [f, setF] = useState<FichaDados | null>(null);
  const [erro, setErro] = useState("");
  const [aba, setAba] = useState(ABAS[0]);
  const [ano, setAno] = useState(anoInicial ?? "");

  const carregar = useCallback(async () => {
    setErro("");
    try {
      const r = await fetch(`/api/irpf/ficha?cpf=${encodeURIComponent(cpf)}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `Erro ${r.status}`);
      setF(j);
      setAno((a) => a || j.declaracoes[0]?.ano || String(new Date().getFullYear()));
    } catch (e) { setErro(e instanceof Error ? e.message : "Falha ao abrir a ficha."); }
  }, [cpf]);
  useEffect(() => { carregar(); }, [carregar]);
  const recarregar = () => { carregar(); mudou(); };

  if (erro) return <div style={st.card}><button style={st.btn} onClick={voltar}>← Voltar</button><div style={{ ...st.aviso, marginTop: 12, color: "var(--div)" }}>{erro}</div></div>;
  if (!f) return <div style={st.card}>Abrindo a ficha…</div>;
  const decl = f.declaracoes.find((d) => d.ano === ano) ?? null;

  return (
    <div>
      <div style={{ ...st.card, display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
        <button style={st.btn} onClick={voltar}>← Voltar</button>
        <div style={{ flex: 1, minWidth: 220 }}>
          <div style={{ fontSize: 18, fontWeight: 800 }}>{f.cliente?.nome ?? "(sem cadastro)"}</div>
          <div style={st.mut}>CPF {f.cpf}{decl ? <> · {decl.tipo || "—"} · responsável {decl.responsavel || "—"}</> : null}</div>
        </div>
        {decl && <Chip s={decl.status} />}
        <label style={st.lbl}>Ano
          <select style={st.input} value={ano} onChange={(e) => setAno(e.target.value)}>
            {Array.from(new Set([...f.declaracoes.map((d) => d.ano), ano])).sort().reverse().map((a) => <option key={a}>{a}</option>)}
          </select>
        </label>
        <AbrirPasta cpf={f.cpf} ano={ano} />
      </div>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 12 }}>
        {ABAS.map((a) => <button key={a} style={a === aba ? st.btnP : st.btn} onClick={() => setAba(a)}>{a}</button>)}
      </div>
      {aba === "Declaração do ano" && (decl
        ? <AbaDeclaracao d={decl} responsaveis={f.responsaveis} recibo={f.recibos.find((r) => r.ano === ano)?.recibo ?? ""} salvo={recarregar} />
        : <NovaDoAno cpf={f.cpf} ano={ano} responsaveis={f.responsaveis} temCliente={!!f.cliente} criado={recarregar} />)}
      {aba === "Dados do cliente" && <AbaCliente c={f.cliente} cpf={f.cpf} salvo={recarregar} />}
      {aba === "Histórico de anos" && (
        <div style={st.card}>
          <Tabela cab={["Ano", "Status", "Resultado", "Responsável", "Conferente", "DARF", "Recibo"]}
            linhas={f.declaracoes.map((d) => [<b key="a">{d.ano}</b>, <Chip key="s" s={d.status} />, d.resultado || "—", d.responsavel || "—", d.conferente || "—",
              d.valordarf ? `${brl(d.valordarf)}${d.qtparc && d.qtparc > 1 ? ` em ${d.qtparc}x` : ""}` : "—",
              f.recibos.find((r) => r.ano === d.ano)?.recibo || "—"])} />
          {!f.declaracoes.length && <p style={st.mut}>Nenhuma declaração registrada.</p>}
        </div>
      )}
      {aba === "Variação patrimonial" && <AbaVariacao f={f} ano={ano} salvo={recarregar} />}
      {aba === "Senhas e procuração" && <AbaSenhas f={f} salvo={recarregar} />}
      {aba === "Linha do tempo" && (
        <div style={st.card}>
          <Tabela cab={["Data", "Ano", "Evento", "Valor", "Responsável"]}
            linhas={[...f.linhaDoTempo].reverse().map((l) => [l.data, l.ano, l.evento, l.valor, l.responsavel])} />
          {!f.linhaDoTempo.length && <p style={st.mut}>Sem eventos registrados.</p>}
        </div>
      )}
    </div>
  );
}

function AbrirPasta({ cpf, ano }: { cpf: string; ano: string }) {
  const [ocupado, setOcupado] = useState(false);
  const [msg, setMsg] = useState("");
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
      <button style={st.btn} disabled={ocupado} onClick={async () => {
        setOcupado(true); setMsg("");
        try {
          const r = await acao<{ webUrl: string; criada: boolean }>({ acao: "pasta", cpf, ano });
          window.open(r.webUrl, "_blank");
          if (r.criada) setMsg("Pasta criada.");
        } catch (e) { setMsg(e instanceof Error ? e.message : "Falha."); }
        finally { setOcupado(false); }
      }}>{ocupado ? "Abrindo…" : `📁 Abrir pasta ${ano}`}</button>
      {msg && <span style={st.mut}>{msg}</span>}
    </span>
  );
}

function AbaDeclaracao({ d, responsaveis, recibo, salvo }: { d: Declaracao; responsaveis: Responsavel[]; recibo: string; salvo: () => void }) {
  const [v, setV] = useState({
    status: d.status, resultado: d.resultado, risco: d.risco, documentos: d.documentos, obs: d.obs,
    qtparc: d.qtparc ?? "", valordarf: d.valordarf ?? "", darf: d.darf, validacao: d.validacao,
    responsavel: d.responsavelId ?? "", conferente: d.conferenteId ?? "",
  });
  const [rec, setRec] = useState(recibo);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const set = (k: string, x: unknown) => setV((o) => ({ ...o, [k]: x }));
  const sel = (k: keyof typeof v, ops: readonly string[]) => (
    <select style={st.input} value={String(v[k] ?? "")} onChange={(e) => set(k, e.target.value)}>
      <option value="">—</option>{Array.from(new Set([...ops, String(v[k] ?? "")])).filter(Boolean).map((o) => <option key={o}>{o}</option>)}
    </select>
  );
  const resp = (k: "responsavel" | "conferente") => (
    <select style={st.input} value={String(v[k])} onChange={(e) => set(k, e.target.value)}>
      <option value="">—</option>
      {responsaveis.filter((r) => r.ativo || String(r.id) === String(v[k])).map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
    </select>
  );
  async function salvar() {
    setOcupado(true); setMsg(null);
    try {
      await acao({ acao: "declaracao", id: d.id, campos: {
        ...v, qtparc: v.qtparc === "" ? null : Number(v.qtparc), valordarf: v.valordarf === "" ? null : Number(String(v.valordarf).replace(",", ".")),
        responsavel: v.responsavel === "" ? null : Number(v.responsavel), conferente: v.conferente === "" ? null : Number(v.conferente),
      } });
      if (rec.trim() !== recibo.trim()) await acao({ acao: "recibo", cpf: d.cpf, ano: d.ano, recibo: rec });
      setMsg({ ok: true, texto: "Gravado no SharePoint." });
      salvo();
    } catch (e) { setMsg({ ok: false, texto: e instanceof Error ? e.message : "Falha." }); }
    finally { setOcupado(false); }
  }
  const q = Number(v.valordarf) > 0 ? quotas(Number(v.valordarf), Number(v.qtparc) || 1, Number(d.ano)) : [];
  return (
    <div style={st.card}>
      <div style={st.bar}>
        <Campo label="Status">{sel("status", STATUS_IRPF)}</Campo>
        <Campo label="Documentos">{sel("documentos", DOCUMENTOS)}</Campo>
        <Campo label="Risco">{sel("risco", RISCOS)}</Campo>
        <Campo label="Resultado">{sel("resultado", RESULTADOS)}</Campo>
        <Campo label="Responsável">{resp("responsavel")}</Campo>
        <Campo label="Conferente">{resp("conferente")}</Campo>
      </div>
      <div style={st.bar}>
        <Campo label="Valor do imposto (DARF)"><input style={{ ...st.input, width: 140 }} value={String(v.valordarf)} onChange={(e) => set("valordarf", e.target.value)} /></Campo>
        <Campo label="Quotas"><input style={{ ...st.input, width: 70 }} type="number" min={1} max={8} value={String(v.qtparc)} onChange={(e) => set("qtparc", e.target.value)} /></Campo>
        <Campo label="DARF (obs.)"><input style={{ ...st.input, width: 180 }} value={v.darf} onChange={(e) => set("darf", e.target.value)} /></Campo>
        <Campo label="Recibo de entrega"><input style={{ ...st.input, width: 220 }} value={rec} onChange={(e) => setRec(e.target.value)} /></Campo>
        <label style={{ ...st.lbl, flexDirection: "row", alignItems: "center", gap: 6, paddingBottom: 8 }}>
          <input type="checkbox" checked={v.validacao} onChange={(e) => set("validacao", e.target.checked)} /> Validação
        </label>
      </div>
      <Campo label="Observações"><textarea style={{ ...st.input, width: "100%", minHeight: 80 }} value={v.obs} onChange={(e) => set("obs", e.target.value)} /></Campo>
      {q.length > 1 && <p style={st.mut}>Quotas: {q.map((x) => `${x.numero}ª ${brl(x.valor)} em ${dt(x.vencimento)}`).join(" · ")} (da 2ª em diante a Receita soma Selic + 1%).</p>}
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 12 }}>
        <button style={st.btnP} disabled={ocupado} onClick={salvar}>{ocupado ? "Gravando…" : "Salvar"}</button>
        <span style={st.mut}>{d.alteradoPor ? `Última alteração: ${d.alteradoPor} · ${d.alteradoEm}` : ""}</span>
      </div>
      <Mensagem msg={msg} />
    </div>
  );
}

function NovaDoAno({ cpf, ano, responsaveis, temCliente, criado }: { cpf: string; ano: string; responsaveis: Responsavel[]; temCliente: boolean; criado: () => void }) {
  const [resp, setResp] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  if (!temCliente) return <div style={st.card}><p>Cadastre o cliente (aba <b>Dados do cliente</b>) antes de abrir a declaração.</p></div>;
  return (
    <div style={st.card}>
      <p>Não há declaração de <b>{ano}</b> para este cliente.</p>
      <div style={st.bar}>
        <Campo label="Responsável">
          <select style={st.input} value={resp} onChange={(e) => setResp(e.target.value)}>
            <option value="">—</option>{responsaveis.filter((r) => r.ativo).map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
          </select>
        </Campo>
        <button style={st.btnP} disabled={ocupado} onClick={async () => {
          setOcupado(true); setMsg(null);
          try {
            const r = await acao<{ pasta: string | null; avisoPasta: string }>({ acao: "nova", cpf, ano, responsavel: resp ? Number(resp) : null });
            setMsg({ ok: true, texto: r.pasta ? "Declaração criada e pasta do cliente pronta no SharePoint." : `Declaração criada. Pasta: ${r.avisoPasta}` });
            criado();
          } catch (e) { setMsg({ ok: false, texto: e instanceof Error ? e.message : "Falha." }); }
          finally { setOcupado(false); }
        }}>{ocupado ? "Criando…" : `Abrir declaração ${ano}`}</button>
      </div>
      <Mensagem msg={msg} />
    </div>
  );
}

export function AbaCliente({ c, cpf, salvo }: { c: Cliente | null; cpf: string; salvo: (cpf: string) => void }) {
  const [v, setV] = useState({ cpf: c?.cpf ?? cpf, nome: c?.nome ?? "", nascimento: c?.nascimento ?? "", tel: c?.tel ?? "", email: c?.email ?? "", ativo: c?.ativo ?? true, obs: c?.obs ?? "" });
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const set = (k: string, x: unknown) => setV((o) => ({ ...o, [k]: x }));
  return (
    <div style={st.card}>
      <div style={st.bar}>
        <Campo label="CPF"><input style={{ ...st.input, width: 150 }} value={v.cpf} readOnly={!!c} onChange={(e) => set("cpf", e.target.value)} /></Campo>
        <Campo label="Nome"><input style={{ ...st.input, width: 320 }} value={v.nome} onChange={(e) => set("nome", e.target.value)} /></Campo>
        <Campo label="Nascimento"><input style={st.input} type="date" value={v.nascimento} onChange={(e) => set("nascimento", e.target.value)} /></Campo>
        <Campo label="Telefone"><input style={{ ...st.input, width: 150 }} value={v.tel} onChange={(e) => set("tel", e.target.value)} /></Campo>
        <Campo label="E-mail"><input style={{ ...st.input, width: 240 }} value={v.email} onChange={(e) => set("email", e.target.value)} /></Campo>
        <label style={{ ...st.lbl, flexDirection: "row", alignItems: "center", gap: 6, paddingBottom: 8 }}>
          <input type="checkbox" checked={v.ativo} onChange={(e) => set("ativo", e.target.checked)} /> Ativo
        </label>
      </div>
      <Campo label="Observações"><textarea style={{ ...st.input, width: "100%", minHeight: 70 }} value={v.obs} onChange={(e) => set("obs", e.target.value)} /></Campo>
      <div style={{ marginTop: 12 }}>
        <button style={st.btnP} disabled={ocupado} onClick={async () => {
          setOcupado(true); setMsg(null);
          try { await acao({ acao: "cliente", cliente: { id: c?.id, ...v } }); setMsg({ ok: true, texto: "Cliente gravado." }); salvo(v.cpf); }
          catch (e) { setMsg({ ok: false, texto: e instanceof Error ? e.message : "Falha." }); }
          finally { setOcupado(false); }
        }}>{ocupado ? "Gravando…" : c ? "Salvar cliente" : "Cadastrar cliente"}</button>
      </div>
      <Mensagem msg={msg} />
    </div>
  );
}

function AbaVariacao({ f, ano, salvo }: { f: FichaDados; ano: string; salvo: () => void }) {
  const ini = useMemo(() => {
    const o = f.origens.find((x) => x.ano === ano) ?? (f.origens.length === 1 && !f.origens[0].ano ? f.origens[0] : null);
    const a = f.aplicacoes.find((x) => x.ano === ano);
    return { o: { ...(o?.valores ?? {}) } as Partial<Origens>, a: { ...(a?.valores ?? {}) } as Partial<Aplicacoes> };
  }, [f, ano]);
  const [o, setO] = useState(ini.o);
  const [a, setA] = useState(ini.a);
  useEffect(() => { setO(ini.o); setA(ini.a); }, [ini]);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const r = variacao(o, a);
  const campo = (val: number | undefined, on: (n: number) => void) => (
    <input style={{ ...st.input, width: 150, textAlign: "right" }} inputMode="decimal" defaultValue={val ? String(val).replace(".", ",") : ""}
      key={`${ano}-${val}`} onBlur={(e) => on(Number(e.target.value.replace(/\./g, "").replace(",", ".")) || 0)} />
  );
  return (
    <div>
      <div style={{ ...st.grid, gridTemplateColumns: "repeat(3, 1fr)" }}>
        <div style={st.card}><div style={st.mut}>Origens</div><div style={{ fontSize: 20, fontWeight: 800 }}>{brl(r.origens)}</div></div>
        <div style={st.card}><div style={st.mut}>Aplicações</div><div style={{ fontSize: 20, fontWeight: 800 }}>{brl(r.aplicacoes)}</div></div>
        <div style={{ ...st.card, borderTop: `3px solid ${r.descoberto ? "#dc2626" : "#16a34a"}` }}>
          <div style={st.mut}>Saldo</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: r.descoberto ? "#dc2626" : "#16a34a" }}>{brl(r.saldo)}</div>
          <div style={st.mut}>{r.descoberto ? "Variação a descoberto — conferir antes de transmitir." : "Variação coberta."}</div>
        </div>
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <div style={st.card}>
          <h3 style={{ margin: "0 0 10px", fontSize: 15 }}>Origens (recursos) — {ano}</h3>
          {CAMPOS_ORIGENS.map(([k, rot]) => (
            <div key={k} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
              <span style={{ flex: 1, fontSize: 13 }}>{rot}</span>{campo(o[k], (n) => setO((x) => ({ ...x, [k]: n })))}
            </div>
          ))}
        </div>
        <div style={st.card}>
          <h3 style={{ margin: "0 0 10px", fontSize: 15 }}>Aplicações (usos) — {ano}</h3>
          {CAMPOS_APLICACOES.map(([k, rot]) => (
            <div key={k} style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 6 }}>
              <span style={{ flex: 1, fontSize: 13 }}>{rot}</span>{campo(a[k], (n) => setA((x) => ({ ...x, [k]: n })))}
            </div>
          ))}
        </div>
      </div>
      <button style={st.btnP} disabled={ocupado} onClick={async () => {
        setOcupado(true); setMsg(null);
        try { await acao({ acao: "variacao", cpf: f.cpf, ano, origens: o, aplicacoes: a }); setMsg({ ok: true, texto: "Variação gravada." }); salvo(); }
        catch (e) { setMsg({ ok: false, texto: e instanceof Error ? e.message : "Falha." }); }
        finally { setOcupado(false); }
      }}>{ocupado ? "Gravando…" : "Salvar variação"}</button>
      <Mensagem msg={msg} />
    </div>
  );
}

function AbaSenhas({ f, salvo }: { f: FichaDados; salvo: () => void }) {
  const validade = f.procuracoes.map((p) => p.validade).filter(Boolean).sort().reverse()[0] ?? "";
  const [proc, setProc] = useState(validade ?? "");
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  return (
    <div>
      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 12 }}>
        <Senha tipo="govbr" rotulo="Senha gov.br" cpf={f.cpf} tem={f.senhas.govbr} salvo={salvo} />
        <Senha tipo="b3" rotulo="Senha B3" cpf={f.cpf} tem={f.senhas.b3} salvo={salvo} />
      </div>
      <div style={st.card}>
        <h3 style={{ margin: "0 0 10px", fontSize: 15 }}>Procuração e-CAC</h3>
        <div style={st.bar}>
          <Campo label="Validade"><input type="date" style={st.input} value={proc} onChange={(e) => setProc(e.target.value)} /></Campo>
          <button style={st.btnP} onClick={async () => {
            setMsg(null);
            try { await acao({ acao: "procuracao", cpf: f.cpf, validade: proc }); setMsg({ ok: true, texto: "Procuração gravada." }); salvo(); }
            catch (e) { setMsg({ ok: false, texto: e instanceof Error ? e.message : "Falha." }); }
          }}>Salvar validade</button>
          <span style={st.mut}>{validade ? `Atual: ${dt(validade)}` : "Sem procuração registrada."}</span>
        </div>
        <Mensagem msg={msg} />
      </div>
    </div>
  );
}

function Senha({ tipo, rotulo, cpf, tem, salvo }: { tipo: "govbr" | "b3"; rotulo: string; cpf: string; tem: boolean; salvo: () => void }) {
  const [vista, setVista] = useState<string | null>(null);
  const [nova, setNova] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  return (
    <div style={st.card}>
      <h3 style={{ margin: "0 0 10px", fontSize: 15 }}>{rotulo}</h3>
      <div style={{ display: "flex", gap: 8, alignItems: "center", marginBottom: 10 }}>
        <code style={{ fontSize: 14, flex: 1 }}>{tem ? (vista ?? "••••••••") : "Sem senha cadastrada"}</code>
        {tem && (vista === null
          ? <button style={st.btn} onClick={async () => {
              setMsg(null);
              try { const r = await acao<{ senha: string }>({ acao: "revelar", tipo, cpf }); setVista(r.senha); setTimeout(() => setVista(null), 30000); }
              catch (e) { setMsg({ ok: false, texto: e instanceof Error ? e.message : "Falha." }); }
            }}>Mostrar</button>
          : <button style={st.btn} onClick={() => setVista(null)}>Ocultar</button>)}
      </div>
      <div style={st.bar}>
        <input style={{ ...st.input, flex: 1 }} type="password" autoComplete="new-password" placeholder={tem ? "Nova senha" : "Cadastrar senha"} value={nova} onChange={(e) => setNova(e.target.value)} />
        <button style={st.btnP} disabled={!nova} onClick={async () => {
          setMsg(null);
          try { await acao({ acao: "senha", tipo, cpf, senha: nova }); setNova(""); setVista(null); setMsg({ ok: true, texto: "Senha gravada." }); salvo(); }
          catch (e) { setMsg({ ok: false, texto: e instanceof Error ? e.message : "Falha." }); }
        }}>Salvar</button>
      </div>
      <div style={st.mut}>Mostrar fica registrado (quem e quando). A senha some sozinha em 30 s.</div>
      <Mensagem msg={msg} />
    </div>
  );
}
