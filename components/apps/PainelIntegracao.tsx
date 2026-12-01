"use client";

// Integração · Painel de Integração (onboarding de clientes).
// Duas visões (abas no topo, lembradas em localStorage): Operacional (lista paginada) e
// Visão geral (indicadores, matriz, ranking). PAINEL MICRO abre em modal (Empresa, CRM, $, I.E., I.I., AD, Senhas, Procurações).
// Dados: /api/integracao (tabelas integ_*). Senhas NUNCA são gravadas aqui.

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import {
  DEPARTAMENTOS, NOME_DEPARTAMENTO, SIGLA_DEPARTAMENTO, corItem, media, notaGeral,
  notasPorDepartamento, progressoCliente, ranking,
} from "@/lib/integracao/pontuacao";

interface Integracao {
  id: number; tipo: string; empresa: string; data_ref: string; status: string; exemplo: boolean;
  empresa_dados: Record<string, unknown>; servicos: Servico[]; vencimento: string | null;
  externa: Record<string, unknown>;
}
interface Item { id: number; integracao_id: number; item_chave: string; departamento: string; rotulo: string; tipo: string; ordem: number; valor: string; origem: string; id_externo: string | null }
interface Crm { id: number; integracao_id: number; data: string; categoria: string; descricao: string; criado_por: string | null }
interface Modelo { chave: string; departamento: string; rotulo: string; tipo: string; ordem: number }
interface Servico { id: string; nome: string; marcado: boolean; valor: number | null; obs: string }

const TIPOS: [string, string][] = [
  ["abertura", "Abertura"], ["troca", "Troca"], ["reenquadramento", "Reenquadramento"],
  ["reintegracao", "Reintegração"], ["saida", "Saída"], ["prospeccao", "Prospecção"],
];
const STATUS: [string, string, string][] = [
  ["concluida", "Concluída", "#16a34a"], ["emergencia", "Em Emergência", "#dc2626"],
  ["acomodacao", "Em Acomodação", "#f59e0b"], ["manutencao", "Em Manutenção", "#2f5fc4"],
];
const CATEGORIAS: [string, string][] = [["expectativas", "Expectativas"], ["tratativas", "Tratativas"], ["reunioes", "Reuniões"], ["comunicacao", "Comunicação"]];
const SERVICOS_PADRAO: [string, string][] = [
  ["fiscal", "Escrituração Fiscal"], ["folha", "Folha de Pagamento"], ["contabil", "Escrituração Contábil"],
  ["irpf", "Imposto de Renda PF"], ["consultoria", "Consultoria"], ["outros", "Outros"],
];
const EXTERNA: [string, string][] = [
  ["videos", "Assistiu aos vídeos de boas-vindas"], ["app", "Instalou e usa o APP"], ["duvidas", "Mandou dúvidas / interagiu"],
  ["documentos", "Enviou os documentos iniciais"], ["portal", "Acessou o portal do cliente"],
];
const CHAVES_EXTERNA = EXTERNA.map((e) => e[0]);
const PAINEIS: [Painel, string][] = [["empresa", "Empresa"], ["crm", "CRM"], ["fin", "$"], ["ie", "I.E."], ["ii", "I.I."], ["ad", "AD"], ["senhas", "Senhas"], ["proc", "Procurações"]];
const ATALHOS_LINHA: Painel[] = ["crm", "fin", "ie", "ii", "ad"];
type Painel = "empresa" | "crm" | "fin" | "ie" | "ii" | "ad" | "senhas" | "proc";
type Visao = "geral" | "operacional";
const POR_PAG = 20;
const CHAVE_VISAO = "integ-visao";

