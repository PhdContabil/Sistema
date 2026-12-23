"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import type { EmpresaCadastro } from "@/lib/questor";
import { formatCNPJ } from "@/lib/conciliacao";
import {
  competenciaValida, dataDeHoje, CUSTA_BOLETO_PADRAO, qtdBoletos, totalCustas, formatBRL, montarBlocosTermo, paraCentavos, pendenciasDoTermo,
  linhasValidas, podeGerarTermo,
  type Devedor, type EmpresaDoTermo, type EntradaTermo, type LinhaBoleto,
} from "@/lib/confissao-divida";
import { gerarPdfTermo, nomeArquivoTermo } from "./confissao-divida-pdf";

const LIMITE_LISTA = 100;

export interface DebitoEmpresa { qtd: number; original: number; atualizado: number }
interface SocioQ { nome: string; cpf: string; endereco: string }
export interface TermoSalvo { id: number; criado_em: string; criado_por: string; devedor_nome: string; total: number; pct: number; parcelas: number; empresas_qtd: number }
const brl = (v: number) => formatBRL(Math.round(v * 100));
const centavosTxt = (v: number) => v.toFixed(2).replace(".", ",");
// Títulos sem nota de serviço vêm como "Título a receber": no termo, honorário mensal.
const descDoTitulo = (d: string) => (!d || /^t[ií]tulo a receber$/i.test(d.trim()) ? "Mensalidade" : d.trim());

