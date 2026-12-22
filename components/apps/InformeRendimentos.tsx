"use client";

import { useEffect, useMemo, useState } from "react";
import { formatBRL } from "@/lib/conciliacao";
import { resolverCampo, temConta } from "@/lib/expressao-valor";
import { planoZerado, ROTULO_TIPO, ROTULO_TIPO_ENCERRADO, type PlanoInforme, type TipoInforme } from "@/lib/informe-rendimentos";
import PaginacaoLog, { LINHAS_POR_PAGINA } from "./PaginacaoLog";
import FiltrosLog, { FILTRO_VAZIO, aplicarFiltro, type FiltroLog } from "./FiltrosLog";
import type { LinhaLog } from "@/lib/informe-rendimentos-log";

interface Resultado {
  regime: "presumido" | "real";
  regimeDescricao: string | null;
  nomeEmpresa: string | null;
  plano: PlanoInforme;
  chave: string;
  gravacaoLiberada: boolean;
  motivoBloqueio: string | null;
  jaLancadoEm: string | null;
  questor: { disponivel: boolean; motivo?: string; avisos?: string[] };
}

const campo: React.CSSProperties = { display: "flex", flexDirection: "column", gap: 4, fontSize: 13 };
const entrada: React.CSSProperties = {
  border: "1px solid var(--border)", background: "var(--surface)", color: "var(--text)",
  borderRadius: 9, padding: "8px 10px", fontSize: 14, minWidth: 0,
};

/** Competência do mês anterior (AAAA-MM): o informe costuma ser do mês fechado. */
function mesAnterior(): string {
  const d = new Date();
  d.setDate(1);
  d.setMonth(d.getMonth() - 1);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;
}

const data = (iso: string) => iso.split("-").reverse().join("/");
const ROTULO_STATUS: Record<string, string> = {
  lancado: "Lançado", alterado: "Alterado", alterado_depois: "Alterado depois",
  excluido: "Excluído", excluido_depois: "Excluído depois", erro: "Erro",
};

/** Resposta da simulação de alterar/excluir: o que a API do Questor vai fazer com cada linha. */
interface SimulacaoMudanca {
  ecf: Array<Record<string, unknown>>;
  f100: Array<Record<string, unknown>>;
  avisos: string[];
}
/** Complemento da mensagem de sucesso sobre o aviso no Teams (alterar/excluir). */
const avisoTeams = (n: unknown) =>
  n === "falhou" ? " Atenção: o aviso no Teams não foi enviado."
  : n === "desligada" ? " (O aviso no Teams de alteração e exclusão ainda não está ligado no servidor.)" : "";
const ROTULO_ACAO: Record<string, string> = { atualizada: "Atualiza", inserida: "Insere", excluida: "Apaga" };
const reais = (n: number) => `R$ ${formatBRL(n)}`;