function Paginacao({ pag, total, setPag }: { pag: number; total: number; setPag: (p: number) => void }) {
  if (total <= POR_PAG) return null;
  const ult = Math.ceil(total / POR_PAG) - 1;
  const ini = pag * POR_PAG + 1;
  const fim = Math.min(total, (pag + 1) * POR_PAG);
  return (
    <div className="integ-pag">
      <span>{ini}–{fim} de {total}</span>
      <button className="integ-btn" disabled={pag <= 0} onClick={() => setPag(pag - 1)}>‹ Anterior</button>
      <button className="integ-btn" disabled={pag >= ult} onClick={() => setPag(pag + 1)}>Próxima ›</button>
    </div>
  );
}
const fatia = <T,>(l: T[], pag: number) => l.slice(pag * POR_PAG, (pag + 1) * POR_PAG);
const ROT_VALOR: Record<string, string> = { pend: "pend", ok: "ok", urgente: "urgente", em_andamento: "Em andamento", enviado: "Enviado", assinado: "Assinado" };

const MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"];
const mesAno = (iso: string) => { const [a, m] = iso.split("-"); return `${MESES[Number(m) - 1] ?? "?"}/${a.slice(2)}`; };
const nomeTipo = (t: string) => TIPOS.find((x) => x[0] === t)?.[1] ?? t;
const tom = (cor: string) => ({ "--tom": cor }) as CSSProperties;
const corNota = (n: number | null) => (n == null ? "#94a3b8" : n >= 80 ? "#16a34a" : n >= 40 ? "#f59e0b" : "#dc2626");
const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const str = (v: unknown) => (typeof v === "string" ? v : "");

function Barra({ rotulo, nota }: { rotulo: string; nota: number | null }) {
  return (
    <div className="integ-barra-linha">
      <span>{rotulo}</span>
      <div className="integ-barra" style={tom(corNota(nota))}><span style={{ width: `${nota ?? 0}%` }} /></div>
      <b>{nota == null ? "—" : nota}</b>
    </div>
  );
}

