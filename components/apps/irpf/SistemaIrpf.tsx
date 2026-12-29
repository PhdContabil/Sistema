"use client";

// Sistema IRPF — migração do IRPF_Sistema.accdb (menu em dois níveis, como o Sistema MEI).
// Lê e grava as mesmas listas do SharePoint do Access: os dois podem rodar juntos no teste.
import { useCallback, useEffect, useMemo, useState } from "react";
import { st, Tabela, Campo, Mensagem, Modal, baixarCsv } from "@/components/apps/mei/ui";
import { COR_STATUS, DOCUMENTOS, RISCOS, STATUS_IRPF, quotas, soDig } from "@/lib/irpf/regras";
import { acao, anoAtual, brl, Chip, dt, type Declaracao, type Sistema } from "./comum";
import Ficha, { AbaCliente } from "./Ficha";

const MENU: { grupo: string; itens: string[] }[] = [
  { grupo: "Painel", itens: ["Início"] },
  { grupo: "Declarações", itens: ["Controle IRPF", "Nova declaração", "Transferir responsável", "Gerar O.S.", "Controle DARF", "Recibos"] },
  { grupo: "Clientes", itens: ["Clientes IRPF", "Novo cliente", "Sócios sem IRPF"] },
  { grupo: "Senhas e procurações", itens: ["Procurações"] },
  { grupo: "Relatórios", itens: ["Por responsável", "Valores de DARF", "Comissões"] },
];

