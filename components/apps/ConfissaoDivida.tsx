"use client";

import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { EmpresaCadastro } from "@/lib/questor";
import { formatCNPJ } from "@/lib/conciliacao";
import {
  competenciaValida, dataDeHoje, CUSTA_BOLETO_PADRAO, qtdBoletos, totalCustas, formatBRL, montarBlocosTermo, paraCentavos, pendenciasDoTermo,
  linhasValidas, podeGerarTermo, sugerirSocio,
  type SocioDevedor, type SociosDaEmpresa, type Devedor, type EmpresaDoTermo, type EntradaTermo, type LinhaBoleto,
} from "@/lib/confissao-divida";
import { gerarPdfTermo, nomeArquivoTermo } from "./confissao-divida-pdf";

const LIMITE_LISTA = 100;

export interface DebitoEmpresa { qtd: number; original: number; atualizado: number }
const DEVEDOR_VAZIO: Devedor = { nome: "", nacionalidade: "", profissao: "", endereco: "" };
type Situacao = "todas" | "ativas" | "baixadas";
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
  /** Empresas já selecionadas ao abrir (Controle de Inadimplentes: ?codigoempresa= ou ?codigoempresas=1,2,3 de um grupo). */
  inicial?: number[] | null;
}) {
  const temDebitos = Object.keys(debitos).length > 0;
  const [soDebito, setSoDebito] = useState(temDebitos);
  const [comJuros, setComJuros] = useState(true);
  const [carregando, setCarregando] = useState<Record<number, boolean>>({});
  const [busca, setBusca] = useState("");
  const [escolhidas, setEscolhidas] = useState<EmpresaDoTermo[]>([]);
  const [pct, setPct] = useState("30");
  const [parcelas, setParcelas] = useState("10");
  const [situacao, setSituacao] = useState<Situacao>("todas");
  const [abertos, setAbertos] = useState<Record<number, boolean>>({ 1: true, 2: false, 3: false, 4: false }); // abre só Empresas
  const alternarPasso = (n: number) => setAbertos((a) => ({ ...a, [n]: !a[n] }));
  const [devedor, setDevedor] = useState<Devedor>(DEVEDOR_VAZIO);
  // Sócios guardados por empresa: a lista da tela sai sempre das empresas marcadas agora.
  const [sociosPor, setSociosPor] = useState<Record<number, SociosDaEmpresa | undefined>>({});
  // De qual empresa veio o devedor (indice null = digitado). Se ela sai do termo, o devedor sai junto.
  const [origemDev, setOrigemDev] = useState<{ cod: number; indice: number | null } | null>(null);
  const [testemunhas, setTestemunhas] = useState<[string, string]>(["Debora", "Kelly"]);
  const [dataIso, setDataIso] = useState(dataDeHoje());
  const [aviso, setAviso] = useState<string | null>(null);
  const [custaBoleto, setCustaBoleto] = useState(CUSTA_BOLETO_PADRAO);
  const [historico, setHistorico] = useState<Record<number, TermoSalvo[] | "carregando">>({});
  const [salvando, setSalvando] = useState(false);
  const seq = useRef(1);

  const novaLinha = (o: Partial<LinhaBoleto> = {}): LinhaBoleto => ({
    id: "l" + seq.current++, descricao: "Mensalidade", competencia: "", valor: "", ...o,
  });

  const marcadas = useMemo(() => new Set(escolhidas.map((e) => e.codigoempresa)), [escolhidas]);

  const base = useMemo(() => empresas.filter((e) => !soDebito || !!debitos[e.codigoempresa]), [empresas, soDebito, debitos]);
  const comDebito = useMemo(() => empresas.filter((e) => debitos[e.codigoempresa]).length, [empresas, debitos]);
  const ativasQtd = base.filter((e) => e.ativa).length;

  const lista = useMemo(() => {
    const q = busca.trim().toLowerCase();
    const qd = q.replace(/\D/g, "");
    return base.filter((e) => {
      if (situacao !== "todas" && !!e.ativa !== (situacao === "ativas")) return false;
      if (!q) return true;
      return (
        (e.nome ?? "").toLowerCase().includes(q) ||
        String(e.codigoempresa).includes(q) ||
        (qd.length > 0 && (e.cnpj ?? "").replace(/\D/g, "").includes(qd))
      );
    });
  }, [base, busca, situacao]);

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

  async function carregarSocios(cod: number) {
    setSociosPor((m) => ({ ...m, [cod]: "carregando" }));
    try {
      const r = await fetch(`/api/financeiro/confissao-divida/devedor?codigoempresa=${cod}`);
      const j = await r.json();
      setSociosPor((m) => ({ ...m, [cod]: r.ok ? ((j.socios ?? []) as SocioDevedor[]) : "erro" }));
    } catch { setSociosPor((m) => ({ ...m, [cod]: "erro" })); }
  }

  /** Troca a pessoa inteira: nada do devedor anterior (endereço, profissão…) passa para o novo. */
  function usarSocio(cod: number, indice: number, s: SocioDevedor) {
    setOrigemDev({ cod, indice });
    setDevedor({ ...DEVEDOR_VAZIO, nome: s.nome, endereco: s.endereco });
  }

  // Mudou a seleção: descarta o devedor de empresa que saiu do termo e sugere um das que ficaram.
  useEffect(() => {
    const ordem = escolhidas.map((e) => e.codigoempresa);
    if (origemDev && ordem.includes(origemDev.cod)) return;
    const s = sugerirSocio(ordem, sociosPor);
    if (s) usarSocio(s.cod, s.indice, s.socio);
    else if (origemDev) { setOrigemDev(null); setDevedor(DEVEDOR_VAZIO); }
  }, [escolhidas, sociosPor, origemDev]);

  // Nenhuma empresa marcada: limpeza total do que veio da seleção anterior.
  useEffect(() => {
    if (escolhidas.length) return;
    setOrigemDev(null); setDevedor(DEVEDOR_VAZIO); setSociosPor({}); setAviso(null);
    setTestemunhas(["Debora", "Kelly"]); setDataIso(dataDeHoje());
  }, [escolhidas.length]);

  function alternar(e: EmpresaCadastro) {
    setAviso(null);
    if (marcadas.has(e.codigoempresa)) {
      setEscolhidas((l) => l.filter((x) => x.codigoempresa !== e.codigoempresa));
      return;
    }
    setEscolhidas((l) => [...l, { codigoempresa: e.codigoempresa, nome: e.nome ?? `Empresa ${e.codigoempresa}`, cnpj: e.cnpj, linhas: [novaLinha()] }]);
    void carregarSocios(e.codigoempresa);
    void carregarTitulos(e.codigoempresa);
    void carregarHistorico(e.codigoempresa);
  }

  // Abre com a empresa já escolhida (link do Controle de Inadimplentes).
  const jaAbriu = useRef(false);
  useEffect(() => {
    if (jaAbriu.current || !inicial?.length) return;
    jaAbriu.current = true;
    const achadas = inicial.map((c) => empresas.find((x) => x.codigoempresa === c)).filter((x): x is EmpresaCadastro => !!x);
    const faltam = inicial.filter((c) => !empresas.some((x) => x.codigoempresa === c));
    if (!achadas.length) { setAviso(`Empresa(s) ${faltam.join(", ")} não encontrada(s) no Questor.`); return; }
    setSoDebito(false);
    if (achadas.length === 1) setBusca(achadas[0].nome ?? String(achadas[0].codigoempresa));
    for (const e of achadas) alternar(e);
    if (faltam.length) setAviso(`Empresa(s) ${faltam.join(", ")} não encontrada(s) no Questor.`);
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

  const campoDev = (k: keyof Devedor) => (v: string) => {
    if (escolhidas.length > 0) {
      const cod = origemDev?.cod ?? escolhidas[0].codigoempresa;
      if (!origemDev || k === "nome") setOrigemDev({ cod, indice: null });
    }
    setDevedor((d) => ({ ...d, [k]: v }));
  };
  const carregandoSocios = escolhidas.some((e) => sociosPor[e.codigoempresa] === "carregando");
  const haSocios = escolhidas.some((e) => { const x = sociosPor[e.codigoempresa]; return Array.isArray(x) && x.length > 0; });

  return (
    <>
      {erroServidor && <div className="banner error">{erroServidor}</div>}
      <div className="banner">
        Ao marcar uma empresa, os boletos em aberto vêm do Questor Financeiro, com o mesmo cálculo do relatório{" "}
        <b>Inadimplentes e Contas a Receber</b> (juros e multa até hoje). Dá para editar, remover ou incluir boletos.
      </div>

      <div className="cd-grid">
        <div className="cd-passos">
          {aviso && <div className="banner error" style={{ margin: 0 }}>{aviso}</div>}
          <Passo n={1} titulo="Empresas" aberto={abertos[1]} onAlternar={() => alternarPasso(1)} resumo={escolhidas.length ? `${escolhidas.length} ${escolhidas.length === 1 ? "selecionada" : "selecionadas"}` : "nenhuma"}>
            <p className="cd-dica">Todas as empresas do cadastro do Questor. Marque quem entra no termo.</p>
            <input className="search" style={{ width: "100%" }} type="search" placeholder="Buscar por nome, CNPJ ou código" value={busca} onChange={(e) => setBusca(e.target.value)} />
            <div className="cd-seg" role="group" aria-label="Situação da empresa">
              {([["todas", "Todas", base.length], ["ativas", "Ativas", ativasQtd], ["baixadas", "Baixadas", base.length - ativasQtd]] as const).map(([k, rot, n]) => (
                <button key={k} type="button" aria-pressed={situacao === k} className={situacao === k ? "on" : ""} onClick={() => setSituacao(k)}>{rot} <span>{n}</span></button>
              ))}
            </div>
            {temDebitos && (
              <label className="cd-dica" style={{ display: "flex", gap: 6, alignItems: "center", margin: "6px 0 0" }}>
                <input type="checkbox" checked={soDebito} onChange={(e) => setSoDebito(e.target.checked)} />
                Só empresas com boletos em aberto ({comDebito})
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
                    <span className="cd-nome">{e.nome ?? `Empresa ${e.codigoempresa}`}{!e.ativa && <span className="cd-tag">baixada</span>}</span>
                    <span className="cd-cnpj mono">{e.cnpj ? formatCNPJ(e.cnpj) : "sem CNPJ"} · cód. {e.codigoempresa}
                      {debitos[e.codigoempresa] && <> · {debitos[e.codigoempresa].qtd} em aberto · {brl(comJuros ? debitos[e.codigoempresa].atualizado : debitos[e.codigoempresa].original)}</>}</span>
                  </span>
                </label>
              ))}
              {lista.length === 0 && <div className="cd-vazio">Nenhuma empresa encontrada.</div>}
              {lista.length > LIMITE_LISTA && <div className="cd-vazio">Mostrando {LIMITE_LISTA} de {lista.length}. Refine a busca.</div>}
            </div>
          </Passo>

          <Passo n={2} titulo="Boletos em aberto" aberto={abertos[2]} onAlternar={() => alternarPasso(2)} resumo={`${qtdBoletos(escolhidas)} ${qtdBoletos(escolhidas) === 1 ? "boleto" : "boletos"}`}>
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
            {escolhidas.length === 0 && <div className="cd-vazio">Marque uma empresa no passo 1 para digitar os boletos.</div>}
            {escolhidas.map((emp) => (
              <BlocoEmpresa key={emp.codigoempresa} emp={emp} carregando={!!carregando[emp.codigoempresa]}
                historico={historico[emp.codigoempresa]} onBaixarDeNovo={baixarDeNovo}
                onAdd={() => mexer(emp.codigoempresa, (ls) => [...ls, novaLinha()])}
                onDel={(id) => mexer(emp.codigoempresa, (ls) => { const r = ls.filter((l) => l.id !== id); return r.length ? r : [novaLinha()]; })}
                onEdit={(id, campo, v) => mexer(emp.codigoempresa, (ls) => ls.map((l) => (l.id === id ? { ...l, [campo]: v } : l)))}
                onGerar={(de, ate, valor, desc) => gerarMeses(emp.codigoempresa, de, ate, valor, desc)} />
            ))}
          </Passo>

          <Passo n={3} titulo="Acordo de dívidas" aberto={abertos[3]} onAlternar={() => alternarPasso(3)} resumo={`${formatBRL(acordo.total)} · ${acordo.pct}% + ${acordo.parcelas}x`}>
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
          </Passo>

          <Passo n={4} titulo="Devedor, testemunhas e data" aberto={abertos[4]} onAlternar={() => alternarPasso(4)} resumo={devedor.nome || "a preencher"}>
            <p className="cd-dica">Escolha qual sócio assina o termo. Confira o endereço e preencha nacionalidade e profissão.</p>
            <div className="cd-pilha">
              {haSocios && (
                <label className="cd-campo">Sócio que entra no documento
                  <select className="search" value={origemDev && origemDev.indice !== null ? `${origemDev.cod}:${origemDev.indice}` : ""}
                    onChange={(e) => {
                      const [cod, i] = e.target.value.split(":").map(Number);
                      const l = sociosPor[cod];
                      if (Array.isArray(l) && l[i]) usarSocio(cod, i, l[i]);
                    }}>
                    {(!origemDev || origemDev.indice === null) && <option value="">(nome digitado)</option>}
                    {escolhidas.map((emp) => {
                      const l = sociosPor[emp.codigoempresa];
                      return Array.isArray(l) && l.length > 0 ? (
                        <optgroup key={emp.codigoempresa} label={emp.nome}>
                          {l.map((x, i) => <option key={i} value={`${emp.codigoempresa}:${i}`}>{x.nome}{x.cpf ? ` · CPF ${x.cpf}` : ""}</option>)}
                        </optgroup>
                      ) : null;
                    })}
                  </select>
                </label>
              )}
              {carregandoSocios && <div className="cd-aviso">Buscando sócios no Questor…</div>}
              {escolhidas.map((emp) => {
                const x = sociosPor[emp.codigoempresa];
                if (x === "erro") return <div key={emp.codigoempresa} className="cd-aviso">Não consegui buscar os sócios de {emp.nome}. <button type="button" className="cd-link" onClick={() => void carregarSocios(emp.codigoempresa)}>Tentar de novo</button></div>;
                if (Array.isArray(x) && x.length === 0) return <div key={emp.codigoempresa} className="cd-aviso">{emp.nome} não tem sócio cadastrado no Questor. Digite o devedor.</div>;
                return null;
              })}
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
          </Passo>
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

/** Passo recolhível: fechado, mostra só o título e um resumo. O conteúdo continua montado. */
function Passo({ n, titulo, resumo, aberto, onAlternar, children }: {
  n: number; titulo: string; resumo: string; aberto: boolean; onAlternar: () => void; children: ReactNode;
}) {
  return (
    <section className={"cd-passo" + (aberto ? "" : " fechado")}>
      <h2>
        <button type="button" className="cd-passo-topo" aria-expanded={aberto} aria-controls={`cd-passo-${n}`} onClick={onAlternar}>
          <span className="cd-n">{n}</span>
          <span className="cd-passo-tit">{titulo}</span>
          {!aberto && <span className="cd-passo-resumo">{resumo}</span>}
          <span className="cd-passo-ic" aria-hidden="true">{aberto ? "−" : "+"}</span>
        </button>
      </h2>
      <div id={`cd-passo-${n}`} hidden={!aberto}>{children}</div>
    </section>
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
