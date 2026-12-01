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
  paralegal_os_id?: string | null; paralegal_codigo_empresa?: string | null; paralegal_cnpj?: string | null;
}
interface ResultadoPL { origem: "os" | "empresa"; os_id: string | null; codigo_empresa: string | null; cnpj: string; nome: string; titulo: string; data: string | null; tipo_sugerido: string | null }
interface DadosPL {
  vinculado: boolean; link?: string; avisos?: string[];
  os?: { id: string; titulo: string; data: string | null; usuario: string } | null;
  empresa?: Record<string, string>; origem?: Record<string, string>;
  servicos?: { nome: string; valor: number | null }[] | null; total?: number | null;
  contrato?: { id: string; status: string; dataEmissao: string | null; dataAssinado: string | null } | null;
}
const vinculada = (i: Integracao) => !!(i.paralegal_os_id || i.paralegal_codigo_empresa || i.paralegal_cnpj);
const vinculoDe = (r: ResultadoPL) => ({ paralegal_os_id: r.os_id, paralegal_codigo_empresa: r.codigo_empresa, paralegal_cnpj: r.cnpj || null });

/** Busca de OS/empresa do Paralegal (nome, CNPJ, código ou Nº da OS). Só leitura. */
function BuscaParalegal({ onEscolher }: { onEscolher: (r: ResultadoPL) => void }) {
  const [q, setQ] = useState("");
  const [res, setRes] = useState<ResultadoPL[]>([]);
  const [avisos, setAvisos] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    if (q.trim().length < 2) { setRes([]); return; }
    let cancel = false;
    const t = setTimeout(async () => {
      setBusy(true);
      try {
        const r = await fetch("/api/integracao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "paralegal_buscar", q }) });
        const j = await r.json().catch(() => ({}));
        if (!cancel) { setRes(r.ok ? j.itens ?? [] : []); setAvisos(r.ok ? j.avisos ?? [] : [j.error ?? "Falha na busca."]); }
      } finally { if (!cancel) setBusy(false); }
    }, 350);
    return () => { cancel = true; clearTimeout(t); };
  }, [q]);
  return (
    <div>
      <input autoFocus style={{ width: "100%" }} placeholder="Buscar no Paralegal: nome, CNPJ, código Questor ou Nº da OS…" value={q} onChange={(e) => setQ(e.target.value)} />
      {busy && <div className="integ-ajuda">Buscando…</div>}
      {avisos.map((a) => <div key={a} className="integ-msg erro">{a}</div>)}
      <div style={{ maxHeight: 280, overflow: "auto", marginTop: 6 }}>
        {res.map((r, k) => (
          <button key={k} className="integ-check-item" style={{ width: "100%", textAlign: "left", cursor: "pointer", background: "none", border: 0, borderBottom: "1px solid var(--border, #e5e7eb)" }} onClick={() => onEscolher(r)}>
            <span><b>{r.nome || "(sem nome)"}</b><br /><small style={{ color: "var(--muted)" }}>{r.titulo}{r.cnpj ? ` · ${r.cnpj}` : ""}{r.codigo_empresa && r.origem === "os" ? ` · cód. ${r.codigo_empresa}` : ""}{r.data ? ` · ${r.data.slice(0, 10).split("-").reverse().join("/")}` : ""}</small></span>
            {r.tipo_sugerido && <small>{r.tipo_sugerido}</small>}
          </button>
        ))}
        {!busy && q.trim().length >= 2 && !res.length && !avisos.length && <div className="integ-vazio">Nada encontrado no Paralegal.</div>}
      </div>
    </div>
  );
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

const corChip = (n: number | null) => (n == null ? "#94a3b8" : n >= 80 ? "#16a34a" : n >= 50 ? "#f59e0b" : "#dc2626");
function Chip({ nota }: { nota: number | null }) {
  return <span className={`integ-nota${nota == null ? " vazio" : ""}`} style={tom(corChip(nota))}>{nota == null ? "—" : nota}</span>;
}