export default function SistemaIrpf() {
  const [tela, setTela] = useState("Início");
  const [grupo, setGrupo] = useState("");
  const [dados, setDados] = useState<Sistema | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [ficha, setFicha] = useState<{ cpf: string; ano?: string } | null>(null);
  const [ano, setAno] = useState(anoAtual());

  const carregar = useCallback(async (forcar = false) => {
    setCarregando(true); setErro("");
    try {
      const r = await fetch(`/api/irpf${forcar ? "?atualizar=1" : ""}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || `Erro ${r.status}`);
      setDados(j);
      setAno((a) => (j.anos.includes(a) ? a : j.anos[0] ?? a));
    } catch (e) { setErro(e instanceof Error ? e.message : "Falha ao carregar."); }
    finally { setCarregando(false); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const doAno = useMemo(() => (dados?.declaracoes ?? []).filter((d) => d.ano === ano), [dados, ano]);
  const abrir = (t: string) => { setTela(t); setFicha(null); };
  const abrirFicha = (cpf: string, a?: string) => { setFicha({ cpf, ano: a }); setGrupo(""); };

  return (
    <div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
        {MENU.map((g) => {
          const ativo = g.grupo === grupo;
          return (
            <button key={g.grupo} onClick={() => setGrupo(ativo ? "" : g.grupo)}
              style={{ ...(g.itens.includes(tela) && !ficha ? st.btnP : st.btn), fontWeight: 600, display: "inline-flex", alignItems: "center", gap: 6 }}>
              {g.grupo}<span style={{ fontSize: 10, opacity: 0.7 }}>{ativo ? "▲" : "▼"}</span>
            </button>
          );
        })}
      </div>
      {grupo && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14, padding: "8px 10px", background: "var(--accent-soft)", borderRadius: 10 }}>
          {MENU.find((g) => g.grupo === grupo)?.itens.map((i) => (
            <button key={i} style={i === tela ? st.btnP : st.btn} onClick={() => { abrir(i); setGrupo(""); }}>{i}</button>
          ))}
        </div>
      )}
      <div style={{ display: "flex", gap: 10, alignItems: "center", marginBottom: 14, flexWrap: "wrap" }}>
        <Busca dados={dados} abrir={abrirFicha} />
        {!grupo && <span style={st.mut}>Tela: <b>{ficha ? "Ficha do cliente" : tela}</b></span>}
        <span style={{ flex: 1 }} />
        <label style={{ ...st.mut, display: "flex", gap: 6, alignItems: "center" }}>Ano
          <select style={st.input} value={ano} onChange={(e) => setAno(e.target.value)}>
            {Array.from(new Set([...(dados?.anos ?? []), anoAtual()])).sort().reverse().map((a) => <option key={a}>{a}</option>)}
          </select>
        </label>
        <span style={st.mut}>{carregando ? "Lendo o SharePoint…" : `${doAno.length} declarações em ${ano} · ${dados?.declaracoes.length ?? 0} no total`}</span>
        <button style={st.btn} onClick={() => carregar(true)} disabled={carregando}>Atualizar dados</button>
      </div>
      {erro && <div style={{ ...st.aviso, color: "var(--div)" }}>{erro}</div>}
      {dados && !dados.questor && <div style={st.aviso}>Questor indisponível agora: a coluna Tipo (CLIENTE/AVULSO) fica em branco.</div>}

      {ficha ? <Ficha key={ficha.cpf} cpf={ficha.cpf} anoInicial={ficha.ano ?? ano} voltar={() => setFicha(null)} mudou={() => carregar(true)} /> : dados && (
        <>
          {tela === "Início" && <Inicio doAno={doAno} ano={ano} ir={abrir} />}
          {tela === "Controle IRPF" && <Controle lista={doAno} dados={dados} abrir={abrirFicha} />}
          {tela === "Nova declaração" && <NovaDeclaracao dados={dados} ano={ano} feito={(cpf) => { carregar(true); abrirFicha(cpf, ano); }} />}
          {tela === "Transferir responsável" && <Transferir lista={doAno} dados={dados} feito={() => carregar(true)} />}
          {tela === "Gerar O.S." && <GerarOS dados={dados} />}
          {tela === "Controle DARF" && <ControleDarf lista={doAno} ano={ano} abrir={abrirFicha} />}
          {tela === "Recibos" && <Recibos lista={doAno} abrir={abrirFicha} />}
          {tela === "Clientes IRPF" && <Clientes dados={dados} abrir={abrirFicha} />}
          {tela === "Novo cliente" && <div><AbaCliente c={null} cpf="" salvo={(cpf) => { carregar(true); abrirFicha(cpf); }} /></div>}
          {tela === "Sócios sem IRPF" && <SociosSemIrpf />}
          {tela === "Procurações" && <Procuracoes lista={doAno} abrir={abrirFicha} />}
          {tela === "Por responsável" && <PorResponsavel lista={doAno} />}
          {tela === "Valores de DARF" && <ControleDarf lista={doAno} ano={ano} abrir={abrirFicha} soRelatorio />}
          {tela === "Comissões" && <div style={st.card}><p>As comissões dependem dos serviços variáveis do Questor (códigos 16, 57, 197, 200, 201, 202 e 206).</p><p style={st.mut}>Entram na próxima etapa, junto com a regra do Access: avulso sem validação 30%, demais 8,5%.</p></div>}
        </>
      )}
    </div>
  );
}

function Busca({ dados, abrir }: { dados: Sistema | null; abrir: (cpf: string) => void }) {
  const [q, setQ] = useState("");
  const res = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (t.length < 2 || !dados) return [];
    const d = soDig(t);
    return dados.clientes.filter((c) => c.nome.toLowerCase().includes(t) || (d.length >= 3 && soDig(c.cpf).includes(d))).slice(0, 12);
  }, [q, dados]);
  return (
    <div style={{ position: "relative" }}>
      <input style={{ ...st.input, width: 320 }} placeholder="Buscar cliente por nome ou CPF…" value={q} onChange={(e) => setQ(e.target.value)} />
      {res.length > 0 && (
        <div style={{ position: "absolute", top: "100%", left: 0, right: 0, zIndex: 20, ...st.card, padding: 4, marginTop: 4 }}>
          {res.map((c) => (
            <button key={c.cpf} onClick={() => { abrir(c.cpf); setQ(""); }}
              style={{ display: "block", width: "100%", textAlign: "left", border: 0, background: "transparent", color: "var(--text)", padding: "6px 8px", cursor: "pointer", fontSize: 13 }}>
              <b>{c.nome}</b> <span style={st.mut}>{c.cpf}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

const Nome = ({ d, abrir }: { d: { cpf: string; nome: string; ano?: string }; abrir: (cpf: string, ano?: string) => void }) => (
  <button onClick={() => abrir(d.cpf, d.ano)} style={{ border: 0, background: "none", padding: 0, color: "var(--accent)", fontWeight: 700, cursor: "pointer", textAlign: "left", fontSize: 13 }}>{d.nome}</button>
);

function Inicio({ doAno, ano, ir }: { doAno: Declaracao[]; ano: string; ir: (t: string) => void }) {
  const cont = (f: (d: Declaracao) => boolean) => doAno.filter(f).length;
  return (
    <div>
      <div style={{ ...st.grid, gridTemplateColumns: "repeat(6, 1fr)" }}>
        {STATUS_IRPF.map((s) => (
          <div key={s} style={{ ...st.card, marginBottom: 0, borderTop: `3px solid ${COR_STATUS[s]}` }}>
            <div style={{ fontSize: 22, fontWeight: 800 }}>{cont((d) => d.status === s)}</div><div style={st.mut}>{s}</div>
          </div>
        ))}
      </div>
      <div style={{ ...st.grid, gridTemplateColumns: "repeat(4, 1fr)" }}>
        {[
          ["Documentos pendentes", cont((d) => d.documentos !== "RECEBIDO"), "Controle IRPF"],
          ["Risco alto", cont((d) => d.risco === "ALTO"), "Controle IRPF"],
          ["Procuração vencida ou ausente", cont((d) => !d.procuracaoOk), "Procurações"],
          ["DARF parcelado", cont((d) => (d.qtparc ?? 0) > 1), "Controle DARF"],
        ].map(([t, n, destino]) => (
          <button key={String(t)} onClick={() => ir(String(destino))} style={{ ...st.card, marginBottom: 0, textAlign: "left", cursor: "pointer", color: "var(--text)" }}>
            <div style={{ fontSize: 22, fontWeight: 800 }}>{n}</div><div style={st.mut}>{t} · {ano}</div>
          </button>
        ))}
      </div>
    </div>
  );
}

function Controle({ lista, dados, abrir }: { lista: Declaracao[]; dados: Sistema; abrir: (cpf: string, ano?: string) => void }) {
  const [f, setF] = useState({ status: "", resp: "", doc: "", risco: "", tipo: "", proc: "" });
  const set = (k: string, v: string) => setF((o) => ({ ...o, [k]: v }));
  const vis = lista.filter((d) => (!f.status || d.status === f.status) && (!f.resp || d.responsavel === f.resp) && (!f.doc || d.documentos === f.doc)
    && (!f.risco || d.risco === f.risco) && (!f.tipo || d.tipo === f.tipo) && (!f.proc || (f.proc === "ok" ? d.procuracaoOk : !d.procuracaoOk)))
    .sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const sel = (rot: string, k: string, ops: string[]) => (
    <label style={st.lbl}>{rot}<select style={st.input} value={(f as Record<string, string>)[k]} onChange={(e) => set(k, e.target.value)}>
      <option value="">Todos</option>{ops.map((o) => <option key={o}>{o}</option>)}</select></label>
  );
  return (
    <div style={st.card}>
      <div style={st.bar}>
        {sel("Status", "status", [...STATUS_IRPF])}
        {sel("Responsável", "resp", Array.from(new Set(lista.map((d) => d.responsavel).filter(Boolean))).sort())}
        {sel("Documentos", "doc", [...DOCUMENTOS])}
        {sel("Risco", "risco", [...RISCOS])}
        {sel("Tipo", "tipo", ["CLIENTE", "AVULSO"])}
        <label style={st.lbl}>Procuração<select style={st.input} value={f.proc} onChange={(e) => set("proc", e.target.value)}>
          <option value="">Todas</option><option value="ok">Válida</option><option value="nao">Vencida/sem</option></select></label>
        <span style={{ flex: 1 }} />
        <span style={st.mut}>{vis.length} de {lista.length}</span>
        <button style={st.btn} onClick={() => baixarCsv(`controle-irpf.csv`, ["Cliente", "CPF", "Ano", "Tipo", "Status", "Resultado", "Documentos", "Risco", "Responsável", "Procuração"],
          vis.map((d) => [d.nome, d.cpf, d.ano, d.tipo, d.status, d.resultado, d.documentos, d.risco, d.responsavel, d.procuracaoTexto]))}>Exportar CSV</button>
      </div>
      <Tabela cab={["Cliente", "CPF", "Tipo", "Status", "Resultado", "Documentos", "Risco", "Responsável", "Procuração"]}
        linhas={vis.map((d) => [<Nome key="n" d={d} abrir={abrir} />, d.cpf, d.tipo || "—", <Chip key="s" s={d.status} />, d.resultado || "—", d.documentos || "—", d.risco || "—", d.responsavel || "—",
          <span key="p" style={{ color: d.procuracaoOk ? "#16a34a" : "#dc2626", fontWeight: 600 }}>{d.procuracaoTexto}</span>])} />
      {!vis.length && <p style={st.mut}>Nenhuma declaração com esses filtros. {dados.declaracoes.length ? "" : "As listas do SharePoint vieram vazias."}</p>}
    </div>
  );
}

function NovaDeclaracao({ dados, ano, feito }: { dados: Sistema; ano: string; feito: (cpf: string) => void }) {
  const [cpf, setCpf] = useState("");
  const [resp, setResp] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const comDecl = new Set(dados.declaracoes.filter((d) => d.ano === ano).map((d) => soDig(d.cpf)));
  const sem = dados.clientes.filter((c) => c.ativo && !comDecl.has(soDig(c.cpf)));
  return (
    <div style={st.card}>
      <p style={st.mut}>Abre a declaração de <b>{ano}</b> (status NÃO INICIADO, documentos SOLICITADO) e cria a pasta do cliente no SharePoint, com Declaracao e Realizado.</p>
      <div style={st.bar}>
        <Campo label={`Cliente (${sem.length} ativos sem declaração em ${ano})`}>
          <select style={{ ...st.input, width: 380 }} value={cpf} onChange={(e) => setCpf(e.target.value)}>
            <option value="">Escolha…</option>{sem.map((c) => <option key={c.cpf} value={c.cpf}>{c.nome} · {c.cpf}</option>)}
          </select>
        </Campo>
        <Campo label="Responsável">
          <select style={st.input} value={resp} onChange={(e) => setResp(e.target.value)}>
            <option value="">—</option>{dados.responsaveis.filter((r) => r.ativo).map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
          </select>
        </Campo>
        <button style={st.btnP} disabled={!cpf || ocupado} onClick={async () => {
          setOcupado(true); setMsg(null);
          try {
            const r = await acao<{ pasta: string | null; avisoPasta: string }>({ acao: "nova", cpf, ano, responsavel: resp ? Number(resp) : null });
            setMsg({ ok: true, texto: r.pasta ? "Declaração criada e pasta pronta." : `Declaração criada. Pasta: ${r.avisoPasta}` });
            feito(cpf);
          } catch (e) { setMsg({ ok: false, texto: e instanceof Error ? e.message : "Falha." }); }
          finally { setOcupado(false); }
        }}>{ocupado ? "Criando…" : "Abrir declaração"}</button>
      </div>
      <Mensagem msg={msg} />
      <p style={st.mut}>Cliente novo? Cadastre antes em Clientes › Novo cliente.</p>
    </div>
  );
}

function Transferir({ lista, dados, feito }: { lista: Declaracao[]; dados: Sistema; feito: () => void }) {
  const [de, setDe] = useState("");
  const [para, setPara] = useState("");
  const [marc, setMarc] = useState<Set<string>>(new Set());
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const vis = lista.filter((d) => !de || d.responsavel === de).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const alterna = (id: string) => setMarc((m) => { const n = new Set(m); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  return (
    <div style={st.card}>
      <div style={st.bar}>
        <Campo label="De (responsável atual)">
          <select style={st.input} value={de} onChange={(e) => { setDe(e.target.value); setMarc(new Set()); }}>
            <option value="">Todos</option>{Array.from(new Set(lista.map((d) => d.responsavel).filter(Boolean))).sort().map((n) => <option key={n}>{n}</option>)}
          </select>
        </Campo>
        <Campo label="Para">
          <select style={st.input} value={para} onChange={(e) => setPara(e.target.value)}>
            <option value="">Escolha…</option>{dados.responsaveis.filter((r) => r.ativo).map((r) => <option key={r.id} value={r.id}>{r.nome}</option>)}
          </select>
        </Campo>
        <button style={st.btn} onClick={() => setMarc(new Set(vis.map((d) => d.id)))}>Marcar todos</button>
        <button style={st.btn} onClick={() => setMarc(new Set())}>Limpar</button>
        <button style={st.btnP} disabled={!para || !marc.size || ocupado} onClick={async () => {
          setOcupado(true); setMsg(null);
          try {
            const r = await acao<{ ok: number; falhas: string[] }>({ acao: "transferir", ids: Array.from(marc), responsavel: Number(para) });
            setMsg({ ok: !r.falhas.length, texto: `${r.ok} transferida(s).${r.falhas.length ? ` Falhas: ${r.falhas.join("; ")}` : ""}` });
            setMarc(new Set()); feito();
          } catch (e) { setMsg({ ok: false, texto: e instanceof Error ? e.message : "Falha." }); }
          finally { setOcupado(false); }
        }}>{ocupado ? "Transferindo…" : `Transferir ${marc.size}`}</button>
      </div>
      <Mensagem msg={msg} />
      <Tabela cab={["", "Cliente", "CPF", "Status", "Responsável"]}
        linhas={vis.map((d) => [<input key="c" type="checkbox" checked={marc.has(d.id)} onChange={() => alterna(d.id)} />, d.nome, d.cpf, <Chip key="s" s={d.status} />, d.responsavel || "—"])} />
    </div>
  );
}

function GerarOS({ dados }: { dados: Sistema }) {
  const [cpf, setCpf] = useState("");
  const [serv, setServ] = useState([{ descricao: "Declaração IRPF", qtd: 1, valor: 0 }]);
  const [obs, setObs] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [lista, setLista] = useState<{ codigo: number | null; data: string | null; nome: string; cpf: string; total: number | null; usuario: string; servicos: string[] }[] | null>(null);
  const [confirma, setConfirma] = useState(false);
  const carregar = useCallback(() => {
    fetch("/api/irpf?ver=os").then((r) => r.json()).then((j) => setLista(j.dados ?? [])).catch(() => setLista([]));
  }, []);
  useEffect(() => { carregar(); }, [carregar]);
  const total = serv.reduce((s, x) => s + x.qtd * x.valor, 0);
  const cli = dados.clientes.find((c) => c.cpf === cpf);
  return (
    <div>
      <div style={st.card}>
        <p style={st.mut}>Grava a O.S. na lista <b>osfinanceiro</b> do SharePoint do IRPF — o mesmo registro que o Access fazia para o Financeiro.</p>
        <div style={st.bar}>
          <Campo label="Cliente">
            <select style={{ ...st.input, width: 380 }} value={cpf} onChange={(e) => setCpf(e.target.value)}>
              <option value="">Escolha…</option>{dados.clientes.map((c) => <option key={c.cpf} value={c.cpf}>{c.nome} · {c.cpf}</option>)}
            </select>
          </Campo>
        </div>
        {serv.map((s, i) => (
          <div key={i} style={st.bar}>
            <Campo label={`Serviço ${i + 1}`}><input style={{ ...st.input, width: 300 }} value={s.descricao} onChange={(e) => setServ((v) => v.map((x, j) => (j === i ? { ...x, descricao: e.target.value } : x)))} /></Campo>
            <Campo label="Qtd"><input style={{ ...st.input, width: 70 }} type="number" min={1} value={s.qtd} onChange={(e) => setServ((v) => v.map((x, j) => (j === i ? { ...x, qtd: Number(e.target.value) || 1 } : x)))} /></Campo>
            <Campo label="Valor unit."><input style={{ ...st.input, width: 120 }} inputMode="decimal" defaultValue={s.valor || ""} onBlur={(e) => setServ((v) => v.map((x, j) => (j === i ? { ...x, valor: Number(e.target.value.replace(/\./g, "").replace(",", ".")) || 0 } : x)))} /></Campo>
            {serv.length > 1 && <button style={st.btnD} onClick={() => setServ((v) => v.filter((_, j) => j !== i))}>Remover</button>}
          </div>
        ))}
        {serv.length < 4 && <button style={st.btn} onClick={() => setServ((v) => [...v, { descricao: "", qtd: 1, valor: 0 }])}>+ Serviço</button>}
        <Campo label="Observações"><textarea style={{ ...st.input, width: "100%", minHeight: 60, marginTop: 8 }} value={obs} onChange={(e) => setObs(e.target.value)} /></Campo>
        <div style={{ display: "flex", gap: 10, alignItems: "center", marginTop: 10 }}>
          <b>Total: {brl(total)}</b>
          <button style={st.btnP} disabled={!cpf || total <= 0} onClick={() => setConfirma(true)}>Gerar O.S.</button>
        </div>
        <Mensagem msg={msg} />
      </div>
      {confirma && cli && (
        <Modal titulo="Confirmar O.S." fechar={() => setConfirma(false)} largura={480}>
          <p>Gerar O.S. de <b>{brl(total)}</b> para <b>{cli.nome}</b>?</p>
          <button style={st.btnP} onClick={async () => {
            setConfirma(false); setMsg(null);
            try {
              const r = await acao<{ codigo: number; total: number }>({ acao: "os", cpf, servicos: serv, obs });
              setMsg({ ok: true, texto: `O.S. nº ${r.codigo} gravada (${brl(r.total)}).` });
              setServ([{ descricao: "Declaração IRPF", qtd: 1, valor: 0 }]); setObs(""); carregar();
            } catch (e) { setMsg({ ok: false, texto: e instanceof Error ? e.message : "Falha." }); }
          }}>Confirmar</button>
        </Modal>
      )}
      <div style={st.card}>
        <h3 style={{ margin: "0 0 10px", fontSize: 15 }}>O.S. de pessoa física já geradas</h3>
        {lista === null ? <p style={st.mut}>Carregando…</p> : (
          <Tabela cab={["Nº", "Data", "Cliente", "CPF", "Serviços", "Total", "Por"]}
            linhas={lista.slice(0, 200).map((o) => [o.codigo ?? "", dt(o.data), o.nome, o.cpf, o.servicos.join(", "), brl(o.total), o.usuario])} />
        )}
      </div>
    </div>
  );
}

function ControleDarf({ lista, ano, abrir, soRelatorio }: { lista: Declaracao[]; ano: string; abrir: (cpf: string, ano?: string) => void; soRelatorio?: boolean }) {
  const vis = lista.filter((d) => (soRelatorio ? (d.valordarf ?? 0) > 0 : (d.qtparc ?? 0) > 1)).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  const [gerar, setGerar] = useState<{ d: Declaracao; q: ReturnType<typeof quotas>[number] } | null>(null);
  const total = vis.reduce((s, d) => s + (d.valordarf ?? 0), 0);
  return (
    <div style={st.card}>
      <p style={st.mut}>{soRelatorio ? `Imposto a pagar em ${ano}: ${vis.length} declarações, ${brl(total)}.` : `Declarações de ${ano} com DARF parcelado. A 1ª quota vence no prazo de entrega; as demais, no último dia útil de cada mês, com Selic + 1% calculados pela Receita.`}</p>
      <Tabela cab={["Cliente", "CPF", "Valor", "Quotas", "Próximas quotas", ...(soRelatorio ? [] : ["DARF"])]}
        linhas={vis.map((d) => {
          const q = quotas(d.valordarf ?? 0, d.qtparc ?? 1, Number(d.ano));
          const hoje = new Date().toISOString().slice(0, 10);
          const prox = q.filter((x) => x.vencimento >= hoje);
          return [<Nome key="n" d={d} abrir={abrir} />, d.cpf, brl(d.valordarf), String(q.length),
            prox.length ? prox.slice(0, 3).map((x) => `${x.numero}ª ${dt(x.vencimento)}`).join(" · ") : "Todas vencidas",
            ...(soRelatorio ? [] : [
              <select key="g" style={st.input} value="" onChange={(e) => { const x = q.find((y) => String(y.numero) === e.target.value); if (x) setGerar({ d, q: x }); }}>
                <option value="">Gerar quota…</option>{q.map((x) => <option key={x.numero} value={x.numero}>{x.numero}ª · {brl(x.valor)}</option>)}
              </select>,
            ])];
        })} />
      {!vis.length && <p style={st.mut}>Nada aqui em {ano}.</p>}
      {gerar && <GerarDarf d={gerar.d} q={gerar.q} fechar={() => setGerar(null)} />}
    </div>
  );
}

function GerarDarf({ d, q, fechar }: { d: Declaracao; q: { numero: number; valor: number; vencimento: string }; fechar: () => void }) {
  const hoje = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  const [p, setP] = useState({ codigo: "0211", extensao: "01", tipoPA: "AN", dataPA: `12/${Number(d.ano) - 1}`, vencimento: q.vencimento, valor: q.valor, dataPagamento: q.vencimento >= hoje ? q.vencimento : hoje });
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const set = (k: string, v: unknown) => setP((o) => ({ ...o, [k]: v }));
  return (
    <Modal titulo={`DARF ${q.numero}ª quota — ${d.nome}`} fechar={fechar} largura={620}>
      <div style={st.aviso}>Chamada <b>paga</b> ao SERPRO (Sicalc). Precisa da procuração e-CAC do CPF. A Receita calcula juros da quota e acréscimos de atraso. Em teste: confira o primeiro DARF com o Sicalc da Receita.</div>
      <div style={st.bar}>
        <Campo label="Código"><input style={{ ...st.input, width: 80 }} value={p.codigo} onChange={(e) => set("codigo", e.target.value)} /></Campo>
        <Campo label="Extensão"><input style={{ ...st.input, width: 60 }} value={p.extensao} onChange={(e) => set("extensao", e.target.value)} /></Campo>
        <Campo label="Tipo PA"><input style={{ ...st.input, width: 60 }} value={p.tipoPA} onChange={(e) => set("tipoPA", e.target.value)} /></Campo>
        <Campo label="Período (MM/AAAA)"><input style={{ ...st.input, width: 100 }} value={p.dataPA} onChange={(e) => set("dataPA", e.target.value)} /></Campo>
      </div>
      <div style={st.bar}>
        <Campo label="Vencimento da quota"><input type="date" style={st.input} value={p.vencimento} onChange={(e) => set("vencimento", e.target.value)} /></Campo>
        <Campo label="Valor principal"><input style={{ ...st.input, width: 120 }} value={p.valor} onChange={(e) => set("valor", Number(e.target.value.replace(",", ".")) || 0)} /></Campo>
        <Campo label="Data de pagamento"><input type="date" style={st.input} min={hoje} value={p.dataPagamento} onChange={(e) => set("dataPagamento", e.target.value)} /></Campo>
      </div>
      <button style={st.btnP} disabled={ocupado} onClick={async () => {
        setOcupado(true); setMsg(null);
        try {
          const r = await fetch("/api/irpf/darf", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...p, cpf: d.cpf, quota: q.numero }) });
          if (!r.ok) { const j = await r.json().catch(() => ({})); throw new Error(j.error || `Erro ${r.status}`); }
          window.open(URL.createObjectURL(await r.blob()), "_blank");
          setMsg({ ok: true, texto: "DARF gerado (abriu em outra aba)." });
        } catch (e) { setMsg({ ok: false, texto: e instanceof Error ? e.message : "Falha." }); }
        finally { setOcupado(false); }
      }}>{ocupado ? "Consultando a Receita…" : "Gerar DARF (chamada paga)"}</button>
      <Mensagem msg={msg} />
    </Modal>
  );
}

function Recibos({ lista, abrir }: { lista: Declaracao[]; abrir: (cpf: string, ano?: string) => void }) {
  const entregues = lista.filter((d) => d.status === "ENTREGUE").sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR"));
  return (
    <div style={st.card}>
      <p style={st.mut}>Declarações entregues no ano. O número do recibo fica na ficha (aba Declaração do ano); os 744 recibos do Access já foram copiados.</p>
      <Tabela cab={["Cliente", "CPF", "Responsável", "Alterado em"]} linhas={entregues.map((d) => [<Nome key="n" d={d} abrir={abrir} />, d.cpf, d.responsavel || "—", d.alteradoEm || "—"])} />
    </div>
  );
}

function Clientes({ dados, abrir }: { dados: Sistema; abrir: (cpf: string) => void }) {
  const [so, setSo] = useState("ativos");
  const vis = dados.clientes.filter((c) => (so === "todos" ? true : so === "ativos" ? c.ativo : !c.ativo));
  return (
    <div style={st.card}>
      <div style={st.bar}>
        <label style={st.lbl}>Mostrar<select style={st.input} value={so} onChange={(e) => setSo(e.target.value)}>
          <option value="ativos">Ativos</option><option value="inativos">Inativos</option><option value="todos">Todos</option></select></label>
        <span style={{ flex: 1 }} /><span style={st.mut}>{vis.length} clientes</span>
      </div>
      <Tabela cab={["Nome", "CPF", "Nascimento", "Telefone", "E-mail", "Situação"]}
        linhas={vis.map((c) => [<Nome key="n" d={c} abrir={abrir} />, c.cpf, dt(c.nascimento), c.tel, c.email, c.ativo ? "Ativo" : "Inativo"])} />
    </div>
  );
}

function SociosSemIrpf() {
  const [l, setL] = useState<{ cpf: string; nome: string; empresa: string; codigo: number }[] | null>(null);
  const [erro, setErro] = useState("");
  useEffect(() => {
    fetch("/api/irpf?ver=socios").then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.error); setL(j.dados); })
      .catch((e) => setErro(e instanceof Error ? e.message : "Falha."));
  }, []);
  if (erro) return <div style={{ ...st.aviso, color: "var(--div)" }}>{erro}</div>;
  if (!l) return <div style={st.card}>Cruzando sócios do Questor com os clientes do IRPF…</div>;
  return (
    <div style={st.card}>
      <div style={st.bar}>
        <span style={st.mut}>Sócios de empresas ativas (código abaixo de 2000, fora 128, 725 e 893) sem cadastro no IRPF — mesma regra do Access.</span>
        <span style={{ flex: 1 }} />
        <button style={st.btn} onClick={() => baixarCsv("socios-sem-irpf.csv", ["Empresa", "Código", "Sócio", "CPF"], l.map((s) => [s.empresa, s.codigo, s.nome, s.cpf]))}>Exportar CSV</button>
      </div>
      <Tabela cab={["Empresa", "Cód.", "Sócio", "CPF"]} linhas={l.map((s) => [s.empresa, s.codigo, s.nome, s.cpf])} />
    </div>
  );
}

function Procuracoes({ lista, abrir }: { lista: Declaracao[]; abrir: (cpf: string, ano?: string) => void }) {
  const [so, setSo] = useState("problema");
  const vis = lista.filter((d) => (so === "todas" ? true : !d.procuracaoOk || d.procuracaoTexto.startsWith("Vence"))).sort((a, b) => (a.procuracao ?? "").localeCompare(b.procuracao ?? ""));
  return (
    <div style={st.card}>
      <div style={st.bar}>
        <label style={st.lbl}>Mostrar<select style={st.input} value={so} onChange={(e) => setSo(e.target.value)}>
          <option value="problema">Vencidas, ausentes ou vencendo</option><option value="todas">Todas</option></select></label>
        <span style={st.mut}>Senhas gov.br e B3 ficam na ficha do cliente (aba Senhas e procuração), mascaradas.</span>
      </div>
      <Tabela cab={["Cliente", "CPF", "Validade", "Situação", "Responsável"]}
        linhas={vis.map((d) => [<Nome key="n" d={d} abrir={abrir} />, d.cpf, dt(d.procuracao) || "—",
          <span key="s" style={{ color: d.procuracaoOk && !d.procuracaoTexto.startsWith("Vence") ? "#16a34a" : "#dc2626", fontWeight: 600 }}>{d.procuracaoTexto}</span>, d.responsavel || "—"])} />
    </div>
  );
}

function PorResponsavel({ lista }: { lista: Declaracao[] }) {
  const nomes = Array.from(new Set(lista.map((d) => d.responsavel || "(sem responsável)"))).sort();
  return (
    <div style={st.card}>
      <Tabela cab={["Responsável", ...STATUS_IRPF, "Total"]}
        linhas={nomes.map((n) => {
          const dele = lista.filter((d) => (d.responsavel || "(sem responsável)") === n);
          return [<b key="n">{n}</b>, ...STATUS_IRPF.map((s) => String(dele.filter((d) => d.status === s).length)), <b key="t">{dele.length}</b>];
        })} />
    </div>
  );
}