export default function ConfissaoDivida({
  empresas,
  debitos,
  erroServidor,
  inicial,
}: {
  empresas: EmpresaCadastro[];
  debitos: Record<number, DebitoEmpresa>;
  erroServidor: string | null;
  /** Empresa já selecionada ao abrir (vindo do Controle de Inadimplentes: ?codigoempresa=). */
  inicial?: number | null;
}) {
  const temDebitos = Object.keys(debitos).length > 0;
  const [soDebito, setSoDebito] = useState(temDebitos);
  const [comJuros, setComJuros] = useState(true);
  const [carregando, setCarregando] = useState<Record<number, boolean>>({ 2: true, 3: true, 4: true }); // abre só o passo 1 (Empresas)
  const [busca, setBusca] = useState("");
  const [escolhidas, setEscolhidas] = useState<EmpresaDoTermo[]>([]);
  const [pct, setPct] = useState("30");
  const [parcelas, setParcelas] = useState("10");
  const [devedor, setDevedor] = useState<Devedor>({ nome: "", nacionalidade: "", profissao: "", endereco: "" });
  // Sócios por empresa marcada: desmarcar a empresa tira os sócios dela da lista.
  const [sociosPor, setSociosPor] = useState<Record<number, SocioQ[]>>({});
  const marcadasRef = useRef<Set<number>>(new Set());
  const [devTocado, setDevTocado] = useState(false);
  const [testemunhas, setTestemunhas] = useState<[string, string]>(["Debora", "Kelly"]);
  const [dataIso, setDataIso] = useState(dataDeHoje());
  const [aviso, setAviso] = useState<string | null>(null);
  // Passos minimizáveis (triângulo no canto do título).
  const [fechado, setFechado] = useState<Record<number, boolean>>({});
  const alternarPasso = (k: number) => setFechado((f) => ({ ...f, [k]: !f[k] }));
  const [custaBoleto, setCustaBoleto] = useState(CUSTA_BOLETO_PADRAO);
  const [historico, setHistorico] = useState<Record<number, TermoSalvo[] | "carregando">>({});
  const [salvando, setSalvando] = useState(false);
  const seq = useRef(1);

  const novaLinha = (o: Partial<LinhaBoleto> = {}): LinhaBoleto => ({
    id: "l" + seq.current++, descricao: "Mensalidade", competencia: "", valor: "", ...o,
  });

  const marcadas = useMemo(() => new Set(escolhidas.map((e) => e.codigoempresa)), [escolhidas]);
  marcadasRef.current = marcadas;
  const socios = useMemo(() => {
    const out: SocioQ[] = [];
    for (const e of escolhidas) for (const s of sociosPor[e.codigoempresa] ?? []) if (!out.some((o) => o.nome === s.nome)) out.push(s);
    return out;
  }, [escolhidas, sociosPor]);
  // Sem nenhuma empresa marcada: limpa tudo o que veio da seleção anterior.
  useEffect(() => {
    if (escolhidas.length) return;
    setDevedor({ nome: "", nacionalidade: "", profissao: "", endereco: "" });
    setDevTocado(false); setSociosPor({}); setAviso(null);
    setTestemunhas(["Debora", "Kelly"]); setDataIso(dataDeHoje());
  }, [escolhidas.length]);
  // Devedor sempre com um sócio das empresas marcadas: se o nome sumiu da lista (empresa desmarcada) ou está vazio, usa o primeiro.
  useEffect(() => {
    if (!socios.length) return;
    setDevedor((d) => {
      const nomeVazio = !d.nome.trim();
      const eraSocioDeOutra = !socios.some((s) => s.nome === d.nome) && Object.values(sociosPor).flat().some((s) => s.nome === d.nome);
      if (!nomeVazio && !eraSocioDeOutra) return d;
      return { ...d, nome: socios[0].nome, endereco: socios[0].endereco };
    });
  }, [socios]); // eslint-disable-line react-hooks/exhaustive-deps

  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const qd = q.replace(/\D/g, "");
    return empresas.filter((e) => {
      if (soDebito && !debitos[e.codigoempresa]) return false;
      if (!q) return true;
      return (
        (e.nome ?? "").toLowerCase().includes(q) ||
        String(e.codigoempresa).includes(q) ||
        (qd.length > 0 && (e.cnpj ?? "").replace(/\D/g, "").includes(qd))
      );
    });
  }, [empresas, busca, soDebito, debitos]);

  const entrada: EntradaTermo = {
    empresas: escolhidas,
    pct: Number(pct) || 0,
    parcelas: Number(parcelas) || 1,
    devedor,
    testemunhas,
    dataIso,
    custaBoleto,
  };
  const { blocos, acordo } = useMemo(() => montarBlocosTermo(entrada), [escolhidas, pct, parcelas, devedor, testemunhas, dataIso, custaBoleto]); // eslint-disable-line react-hooks/exhaustive-deps
  const pendencias = pendenciasDoTermo(entrada);
  const podeGerar = podeGerarTermo(entrada);

  async function sugerirDevedor(cod: number) {
    try {
      const r = await fetch(`/api/financeiro/confissao-divida/devedor?codigoempresa=${cod}`);
      const j = await r.json();
      if (!r.ok) return;
      // Junta os sócios de todas as empresas marcadas (sem repetir) e, se o nome ainda estiver vazio, sugere o primeiro.
      if (!marcadasRef.current.has(cod)) return; // empresa já desmarcada enquanto buscava
      setSociosPor((m) => ({ ...m, [cod]: (j.socios ?? []) as SocioQ[] }));
    } catch { /* sem sugestão: a pessoa digita */ }
  }

  function alternar(e: EmpresaCadastro) {
    setAviso(null);
    if (marcadas.has(e.codigoempresa)) {
      setEscolhidas((l) => l.filter((x) => x.codigoempresa !== e.codigoempresa));
      // Mantém os sócios guardados só para saber que o devedor era desta empresa; a lista já não os mostra.
      return;
    }
    const primeira = escolhidas.length === 0;
    setEscolhidas((l) => [...l, { codigoempresa: e.codigoempresa, nome: e.nome ?? `Empresa ${e.codigoempresa}`, cnpj: e.cnpj, linhas: [novaLinha()] }]);
    void sugerirDevedor(e.codigoempresa);
    void carregarTitulos(e.codigoempresa);
    void carregarHistorico(e.codigoempresa);
  }

  // Abre com a empresa já escolhida (link do Controle de Inadimplentes).
  const jaAbriu = useRef(false);
  useEffect(() => {
    if (jaAbriu.current || !inicial) return;
    jaAbriu.current = true;
    const e = empresas.find((x) => x.codigoempresa === inicial);
    if (!e) { setAviso(`Empresa ${inicial} não encontrada no Questor.`); return; }
    setSoDebito(false);
    setBusca(e.nome ?? String(e.codigoempresa));
    alternar(e);
  }, [inicial, empresas]); // eslint-disable-line react-hooks/exhaustive-deps

  async function carregarHistorico(cod: number) {
    setHistorico((h) => ({ ...h, [cod]: "carregando" }));
    try {
      const r = await fetch(`/api/financeiro/confissao-divida/historico?codigoempresa=${cod}`);
      const j = await r.json();
      setHistorico((h) => ({ ...h, [cod]: r.ok ? (j.termos ?? []) : [] }));
    } catch { setHistorico((h) => ({ ...h, [cod]: [] })); }
  }

  async function baixarDeNovo(id: number) {
    const r = await fetch(`/api/financeiro/confissao-divida/historico?id=${id}`);
    const j = await r.json();
    if (!r.ok || !j.termo) { setAviso(j.error || "Não achei esse termo."); return; }
    gerarPdfTermo(j.termo.blocos).save(nomeArquivoTermo(j.termo.devedor_nome, j.termo.data_termo));
  }

  /** Boletos em aberto do Questor (mesmo cálculo do relatório Inadimplentes e Contas a Receber). */
  async function carregarTitulos(cod: number) {
    setCarregando((c) => ({ ...c, [cod]: true }));
    try {
      const r = await fetch(`/api/financeiro/confissao-divida/titulos?codigoempresa=${cod}`);
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Falha ao buscar os boletos.");
      const ts = (j.titulos ?? []) as { descricao: string; competencia: string; documento: string; vencimento: string; valor_original: number; valor_atualizado: number }[];
      if (ts.length === 0) return;
      mexer(cod, () => ts.map((t) => novaLinha({
        descricao: descDoTitulo(t.descricao), competencia: t.competencia,
        valor: centavosTxt(comJuros ? t.valor_atualizado : t.valor_original),
        orig: centavosTxt(t.valor_original), atual: centavosTxt(t.valor_atualizado),
        doc: `${t.documento} · venc. ${t.vencimento.split("-").reverse().join("/")}`,
      })));
    } catch (x) {
      setAviso(`${x instanceof Error ? x.message : "Falha ao buscar os boletos."} Digite os boletos manualmente.`);
    } finally {
      setCarregando((c) => ({ ...c, [cod]: false }));
    }
  }

  function trocarJuros(v: boolean) {
    setComJuros(v);
    setEscolhidas((l) => l.map((x) => ({ ...x, linhas: x.linhas.map((ln) => (ln.orig && ln.atual ? { ...ln, valor: v ? ln.atual : ln.orig } : ln)) })));
  }

  const mexer = (cod: number, f: (ls: LinhaBoleto[]) => LinhaBoleto[]) =>
    setEscolhidas((l) => l.map((x) => (x.codigoempresa === cod ? { ...x, linhas: f(x.linhas) } : x)));

  function gerarMeses(cod: number, de: string, ate: string, valor: string, descricao: string) {
    if (!competenciaValida(de) || !competenciaValida(ate) || ate < de || !paraCentavos(valor)) {
      setAviso("Para gerar os meses, informe De, Até (AAAA-MM) e um valor mensal maior que zero.");
      return false;
    }
    setAviso(null);
    mexer(cod, (ls) => {
      const base = ls.filter((l) => l.competencia || l.valor);
      let a = Number(de.slice(0, 4)), m = Number(de.slice(5, 7));
      const fim = Number(ate.slice(0, 4)) * 12 + Number(ate.slice(5, 7));
      const novas: LinhaBoleto[] = [];
      while (a * 12 + m <= fim && novas.length < 60) {
        novas.push(novaLinha({ descricao: descricao.trim() || "Mensalidade", competencia: `${a}-${String(m).padStart(2, "0")}`, valor }));
        m++; if (m > 12) { m = 1; a++; }
      }
      return [...base, ...novas];
    });
    return true;
  }

  async function baixarPdf() {
    if (!podeGerar || salvando) return;
    setSalvando(true);
    try {
      // Histórico: grava o termo (empresas, boletos, acordo e o texto exato) antes de baixar.
      const r = await fetch("/api/financeiro/confissao-divida/historico", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          empresas: escolhidas.map((e) => ({ codigoempresa: e.codigoempresa, nome: e.nome, cnpj: e.cnpj, linhas: linhasValidas(e.linhas) })),
          devedor, testemunhas, data_termo: dataIso, pct: acordo.pct, parcelas: acordo.parcelas,
          total: acordo.total / 100, custas: totalCustas(entrada) / 100, custa_boleto: paraCentavos(custaBoleto) / 100,
          com_juros: comJuros, blocos,
        }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setAviso(`${j.error || "Falha ao gravar o histórico."} O PDF não foi gerado.`); return; }
      gerarPdfTermo(blocos).save(nomeArquivoTermo(devedor.nome, dataIso));
      for (const e of escolhidas) void carregarHistorico(e.codigoempresa);
    } finally { setSalvando(false); }
  }

  const campoDev = (k: keyof Devedor) => (v: string) => { setDevTocado(true); setDevedor((d) => ({ ...d, [k]: v })); };

  return (
    <>
      {erroServidor && <div className="banner error">{erroServidor}</div>}
      <div className="banner">
        Ao marcar uma empresa, os boletos em aberto vêm do Questor Financeiro, com o mesmo cálculo do relatório
        <b>Inadimplentes e Contas a Receber</b> (juros e multa até hoje). Dá para editar, remover ou incluir boletos.
      </div>

      <div className="cd-grid">
        <div className="cd-passos">
          <section className="cd-passo">
            <h2 style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }} onClick={() => alternarPasso(1)} title={fechado[1] ? "Mostrar" : "Minimizar"}><span className="cd-n">1</span>Empresas{fechado[1] && <span style={{ fontSize: 12, fontWeight: 400, color: "var(--muted)", marginLeft: 6, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{`${escolhidas.length} selecionada(s)`}</span>}<span aria-hidden style={{ marginLeft: "auto", fontSize: 13, color: "var(--muted)", transition: "transform .15s", display: "inline-block", transform: fechado[1] ? "rotate(-90deg)" : "none" }}>▼</span></h2>
            {!fechado[1] && (<>
            <p className="cd-dica">Todas as empresas do cadastro do Questor. Marque quem entra no termo.</p>
            <input className="search" style={{ width: "100%" }} type="search" placeholder="Buscar por nome, CNPJ ou código" value={busca} onChange={(e) => setBusca(e.target.value)} />
            {temDebitos && (
              <label className="cd-dica" style={{ display: "flex", gap: 6, alignItems: "center", margin: "6px 0 0" }}>
                <input type="checkbox" checked={soDebito} onChange={(e) => setSoDebito(e.target.checked)} />
                Só empresas com boletos em aberto ({Object.keys(debitos).length})
              </label>
            )}
            <div className="cd-contagem">
              {escolhidas.length > 0 && <>{escolhidas.length} {escolhidas.length === 1 ? "selecionada" : "selecionadas"} · </>}
              {lista.length} {lista.length === 1 ? "empresa" : "empresas"}
              {escolhidas.length > 0 && <button type="button" className="cd-link" onClick={() => setEscolhidas([])}>Limpar seleção</button>}
            </div>
            <div className="cd-lista">
              {lista.slice(0, LIMITE_LISTA).map((e) => (
                <label key={e.codigoempresa} className={"cd-empresa" + (marcadas.has(e.codigoempresa) ? " on" : "")}>
                  <input type="checkbox" checked={marcadas.has(e.codigoempresa)} onChange={() => alternar(e)} />
                  <span>
                    <span className="cd-nome">{e.nome ?? `Empresa ${e.codigoempresa}`}{!e.ativa && <span className="cd-tag">encerrada</span>}</span>
                    <span className="cd-cnpj mono">{e.cnpj ? formatCNPJ(e.cnpj) : "sem CNPJ"} · cód. {e.codigoempresa}
                      {debitos[e.codigoempresa] && <> · {debitos[e.codigoempresa].qtd} em aberto · {brl(comJuros ? debitos[e.codigoempresa].atualizado : debitos[e.codigoempresa].original)}</>}</span>
                  </span>
                </label>
              ))}
              {lista.length === 0 && <div className="cd-vazio">Nenhuma empresa encontrada.</div>}
              {lista.length > LIMITE_LISTA && <div className="cd-vazio">Mostrando {LIMITE_LISTA} de {lista.length}. Refine a busca.</div>}
            </div>
            </>)}
          </section>

          <section className="cd-passo">
            <h2 style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }} onClick={() => alternarPasso(2)} title={fechado[2] ? "Mostrar" : "Minimizar"}><span className="cd-n">2</span>Boletos em aberto{fechado[2] && <span style={{ fontSize: 12, fontWeight: 400, color: "var(--muted)", marginLeft: 6, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{""}</span>}<span aria-hidden style={{ marginLeft: "auto", fontSize: 13, color: "var(--muted)", transition: "transform .15s", display: "inline-block", transform: fechado[2] ? "rotate(-90deg)" : "none" }}>▼</span></h2>
            {!fechado[2] && (<>
            <p className="cd-dica">Preenchidos pelo Questor ao marcar a empresa. Linhas incompletas ficam fora do termo.</p>
            <div className="cd-duas" style={{ marginBottom: 8 }}>
              <label className="cd-dica" style={{ display: "flex", gap: 6, alignItems: "center", margin: 0 }}>
                <input type="radio" checked={comJuros} onChange={() => trocarJuros(true)} /> Com juros e multa (até hoje)
              </label>
              <label className="cd-dica" style={{ display: "flex", gap: 6, alignItems: "center", margin: 0 }}>
                <input type="radio" checked={!comJuros} onChange={() => trocarJuros(false)} /> Só o valor original
              </label>
            </div>
            <label className="cd-campo" style={{ marginBottom: 8 }}>
              Custas bancárias por boleto – geração/baixa (R$) *
              <input className="search" inputMode="decimal" required placeholder="11,00" value={custaBoleto}
                aria-invalid={!paraCentavos(custaBoleto)} onChange={(e) => setCustaBoleto(e.target.value)} />
              <span className="cd-dica" style={{ margin: "2px 0 0" }}>
                Obrigatório. Somado ao termo: {qtdBoletos(escolhidas)} {qtdBoletos(escolhidas) === 1 ? "boleto" : "boletos"} × {formatBRL(paraCentavos(custaBoleto))} = <b>{formatBRL(totalCustas(entrada))}</b>
              </span>
            </label>
            {aviso && <div className="banner error">{aviso}</div>}
            {escolhidas.length === 0 && <div className="cd-vazio">Marque uma empresa no passo 1 para digitar os boletos.</div>}
            {escolhidas.map((emp) => (
              <BlocoEmpresa key={emp.codigoempresa} emp={emp} carregando={!!carregando[emp.codigoempresa]}
                historico={historico[emp.codigoempresa]} onBaixarDeNovo={baixarDeNovo}
                onAdd={() => mexer(emp.codigoempresa, (ls) => [...ls, novaLinha()])}
                onDel={(id) => mexer(emp.codigoempresa, (ls) => { const r = ls.filter((l) => l.id !== id); return r.length ? r : [novaLinha()]; })}
                onEdit={(id, campo, v) => mexer(emp.codigoempresa, (ls) => ls.map((l) => (l.id === id ? { ...l, [campo]: v } : l)))}
                onGerar={(de, ate, valor, desc) => gerarMeses(emp.codigoempresa, de, ate, valor, desc)} />
            ))}
            </>)}
          </section>

          <section className="cd-passo">
            <h2 style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }} onClick={() => alternarPasso(3)} title={fechado[3] ? "Mostrar" : "Minimizar"}><span className="cd-n">3</span>Acordo de dívidas{fechado[3] && <span style={{ fontSize: 12, fontWeight: 400, color: "var(--muted)", marginLeft: 6, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{acordo ? `${acordo.pct}% + ${acordo.parcelas}x` : ""}</span>}<span aria-hidden style={{ marginLeft: "auto", fontSize: 13, color: "var(--muted)", transition: "transform .15s", display: "inline-block", transform: fechado[3] ? "rotate(-90deg)" : "none" }}>▼</span></h2>
            {!fechado[3] && (<>
            <p className="cd-dica">Entrada e parcelas recalculam o termo na hora.</p>
            <div className="cd-duas">
              <label className="cd-campo">Entrada (%)<input className="search" type="number" min={0} max={100} step={1} value={pct} onChange={(e) => setPct(e.target.value)} /></label>
              <label className="cd-campo">Nº de parcelas<input className="search" type="number" min={1} max={60} step={1} value={parcelas} onChange={(e) => setParcelas(e.target.value)} /></label>
            </div>
            <div className="cd-resumo">
              <div className="card ok"><div className="k">Total da dívida</div><div className="v">{formatBRL(acordo.total)}</div></div>
              <div className="card"><div className="k">Entrada ({acordo.pct}%)</div><div className="v">{formatBRL(acordo.entrada)}</div></div>
              <div className="card"><div className="k">{acordo.parcelas}x de</div><div className="v">{formatBRL(acordo.parcela)}</div></div>
            </div>
            {acordo.parcelas > 1 && acordo.ultima !== acordo.parcela && (
              <div className="cd-dica" style={{ margin: "8px 0 0" }}>Arredondamento: a última parcela fica em {formatBRL(acordo.ultima)} para fechar o saldo exato.</div>
            )}
            </>)}
          </section>

          <section className="cd-passo">
            <h2 style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }} onClick={() => alternarPasso(4)} title={fechado[4] ? "Mostrar" : "Minimizar"}><span className="cd-n">4</span>Devedor, testemunhas e data{fechado[4] && <span style={{ fontSize: 12, fontWeight: 400, color: "var(--muted)", marginLeft: 6, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{devedor.nome}</span>}<span aria-hidden style={{ marginLeft: "auto", fontSize: 13, color: "var(--muted)", transition: "transform .15s", display: "inline-block", transform: fechado[4] ? "rotate(-90deg)" : "none" }}>▼</span></h2>
            {!fechado[4] && (<>
            <p className="cd-dica">O devedor é sugerido pelo primeiro sócio da primeira empresa marcada{socios.length > 1 ? "; como há mais de um sócio, escolha abaixo qual usar" : ""}. Confira o endereço e preencha nacionalidade e profissão.</p>
            <div className="cd-pilha">
              {socios.length > 0 && (
                <label className="cd-campo">Sócio (puxa nome e endereço do Questor)
                  <select className="search" value={socios.findIndex((x) => x.nome === devedor.nome)} onChange={(e) => { const s = socios[Number(e.target.value)]; if (s) { setDevTocado(true); setDevedor((d) => ({ ...d, nome: s.nome, endereco: s.endereco || d.endereco })); } }}>
                    {socios.findIndex((x) => x.nome === devedor.nome) < 0 && <option value={-1}>(digitado)</option>}
                    {socios.map((x, i) => <option key={i} value={i}>{x.nome}{x.cpf ? ` · CPF ${x.cpf}` : ""}</option>)}
                  </select>
                </label>
              )}
              <label className="cd-campo">Nome do devedor<input className="search" value={devedor.nome} onChange={(e) => campoDev("nome")(e.target.value)} /></label>
              <div className="cd-duas">
                <label className="cd-campo">Nacionalidade<input className="search" placeholder="brasileiro(a)" value={devedor.nacionalidade} onChange={(e) => campoDev("nacionalidade")(e.target.value)} /></label>
                <label className="cd-campo">Profissão<input className="search" value={devedor.profissao} onChange={(e) => campoDev("profissao")(e.target.value)} /></label>
              </div>
              <label className="cd-campo">Endereço completo<input className="search" value={devedor.endereco} onChange={(e) => campoDev("endereco")(e.target.value)} /></label>
              <div className="cd-duas">
                <label className="cd-campo">Testemunha 1<input className="search" value={testemunhas[0]} onChange={(e) => setTestemunhas([e.target.value, testemunhas[1]])} /></label>
                <label className="cd-campo">Testemunha 2<input className="search" value={testemunhas[1]} onChange={(e) => setTestemunhas([testemunhas[0], e.target.value])} /></label>
              </div>
              <label className="cd-campo">Data do termo (padrão: hoje)<input className="search" type="date" value={dataIso} onChange={(e) => setDataIso(e.target.value || dataDeHoje())} /></label>
            </div>
            </>)}
          </section>
        </div>

        <aside className="cd-previa">
          <div className="cd-previa-topo">
            <span className="cd-dica" style={{ margin: 0 }}>Prévia do documento{escolhidas.length > 0 ? ` · ${escolhidas.length} ${escolhidas.length === 1 ? "empresa" : "empresas"}` : ""}</span>
            <button type="button" className="btn primary" disabled={!podeGerar || salvando} onClick={() => void baixarPdf()}>{salvando ? "Gravando…" : "Baixar PDF"}</button>
          </div>
          {pendencias.length > 0 && (
            <div className="banner">
              Antes de gerar o PDF:
              <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>{pendencias.map((p) => <li key={p}>{p}</li>)}</ul>
            </div>
          )}
          <div className="cd-caixa">
            <article className="cd-folha">
              {escolhidas.length === 0 ? (
                <p className="cd-folha-vazia">Marque as empresas do termo no passo 1.<br />O contrato aparece aqui.</p>
              ) : blocos.map((b, i) => {
                switch (b.t) {
                  case "title": return <h1 key={i}>{b.text}</h1>;
                  case "p": return <p key={i}>{b.text}</p>;
                  case "co": return <div key={i} className="co">• {b.text}</div>;
                  case "li": return <div key={i} className="li">{b.text}</div>;
                  case "tot": return <div key={i} className="tot">• {b.text}</div>;
                  case "dt": return <p key={i} className="dt">{b.text}</p>;
                  case "sign": return <div key={i} className="sign"><div>{b.l}</div><div>{b.r}</div></div>;
                }
              })}
            </article>
          </div>
        </aside>
      </div>
    </>
  );
}