export default function PainelIntegracao() {
  const [integs, setIntegs] = useState<Integracao[]>([]);
  const [itens, setItens] = useState<Item[]>([]);
  const [crm, setCrm] = useState<Crm[]>([]);
  const [modelo, setModelo] = useState<Modelo[]>([]);
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  const [busca, setBusca] = useState("");
  const [ano, setAno] = useState<string>("");
  const [tipo, setTipo] = useState<string>("");
  const [selId, setSelId] = useState<number | null>(null);
  const [painel, setPainel] = useState<Painel>("empresa");
  const [ordRank, setOrdRank] = useState<{ chave: string; desc: boolean }>({ chave: "geral", desc: true });
  const [visao, setVisaoSt] = useState<Visao>("operacional");
  const [pgOp, setPgOp] = useState(0);
  const [pgMat, setPgMat] = useState(0);
  const [pgRank, setPgRank] = useState(0);

  useEffect(() => {
    try { const v = localStorage.getItem(CHAVE_VISAO); if (v === "geral" || v === "operacional") setVisaoSt(v); } catch { /* ignora */ }
  }, []);
  const setVisao = (v: Visao) => { setVisaoSt(v); try { localStorage.setItem(CHAVE_VISAO, v); } catch { /* ignora */ } };
  useEffect(() => { setPgOp(0); setPgMat(0); setPgRank(0); }, [busca, ano, tipo]);
  useEffect(() => { setPgRank(0); }, [ordRank]);

  const carregar = useCallback(async () => {
    setErro(null);
    try {
      const r = await fetch("/api/integracao", { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Falha ao carregar.");
      setIntegs(j.integracoes ?? []); setItens(j.checklist ?? []); setCrm(j.crm ?? []); setModelo(j.modelo ?? []);
    } catch (e) { setErro(e instanceof Error ? e.message : "Falha ao carregar."); }
    finally { setCarregando(false); }
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const acao = useCallback(async (body: Record<string, unknown>, ok?: string) => {
    setErro(null);
    const r = await fetch("/api/integracao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setErro(j.error ?? "Falha."); return null; }
    if (ok) setMsg(ok);
    await carregar();
    return j;
  }, [carregar]);

  const anos = useMemo(() => [...new Set(integs.map((i) => i.data_ref.slice(0, 4)))].sort().reverse(), [integs]);
  const itensPor = useMemo(() => {
    const m = new Map<number, Item[]>();
    for (const i of itens) { const l = m.get(i.integracao_id) ?? []; l.push(i); m.set(i.integracao_id, l); }
    return m;
  }, [itens]);

  const filtradas = useMemo(() => {
    const b = busca.trim().toLowerCase();
    return integs.filter((i) => (!ano || i.data_ref.startsWith(ano)) && (!tipo || i.tipo === tipo) && (!b || i.empresa.toLowerCase().includes(b)));
  }, [integs, busca, ano, tipo]);

  const linhasNota = useMemo(() => filtradas.map((i) => {
    const notas = notasPorDepartamento(itensPor.get(i.id) ?? []);
    return { id: i.id, empresa: i.empresa, notas, geral: notaGeral(notas), cliente: progressoCliente(i.externa ?? {}, CHAVES_EXTERNA) };
  }), [filtradas, itensPor]);

  const sel = integs.find((i) => i.id === selId) ?? null;

  // Colunas da matriz: itens do modelo agrupados por departamento.
  const colunas = useMemo(() => {
    const ordem = [...DEPARTAMENTOS] as string[];
    return [...modelo].sort((a, b) => ordem.indexOf(a.departamento) - ordem.indexOf(b.departamento) || a.ordem - b.ordem);
  }, [modelo]);
  const grupos = useMemo(() => {
    const g: { dep: string; n: number }[] = [];
    for (const c of colunas) { const u = g[g.length - 1]; if (u && u.dep === c.departamento) u.n++; else g.push({ dep: c.departamento, n: 1 }); }
    return g;
  }, [colunas]);

  const abrir = (id: number, p: Painel) => { setSelId(id); setPainel(p); setMsg(null); };
  const fecharModal = useCallback(() => { setSelId(null); setMsg(null); carregar(); }, [carregar]);
  const modalAberto = selId != null;
  useEffect(() => {
    if (!modalAberto) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") fecharModal(); };
    window.addEventListener("keydown", onKey);
    const ov = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = ov; };
  }, [modalAberto, fecharModal]);
  const rankOrd = useMemo(() => ranking(linhasNota, ordRank.chave, ordRank.desc), [linhasNota, ordRank]);

  async function nova() {
    const empresa = window.prompt("Nome da empresa da nova integração:");
    if (!empresa?.trim()) return;
    const r = await acao({ acao: "criar", empresa, tipo: tipo || "abertura" }, "Integração criada.");
    if (r?.id) abrir(r.id, "empresa");
  }

  if (carregando) return <div className="integ-card">Carregando…</div>;

  return (
    <div className="integ-wrap">
      <div className="integ-visoes" role="tablist">
        {([["operacional", "Operacional"], ["geral", "Visão geral"]] as [Visao, string][]).map(([v, n]) => (
          <button key={v} role="tab" aria-selected={visao === v} className={`integ-aba${visao === v ? " on" : ""}`} onClick={() => setVisao(v)}>{n}</button>
        ))}
      </div>
      {erro && !modalAberto && <div className="integ-msg erro">{erro}</div>}

      {visao === "operacional" && (
        <div className="integ-card">
          <h2>Integrações <button className="integ-btn prim" onClick={nova}>+ Nova</button></h2>
          <div className="integ-filtros">
            <input placeholder="Filtrar por empresa…" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <select value={ano} onChange={(e) => setAno(e.target.value)} aria-label="Ano">
              <option value="">Todos os anos</option>
              {anos.map((a) => <option key={a} value={a}>{a}</option>)}
            </select>
          </div>
          <div className="integ-abas">
            <button className={`integ-aba${tipo === "" ? " on" : ""}`} onClick={() => setTipo("")}>Todas</button>
            {TIPOS.map(([id, n]) => (
              <button key={id} className={`integ-aba${tipo === id ? " on" : ""}`} onClick={() => setTipo(id)}>
                {n} ({integs.filter((i) => i.tipo === id && (!ano || i.data_ref.startsWith(ano))).length})
              </button>
            ))}
          </div>
          <div className="integ-tabela-wrap">
            <table className="integ-tabela">
              <thead><tr><th>Data</th><th>Empresa</th><th>Tipo</th><th>Status</th><th>Painel de integração</th></tr></thead>
              <tbody>
                {fatia(filtradas, pgOp).map((i) => {
                  const st = STATUS.find((s) => s[0] === i.status);
                  return (
                    <tr key={i.id} className={`click${i.id === selId ? " sel" : ""}`} onClick={() => abrir(i.id, "empresa")}>
                      <td>{mesAno(i.data_ref)}</td>
                      <td className="integ-emp" title={i.empresa}>{i.empresa}{i.exemplo && <span className="integ-exemplo">EXEMPLO</span>}</td>
                      <td>{nomeTipo(i.tipo)}</td>
                      <td><span className="integ-status" style={tom(st?.[2] ?? "#64748b")}>{st?.[1] ?? i.status}</span></td>
                      <td>
                        <div className="integ-atalhos">
                          {PAINEIS.filter(([p]) => ATALHOS_LINHA.includes(p)).map(([p, n]) => (
                            <button key={p} className="integ-atalho"
                              onClick={(e) => { e.stopPropagation(); abrir(i.id, p); }}>{n}</button>
                          ))}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {!filtradas.length && <div className="integ-vazio">Nenhuma integração neste filtro.</div>}
          </div>
          <Paginacao pag={pgOp} total={filtradas.length} setPag={setPgOp} />
          <div className="integ-legenda">
            {STATUS.map(([id, n, c]) => (
              <span key={id} className="integ-status" style={tom(c)}>{n}: {filtradas.filter((i) => i.status === id).length}</span>
            ))}
          </div>
        </div>
      )}

      {visao === "geral" && (<>
        <div className="integ-filtros">
          <input placeholder="Filtrar por empresa…" value={busca} onChange={(e) => setBusca(e.target.value)} />
          <select value={ano} onChange={(e) => setAno(e.target.value)} aria-label="Ano">
            <option value="">Todos os anos</option>
            {anos.map((a) => <option key={a} value={a}>{a}</option>)}
          </select>
          <select value={tipo} onChange={(e) => setTipo(e.target.value)} aria-label="Tipo">
            <option value="">Todos os tipos</option>
            {TIPOS.map(([id, n]) => <option key={id} value={id}>{n}</option>)}
          </select>
        </div>
        <div className="integ-card">
          <h2>Visão geral</h2>
          <div className="integ-grid2">
            <div>
              <h3>Progresso interno</h3>
              {DEPARTAMENTOS.map((d) => (
                <Barra key={d} rotulo={SIGLA_DEPARTAMENTO[d]} nota={media(linhasNota.map((l) => l.notas[d]))} />
              ))}
              <Barra rotulo="GERAL" nota={media(linhasNota.map((l) => l.geral))} />
            </div>
            <div>
              <h3>Progresso cliente</h3>
              <Barra rotulo="Média" nota={linhasNota.length ? media(linhasNota.map((l) => l.cliente)) : null} />
              {linhasNota.slice(0, 8).map((l) => (
                <Barra key={l.id} rotulo={l.empresa.replace("[EXEMPLO] ", "").slice(0, 9)} nota={l.cliente} />
              ))}
              <div className="integ-ajuda">Nota interna = itens ok ÷ itens do departamento × 100 (contrato só conta quando Assinado). Geral = média dos departamentos. PARA aparece sem nota enquanto não houver itens do Paralegal no modelo.</div>
            </div>
          </div>
        </div>

        <div className="integ-card">
          <h2>Matriz de integração interna</h2>
          <div className="integ-tabela-wrap">
            <table className="integ-tabela integ-matriz">
              <thead>
                <tr><th></th>{grupos.map((g) => <th key={g.dep} className="dep" colSpan={g.n}>{SIGLA_DEPARTAMENTO[g.dep] ?? g.dep}</th>)}</tr>
                <tr><th>Cliente</th>{colunas.map((c, k) => (
                  <th key={c.chave} className={`c${k === 0 || colunas[k - 1].departamento !== c.departamento ? " ini" : ""}`}>{c.rotulo}</th>
                ))}</tr>
              </thead>
              <tbody>
                {fatia(filtradas, pgMat).map((i) => {
                  const mapa = new Map((itensPor.get(i.id) ?? []).map((x) => [x.item_chave, x]));
                  return (
                    <tr key={i.id}>
                      <td className="integ-emp" title={i.empresa}>
                        <button className="integ-link" onClick={() => abrir(i.id, "ii")}>{i.empresa.replace("[EXEMPLO] ", "")}</button>
                      </td>
                      {colunas.map((c, k) => {
                        const it = mapa.get(c.chave);
                        const ini = k === 0 || colunas[k - 1].departamento !== c.departamento;
                        return (
                          <td key={c.chave} className={`c${ini ? " ini" : ""}`}>
                            {it ? <button className={`integ-cel ${corItem(it)}`} title={`${c.rotulo}: ${ROT_VALOR[it.valor] ?? it.valor} (clique para alterar)`}
                              onClick={() => acao({ acao: "checklist", id: i.id, item_id: it.id })}>&nbsp;</button> : "—"}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <Paginacao pag={pgMat} total={filtradas.length} setPag={setPgMat} />
          <div className="integ-legenda">
            <span className="integ-status" style={tom("#16a34a")}>ok</span>
            <span className="integ-status" style={tom("#f59e0b")}>pendente</span>
            <span className="integ-status" style={tom("#dc2626")}>urgente</span>
          </div>
        </div>

        <div className="integ-card">
          <h2>Ranking de clientes</h2>
          <div className="integ-tabela-wrap">
            <table className="integ-tabela">
              <thead><tr><th>#</th><th>Cliente</th>
                {["geral", ...DEPARTAMENTOS].map((k) => (
                  <th key={k} style={{ cursor: "pointer" }} onClick={() => setOrdRank((o) => ({ chave: k, desc: o.chave === k ? !o.desc : true }))}>
                    {k === "geral" ? "Geral" : SIGLA_DEPARTAMENTO[k]}{ordRank.chave === k ? (ordRank.desc ? " ▼" : " ▲") : ""}
                  </th>
                ))}
              </tr></thead>
              <tbody>
                {fatia(rankOrd, pgRank).map((l, k) => (
                  <tr key={l.id} className="click" onClick={() => abrir(l.id, "ii")}>
                    <td>{pgRank * POR_PAG + k + 1}</td><td className="integ-emp">{l.empresa}</td>
                    <td><b style={{ color: corNota(l.geral) }}>{l.geral ?? "—"}</b></td>
                    {DEPARTAMENTOS.map((d) => <td key={d} style={{ color: corNota(l.notas[d]) }}>{l.notas[d] ?? "—"}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <Paginacao pag={pgRank} total={rankOrd.length} setPag={setPgRank} />
        </div>
      </>)}

      {/* ===================== MICRO (modal) ===================== */}
      {sel && (
        <div className="integ-modal-fundo" onMouseDown={(e) => { if (e.target === e.currentTarget) fecharModal(); }}>
          <div className="integ-modal" role="dialog" aria-modal="true" aria-label={`Painel de ${sel.empresa}`}>
            <Micro key={sel.id} sel={sel} itens={itensPor.get(sel.id) ?? []} crm={crm.filter((c) => c.integracao_id === sel.id)}
              painel={painel} setPainel={setPainel} acao={acao} msg={msg} setMsg={setMsg} erro={erro}
              fechar={fecharModal} />
          </div>
        </div>
      )}
    </div>
  );
}

function Micro({ sel, itens, crm, painel, setPainel, acao, msg, setMsg, erro, fechar }: {
  sel: Integracao; itens: Item[]; crm: Crm[]; painel: Painel; setPainel: (p: Painel) => void;
  acao: (b: Record<string, unknown>, ok?: string) => Promise<unknown>; msg: string | null; setMsg: (m: string | null) => void;
  erro: string | null; fechar: () => void;
}) {
  const [emp, setEmp] = useState<Record<string, unknown>>(sel.empresa_dados ?? {});
  const [cab, setCab] = useState({ empresa: sel.empresa, tipo: sel.tipo, status: sel.status, data_ref: sel.data_ref });
  const [servicos, setServicos] = useState<Servico[]>(() => SERVICOS_PADRAO.map(([id, nome]) => {
    const s = (sel.servicos ?? []).find((x) => x.id === id);
    return { id, nome, marcado: !!s?.marcado, valor: s?.valor ?? null, obs: s?.obs ?? "" };
  }));
  const [venc, setVenc] = useState(sel.vencimento ?? "");
  const [ext, setExt] = useState<Record<string, unknown>>(sel.externa ?? {});
  const [novoCrm, setNovoCrm] = useState({ data: new Date().toLocaleDateString("sv-SE"), categoria: "tratativas", descricao: "" });
  const [salvando, setSalvando] = useState(false);

  const resp = (emp.responsaveis ?? {}) as Record<string, string>;
  const setE = (k: string, v: unknown) => setEmp((e) => ({ ...e, [k]: v }));
  const setR = (k: string, v: string) => setEmp((e) => ({ ...e, responsaveis: { ...((e.responsaveis as object) ?? {}), [k]: v } }));
  const total = servicos.filter((s) => s.marcado).reduce((a, s) => a + (Number(s.valor) || 0), 0);
  const notas = notasPorDepartamento(itens);

  async function salvar(extra: Record<string, unknown>, ok = "Salvo.") {
    setSalvando(true);
    await acao({ acao: "salvar", id: sel.id, ...extra }, ok);
    setSalvando(false);
  }

  const campo = (k: string, rotulo: string, full = false, area = false) => (
    <label className={full ? "full" : ""}>{rotulo}
      {area ? <textarea value={str(emp[k])} onChange={(e) => setE(k, e.target.value)} />
        : <input value={str(emp[k])} onChange={(e) => setE(k, e.target.value)} />}
    </label>
  );

  return (
    <>
      <div className="integ-modal-cab">
        <h2>
          <span className="integ-modal-tit">{sel.empresa}{sel.exemplo && <span className="integ-exemplo">EXEMPLO</span>}
            <small> · {nomeTipo(sel.tipo)} · {mesAno(sel.data_ref)}</small></span>
          <span style={{ display: "flex", gap: 6 }}>
            <button className="integ-btn perigo" onClick={() => { if (window.confirm(`Excluir a integração "${sel.empresa}"?`)) { acao({ acao: "excluir", id: sel.id }, "Integração excluída."); fechar(); } }}>Excluir</button>
            <button className="integ-btn integ-x" onClick={fechar} aria-label="Fechar" title="Fechar (Esc)">✕</button>
          </span>
        </h2>
        <div className="integ-paineis">
          {PAINEIS.map(([p, n]) => (
            <button key={p} className={`integ-aba${painel === p ? " on" : ""}`} onClick={() => { setPainel(p); setMsg(null); }}>
              {p === "empresa" ? "Painel Empresa" : p === "ii" ? "I.I. Integração Interna" : p === "ie" ? "I.E. Integração Externa" : p === "fin" ? "$ Serviços" : n}
            </button>
          ))}
        </div>
      </div>
      <div className="integ-modal-corpo">
      {erro && <div className="integ-msg erro">{erro}</div>}
      {msg && <div className="integ-msg">{msg}</div>}

      {painel === "empresa" && (
        <>
          <div className="integ-form">
            <label className="full">Empresa (nome na lista)<input value={cab.empresa} onChange={(e) => setCab({ ...cab, empresa: e.target.value })} /></label>
            <label>Tipo<select value={cab.tipo} onChange={(e) => setCab({ ...cab, tipo: e.target.value })}>{TIPOS.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
            <label>Status<select value={cab.status} onChange={(e) => setCab({ ...cab, status: e.target.value })}>{STATUS.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
            <label>Data (mês da integração)<input type="date" value={cab.data_ref} onChange={(e) => setCab({ ...cab, data_ref: e.target.value })} /></label>
            {campo("grupo", "Grupo empresarial")}
            {campo("razao_social", "Razão social", true)}
            {campo("endereco", "Endereço", true)}
            {campo("telefone", "Telefone")}
            {campo("indicado_por", "Indicado por")}
            {campo("atividades", "Atividades", true, true)}
          </div>
          <h3>Responsáveis por área</h3>
          <div className="integ-form">
            {[["dp", "DP"], ["fiscal", "Fiscal"], ["paralegal", "Paralegal"], ["contabil", "Contábil"]].map(([k, n]) => (
              <label key={k}>{n}<input value={resp[k] ?? ""} onChange={(e) => setR(k, e.target.value)} /></label>
            ))}
            {campo("comercial", "Tratativa comercial (responsável)", true)}
          </div>
          <h3>Perfil</h3>
          <div className="integ-form">{campo("perfil", "Perfil do cliente", true, true)}</div>
          <div className="integ-ajuda">Senhas e procurações ficam nas abas próprias acima.</div>
          <div style={{ marginTop: 12, textAlign: "right" }}>
            <button className="integ-btn prim" disabled={salvando} onClick={() => salvar({ ...cab, empresa_dados: emp })}>Salvar painel empresa</button>
          </div>
        </>
      )}

      {painel === "senhas" && (
        <>
          <h3>Senhas de acesso</h3>
          <div className="integ-ajuda">Por segurança, <b>não digite senhas aqui</b>. Anote só onde elas estão guardadas (ex.: &quot;no cofre de senhas X, pasta do cliente&quot;) e quem tem acesso.</div>
          <div className="integ-form">{campo("senhas_obs", "Onde estão guardadas", true, true)}</div>
          <div style={{ marginTop: 12, textAlign: "right" }}>
            <button className="integ-btn prim" disabled={salvando} onClick={() => salvar({ empresa_dados: emp })}>Salvar</button>
          </div>
        </>
      )}

      {painel === "proc" && (
        <>
          <h3>Procurações</h3>
          <div className="integ-form">{campo("procuracoes", "Procurações (uma por linha)", true, true)}</div>
          <div style={{ marginTop: 12, textAlign: "right" }}>
            <button className="integ-btn prim" disabled={salvando} onClick={() => salvar({ empresa_dados: emp })}>Salvar</button>
          </div>
        </>
      )}

      {painel === "crm" && (
        <>
          <div className="integ-form">
            <label>Data<input type="date" value={novoCrm.data} onChange={(e) => setNovoCrm({ ...novoCrm, data: e.target.value })} /></label>
            <label>Categoria<select value={novoCrm.categoria} onChange={(e) => setNovoCrm({ ...novoCrm, categoria: e.target.value })}>{CATEGORIAS.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
            <label className="full">Descrição<textarea value={novoCrm.descricao} onChange={(e) => setNovoCrm({ ...novoCrm, descricao: e.target.value })} /></label>
          </div>
          <div style={{ margin: "8px 0 12px", textAlign: "right" }}>
            <button className="integ-btn prim" disabled={!novoCrm.descricao.trim()} onClick={async () => {
              await acao({ acao: "crm_add", id: sel.id, ...novoCrm }, "Registro adicionado.");
              setNovoCrm((n) => ({ ...n, descricao: "" }));
            }}>Adicionar registro</button>
          </div>
          {crm.length === 0 && <div className="integ-vazio">Nenhum registro no CRM ainda.</div>}
          {crm.map((c) => (
            <div key={c.id} className="integ-crm-item">
              <span>{c.data.split("-").reverse().join("/")}</span>
              <b>{CATEGORIAS.find((x) => x[0] === c.categoria)?.[1] ?? c.categoria}</b>
              <p>{c.descricao}</p>
              <button className="integ-btn perigo" onClick={() => { if (window.confirm("Excluir este registro?")) acao({ acao: "crm_del", id: sel.id, crm_id: c.id }, "Registro excluído."); }}>Excluir</button>
            </div>
          ))}
        </>
      )}

      {painel === "fin" && (
        <>
          <h3>Serviços contratados</h3>
          {servicos.map((s, k) => (
            <div key={s.id} className="integ-serv">
              <input type="checkbox" checked={s.marcado} aria-label={s.nome}
                onChange={(e) => setServicos((l) => l.map((x, j) => (j === k ? { ...x, marcado: e.target.checked } : x)))} />
              <span>{s.nome}</span>
              <input type="number" min={0} step="0.01" placeholder="Valor" value={s.valor ?? ""}
                onChange={(e) => setServicos((l) => l.map((x, j) => (j === k ? { ...x, valor: e.target.value === "" ? null : Number(e.target.value) } : x)))} />
              <input type="text" className="obs" placeholder="Observação" value={s.obs}
                onChange={(e) => setServicos((l) => l.map((x, j) => (j === k ? { ...x, obs: e.target.value } : x)))} />
            </div>
          ))}
          <div className="integ-total">Total: {brl(total)}</div>
          <div className="integ-form" style={{ marginTop: 8 }}>
            <label>Data de vencimento<input type="date" value={venc} onChange={(e) => setVenc(e.target.value)} /></label>
          </div>
          <div style={{ marginTop: 12, textAlign: "right" }}>
            <button className="integ-btn prim" disabled={salvando} onClick={() => salvar({ servicos, vencimento: venc || null })}>Salvar serviços</button>
          </div>
        </>
      )}

      {painel === "ie" && (
        <>
          <h3>Acompanhamento do cliente</h3>
          {EXTERNA.map(([k, n]) => (
            <label key={k} className="integ-check-item" style={{ cursor: "pointer" }}>
              <span>{n}</span>
              <input type="checkbox" checked={ext[k] === true} onChange={(e) => setExt((x) => ({ ...x, [k]: e.target.checked }))} />
            </label>
          ))}
          <Barra rotulo="Cliente" nota={progressoCliente(ext, CHAVES_EXTERNA)} />
          <div className="integ-form" style={{ marginTop: 8 }}>
            <label className="full">Observações<textarea value={str(ext.obs)} onChange={(e) => setExt((x) => ({ ...x, obs: e.target.value }))} /></label>
          </div>
          <div style={{ marginTop: 12, textAlign: "right" }}>
            <button className="integ-btn prim" disabled={salvando} onClick={() => salvar({ externa: ext })}>Salvar integração externa</button>
          </div>
        </>
      )}

      {painel === "ii" && (
        <>
          <div className="integ-ajuda">Clique no status para alternar: pend → ok → urgente. Contrato: Em andamento → Enviado → Assinado (só Assinado conta ponto).</div>
          <Barra rotulo="GERAL" nota={notaGeral(notas)} />
          {DEPARTAMENTOS.filter((d) => itens.some((i) => i.departamento === d)).map((d) => (
            <div key={d} className="integ-check-dep">
              <h3>{NOME_DEPARTAMENTO[d]} — {notas[d]}</h3>
              {itens.filter((i) => i.departamento === d).map((i) => (
                <div key={i.id} className="integ-check-item">
                  <span>{i.rotulo}{i.origem !== "manual" && <small style={{ color: "var(--muted)" }}> · {i.origem}</small>}</span>
                  <button className={`integ-cel ${corItem(i)}`} onClick={() => acao({ acao: "checklist", id: sel.id, item_id: i.id })}>{ROT_VALOR[i.valor] ?? i.valor}</button>
                </div>
              ))}
            </div>
          ))}
          {!itens.length && <div className="integ-vazio">Sem itens de checklist.</div>}
        </>
      )}

      {painel === "ad" && (
        <>
          <h3>AD — anotações gerais</h3>
          <div className="integ-ajuda">Espaço livre para anotações adicionais da integração (ex.: pendências gerais, combinados).</div>
          <div className="integ-form">{campo("anotacoes", "Anotações", true, true)}</div>
          <div style={{ marginTop: 12, textAlign: "right" }}>
            <button className="integ-btn prim" disabled={salvando} onClick={() => salvar({ empresa_dados: emp })}>Salvar anotações</button>
          </div>
        </>
      )}
      </div>
    </>
  );
}