export default function InformeRendimentos({
  empresas, logInicial, erroServidor, tipoFixo,
}: {
  empresas: Array<{ codigo: number; nome: string }>;
  logInicial: LinhaLog[];
  erroServidor: string | null;
  /** Aba própria de um tipo: esconde o seletor "Tipo" e mostra só o histórico desse tipo. */
  tipoFixo?: TipoInforme;
}) {
  const [tipo, setTipo] = useState<TipoInforme>(tipoFixo ?? "rendimentos");
  const [busca, setBusca] = useState("");
  const [competencia, setCompetencia] = useState(mesAnterior());
  const [rendimento, setRendimento] = useState("");
  const [demais, setDemais] = useState("");
  const [dividendos, setDividendos] = useState("");
  const [retencao, setRetencao] = useState("");

  const [res, setRes] = useState<Resultado | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [ok, setOk] = useState<string | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [log, setLog] = useState<LinhaLog[]>(logInicial);
  /** O histórico recarregado vem com todos os tipos: cada aba mostra só o seu (ganho de capital x demais). */
  const doTipoDaAba = (linhas: LinhaLog[]) =>
    tipoFixo === "ganho-capital" ? linhas.filter((x) => x.tipo === "ganho-capital")
      : tipoFixo === "rendimentos" ? linhas.filter((x) => x.tipo !== "ganho-capital") : linhas;
  /** Lançamento que está sendo alterado (empresa, competência e tipo ficam travados). */
  const [alt, setAlt] = useState<LinhaLog | null>(null);
  const [simAlt, setSimAlt] = useState<SimulacaoMudanca | null>(null);
  const [filtroLog, setFiltroLog] = useState<FiltroLog>(FILTRO_VAZIO);
  const logVisivel = aplicarFiltro(log, filtroLog, (l) => `${l.codigoempresa} ${l.nome_empresa ?? ""} ${l.responsavel}`, (l) => l.tipo);
  const [paginaLog, setPaginaLog] = useState(0);
  const paginaAtual = Math.min(paginaLog, Math.max(0, Math.ceil(logVisivel.length / LINHAS_POR_PAGINA) - 1));
  const logPagina = logVisivel.slice(paginaAtual * LINHAS_POR_PAGINA, (paginaAtual + 1) * LINHAS_POR_PAGINA);

  // "1415 · NOME" (valor do datalist) ou só o código digitado.
  const codigo = useMemo(() => {
    const m = busca.trim().match(/^(\d{1,4})\b/);
    const n = m ? Number(m[1]) : NaN;
    return empresas.some((e) => e.codigo === n) ? n : null;
  }, [busca, empresas]);
  const nomeEscolhida = empresas.find((e) => e.codigo === codigo)?.nome ?? "";

  // Regime lido do Tareffa assim que a empresa é escolhida (só exibição: o
  // cálculo e a gravação releem o regime no servidor).
  const [regimeInfo, setRegimeInfo] = useState<{ regime: "presumido" | "real" | null; descricao: string | null } | null>(null);
  const [regimeErro, setRegimeErro] = useState<string | null>(null);
  const [regimeCarregando, setRegimeCarregando] = useState(false);
  useEffect(() => {
    setRegimeInfo(null); setRegimeErro(null);
    if (!codigo) { setRegimeCarregando(false); return; }
    let ativo = true;
    setRegimeCarregando(true);
    fetch(`/api/contabil/informe-rendimentos/regime?codigo=${codigo}`)
      .then(async (r) => ({ ok: r.ok, j: await r.json().catch(() => ({})) }))
      .then(({ ok, j }) => {
        if (!ativo) return;
        if (!ok) setRegimeErro(j.error ?? "Não consegui ler o regime no Tareffa.");
        else setRegimeInfo({ regime: j.regime ?? null, descricao: j.regimeDescricao ?? null });
      })
      .catch(() => { if (ativo) setRegimeErro("Não consegui ler o regime no Tareffa."); })
      .finally(() => { if (ativo) setRegimeCarregando(false); });
    return () => { ativo = false; };
  }, [codigo]);
  const regimeTexto = !codigo ? "" : regimeCarregando ? "Consultando o Tareffa…"
    : regimeErro ? "Não encontrado" : regimeInfo ? (regimeInfo.regime === "real" ? "Lucro Real" : regimeInfo.regime === "presumido" ? "Lucro Presumido" : (regimeInfo.descricao ?? "Sem regime no Tareffa")) : "";

  /** Resolve contas como "100+20" nos campos antes de enviar (lança Error em português se inválido). */
  function corpo() {
    return {
      tipo, codigoempresa: codigo, competencia,
      rendimento: resolverCampo(rendimento, "Rendimentos"),
      demaisReceitas: resolverCampo(demais, tipo === "ganho-capital" ? "Ganho de capital" : "Demais receitas"),
      dividendos: resolverCampo(dividendos, "Dividendos"),
      retencao: resolverCampo(retencao, "Retenção"),
    };
  }

  async function chamar(url: string, body: object) {
    const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(j.error ?? `Erro ${r.status}`);
    return j;
  }

  async function simular() {
    setErro(null); setOk(null); setRes(null);
    if (!codigo) { setErro("Escolha uma empresa da lista."); return; }
    setOcupado(true);
    try {
      setRes(await chamar("/api/contabil/informe-rendimentos/calcular", corpo()));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha ao simular.");
    } finally { setOcupado(false); }
  }

  async function lancar() {
    if (!res) return;
    const p = res.plano;
    if (!window.confirm(
      planoZerado(p)
        ? `Lançar informe ZERADO?\n\nEmpresa ${p.codigoempresa} · ${res.regimeDescricao}\nCompetência ${p.competencia.split("-").reverse().join("/")}\n` +
          "Nada será gravado no Questor; só o aviso zerado vai para o Teams."
        : `Lançar no Questor?\n\nEmpresa ${p.codigoempresa} · ${res.regimeDescricao}\nCompetência ${p.competencia.split("-").reverse().join("/")}\n` +
          `${p.ecf.length} lançamento(s) na ECF e ${p.f100.length} no F100.`
    )) return;
    setErro(null); setOk(null); setOcupado(true);
    try {
      const j = await chamar("/api/contabil/informe-rendimentos/lancar", { ...corpo(), confirmar: true });
      setOk(j.repetido ? "Este lançamento já estava gravado no Questor — nada novo foi escrito." : (j.zerado ? "Informe zerado registrado: nada foi gravado no Questor." : "Informe lançado no Questor com sucesso.") + (j.notificacao === "falhou" ? " Atenção: o aviso no Teams não foi enviado." : "") + (j.tarefa?.estado === "baixada" ? " Tarefa baixada no Tareffa." : j.tarefa?.estado ? " Atenção: a tarefa do Tareffa não foi baixada (" + j.tarefa.mensagem + ")." : ""));
      setRes(null); setRendimento(""); setDemais(""); setDividendos(""); setRetencao("");
      const l = await fetch("/api/contabil/informe-rendimentos/log").then((r) => r.json()).catch(() => null);
      if (l?.log) setLog(doTipoDaAba(l.log));
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha ao lançar.");
    } finally { setOcupado(false); }
  }

  async function recarregarLog() {
    const l = await fetch("/api/contabil/informe-rendimentos/log").then((r) => r.json()).catch(() => null);
    if (l?.log) setLog(doTipoDaAba(l.log));
  }

  function iniciarAlteracao(l: LinhaLog) {
    setErro(null); setOk(null); setRes(null); setSimAlt(null);
    setAlt(l);
    setTipo(l.tipo as TipoInforme);
    setBusca(`${l.codigoempresa} · ${l.nome_empresa ?? ""}`);
    setCompetencia(l.competencia);
    const v = (n: number) => (Number(n) ? formatBRL(Number(n)) : "");
    setRendimento(v(l.rendimento)); setDemais(v(l.demais_receitas)); setDividendos(v(l.dividendos)); setRetencao(v(l.retencao));
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function cancelarAlteracao() {
    setAlt(null); setSimAlt(null); setErro(null);
    setRendimento(""); setDemais(""); setDividendos(""); setRetencao("");
    setBusca(""); setCompetencia(mesAnterior());
  }

  async function simularAlteracao() {
    if (!alt) return;
    setErro(null); setOk(null); setSimAlt(null); setOcupado(true);
    try {
      const c = corpo();
      const j = await chamar("/api/contabil/informe-rendimentos/alterar", {
        id: alt.id, rendimento: c.rendimento, demaisReceitas: c.demaisReceitas, dividendos: c.dividendos, retencao: c.retencao,
      });
      setSimAlt({ ecf: j.ecf ?? [], f100: j.f100 ?? [], avisos: j.avisos ?? [] });
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha ao simular a alteração.");
    } finally { setOcupado(false); }
  }

  async function gravarAlteracao() {
    if (!alt || !simAlt) return;
    const avisos = simAlt.avisos.length ? `\n\nAtenção:\n- ${simAlt.avisos.join("\n- ")}` : "";
    if (!window.confirm(`Gravar a alteração no Questor?\n\nEmpresa ${alt.codigoempresa} · competência ${data(alt.competencia)}${avisos}`)) return;
    setErro(null); setOk(null); setOcupado(true);
    try {
      const c = corpo();
      const j = await chamar("/api/contabil/informe-rendimentos/alterar", {
        id: alt.id, rendimento: c.rendimento, demaisReceitas: c.demaisReceitas, dividendos: c.dividendos, retencao: c.retencao, confirmar: true,
      });
      setOk(j.repetido ? "Esta alteração já estava gravada no Questor — nada novo foi escrito." : "Informe alterado no Questor com sucesso." + avisoTeams(j.notificacao));
      cancelarAlteracao();
      await recarregarLog();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha ao alterar.");
    } finally { setOcupado(false); }
  }

  async function excluirLinha(l: LinhaLog) {
    setErro(null); setOk(null); setOcupado(true);
    try {
      const sim = await chamar("/api/contabil/informe-rendimentos/excluir", { id: l.id });
      const linhas = [
        ...(sim.ecf ?? []).map((x: Record<string, unknown>) => `ECF ${x.codigooperacaofis}: ${reais(Number(x.valoroutraoperacaofis))}`),
        ...(sim.f100 ?? []).map((x: Record<string, unknown>) => `F100 seq ${x.seq}: ${reais(Number(x.valoroper))}`),
      ];
      const avisos = (sim.avisos ?? []).length ? `\n\nAtenção:\n- ${(sim.avisos as string[]).join("\n- ")}` : "";
      if (!window.confirm(
        `Excluir este informe do Questor?\n\nEmpresa ${l.codigoempresa} · competência ${data(l.competencia)}\n` +
        (linhas.length ? `Serão apagadas:\n- ${linhas.join("\n- ")}` : "") + avisos + "\n\nEssa ação não tem volta pela tela."
      )) return;
      const j = await chamar("/api/contabil/informe-rendimentos/excluir", { id: l.id, confirmar: true });
      setOk(j.repetido ? "Esta exclusão já tinha sido feita no Questor." : "Informe excluído do Questor." + avisoTeams(j.notificacao));
      await recarregarLog();
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha ao excluir.");
    } finally { setOcupado(false); }
  }

  /** Enter ou sair do campo: "100+20" vira "120,00"; conta inválida ou negativa mostra o erro. */
  function aplicarConta(v: string, set: (s: string) => void, rotulo: string) {
    if (v.trim() === "") return;
    try {
      const novo = resolverCampo(v, rotulo);
      if (temConta(v)) { set(novo); setErro(null); setRes(null); setSimAlt(null); }
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Conta inválida.");
    }
  }

  const money = (v: string, set: (s: string) => void, rotulo: string) => (
    <label style={campo}>
      {rotulo}
      <input style={{ ...entrada, textAlign: "right" }} inputMode="text" placeholder="0,00" value={v}
        title="Aceita contas: 100+20 ou 90-10 e Enter"
        onChange={(e) => { set(e.target.value.replace(/[^\d.,+\-\s]/g, "")); setRes(null); setSimAlt(null); }}
        onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); aplicarConta(v, set, rotulo); } }}
        onBlur={() => aplicarConta(v, set, rotulo)} />
    </label>
  );

  return (
    <>
      {erroServidor && <div className="banner error">{erroServidor}</div>}

      <div className="card" style={{ marginBottom: 16 }}>
        {alt && (
          <div className="banner" style={{ marginBottom: 12 }}>
            Alterando o lançamento de {new Date(alt.criado_em).toLocaleString("pt-BR")} (empresa {alt.codigoempresa}, competência {data(alt.competencia)}).
            Empresa e competência não mudam: para isso, exclua e lance de novo. Para tirar o informe do Questor, use Excluir no histórico.
          </div>
        )}
        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))", alignItems: "end" }}>
          {!tipoFixo && <label style={campo}>
            Tipo
            <select style={entrada} value={tipo} disabled={!!alt}
              onChange={(e) => {
                const t = e.target.value as TipoInforme;
                setTipo(t); setRes(null); setErro(null); setOk(null);
                if (t === "ganho-capital") { setRendimento(""); setDividendos(""); setRetencao(""); }
              }}>
              {(Object.keys(ROTULO_TIPO) as TipoInforme[]).map((t) => <option key={t} value={t}>{ROTULO_TIPO[t]}</option>)}
            </select>
          </label>}
          <label style={{ ...campo, gridColumn: "span 2" }}>
            Empresa (código ou nome)
            <input style={entrada} list={`informe-empresas-${tipoFixo ?? "todos"}`} placeholder="Ex.: 1415" value={busca} disabled={!!alt}
              onChange={(e) => { setBusca(e.target.value); setRes(null); }} />
            <datalist id={`informe-empresas-${tipoFixo ?? "todos"}`}>
              {empresas.map((e) => <option key={e.codigo} value={`${e.codigo} · ${e.nome}`} />)}
            </datalist>
          </label>
          <label style={campo}>
            Regime tributário (Tareffa)
            <input style={{ ...entrada, opacity: 0.9 }} readOnly tabIndex={-1} value={regimeTexto}
              placeholder="Escolha a empresa" title="Lido automaticamente do Tareffa" />
          </label>
          <label style={campo}>
            Competência
            <input style={entrada} type="month" value={competencia} disabled={!!alt}
              onChange={(e) => { setCompetencia(e.target.value); setRes(null); }} />
          </label>
        </div>
        {codigo && <div style={{ fontSize: 12, color: "var(--muted, #667)", marginTop: 6 }}>{codigo} · {nomeEscolhida}</div>}
        {regimeErro && <div style={{ fontSize: 12, color: "var(--div)", marginTop: 4 }}>{regimeErro}</div>}
        {regimeInfo && !regimeInfo.regime && (
          <div style={{ fontSize: 12, color: "var(--div)", marginTop: 4 }}>
            {regimeInfo.descricao ? `Regime "${regimeInfo.descricao}" não é atendido por esta tela (só Lucro Presumido e Lucro Real).` : "A empresa não tem Regime Tributário marcado no Tareffa."}
          </div>
        )}

        <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit, minmax(160px, 1fr))", marginTop: 14 }}>
          {tipo !== "ganho-capital" && money(rendimento, setRendimento, "Rendimentos (receita financeira)")}
          {money(demais, setDemais, tipo === "ganho-capital" ? "Ganho de capital (demais receitas)" : "Demais receitas")}
          {tipo !== "ganho-capital" && money(dividendos, setDividendos, "Dividendos")}
          {tipo !== "ganho-capital" && money(retencao, setRetencao, "Retenção (IRRF)")}
        </div>

        <div style={{ marginTop: 14, display: "flex", gap: 10, alignItems: "center" }}>
          <button className="btn primary" disabled={ocupado || !codigo} onClick={alt ? simularAlteracao : simular}>
            {ocupado && !res && !simAlt ? "Consultando…" : (alt ? "Simular alteração" : "Simular")}
          </button>
          {alt && <button className="btn" disabled={ocupado} onClick={cancelarAlteracao}>Cancelar alteração</button>}
          <span style={{ fontSize: 12, color: "var(--muted, #667)" }}>Nada é gravado até você confirmar. Nos valores dá para digitar contas, como 100+20 ou 90-10, e apertar Enter.</span>
        </div>
      </div>

      {erro && <div className="banner error">{erro}</div>}
      {ok && <div className="banner">{ok}</div>}

      {alt && simAlt && (
        <div className="card" style={{ marginBottom: 16 }}>
          {simAlt.avisos.map((a) => <div key={a} className="banner">Aviso do Questor: {a}</div>)}
          <h3 style={{ fontSize: 14, margin: "8px 0" }}>O que o Questor vai fazer</h3>
          <div className="table-wrap" style={{ marginBottom: 14 }}>
            <table className="grid">
              <thead><tr><th style={{ textAlign: "left" }}>Tabela</th><th>Ação</th><th>Operação</th><th>Seq</th><th>Valor</th></tr></thead>
              <tbody>
                {simAlt.ecf.length + simAlt.f100.length === 0 && <tr><td colSpan={5} style={{ textAlign: "center" }}>Nenhuma linha.</td></tr>}
                {simAlt.ecf.map((l, i) => (
                  <tr key={`e${i}`}>
                    <td style={{ textAlign: "left" }}>ECF</td><td>{ROTULO_ACAO[String(l.acao)] ?? String(l.acao ?? "")}</td>
                    <td>{String(l.codigooperacaofis ?? "")}</td><td>{String(l.seq ?? "—")}</td><td>{reais(Number(l.valoroutraoperacaofis))}</td>
                  </tr>
                ))}
                {simAlt.f100.map((l, i) => (
                  <tr key={`f${i}`}>
                    <td style={{ textAlign: "left" }}>F100</td><td>{ROTULO_ACAO[String(l.acao)] ?? String(l.acao ?? "")}</td>
                    <td>—</td><td>{String(l.seq ?? "—")}</td><td>{reais(Number(l.valoroper))}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <button className="btn primary" disabled={ocupado} onClick={gravarAlteracao}>{ocupado ? "Gravando…" : "Gravar alteração no Questor"}</button>
        </div>
      )}

      {res && (
        <div className="card" style={{ marginBottom: 16 }}>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
            <strong>{res.nomeEmpresa ?? nomeEscolhida}</strong>
            <span className="badge badge-soft">{ROTULO_TIPO[res.plano.tipo]}</span>
            <span className="badge badge-soft">{res.regimeDescricao}</span>
            <span style={{ fontSize: 12, color: "var(--muted, #667)" }}>regime lido do Tareffa</span>
          </div>

          {res.jaLancadoEm && (
            <div className="banner error">Este mesmo informe já foi lançado em {new Date(res.jaLancadoEm).toLocaleString("pt-BR")}.</div>
          )}
          {res.plano.avisos.map((a) => <div key={a} className="banner">{a}</div>)}
          {(res.questor.avisos ?? []).map((a) => <div key={`q-${a}`} className="banner">Aviso do Questor: {a}</div>)}
          {res.motivoBloqueio && <div className="banner error">{res.motivoBloqueio}</div>}
          {planoZerado(res.plano) && (
            <div className="banner">Informe zerado: nada será gravado no Questor (ECF e F100). Só o aviso zerado vai para o Teams.</div>
          )}

          <h3 style={{ fontSize: 14, margin: "8px 0" }}>ECF — OUTRAOPERACAOECF</h3>
          <div className="table-wrap" style={{ marginBottom: 14 }}>
            <table className="grid">
              <thead><tr><th style={{ textAlign: "left" }}>Lançamento</th><th>Operação</th><th>Data</th><th>Valor</th></tr></thead>
              <tbody>
                {res.plano.ecf.length === 0 && <tr><td colSpan={4} style={{ textAlign: "center" }}>Nenhuma linha.</td></tr>}
                {res.plano.ecf.map((l, i) => (
                  <tr key={i}>
                    <td style={{ textAlign: "left" }}>{l.rotulo}</td>
                    <td>{l.codigooperacaofis}</td><td>{data(l.datalctofis)}</td><td>{reais(l.valoroutraoperacaofis)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <h3 style={{ fontSize: 14, margin: "8px 0" }}>PIS/COFINS — F100 (EFDF100DEMAISDOC)</h3>
          <div className="table-wrap">
            <table className="grid">
              <thead>
                <tr>
                  <th style={{ textAlign: "left" }}>Lançamento</th><th>Data</th><th>Valor</th><th>CST</th>
                  <th>PIS %</th><th>PIS</th><th>COFINS %</th><th>COFINS</th><th>Débito</th><th>Conta</th><th>Compensa</th>
                </tr>
              </thead>
              <tbody>
                {res.plano.f100.length === 0 && <tr><td colSpan={11} style={{ textAlign: "center" }}>Nenhuma linha.</td></tr>}
                {res.plano.f100.map((l, i) => (
                  <tr key={i}>
                    <td style={{ textAlign: "left" }}>{l.rotulo}</td>
                    <td>{data(l.datalctofis)}</td><td>{reais(l.valoroper)}</td><td>{String(l.cst).padStart(2, "0")}</td>
                    <td>{formatBRL(l.aliqpis)}</td><td>{reais(l.valorpis)}</td>
                    <td>{formatBRL(l.aliqcofins)}</td><td>{reais(l.valorcofins)}</td>
                    <td>{l.tipodebito}</td><td>{l.contactb}</td><td>{l.compensacred ? "Sim" : "Não"}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div style={{ marginTop: 14, display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap" }}>
            <button className="btn primary" disabled={ocupado || !res.gravacaoLiberada || !!res.jaLancadoEm} onClick={lancar}>
              {ocupado ? "Lançando…" : (planoZerado(res.plano) ? "Lançar zerado" : "Lançar no Questor")}
            </button>
            <span style={{ fontSize: 13 }}>
              PIS {reais(res.plano.totais.pis)} · COFINS {reais(res.plano.totais.cofins)}
            </span>
          </div>
        </div>
      )}

      <h3 style={{ fontSize: 15, margin: "20px 0 8px" }}>Histórico de lançamentos ({logVisivel.length})</h3>
      <FiltrosLog filtro={filtroLog} onChange={(f) => { setFiltroLog(f); setPaginaLog(0); }} rotuloTipo="Tipo" placeholder="Buscar por empresa, código ou responsável"
        opcoesTipo={tipoFixo
          ? [{ valor: tipoFixo, rotulo: ROTULO_TIPO[tipoFixo] }]
          : [...Object.entries({ ...ROTULO_TIPO, ...ROTULO_TIPO_ENCERRADO }).map(([valor, rotulo]) => ({ valor, rotulo })), { valor: "historico", rotulo: "Histórico" }]}
        total={log.length} exibidas={logVisivel.length} />
      <div className="table-wrap">
        <table className="grid">
          <thead>
            <tr>
              <th style={{ textAlign: "left" }}>Quando</th><th style={{ textAlign: "left" }}>Empresa</th><th>Comp.</th><th>Tipo</th><th>Regime</th>
              <th>Rendim.</th><th>Demais</th><th>Dividendos</th><th>Retenção</th><th>PIS</th><th>COFINS</th>
              <th>Status</th><th style={{ textAlign: "left" }}>Responsável</th><th>Ações</th>
            </tr>
          </thead>
          <tbody>
            {logVisivel.length === 0 && <tr><td colSpan={14} style={{ textAlign: "center" }}>Nenhum lançamento ainda.</td></tr>}
            {logPagina.map((l) => (
              <tr key={l.id} title={l.erro ?? undefined}>
                <td style={{ textAlign: "left" }}>{new Date(l.criado_em).toLocaleString("pt-BR")}</td>
                <td style={{ textAlign: "left" }}>{l.codigoempresa} · {l.nome_empresa ?? ""}</td>
                <td>{l.competencia.split("-").reverse().join("/")}</td>
                <td>{l.tipo === "historico" ? "Histórico" : (ROTULO_TIPO[l.tipo as TipoInforme] ?? ROTULO_TIPO_ENCERRADO[l.tipo] ?? l.tipo)}</td>
                <td>{l.regime === "real" ? "Real" : l.regime === "presumido" ? "Presumido" : "—"}</td>
                <td>{formatBRL(l.rendimento)}</td><td>{formatBRL(l.demais_receitas)}</td>
                <td>{formatBRL(l.dividendos)}</td><td>{formatBRL(l.retencao)}</td>
                <td>{l.origem === "access" ? "—" : formatBRL(l.pis)}</td><td>{l.origem === "access" ? "—" : formatBRL(l.cofins)}</td>
                <td><span className="badge badge-soft">{ROTULO_STATUS[l.status] ?? l.status}</span></td>
                <td style={{ textAlign: "left" }}>{l.responsavel}{l.origem === "access" && <> <span className="badge badge-soft">Access</span></>}{l.teste && <> <span className="badge badge-soft">teste</span></>}</td>
                <td style={{ whiteSpace: "nowrap" }}>
                  {l.editavel && (
                    <>
                      <button className="btn" disabled={ocupado || !!alt} onClick={() => iniciarAlteracao(l)}>Alterar</button>{" "}
                      <button className="btn" disabled={ocupado || !!alt} onClick={() => excluirLinha(l)}>Excluir</button>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <PaginacaoLog total={logVisivel.length} pagina={paginaAtual} onPagina={setPaginaLog} />
    </>
  );
}