function BlocoEmpresa({
  emp, carregando, historico, onBaixarDeNovo, onAdd, onDel, onEdit, onGerar,
}: {
  emp: EmpresaDoTermo;
  carregando: boolean;
  historico?: TermoSalvo[] | "carregando";
  onBaixarDeNovo: (id: number) => void;
  onAdd: () => void;
  onDel: (id: string) => void;
  onEdit: (id: string, campo: "descricao" | "competencia" | "valor", v: string) => void;
  onGerar: (de: string, ate: string, valor: string, desc: string) => boolean;
}) {
  const [de, setDe] = useState("");
  const [ate, setAte] = useState("");
  const [valor, setValor] = useState("");
  const [desc, setDesc] = useState("Mensalidade");
  const subtotal = linhasValidas(emp.linhas).reduce((s, l) => s + paraCentavos(l.valor), 0);

  return (
    <div className="cd-emp">
      <div className="cd-emp-topo"><h3>{emp.nome}</h3><span className="cd-sub">{carregando ? "buscando boletos…" : formatBRL(subtotal)}</span></div>
      <div className="table-wrap" style={{ boxShadow: "none" }}>
        <table className="cd-tab">
          <thead><tr><th>Descrição</th><th>Competência</th><th style={{ textAlign: "right" }}>Valor (R$)</th><th /></tr></thead>
          <tbody>
            {emp.linhas.map((l) => (
              <tr key={l.id}>
                <td><input className="search" value={l.descricao} onChange={(e) => onEdit(l.id, "descricao", e.target.value)} aria-label="Descrição" />
                  {l.doc && <div className="cd-dica mono" style={{ margin: "2px 0 0", fontSize: 11 }}>{l.doc}</div>}</td>
                <td><input className="search" type="month" value={l.competencia} onChange={(e) => onEdit(l.id, "competencia", e.target.value)} aria-label="Competência" /></td>
                <td><input className="search" style={{ textAlign: "right" }} inputMode="decimal" placeholder="0,00" value={l.valor}
                  aria-invalid={!!l.valor && !paraCentavos(l.valor)} onChange={(e) => onEdit(l.id, "valor", e.target.value)} aria-label="Valor" />
                  {l.orig && l.atual && l.orig !== l.atual && <div className="cd-dica mono" style={{ margin: "2px 0 0", fontSize: 11, textAlign: "right" }}>original {l.orig}</div>}</td>
                <td><button type="button" className="btn-remover" onClick={() => onDel(l.id)} aria-label="Remover linha">✕</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <button type="button" className="cd-link" onClick={onAdd}>+ Adicionar boleto</button>
      <details className="cd-gerar">
        <summary>Termos já gerados {historico === "carregando" ? "(carregando…)" : `(${historico?.length ?? 0})`}</summary>
        {Array.isArray(historico) && historico.length === 0 && <div className="cd-dica" style={{ margin: "4px 0" }}>Nenhum termo gerado para esta empresa.</div>}
        {Array.isArray(historico) && historico.map((t) => (
          <div key={t.id} className="cd-dica" style={{ display: "flex", justifyContent: "space-between", gap: 8, margin: "4px 0" }}>
            <span>
              {new Date(t.criado_em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })} · {formatBRL(Math.round(Number(t.total) * 100))}
              {" "}· {t.pct}% + {t.parcelas}x · devedor {t.devedor_nome}{t.empresas_qtd > 1 ? ` · ${t.empresas_qtd} empresas` : ""} · por {t.criado_por?.split("@")[0]}
            </span>
            <button type="button" className="cd-link" onClick={() => onBaixarDeNovo(t.id)}>Baixar de novo</button>
          </div>
        ))}
      </details>
      <details className="cd-gerar">
        <summary>Gerar vários meses de uma vez</summary>
        <div className="cd-gerar-campos">
          <label className="cd-campo">De<input className="search" type="month" value={de} onChange={(e) => setDe(e.target.value)} /></label>
          <label className="cd-campo">Até<input className="search" type="month" value={ate} onChange={(e) => setAte(e.target.value)} /></label>
          <label className="cd-campo">Valor mensal<input className="search" inputMode="decimal" placeholder="0,00" value={valor} onChange={(e) => setValor(e.target.value)} /></label>
          <label className="cd-campo">Descrição<input className="search" value={desc} onChange={(e) => setDesc(e.target.value)} /></label>
          <button type="button" className="btn" onClick={() => { if (onGerar(de, ate, valor, desc)) { setDe(""); setAte(""); setValor(""); } }}>Gerar meses</button>
        </div>
      </details>
    </div>
  );
}
