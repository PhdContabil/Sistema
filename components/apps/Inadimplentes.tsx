"use client";

// Financeiro › Controle de Inadimplentes: títulos vencidos por cliente (Questor), com juros e multa.
import { Fragment, useEffect, useMemo, useState } from "react";

interface Titulo { id: string; documento: string; descricao: string; competencia: string; vencimento: string; valor_original: number; valor_atualizado: number; multa?: number; juros?: number; dias_atraso: number; situacao: string }
interface ModuloBloq { codigo: number; nome: string; situacao?: number | string }
interface Cliente {
  codigocliente: number; codigoempresa: number | null; cnpj: string; razao: string; titulos: Titulo[]; totais: { qtd: number; valor_original: number; valor_atualizado: number };
  /** Bloqueio no Gerenciador de Empresas do Questor (situacaomodulo 2/3), por módulo. */
  escritorio?: number;
  /** CONTABIL (escritório 1), DIGITAL (escritório 893) ou null (PHD Negócios). */
  unidade?: string | null;
  bloqueado?: boolean; bloqueado_desde?: string | null; bloqueado_por?: string | null; motivo?: string | null; modulos_bloqueados?: ModuloBloq[];
}

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dt = (v: string) => v.slice(0, 10).split("-").reverse().join("/");
const doc = (d: string) => { const x = (d ?? "").replace(/\D/g, ""); return x.length === 14 ? x.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : x.length === 11 ? x.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4") : d; };
const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const FAIXAS = [
  { id: "todas", nome: "Todas", de: 1, ate: Infinity },
  { id: "30", nome: "Até 30 dias", de: 1, ate: 30 },
  { id: "60", nome: "31 a 60", de: 31, ate: 60 },
  { id: "90", nome: "61 a 90", de: 61, ate: 90 },
  { id: "180", nome: "91 a 180", de: 91, ate: 180 },
  { id: "mais", nome: "Mais de 180", de: 181, ate: Infinity },
] as const;
type Ordem = "valor" | "atraso" | "nome" | "qtd";
type Doc = "todos" | "cnpj" | "cpf";
type Bloq = "todos" | "sim" | "nao";
type Aba = "contabil" | "digital" | "negocios" | "todos";
const ABAS: { id: Aba; nome: string }[] = [{ id: "contabil", nome: "PHD Contábil" }, { id: "digital", nome: "PHD Digital" }, { id: "negocios", nome: "PHD Negócios" }, { id: "todos", nome: "Todos" }];
const NOME_UNIDADE: Record<Exclude<Aba, "todos">, string> = { contabil: "PHD Contábil", digital: "PHD Digital", negocios: "PHD Negócios" };
const unidadeDe = (c: { escritorio?: number; unidade?: string | null }): Exclude<Aba, "todos"> => (c.escritorio ?? 1) === 2 ? "negocios" : (c.escritorio === 893 || String(c.unidade ?? "").toUpperCase() === "DIGITAL") ? "digital" : "contabil";
const inicioAno = () => `${new Date().getFullYear()}-01-01`;
const chave = (c: { escritorio?: number; codigocliente: number }) => `${c.escritorio ?? 1}-${c.codigocliente}`;

const MESES = ["Janeiro", "Fevereiro", "Março", "Abril", "Maio", "Junho", "Julho", "Agosto", "Setembro", "Outubro", "Novembro", "Dezembro"];
const DISTRATO = "*Informamos que, na ausência de retorno e da regularização do pagamento, realizaremos o distrato de nossa prestação de serviços. Tal medida se faz necessária, uma vez que não podemos manter a empresa vinculada sem a devida prestação dos serviços e sem o recebimento por eles.*";

/** Carta de cobrança (modelo do Financeiro), formatada para WhatsApp/e-mail (*negrito*). */
interface EmpresaCarta { razao: string; qtd: number; original: number; atualizado: number }

function textoCarta(razao: string, qtd: number, total: number, distrato: boolean, empresas?: { razao: string; qtd: number; valor: number }[]): string {
  const h = new Date(Date.now() - 3 * 3600e3);
  return [
    `Taboão da Serra, ${h.getUTCDate()} de ${MESES[h.getUTCMonth()]} de ${h.getUTCFullYear()}`,
    "*CARTA DE COBRANÇA*", "",
    "        *COMUNICADO*",
    `*${razao}*`, "",
    ...(empresas?.length
      ? [`Prezado cliente, vimos por meio desta, reiterar que constam em nossos cadastros *${String(qtd).padStart(2, "0")} Boletos em aberto*, referentes às empresas do grupo abaixo - *Valor total da dívida : ${brl(total)}*`, "",
         ...empresas.map((e) => `• *${e.razao}* – ${String(e.qtd).padStart(2, "0")} boleto(s) – ${brl(e.valor)}`), ""]
      : [`Prezado cliente, vimos por meio desta, reiterar que constam em nossos cadastros *${String(qtd).padStart(2, "0")} Boletos em aberto*, referente a empresa - *Valor total da dívida : ${brl(total)}*`, ""]),
    "Desta feita, por encontrar-se na condição de devedora reincidente dos honorários contábeis, para darmos continuidade solicitamos regular quitação. ", "",
    "Cumpre esclarecer por oportuno que, a não realização dos serviços contábeis, poderá ensejar na cobrança de multas pelo não pagamento do imposto \"SIMPLES\", GPS, FGTS, Declarações de Imposto de Renda, entre outros, envio da folha de pagamento e impostos mensais, a emissão de tais documentos depende do desbloqueio do serviço prestado. ", "",
    "*Caso os pagamentos já tenham sido efetuados, juntamente com nosso pedido de desculpas, pedimos a gentileza de nos enviar cópias dos recibos de pagamento por e-mail, a fim de regularizarmos as pendências*", "", "",
    "Colocamo-nos a disposição para maiores esclarecimentos.", "", "",
    "Atenciosamente.", "Débora",
    ...(distrato ? ["", "", DISTRATO] : []),
  ].join("\n");
}

function Carta({ razao, qtd, original, atualizado, empresas, fechar }: { razao: string; qtd: number; original: number; atualizado: number; empresas?: EmpresaCarta[]; fechar: () => void }) {
  const [distrato, setDistrato] = useState(true);
  const [comJuros, setComJuros] = useState(false);
  const [texto, setTexto] = useState("");
  const [copiado, setCopiado] = useState(false);
  useEffect(() => {
    setTexto(textoCarta(razao, qtd, comJuros ? atualizado : original, distrato, empresas?.map((e) => ({ razao: e.razao, qtd: e.qtd, valor: comJuros ? e.atualizado : e.original }))));
    setCopiado(false);
  }, [razao, qtd, original, atualizado, distrato, comJuros, empresas]);
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", zIndex: 1000, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "40px 16px", overflowY: "auto" }}>
      <div style={{ background: "var(--surface, var(--bg))", color: "var(--text)", border: "1px solid var(--border)", borderRadius: 12, width: "100%", maxWidth: 680, padding: 20, display: "grid", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>Carta de cobrança{empresas?.length ? ` do grupo (${empresas.length} empresas)` : ""}</h2>
          <button className="btn" onClick={fechar}>Fechar</button>
        </div>
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", fontSize: 13 }}>
          <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={distrato} onChange={(e) => setDistrato(e.target.checked)} /> Incluir aviso de distrato</label>
          <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={comJuros} onChange={(e) => setComJuros(e.target.checked)} /> Valor com juros e multa ({brl(atualizado)})</label>
        </div>
        <textarea className="search" style={{ width: "100%", boxSizing: "border-box", minHeight: 380, fontFamily: "inherit", fontSize: 13, lineHeight: 1.45 }} value={texto} onChange={(e) => setTexto(e.target.value)} />
        <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
          <button className="btn primary" onClick={() => { void navigator.clipboard.writeText(texto).then(() => setCopiado(true)); }}>{copiado ? "Copiado ✓" : "Copiar texto"}</button>
        </div>
      </div>
    </div>
  );
}

const so = (d: string) => d.replace(/\D/g, "");

async function mexerGrupo(metodo: "PUT" | "DELETE", documento: string, grupo: string) {
  const r = await fetch("/api/financeiro/inadimplentes/grupos", { method: metodo, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ documento, grupo }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error ?? "Erro ao salvar o grupo.");
}

/** Criar grupo / editar membros: busca entre os clientes da lista ou por CNPJ/CPF. */
function GerenciarGrupo({ inicial, todosGrupos, clientes, grupos, fechar, mudou }: {
  inicial: string; todosGrupos: string[]; clientes: { cnpj: string; razao: string; codigoempresa: number | null }[];
  grupos: Record<string, string[]>; fechar: () => void; mudou: () => Promise<void>;
}) {
  const [nome, setNome] = useState(inicial);
  const [busca, setBusca] = useState("");
  const [erro, setErro] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const g = nome.replace(/\s+/g, " ").trim();
  const nomePorDoc = useMemo(() => Object.fromEntries(clientes.map((c) => [so(c.cnpj), c.razao])), [clientes]);
  const membros = useMemo(() => Object.entries(grupos).filter(([, gs]) => gs.includes(g)).map(([d]) => d), [grupos, g]);
  const resultados = useMemo(() => {
    const t = semAcento(busca.trim()), d = so(busca);
    if (t.length < 2) return [];
    return clientes.filter((c) => !membros.includes(so(c.cnpj)) && (semAcento(c.razao).includes(t) || (d.length >= 3 && so(c.cnpj).includes(d)) || String(c.codigoempresa ?? "") === busca.trim())).slice(0, 15);
  }, [busca, clientes, membros]);
  async function fazer(m: "PUT" | "DELETE", doc: string) {
    if (!g) return setErro("Digite o nome do grupo primeiro.");
    setOcupado(true); setErro("");
    try { await mexerGrupo(m, doc, g); await mudou(); } catch (e) { setErro((e as Error).message); } finally { setOcupado(false); }
  }
  const docDigitado = so(busca);
  return (
    <div style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,.5)", zIndex: 1000, display: "flex", alignItems: "flex-start", justifyContent: "center", padding: "40px 16px", overflowY: "auto" }}>
      <div style={{ background: "var(--surface, var(--bg))", color: "var(--text)", border: "1px solid var(--border)", borderRadius: 12, width: "100%", maxWidth: 620, padding: 20, display: "grid", gap: 10 }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
          <h2 style={{ margin: 0, fontSize: 18 }}>{inicial ? "Editar grupo" : "Novo grupo"}</h2>
          <button className="btn" onClick={fechar}>Fechar</button>
        </div>
        <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--muted)" }}>Nome do grupo
          <input className="search" list="inad-grupos" value={nome} disabled={!!inicial} onChange={(e) => setNome(e.target.value)} placeholder="Ex.: Grupo Estrela" style={{ width: "100%", boxSizing: "border-box" }} />
          <datalist id="inad-grupos">{todosGrupos.map((x) => <option key={x} value={x} />)}</datalist>
        </label>
        <label style={{ display: "grid", gap: 4, fontSize: 12, color: "var(--muted)" }}>Adicionar empresa (nome, CNPJ/CPF ou código)
          <input className="search" value={busca} onChange={(e) => setBusca(e.target.value)} style={{ width: "100%", boxSizing: "border-box" }} />
        </label>
        {(resultados.length > 0 || [11, 14].includes(docDigitado.length)) && (
          <div style={{ border: "1px solid var(--border)", borderRadius: 8, maxHeight: 220, overflowY: "auto" }}>
            {resultados.map((c) => (
              <button key={c.cnpj} type="button" disabled={ocupado} onClick={() => void fazer("PUT", so(c.cnpj))}
                style={{ display: "block", width: "100%", textAlign: "left", background: "none", border: 0, borderBottom: "1px solid var(--border)", padding: "6px 10px", color: "var(--text)", cursor: "pointer", fontSize: 13 }}>
                + {c.razao} <span style={{ color: "var(--muted)" }}>· {doc(c.cnpj)}</span>
              </button>
            ))}
            {[11, 14].includes(docDigitado.length) && !resultados.some((c) => so(c.cnpj) === docDigitado) && !membros.includes(docDigitado) && (
              <button type="button" disabled={ocupado} onClick={() => void fazer("PUT", docDigitado)}
                style={{ display: "block", width: "100%", textAlign: "left", background: "none", border: 0, padding: "6px 10px", color: "var(--text)", cursor: "pointer", fontSize: 13 }}>
                + Adicionar o documento {doc(docDigitado)}
              </button>
            )}
          </div>
        )}
        {erro && <div className="banner error">{erro}</div>}
        <div style={{ fontSize: 12, color: "var(--muted)" }}>Empresas no grupo ({membros.length})</div>
        <div style={{ display: "grid", gap: 4, maxHeight: 280, overflowY: "auto" }}>
          {membros.length === 0 && <span style={{ fontSize: 13, color: "var(--muted)" }}>Nenhuma empresa ainda.</span>}
          {membros.map((d) => (
            <div key={d} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 13, border: "1px solid var(--border)", borderRadius: 8, padding: "4px 10px" }}>
              <span style={{ minWidth: 0, overflowWrap: "anywhere" }}>{nomePorDoc[d] ?? "(sem título vencido)"} <span style={{ color: "var(--muted)" }}>· {doc(d)}</span></span>
              <button type="button" className="btn" disabled={ocupado} onClick={() => void fazer("DELETE", d)} title="Tirar do grupo">✕</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function Inadimplentes() {
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [em, setEm] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [faixa, setFaixa] = useState<(typeof FAIXAS)[number]["id"]>("todas");
  const [ordem, setOrdem] = useState<Ordem>("valor");
  const [aberto, setAberto] = useState<string | null>(null);
  const [tipoDoc, setTipoDoc] = useState<Doc>("todos");
  const [bloq, setBloq] = useState<Bloq>("todos");
  const [aba, setAba] = useState<Aba>("contabil");
  // Vencimentos a partir de: na PHD Negócios começa no ano atual (cadastro antigo tinha cobranças de aluguel); nas demais, sem limite.
  const [desde, setDesde] = useState("");
  const trocarAba = (a: Aba) => { setAba(a); setDesde(a === "negocios" ? inicioAno() : ""); };
  const [grupoBusca, setGrupoBusca] = useState("");
  const [grupos, setGrupos] = useState<Record<string, string[]>>({});
  const [gruposEm, setGruposEm] = useState<string | null>(null);
  const [grupo, setGrupo] = useState("");
  const [avisoGrupos, setAvisoGrupos] = useState("");
  const [editGrupo, setEditGrupo] = useState<string | null>(null);
  const [carta, setCarta] = useState<{ razao: string; qtd: number; original: number; atualizado: number; empresas?: EmpresaCarta[] } | null>(null);

  async function carregar() {
    setCarregando(true); setErro("");
    try {
      const r = await fetch("/api/financeiro/inadimplentes", { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? `Erro ${r.status}`);
      setClientes(j.clientes ?? []); setEm(j.atualizado_em);
    } catch (e) { setErro((e as Error).message); } finally { setCarregando(false); }
  }
  async function carregarGrupos() {
    try {
      const r = await fetch("/api/financeiro/inadimplentes/grupos", { cache: "no-store" });
      const j = await r.json();
      if (r.ok) { setGrupos(j.grupos ?? {}); setGruposEm(j.importado_em ?? null); }
    } catch { /* sem grupos: segue sem o filtro */ }
  }
  async function importarGrupos(arq: File) {
    setAvisoGrupos("Importando…");
    const r = await fetch("/api/financeiro/inadimplentes/grupos", { method: "POST", body: await arq.text() });
    const j = await r.json().catch(() => ({}));
    setAvisoGrupos(r.ok ? `Grupos atualizados: ${j.grupos} grupos, ${j.linhas} vínculos.` : (j.error ?? "Erro ao importar."));
    if (r.ok) void carregarGrupos();
  }
  useEffect(() => { void carregar(); void carregarGrupos(); }, []);

  // Só títulos vencidos; a faixa vale pelo título mais atrasado do cliente.
  const linhas = useMemo(() => clientes.map((c) => {
    const tit = c.titulos.filter((t) => t.dias_atraso > 0 && (!desde || t.vencimento.slice(0, 10) >= desde)).sort((a, b) => b.dias_atraso - a.dias_atraso);
    return {
      ...c, tit, maior: tit[0]?.dias_atraso ?? 0,
      original: tit.reduce((s, t) => s + t.valor_original, 0), atualizado: tit.reduce((s, t) => s + t.valor_atualizado, 0),
      multa: tit.reduce((s, t) => s + (t.multa ?? 0), 0), juros: tit.reduce((s, t) => s + (t.juros ?? 0), 0),
    };
  }).filter((c) => c.tit.length), [clientes, desde]);

  const porDoc = useMemo(() => linhas.filter((c) => {
    const n = c.cnpj.replace(/\D/g, "").length;
    return (tipoDoc === "todos" || (tipoDoc === "cnpj" ? n === 14 : n === 11))
      && (bloq === "todos" || (bloq === "sim" ? !!c.bloqueado : !c.bloqueado))
      && (aba === "todos" || unidadeDe(c) === aba)
      && (!grupo || (grupos[c.cnpj.replace(/\D/g, "")] ?? []).includes(grupo));
  }), [linhas, tipoDoc, grupo, grupos, bloq, aba]);

  // Grupos com inadimplentes (para a lista de grupos), do maior para o menor.
  const listaGrupos = useMemo(() => {
    const cont: Record<string, number> = {};
    for (const c of linhas) for (const g of grupos[c.cnpj.replace(/\D/g, "")] ?? []) cont[g] = (cont[g] ?? 0) + 1;
    return Object.entries(cont).sort((a, z) => z[1] - a[1] || a[0].localeCompare(z[0], "pt-BR"));
  }, [linhas, grupos]);

  const porFaixa = useMemo(() => Object.fromEntries(FAIXAS.map((f) => {
    const l = porDoc.filter((c) => c.maior >= f.de && c.maior <= f.ate);
    return [f.id, { qtd: l.length, valor: l.reduce((s, c) => s + c.atualizado, 0) }];
  })), [porDoc]);

  const visiveis = useMemo(() => {
    const f = FAIXAS.find((x) => x.id === faixa)!;
    const b = semAcento(busca.trim()), bd = busca.replace(/\D/g, "");
    return porDoc
      .filter((c) => c.maior >= f.de && c.maior <= f.ate)
      .filter((c) => !b || semAcento(c.razao).includes(b) || (bd.length >= 3 && (c.cnpj.includes(bd) || String(c.codigoempresa ?? "").startsWith(bd))))
      .sort((a, z) => ordem === "nome" ? a.razao.localeCompare(z.razao, "pt-BR") : ordem === "atraso" ? z.maior - a.maior : ordem === "qtd" ? z.tit.length - a.tit.length : z.atualizado - a.atualizado);
  }, [porDoc, faixa, busca, ordem]);

  const tot = useMemo(() => ({
    bloqueados: visiveis.filter((c) => c.bloqueado).length, clientes: visiveis.length, titulos: visiveis.reduce((s, c) => s + c.tit.length, 0),
    original: visiveis.reduce((s, c) => s + c.original, 0), atualizado: visiveis.reduce((s, c) => s + c.atualizado, 0),
    multa: visiveis.reduce((s, c) => s + c.multa, 0), juros: visiveis.reduce((s, c) => s + c.juros, 0),
  }), [visiveis]);

  function exportar() {
    const cab = ["Escritório", "Cód. empresa", "Razão social", "CNPJ/CPF", "Bloqueado", "Documento", "Descrição", "Competência", "Vencimento", "Dias de atraso", "Valor original", "Multa", "Juros", "Valor atualizado"];
    const v = (n: number) => n.toFixed(2).replace(".", ",");
    const linhasCsv = visiveis.flatMap((c) => c.tit.map((t) => [NOME_UNIDADE[unidadeDe(c)], c.codigoempresa ?? "", c.razao, doc(c.cnpj), c.bloqueado ? "Sim" : "Não", t.documento, t.descricao, t.competencia, dt(t.vencimento), t.dias_atraso, v(t.valor_original), v(t.multa ?? 0), v(t.juros ?? 0), v(t.valor_atualizado)]));
    const csv = [cab, ...linhasCsv].map((l) => l.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    a.download = `inadimplentes_${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  }

  const Card = ({ r, v, s, cor }: { r: string; v: string; s?: string; cor?: string }) => (
    <div style={{ border: "1px solid var(--border)", borderRadius: 10, padding: "10px 12px", minWidth: 0 }}>
      <div style={{ fontSize: 12, color: "var(--muted)" }}>{r}</div>
      <div style={{ fontSize: 20, fontWeight: 700, color: cor ?? "var(--text)" }}>{v}</div>
      {s && <div style={{ fontSize: 12, color: "var(--muted)" }}>{s}</div>}
    </div>
  );
  const corAtraso = (d: number) => (d > 180 ? "#b91c1c" : d > 90 ? "#e5484d" : d > 30 ? "#d97706" : "var(--text)");
  const th: React.CSSProperties = { padding: "8px 10px", borderBottom: "1px solid var(--border)", whiteSpace: "nowrap", textAlign: "left", cursor: "pointer" };

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", borderBottom: "1px solid var(--border)", paddingBottom: 8 }}>
        {ABAS.map((a) => <button key={a.id} className={aba === a.id ? "btn primary" : "btn"} onClick={() => trocarAba(a.id)}>{a.nome}</button>)}
      </div>
      {aba === "negocios" && desde && <div style={{ fontSize: 12, color: "var(--muted)" }}>PHD Negócios: mostrando vencimentos a partir de {dt(desde)} (antes disso o cadastro tinha cobranças de aluguel). Mude em "Vencimentos desde".</div>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
        <Card r="Clientes inadimplentes" v={String(tot.clientes)} s={`${tot.titulos} título(s) vencido(s) · ${tot.bloqueados} bloqueado(s) no Questor`} />
        <Card r="Valor original" v={brl(tot.original)} />
        <Card r="Multa" v={brl(tot.multa)} />
        <Card r="Juros" v={brl(tot.juros)} />
        <Card r="Valor com juros e multa" v={brl(tot.atualizado)} cor="#e5484d" />
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {FAIXAS.map((f) => (
          <button key={f.id} className={faixa === f.id ? "btn primary" : "btn"} onClick={() => setFaixa(f.id)}>
            {f.nome} <span style={{ opacity: 0.75, fontSize: 12 }}>· {porFaixa[f.id]?.qtd ?? 0}</span>
          </button>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <select className="search" style={{ flex: "0 0 auto" }} value={tipoDoc} onChange={(e) => setTipoDoc(e.target.value as Doc)}>
          <option value="todos">CNPJ e CPF</option>
          <option value="cnpj">Só CNPJ</option>
          <option value="cpf">Só CPF</option>
        </select>
        <select className="search" style={{ flex: "0 0 auto" }} value={bloq} onChange={(e) => setBloq(e.target.value as Bloq)}>
          <option value="todos">Bloqueados e não bloqueados</option>
          <option value="sim">Só bloqueados</option>
          <option value="nao">Só não bloqueados</option>
        </select>
        <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 12, color: "var(--muted)" }}>Vencimentos desde
          <input className="search" type="date" style={{ flex: "0 0 auto" }} value={desde} onChange={(e) => setDesde(e.target.value)} />
          {desde && <button className="btn" style={{ padding: "3px 10px", fontSize: 12 }} onClick={() => setDesde("")}>Todos</button>}
        </label>
        <span style={{ position: "relative", flex: "0 1 260px", minWidth: 0, display: "flex" }}>
          <input className="search" list="inad-lista-grupos" style={{ width: "100%", minWidth: 0 }} placeholder="Pesquisar grupo…" value={grupoBusca}
            title={gruposEm ? `Grupos importados em ${new Date(gruposEm).toLocaleDateString("pt-BR")}` : "Grupos ainda não importados"}
            onChange={(e) => {
              const v = e.target.value; setGrupoBusca(v);
              const exato = listaGrupos.find(([g]) => semAcento(g) === semAcento(v.replace(/\s*\(\d+\)$/, "")));
              setGrupo(exato ? exato[0] : "");
            }} />
          <datalist id="inad-lista-grupos">{listaGrupos.map(([g, n]) => <option key={g} value={g}>{`${n} inadimplente(s)`}</option>)}</datalist>
          {grupoBusca && <button type="button" className="btn" style={{ marginLeft: 4 }} title="Limpar grupo" onClick={() => { setGrupoBusca(""); setGrupo(""); }}>✕</button>}
        </span>
        <button className="btn" onClick={() => setEditGrupo("")}>+ Novo grupo</button>
        {grupo && <button className="btn" onClick={() => setEditGrupo(grupo)}>Editar grupo</button>}
        {grupo && (() => {
          const cods = [...new Set(visiveis.map((c) => c.codigoempresa).filter((x): x is number => !!x))];
          return cods.length > 0 && <>
          <button type="button" className="btn" title="Uma carta de cobrança para o grupo, com cada empresa e o total" onClick={() => setCarta({
            razao: `GRUPO ${grupo}`, qtd: visiveis.reduce((s, c) => s + c.tit.length, 0),
            original: visiveis.reduce((s, c) => s + c.original, 0), atualizado: visiveis.reduce((s, c) => s + c.atualizado, 0),
            empresas: visiveis.map((c) => ({ razao: c.razao, qtd: c.tit.length, original: c.original, atualizado: c.atualizado })),
          })}>Carta de cobrança do grupo</button>
          <a className="btn primary" title={`Abre o Termo de Confissão de Dívida com as ${cods.length} empresa(s) do grupo em débito já marcadas${cods.length < visiveis.length ? " (clientes sem código de empresa ficam de fora)" : ""}`} href={`/m/financeiro/confissao-divida?codigoempresas=${cods.join(",")}`}>Termo de confissão do grupo ({cods.length})</a></>;
        })()}
        {grupoBusca && !grupo && <span style={{ fontSize: 12, color: "var(--muted)" }}>Nenhum grupo com inadimplentes com esse nome.</span>}
        <input className="search" style={{ flex: "1 1 240px", minWidth: 0 }} placeholder="Buscar por nome, CNPJ ou código da empresa" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <button className="btn" disabled={carregando} onClick={() => void carregar()}>{carregando ? "Atualizando…" : "Atualizar"}</button>
        <button className="btn" disabled={!visiveis.length} onClick={exportar}>Exportar (Excel/CSV)</button>
        <label className="btn" style={{ cursor: "pointer" }} title="Planilha CSV com CNPJ/CPF;Grupo (exportada do CRM do Zen)">Atualizar grupos do Zen
          <input type="file" accept=".csv,.txt" style={{ display: "none" }} onChange={(e) => { const a = e.target.files?.[0]; e.target.value = ""; if (a) void importarGrupos(a); }} />
        </label>
      </div>
      {avisoGrupos && <div className="banner">{avisoGrupos}</div>}
      {erro && <div className="banner error">{erro}</div>}
      <div style={{ overflowX: "auto", border: "1px solid var(--border)", borderRadius: 10 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr style={{ color: "var(--muted)", fontSize: 12 }}>
              <th style={th} onClick={() => setOrdem("nome")}>Cliente {ordem === "nome" ? "▾" : ""}</th>
              <th style={th}>CNPJ/CPF</th>
              <th style={{ ...th, textAlign: "right" }} onClick={() => setOrdem("qtd")}>Títulos {ordem === "qtd" ? "▾" : ""}</th>
              <th style={{ ...th, textAlign: "right" }} onClick={() => setOrdem("atraso")}>Maior atraso {ordem === "atraso" ? "▾" : ""}</th>
              <th style={{ ...th, textAlign: "right" }}>Original</th>
              <th style={{ ...th, textAlign: "right" }} onClick={() => setOrdem("valor")}>Com juros {ordem === "valor" ? "▾" : ""}</th>
            </tr>
          </thead>
          <tbody>
            {visiveis.map((c) => (
              <Fragment key={chave(c)}>
                <tr onClick={() => setAberto(aberto === chave(c) ? null : chave(c))} style={{ cursor: "pointer", borderBottom: "1px solid var(--border)" }}>
                  <td style={{ padding: "7px 10px", minWidth: 220 }}>{aberto === chave(c) ? "▾ " : "▸ "}<b>{c.razao}</b>{c.codigoempresa ? <span style={{ color: "var(--muted)" }}> · {c.codigoempresa}</span> : null}
                    {(c.escritorio ?? 1) === 2 && <span style={{ marginLeft: 8, fontSize: 10, fontWeight: 700, color: "#fff", background: "#6366f1", borderRadius: 4, padding: "1px 6px", verticalAlign: "middle" }}>PHD NEGÓCIOS</span>}
                    {c.bloqueado && (
                      <span title={[`Bloqueado no Gerenciador do Questor${c.bloqueado_desde ? ` (última gravação ${dt(c.bloqueado_desde)}${c.bloqueado_por ? ` por ${c.bloqueado_por}` : ""})` : ""}`,
                        [...new Set((c.modulos_bloqueados ?? []).map((m) => m.nome))].join(", "), c.motivo ? `Motivo: ${c.motivo}` : ""].filter(Boolean).join("\n")}
                        style={{ marginLeft: 8, fontSize: 10, fontWeight: 700, color: "#fff", background: "#e5484d", borderRadius: 4, padding: "1px 6px", verticalAlign: "middle" }}>
                        BLOQUEADO{(c.modulos_bloqueados ?? []).some((m) => String(m.situacao) === "3") ? " · EM CANCELAMENTO" : ""}
                      </span>
                    )}
                    {(grupos[c.cnpj.replace(/\D/g, "")] ?? []).length > 0 && <div style={{ fontSize: 11, color: "var(--muted)", marginTop: 2 }}>{(grupos[c.cnpj.replace(/\D/g, "")] ?? []).join(" · ")}</div>}</td>
                  <td style={{ padding: "7px 10px", whiteSpace: "nowrap", color: "var(--muted)" }}>{doc(c.cnpj)}</td>
                  <td style={{ padding: "7px 10px", textAlign: "right" }}>{c.tit.length}</td>
                  <td style={{ padding: "7px 10px", textAlign: "right", whiteSpace: "nowrap", color: corAtraso(c.maior), fontWeight: 600 }}>{c.maior} dias</td>
                  <td style={{ padding: "7px 10px", textAlign: "right", whiteSpace: "nowrap" }}>{brl(c.original)}</td>
                  <td style={{ padding: "7px 10px", textAlign: "right", whiteSpace: "nowrap", fontWeight: 600 }}>{brl(c.atualizado)}</td>
                </tr>
                {aberto === chave(c) && (
                  <tr>
                    <td colSpan={6} style={{ padding: "6px 10px 12px 28px", background: "var(--surface-2, rgba(127,127,127,.06))" }}>
                      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                        <thead><tr style={{ color: "var(--muted)" }}>
                          {["Documento", "Descrição", "Competência", "Vencimento", "Atraso", "Original", "Multa", "Juros", "Atualizado"].map((h, i) => <th key={h} style={{ padding: "4px 6px", textAlign: i >= 4 ? "right" : "left", fontWeight: 500 }}>{h}</th>)}
                        </tr></thead>
                        <tbody>
                          {c.tit.map((t) => (
                            <tr key={t.id}>
                              <td style={{ padding: "3px 6px" }}>{t.documento}</td>
                              <td style={{ padding: "3px 6px" }}>{t.descricao}</td>
                              <td style={{ padding: "3px 6px" }}>{t.competencia.split("-").reverse().join("/")}</td>
                              <td style={{ padding: "3px 6px" }}>{dt(t.vencimento)}</td>
                              <td style={{ padding: "3px 6px", textAlign: "right", color: corAtraso(t.dias_atraso) }}>{t.dias_atraso} d</td>
                              <td style={{ padding: "3px 6px", textAlign: "right" }}>{brl(t.valor_original)}</td>
                              <td style={{ padding: "3px 6px", textAlign: "right" }}>{brl(t.multa ?? 0)}</td>
                              <td style={{ padding: "3px 6px", textAlign: "right" }}>{brl(t.juros ?? 0)}</td>
                              <td style={{ padding: "3px 6px", textAlign: "right" }}>{brl(t.valor_atualizado)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      {c.bloqueado && (
                        <div style={{ marginTop: 8, fontSize: 12, color: "#e5484d" }}>
                          Bloqueado no Questor: {[...new Set((c.modulos_bloqueados ?? []).map((m) => m.nome))].join(", ") || "—"}
                          {c.bloqueado_desde ? ` · última gravação em ${dt(c.bloqueado_desde)}` : ""}{c.bloqueado_por ? ` por ${c.bloqueado_por}` : ""}
                          {c.motivo ? <span style={{ color: "var(--muted)" }}> · Motivo: {c.motivo}</span> : null}
                        </div>
                      )}
                      <div style={{ marginTop: 8, display: "flex", gap: 8, flexWrap: "wrap" }}>
                        {c.tit.length >= 2 && <button type="button" className="btn" onClick={() => setCarta({ razao: c.razao, qtd: c.tit.length, original: c.original, atualizado: c.atualizado })}>Carta de cobrança</button>}
                        {c.codigoempresa
                          ? <><a className="btn" href={`/m/financeiro/confissao-divida?codigoempresa=${c.codigoempresa}`}>Termo de Confissão de Dívida →</a> <a className="btn" href={`/m/financeiro/distrato?codigoempresa=${c.codigoempresa}`}>Distrato →</a></>
                          : <span style={{ fontSize: 12, color: "var(--muted)" }}>Cliente sem empresa vinculada no Questor: escolha manualmente no Termo de Confissão.</span>}
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
            {!carregando && visiveis.length === 0 && <tr><td colSpan={6} style={{ padding: 16, textAlign: "center", color: "var(--muted)" }}>Nenhum cliente nesta faixa.</td></tr>}
            {carregando && !clientes.length && <tr><td colSpan={6} style={{ padding: 16, textAlign: "center", color: "var(--muted)" }}>Buscando no Questor…</td></tr>}
          </tbody>
        </table>
      </div>
      {carta && <Carta {...carta} fechar={() => setCarta(null)} />}
      {editGrupo !== null && (
        <GerenciarGrupo inicial={editGrupo} grupos={grupos} fechar={() => setEditGrupo(null)} mudou={carregarGrupos}
          todosGrupos={[...new Set(Object.values(grupos).flat())].sort((a, z) => a.localeCompare(z, "pt-BR"))}
          clientes={linhas.map((c) => ({ cnpj: c.cnpj, razao: c.razao, codigoempresa: c.codigoempresa }))} />
      )}
      <div style={{ fontSize: 12, color: "var(--muted)" }}>
        Fonte: Questor Financeiro (relatório Inadimplentes e Contas a Receber), juros e multa calculados até hoje{em ? ` · atualizado às ${new Date(em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : ""}.
      </div>
    </div>
  );
}