export default function PainelIntegracao() {
  const [integs, setIntegs] = useState<Integracao[]>([]);
  const [itens, setItens] = useState<Item[]>([]);
  const [crm, setCrm] = useState<Crm[]>([]);
  const [, setModelo] = useState<Modelo[]>([]);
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
  const [pgRank, setPgRank] = useState(0);

  useEffect(() => {
    try { const v = localStorage.getItem(CHAVE_VISAO); if (v === "geral" || v === "operacional") setVisaoSt(v); } catch { /* ignora */ }
  }, []);
  const setVisao = (v: Visao) => { setVisaoSt(v); try { localStorage.setItem(CHAVE_VISAO, v); } catch { /* ignora */ } };
  useEffect(() => { setPgOp(0); setPgRank(0); }, [busca, ano, tipo]);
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
  const rankOrd = useMemo(() => {
    if (ordRank.chave !== "empresa") return ranking(linhasNota, ordRank.chave, ordRank.desc);
    const l = [...linhasNota].sort((a, b) => a.empresa.replace("[EXEMPLO] ", "").localeCompare(b.empresa.replace("[EXEMPLO] ", ""), "pt-BR"));
    return ordRank.desc ? l.reverse() : l;
  }, [linhasNota, ordRank]);

  const [novaAberta, setNovaAberta] = useState(false);
  const [manual, setManual] = useState({ empresa: "", tipo: "prospeccao" });
  async function criarDe(body: Record<string, unknown>) {
    const r = await acao({ acao: "criar", ...body }, "Integração criada.");
    if (r?.id) { setNovaAberta(false); setManual({ empresa: "", tipo: "prospeccao" }); abrir(r.id, "empresa"); }
  }
  const nova = () => setNovaAberta(true);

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
                      <td className="integ-emp" title={i.empresa}>{i.empresa}{i.exemplo && <span className="integ-exemplo">EXEMPLO</span>}{vinculada(i) && <span className="integ-exemplo" title="Vinculada ao Paralegal">PL</span>}</td>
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
          <h2>Pontuação dos clientes</h2>
          <div className="integ-ajuda">Clique no nome do cliente para ver e alterar o checklist (aba I.I.). Clique no cabeçalho para ordenar.</div>
          <div className="integ-tabela-wrap">
            <table className="integ-tabela integ-pontos">
              <thead><tr><th>#</th>
                {["empresa", ...DEPARTAMENTOS, "geral"].map((k) => (
                  <th key={k} className={k === "empresa" ? "" : "n"} style={{ cursor: "pointer" }}
                    onClick={() => setOrdRank((o) => ({ chave: k, desc: o.chave === k ? !o.desc : k !== "empresa" }))}>
                    {k === "geral" ? "Geral" : k === "empresa" ? "Cliente" : SIGLA_DEPARTAMENTO[k]}{ordRank.chave === k ? (ordRank.desc ? " ▼" : " ▲") : ""}
                  </th>
                ))}
              </tr></thead>
              <tbody>
                {fatia(rankOrd, pgRank).map((l, k) => (
                  <tr key={l.id}>
                    <td>{pgRank * POR_PAG + k + 1}</td>
                    <td className="integ-emp" title={l.empresa}>
                      <button className="integ-link" onClick={() => abrir(l.id, "ii")}>{l.empresa.replace("[EXEMPLO] ", "")}</button>
                    </td>
                    {DEPARTAMENTOS.map((d) => <td key={d} className="n"><Chip nota={l.notas[d]} /></td>)}
                    <td className="n">
                      <div className="integ-geral"><Chip nota={l.geral} />
                        <div className="integ-barra" style={tom(corChip(l.geral))}><span style={{ width: `${l.geral ?? 0}%` }} /></div>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {!rankOrd.length && <div className="integ-vazio">Nenhuma integração neste filtro.</div>}
          <Paginacao pag={pgRank} total={rankOrd.length} setPag={setPgRank} />
          <div className="integ-legenda">
            <span className="integ-status" style={tom("#16a34a")}>≥ 80</span>
            <span className="integ-status" style={tom("#f59e0b")}>50–79</span>
            <span className="integ-status" style={tom("#dc2626")}>&lt; 50</span>
            <span className="integ-status" style={tom("#94a3b8")}>— sem itens</span>
          </div>
        </div>
      </>)}

      {novaAberta && (
        <div className="integ-modal-fundo" onMouseDown={(e) => { if (e.target === e.currentTarget) setNovaAberta(false); }}>
          <div className="integ-modal" role="dialog" aria-modal="true" aria-label="Nova integração">
            <div className="integ-modal-cab"><h2><span className="integ-modal-tit">Nova integração</span>
              <button className="integ-btn integ-x" onClick={() => setNovaAberta(false)} aria-label="Fechar">✕</button></h2></div>
            <div className="integ-modal-corpo">
              {erro && <div className="integ-msg erro">{erro}</div>}
              <h3>Empresa / OS do Paralegal</h3>
              <div className="integ-ajuda">Escolha a OS ou empresa: os dados cadastrais e financeiros vêm do Paralegal, sem redigitar. O tipo é sugerido pelo título da OS.</div>
              <BuscaParalegal onEscolher={(r) => criarDe({ empresa: r.nome || r.titulo, tipo: r.tipo_sugerido ?? (tipo || "abertura"), ...vinculoDe(r) })} />
              <h3 style={{ marginTop: 16 }}>Empresa não cadastrada (manual)</h3>
              <div className="integ-form">
                <label className="full">Nome da empresa<input value={manual.empresa} onChange={(e) => setManual({ ...manual, empresa: e.target.value })} /></label>
                <label>Tipo<select value={manual.tipo} onChange={(e) => setManual({ ...manual, tipo: e.target.value })}>{TIPOS.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
              </div>
              <div style={{ marginTop: 8, textAlign: "right" }}>
                <button className="integ-btn prim" disabled={!manual.empresa.trim()} onClick={() => criarDe(manual)}>Criar sem vínculo</button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ===================== MICRO (modal) ===================== */}
      {sel && (
        <div className="integ-modal-fundo" onMouseDown={(e) => { if (e.target === e.currentTarget) fecharModal(); }}>
          <div className="integ-modal" role="dialog" aria-modal="true" aria-label={`Painel de ${sel.empresa}`}>
            <Micro key={sel.id} sel={sel} itens={itensPor.get(sel.id) ?? []} crm={crm.filter((c) => c.integracao_id === sel.id)}
              painel={painel} setPainel={setPainel} acao={acao} msg={msg} setMsg={setMsg} erro={erro}
              fechar={fecharModal} recarregar={carregar} />
          </div>
        </div>
      )}
    </div>
  );
}

function Micro({ sel, itens, crm, painel, setPainel, acao, msg, setMsg, erro, fechar, recarregar }: {
  sel: Integracao; itens: Item[]; crm: Crm[]; painel: Painel; setPainel: (p: Painel) => void;
  acao: (b: Record<string, unknown>, ok?: string) => Promise<unknown>; msg: string | null; setMsg: (m: string | null) => void;
  erro: string | null; fechar: () => void; recarregar: () => void;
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
  const [pl, setPl] = useState<DadosPL | null>(null);
  const [vinculando, setVinculando] = useState(false);
  const temVinculo = vinculada(sel);
  useEffect(() => {
    if (!temVinculo) { setPl({ vinculado: false }); return; }
    let cancel = false;
    fetch("/api/integracao", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "paralegal", id: sel.id }) })
      .then((r) => r.json()).then((j) => { if (cancel) return; setPl(j?.error ? { vinculado: true, avisos: [j.error] } : j); recarregar(); /* checklist com_contrato pode ter sido sincronizado */ })
      .catch(() => { if (!cancel) setPl({ vinculado: true, avisos: ["Falha ao ler o Paralegal."] }); });
    return () => { cancel = true; };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sel.id, temVinculo, sel.paralegal_os_id, sel.paralegal_codigo_empresa, sel.paralegal_cnpj]);
  const plEmp = pl?.vinculado ? pl.empresa ?? {} : null;
  const plServ = pl?.vinculado && pl.os ? pl.servicos ?? [] : null;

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

  const campoPL = (k: string, rotulo: string, full = false, area = false) => {
    if (!plEmp) return campo(k, rotulo, full, area);
    const v = plEmp[k];
    if (!v) return (
      <label className={full ? "full" : ""}>{rotulo} <small style={{ color: "var(--muted)" }}>(não há no Paralegal — manual)</small>
        {area ? <textarea value={str(emp[k])} onChange={(e) => setE(k, e.target.value)} /> : <input value={str(emp[k])} onChange={(e) => setE(k, e.target.value)} />}
      </label>
    );
    return (
      <label className={full ? "full" : ""} title={`Vindo do Paralegal: ${pl?.origem?.[k] ?? ""}`}>{rotulo} <small style={{ color: "var(--muted)" }}>· Paralegal</small>
        {area ? <textarea readOnly value={v} /> : <input readOnly value={v} />}
      </label>
    );
  };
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
            {temVinculo
              ? <button className="integ-btn" title="Remove o vínculo (os dados do Paralegal não são alterados)" onClick={() => { if (window.confirm("Desvincular do Paralegal? Os campos voltam a ser manuais.")) acao({ acao: "desvincular", id: sel.id }, "Vínculo removido."); }}>Desvincular</button>
              : <button className="integ-btn" onClick={() => setVinculando((v) => !v)}>Vincular ao Paralegal</button>}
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
      {vinculando && !temVinculo && (
        <div className="integ-card" style={{ marginBottom: 12 }}>
          <h3>Vincular ao Paralegal</h3>
          <BuscaParalegal onEscolher={async (r) => { const ok = await acao({ acao: "vincular", id: sel.id, ...vinculoDe(r) }, "Vinculada ao Paralegal."); if (ok) setVinculando(false); }} />
        </div>
      )}
      {temVinculo && (
        <div className="integ-ajuda">
          Vinculada ao Paralegal{sel.paralegal_os_id ? ` · OS ${sel.paralegal_os_id}` : ""}{pl?.os?.titulo ? ` (${pl.os.titulo})` : ""}{sel.paralegal_codigo_empresa ? ` · empresa ${sel.paralegal_codigo_empresa}` : ""}.
          {" "}Dados marcados &quot;Paralegal&quot; são somente leitura — <b>para corrigir, altere no Paralegal</b>{pl?.link && <> (<a href={pl.link} target="_blank" rel="noreferrer">abrir Paralegal · Controle</a>)</>}.
          {!pl && " Carregando dados do Paralegal…"}
          {(pl?.avisos ?? []).map((a) => <div key={a} className="integ-msg erro">{a}</div>)}
        </div>
      )}

      {painel === "empresa" && (
        <>
          <div className="integ-form">
            <label className="full">Empresa (nome na lista)<input value={cab.empresa} onChange={(e) => setCab({ ...cab, empresa: e.target.value })} /></label>
            <label>Tipo<select value={cab.tipo} onChange={(e) => setCab({ ...cab, tipo: e.target.value })}>{TIPOS.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
            <label>Status<select value={cab.status} onChange={(e) => setCab({ ...cab, status: e.target.value })}>{STATUS.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>
            <label>Data (mês da integração)<input type="date" value={cab.data_ref} onChange={(e) => setCab({ ...cab, data_ref: e.target.value })} /></label>
            {campoPL("grupo", "Grupo empresarial")}
            {campoPL("razao_social", "Razão social", true)}
            {plEmp && campoPL("cnpj", "CNPJ/CPF")}
            {campoPL("endereco", "Endereço", true)}
            {campoPL("telefone", "Telefone")}
            {campoPL("indicado_por", "Indicado por")}
            {campoPL("atividades", "Atividades (CNAE)", true, true)}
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

      {painel === "fin" && plServ && (
        <>
          <h3>Serviços contratados <small style={{ color: "var(--muted)" }}>· Paralegal (OS {pl?.os?.id})</small></h3>
          <div className="integ-ajuda">Somente leitura — vêm da OS (osfinanceiro: Serviço1–4, ValorServ1–4, ValorTT). Para corrigir, altere no Paralegal.</div>
          {plServ.map((s, k) => (
            <div key={k} className="integ-serv"><span>{s.nome || "(sem descrição)"}</span><span>{s.valor == null ? "—" : brl(Number(s.valor))}</span></div>
          ))}
          {!plServ.length && <div className="integ-vazio">A OS não tem serviços preenchidos.</div>}
          <div className="integ-total">Total: {brl(Number(pl?.total ?? 0))}</div>
          <div className="integ-ajuda">A OS do Paralegal não tem data de vencimento — informe abaixo (manual).</div>
          <div className="integ-form" style={{ marginTop: 8 }}>
            <label>Data de vencimento<input type="date" value={venc} onChange={(e) => setVenc(e.target.value)} /></label>
          </div>
          <div style={{ marginTop: 12, textAlign: "right" }}>
            <button className="integ-btn prim" disabled={salvando} onClick={() => salvar({ vencimento: venc || null })}>Salvar vencimento</button>
          </div>
        </>
      )}

      {painel === "fin" && !plServ && (
        <>
          {temVinculo && pl && <div className="integ-ajuda">Vínculo sem OS (só empresa): o Paralegal não tem valores para esta empresa — serviços continuam manuais.</div>}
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
          <div className="integ-dep-grid">
            {DEPARTAMENTOS.filter((d) => itens.some((i) => i.departamento === d)).map((d) => (
              <div key={d} className="integ-check-dep integ-dep-card">
                <div className="integ-dep-tit"><b>{NOME_DEPARTAMENTO[d]}</b><Chip nota={notas[d]} /></div>
                {[...itens].filter((i) => i.departamento === d).sort((a, b) => a.ordem - b.ordem).map((i) => (
                  <div key={i.id} className="integ-check-item">
                    <span>{i.rotulo}{i.origem === "paralegal" ? <small style={{ color: "var(--muted)" }}> · vindo do Paralegal</small> : i.origem !== "manual" && <small style={{ color: "var(--muted)" }}> · {i.origem}</small>}</span>
                    {i.origem === "paralegal"
                      ? <span className={`integ-cel ${corItem(i)}`} title="Vindo do Paralegal (ControleContrato). Para corrigir, altere no Paralegal.">{ROT_VALOR[i.valor] ?? i.valor}</span>
                      : <button className={`integ-cel ${corItem(i)}`} title="Clique para alterar"
                          onClick={() => acao({ acao: "checklist", id: sel.id, item_id: i.id })}>{ROT_VALOR[i.valor] ?? i.valor}</button>}
                  </div>
                ))}
              </div>
            ))}
          </div>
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
