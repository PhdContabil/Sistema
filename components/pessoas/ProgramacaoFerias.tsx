"use client";

import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { dataBR, diasEntre } from "@/lib/pessoas/ferias";
import {
  dentroDoPrazo, prazoParaSolicitar,
  sinalDoAquisitivo, diasAte, limiteSugerido, fimAquisitivoSugerido, ROTULO_SINAL, grupoDoSinal, type Sinal, type Grupo,
} from "@/lib/pessoas/ferias-controle";

// Quadros abaixo de "Solicitar férias":
//   • Programar férias — líder do setor (ou Márcio) lança as datas combinadas.
//   • Períodos aquisitivos — Márcio cadastra aquisitivo e data limite
//     (à mão ou buscando no Questor). Sem programação perto do limite: vermelho.

interface Aquisitivo {
  id: number; inicio_aquisitivo: string; fim_aquisitivo: string; limite_gozo: string;
  saldo: number | null; origem: string; observacao: string | null; codigoempresa?: number;
}
const EMPRESA: Record<number, string> = { 725: "PHD Contábil", 893: "PHD Digital", 128: "PHD Negócios" };
interface Programacao {
  id: number; status: string; origem: string; aquisitivo_id: number | null;
  programado_por: string | null; lancada_questor?: boolean;
  periodos: { inicio: string; fim: string; dias_abono?: number | null; questor_ref?: string | null; questor_prog_id?: number | null; questor_data_pagamento?: string | null; questor_erro?: string | null }[];
}
interface Pessoa { id: number; nome: string; setor: string; email: string | null; aquisitivos: Aquisitivo[]; programacoes: Programacao[] }

const CLASSE: Record<Sinal, string> = {
  ok: "sit-ok", aguardando: "sit-observar", prazo: "badge-soft", atencao: "sit-observar",
  critico: "sit-critico", vencido: "sit-critico", "sem-cadastro": "sit-critico",
};
const PESO: Record<Sinal, number> = { vencido: 0, critico: 1, "sem-cadastro": 2, atencao: 3, aguardando: 4, prazo: 5, ok: 6 };

function hojeISO() { return new Date().toISOString().slice(0, 10); }
function somaDias(iso: string, n: number) {
  const d = new Date(iso + "T00:00:00Z"); d.setUTCDate(d.getUTCDate() + n); return d.toISOString().slice(0, 10);
}

const GRUPOS: { g: Grupo; rotulo: string; classe: string }[] = [
  { g: "vencido", rotulo: "Limite vencido", classe: "sit-critico" },
  { g: "ja", rotulo: "Programar já", classe: "sit-critico" },
  { g: "aprogramar", rotulo: "A programar", classe: "sit-observar" },
  { g: "programado", rotulo: "Programados", classe: "sit-ok" },
];
/** Sincroniza com o Questor ao abrir o painel no máximo a cada 6 horas. */
const SYNC_CHAVE = "ferias-sync-questor";
const SYNC_INTERVALO = 6 * 3600 * 1000;

export default function ProgramacaoFerias() {
  const [pessoas, setPessoas] = useState<Pessoa[]>([]);
  const [papel, setPapel] = useState<{ controle: boolean; todos: boolean; setor: string | null } | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [aberto, setAberto] = useState<{ tipo: "programar" | "aquisitivo"; pessoa: number; aq?: Aquisitivo } | null>(null);
  const [setor, setSetor] = useState("");
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [importando, setImportando] = useState(false);
  const [sincronizando, setSincronizando] = useState(false);
  const [grupo, setGrupo] = useState<Grupo | "">("");
  const formRef = useRef<HTMLDivElement>(null);
  const hoje = hojeISO();

  const carregar = useCallback(async () => {
    const r = await fetch("/api/pessoas/ferias/controle", { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (r.ok) { setPessoas(j.pessoas ?? []); setPapel(j.papel); }
    setCarregando(false);
  }, []);
  useEffect(() => { carregar(); }, [carregar]);

  const sincronizar = useCallback(async (manual: boolean) => {
    setSincronizando(true);
    if (manual) setMsg(null);
    const r = await fetch("/api/pessoas/ferias/sincronizar", { method: "POST" }).catch(() => null);
    const j = r ? await r.json().catch(() => ({})) : {};
    setSincronizando(false);
    if (!r || !r.ok) { if (manual) setMsg({ ok: false, texto: j.error ?? "Falha ao ler o Questor." }); return; }
    try { localStorage.setItem(SYNC_CHAVE, String(Date.now())); } catch { /* sem localStorage */ }
    if (manual || j.importadas > 0) {
      const partes = [j.importadas > 0
        ? `${j.importadas} férias já lançadas no Questor registradas como programadas (${j.pessoas.join(", ")}).`
        : "Nada novo no Questor: o painel já está em dia."];
      if (j.falhas?.length) partes.push(`Não lidos: ${j.falhas.join(" · ")}`);
      setMsg({ ok: !j.falhas?.length, texto: partes.join(" ") });
    }
    carregar();
  }, [carregar]);

  // Ao abrir: puxa do Questor as férias já lançadas (só leitura), no máximo a cada 6h.
  useEffect(() => {
    let ultimo = 0;
    try { ultimo = Number(localStorage.getItem(SYNC_CHAVE)) || 0; } catch { /* sem localStorage */ }
    if (Date.now() - ultimo > SYNC_INTERVALO) sincronizar(false);
  }, [sincronizar]);

  // O formulário abre acima da tabela: rola até ele (antes ficava numa linha
  // da tabela e, com a tabela rolada para a direita, não aparecia).
  useEffect(() => {
    if (aberto) formRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
  }, [aberto]);

  // Uma linha por período aquisitivo; pessoa sem cadastro vira uma linha vermelha.
  const doSetor = useMemo(() => {
    const out: { p: Pessoa; aq: Aquisitivo | null; sinal: Sinal }[] = [];
    for (const p of pessoas) {
      if (setor && p.setor !== setor) continue;
      if (p.aquisitivos.length === 0) { out.push({ p, aq: null, sinal: "sem-cadastro" }); continue; }
      for (const aq of p.aquisitivos) out.push({ p, aq, sinal: sinalDoAquisitivo(aq, p.programacoes, hoje) });
    }
    // Urgência: situação, depois o limite mais próximo, depois o nome.
    return out.sort((a, b) => PESO[a.sinal] - PESO[b.sinal]
      || (a.aq?.limite_gozo ?? "").localeCompare(b.aq?.limite_gozo ?? "")
      || a.p.nome.localeCompare(b.p.nome));
  }, [pessoas, setor, hoje]);
  const linhas = useMemo(() => grupo ? doSetor.filter((l) => grupoDoSinal(l.sinal) === grupo) : doSetor, [doSetor, grupo]);
  const contagem = useMemo(() => {
    const c: Record<Grupo, number> = { vencido: 0, ja: 0, aprogramar: 0, programado: 0 };
    for (const l of doSetor) c[grupoDoSinal(l.sinal)]++;
    return c;
  }, [doSetor]);

  const setores = useMemo(() => [...new Set(pessoas.map((p) => p.setor))].sort(), [pessoas]);
  const vermelhos = contagem.vencido + doSetor.filter((l) => l.sinal === "critico").length;
  const pessoaAberta = aberto ? pessoas.find((p) => p.id === aberto.pessoa) ?? null : null;

  if (carregando || !papel) return null;

  async function importar() {
    setImportando(true); setMsg(null);
    const r = await fetch("/api/pessoas/ferias/aquisitivos/questor", { method: "POST" });
    const j = await r.json().catch(() => ({}));
    setImportando(false);
    if (!r.ok) { setMsg({ ok: false, texto: j.error ?? "Falha ao buscar no Questor." }); return; }
    const partes = [`${j.importados} período(s) importado(s) do Questor (base ${dataBR(j.dataBase)}).`];
    if (j.semVinculo?.length) partes.push(`Sem cadastro em Pessoas: ${j.semVinculo.join(", ")}.`);
    if (j.antigos?.length) partes.push(`Períodos com limite vencido há mais de 1 ano ficaram de fora (conferir no Questor): ${j.antigos.join(", ")}.`);
    if (j.semPeriodo?.length) partes.push(`Sem período aberto no Questor (ou nome não encontrado): ${j.semPeriodo.join(", ")}.`);
    setMsg({ ok: true, texto: partes.join(" ") });
    carregar();
  }

  /** Cancela férias aprovadas (tira do Questor também). true = cancelou. */
  async function cancelar(solicitacaoId: number, nome: string): Promise<boolean> {
    const motivo = window.prompt(`Cancelar as férias de ${nome}? Elas saem da agenda e do Questor.\n\nMotivo (opcional):`);
    if (motivo === null) return false;
    setMsg(null);
    const r = await fetch("/api/pessoas/ferias/cancelar", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ solicitacao_id: solicitacaoId, motivo }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg({ ok: false, texto: j.error ?? "Falha ao cancelar." }); return false; }
    setMsg({ ok: true, texto: j.soNucleo
      ? `Férias de ${nome} retiradas do Núcleo. Como foram lançadas no Questor, o ajuste lá é com o DP. ${nome} foi avisado(a).`
      : `Férias de ${nome} canceladas e retiradas do Questor. ${nome} foi avisado(a).` });
    carregar();
    return true;
  }

  async function reenviarQuestor(solicitacaoId: number) {
    setMsg(null);
    const r = await fetch("/api/pessoas/ferias/questor", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ solicitacao_id: solicitacaoId }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setMsg({ ok: false, texto: j.error ?? "Falha ao enviar ao Questor." });
    else if (j.falhas?.length) setMsg({ ok: false, texto: `Questor: ${j.falhas.join(" · ")}` });
    else setMsg({ ok: true, texto: `Enviado ao Questor.${j.avisos?.length ? ` Avisos: ${j.avisos.join(" · ")}` : ""}` });
    carregar();
  }

  async function excluir(id: number) {
    if (!window.confirm("Excluir este período aquisitivo?")) return;
    const r = await fetch(`/api/pessoas/ferias/aquisitivos?id=${id}`, { method: "DELETE" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setMsg({ ok: false, texto: j.error ?? "Falha ao excluir." }); else carregar();
  }

  return (
    <section className="bloco-edit" style={{ marginTop: 18 }}>
      <div className="fpg-head">
        <div>
          <h3>Programar férias</h3>
          <p className="sub-info">
            Preenchimento feito pelo <strong>líder do setor</strong>
            {papel.controle ? " ou por você (controle de férias)" : ""}. As datas entram aprovadas,
            vão para a agenda e a pessoa é avisada. O período aquisitivo e a data limite são
            cadastrados pelo Márcio.
          </p>
        </div>
        <div className="fpg-acoes">
          <button className="btn" onClick={() => sincronizar(true)} disabled={sincronizando}
                  title="Lê no Questor as férias já lançadas (recibos e programações) e marca como programadas. Não grava nada no Questor.">
            {sincronizando ? "Lendo o Questor…" : "Atualizar do Questor"}
          </button>
          {papel.todos && (
            <select className="search" value={setor} onChange={(e) => setSetor(e.target.value)}>
              <option value="">Todos os setores</option>
              {setores.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          )}
          {papel.controle && (
            <button className="btn" onClick={importar} disabled={importando}
                    title="Busca os períodos aquisitivos abertos no Questor (GET /rh/ferias-a-vencer)">
              {importando ? "Buscando…" : "Buscar períodos do Questor"}
            </button>
          )}
        </div>
      </div>

      <div className="fpg-contadores">
        {GRUPOS.map(({ g, rotulo, classe }) => (
          <button key={g} type="button" className={`fpg-cont ${grupo === g ? "ativo" : ""}`}
                  onClick={() => setGrupo(grupo === g ? "" : g)} title={grupo === g ? "Mostrar todos" : `Mostrar só ${rotulo.toLowerCase()}`}>
            <span className={`badge ${classe}`}>{contagem[g]}</span> {rotulo}
          </button>
        ))}
        {grupo && <button type="button" className="btn fpg-reenviar" onClick={() => setGrupo("")}>Mostrar todos</button>}
      </div>

      {vermelhos > 0 && (
        <div className="banner error">{vermelhos} período(s) sem programação perto do limite ou já vencido(s).</div>
      )}
      {msg && <div className={`banner ${msg.ok ? "" : "error"}`}>{msg.texto}</div>}

      <div ref={formRef}>
        {aberto?.tipo === "programar" && pessoaAberta && (
          <FormProgramar key={`p-${pessoaAberta.id}-${aberto.aq?.id ?? "x"}`} pessoa={pessoaAberta} aq={aberto.aq ?? null}
                         onCancelar={() => setAberto(null)}
                         onFim={(t) => { setAberto(null); setMsg({ ok: true, texto: t }); carregar(); }} />
        )}
        {aberto?.tipo === "aquisitivo" && pessoaAberta && (
          <FormAquisitivo key={`a-${pessoaAberta.id}-${aberto.aq?.id ?? "x"}`} pessoa={pessoaAberta} aq={aberto.aq ?? null}
                          onFim={(t) => { setAberto(null); setMsg({ ok: true, texto: t }); carregar(); }} />
        )}
      </div>

      <div className="table-wrap" style={{ boxShadow: "none" }}>
        <table className="grid fpg-tabela">
          <thead>
            <tr>
              <th className="col-empresa">Pessoa</th>
              <th>Período aquisitivo</th>
              <th>Limite p/ início</th>
              <th className="c-res">Situação</th>
              <th>Programado</th>
              <th className="c-res">Ações</th>
            </tr>
          </thead>
          <tbody>
            {linhas.length === 0 && (
              <tr><td colSpan={6} className="vazio">{grupo ? "Ninguém nesta situação." : "Ninguém no seu alcance."}</td></tr>
            )}
            {linhas.map(({ p, aq, sinal }) => {
              const progs = p.programacoes.filter((x) => !aq || x.aquisitivo_id === aq.id
                || x.periodos.some((y) => y.inicio > aq.fim_aquisitivo && y.inicio <= aq.limite_gozo));
              const chave = `${p.id}-${aq?.id ?? "x"}`;
              const abrirProg = aberto?.tipo === "programar" && aberto.pessoa === p.id && (aberto.aq?.id ?? null) === (aq?.id ?? null);
              const abrirAq = aberto?.tipo === "aquisitivo" && aberto.pessoa === p.id && (aberto.aq?.id ?? null) === (aq?.id ?? null);
              const d = aq ? diasAte(aq.limite_gozo, hoje) : null;
              return (
                <Fragment key={chave}>
                  <tr className={`${sinal === "critico" || sinal === "vencido" ? "fpg-alerta" : ""} ${abrirProg || abrirAq ? "fpg-aberta" : ""}`}>
                    <td className="col-empresa">
                      <span className="emp-nome">{p.nome}</span>
                      <span className="obs">{p.setor}</span>
                    </td>
                    <td className="mut">
                      {aq ? `${dataBR(aq.inicio_aquisitivo)} a ${dataBR(aq.fim_aquisitivo)}` : <em>não cadastrado</em>}
                      {aq?.saldo != null && <span className="obs">{aq.saldo === 0 ? "quitado (saldo 0)" : `saldo ${aq.saldo} dias`}{aq.origem === "questor" ? ` · Questor${aq.codigoempresa ? ` (${EMPRESA[aq.codigoempresa] ?? aq.codigoempresa})` : ""}` : ""}</span>}
                    </td>
                    <td className="mut">
                      {aq ? dataBR(aq.limite_gozo) : "–"}
                      {d != null && sinal !== "ok" && (
                        <span className="obs">{d < 0 ? `vencido há ${-d} dias` : `faltam ${d} dias`}</span>
                      )}
                    </td>
                    <td className="c-res"><span className={`badge ${CLASSE[sinal]}`}>{ROTULO_SINAL[sinal]}</span></td>
                    <td className="mut">
                      {progs.length === 0 ? <span className="dash">–</span> : progs.map((x) => (
                        <span key={x.id} className="obs">
                          <strong>{x.periodos.map((y) => `${dataBR(y.inicio)} a ${dataBR(y.fim)}${y.dias_abono ? ` + ${y.dias_abono}d abono` : ""}`).join(" · ")}</strong>
                          {" "}({x.status === "pendente" ? "pedido aguardando" : x.origem === "questor" ? "lançada no Questor" : x.origem === "solicitacao" ? "pedido aprovado" : x.origem === "rh" ? "programado pelo RH" : "programado pelo líder"})
                          {x.status === "aprovada" && x.lancada_questor && (
                            <em className="fpg-q ok"> · lançada no Questor{x.periodos[0]?.questor_data_pagamento ? `, pagamento ${dataBR(x.periodos[0].questor_data_pagamento)}` : ""}</em>
                          )}
                          {x.status === "aprovada" && !x.lancada_questor && (x.periodos.every((y) => y.questor_prog_id)
                            ? <em className="fpg-q ok"> · no Questor{x.periodos[0]?.questor_data_pagamento ? `, pagamento ${dataBR(x.periodos[0].questor_data_pagamento)}` : ""}</em>
                            : <>
                                <em className="fpg-q erro"> · fora do Questor{x.periodos.find((y) => y.questor_erro)?.questor_erro ? `: ${x.periodos.find((y) => y.questor_erro)!.questor_erro}` : ""}</em>
                                <button type="button" className="btn fpg-reenviar" onClick={() => reenviarQuestor(x.id)}>Enviar ao Questor</button>
                              </>)}
                          {x.status === "aprovada" && (
                            <>
                              <button type="button" className="btn fpg-reenviar" onClick={async () => {
                                if (await cancelar(x.id, p.nome)) setAberto({ tipo: "programar", pessoa: p.id, aq: aq ?? undefined });
                              }}>Remarcar</button>
                              <button type="button" className="btn fpg-reenviar" onClick={() => cancelar(x.id, p.nome)}>Cancelar</button>
                            </>
                          )}
                        </span>
                      ))}
                    </td>
                    <td className="c-res fpg-botoes">
                      <button className={`btn ${abrirProg ? "primary" : ""}`} onClick={() => setAberto(abrirProg ? null : { tipo: "programar", pessoa: p.id, aq: aq ?? undefined })}>
                        {abrirProg ? "Fechar" : sinal === "ok" ? "Programar mais" : "Programar"}
                      </button>
                      {papel.controle && (
                        <button className="btn" onClick={() => setAberto(abrirAq ? null : { tipo: "aquisitivo", pessoa: p.id, aq: aq ?? undefined })}>
                          {aq ? "Editar período" : "Cadastrar período"}
                        </button>
                      )}
                      {papel.controle && aq && (
                        <button className="btn-remover" title="Excluir período" onClick={() => excluir(aq.id)}>✕</button>
                      )}
                    </td>
                  </tr>
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {papel.controle && (
        <p className="sub-info" style={{ marginTop: 8 }}>
          Para cadastrar um segundo período da mesma pessoa, use <strong>Cadastrar período</strong> com outro início:
          cada início de aquisitivo vira uma linha.
        </p>
      )}
    </section>
  );
}

function FormProgramar({ pessoa, aq, onFim, onCancelar }: { pessoa: Pessoa; aq: Aquisitivo | null; onFim: (msg: string) => void; onCancelar: () => void }) {
  type Linha = { inicio: string; dias: string; abono: string };
  const [periodos, setPeriodos] = useState<Linha[]>([{ inicio: "", dias: "30", abono: "" }]);
  const [obs, setObs] = useState("");
  const [jaNoQuestor, setJaNoQuestor] = useState(false);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);
  const hoje = hojeISO();
  const fimDe = (l: Linha) => (l.inicio && Number(l.dias) > 0 ? somaDias(l.inicio, Number(l.dias) - 1) : "");
  const set = (i: number, campo: keyof Linha, v: string) => setPeriodos((ps) => ps.map((x, k) => k === i ? { ...x, [campo]: v } : x));
  const preenchidos = periodos.filter((p) => p.inicio && Number(p.dias) > 0);
  const total = preenchidos.reduce((s, p) => s + Number(p.dias) + (Number(p.abono) || 0), 0);
  const foraDoLimite = aq && periodos.some((p) => p.inicio && p.inicio > aq.limite_gozo);
  const saldo = aq?.saldo != null && aq.saldo > 0 ? aq.saldo : null;

  function validar(): string | null {
    if (preenchidos.length === 0) return "Informe o início e os dias de ao menos um período.";
    for (const p of preenchidos) {
      const d = Number(p.dias);
      if (!Number.isInteger(d) || d < 5 || d > 30) return "Cada período deve ter de 5 a 30 dias (CLT art. 134).";
      const ab = Number(p.abono || 0);
      if (!Number.isInteger(ab) || ab < 0 || ab > 10) return "Abono pecuniário: de 0 a 10 dias.";
    }
    if (preenchidos.length > 1 && !preenchidos.some((p) => Number(p.dias) >= 14)) return "Ao fracionar, um dos períodos precisa ter ao menos 14 dias.";
    const ord = [...preenchidos].sort((a, b) => a.inicio.localeCompare(b.inicio));
    if (ord.some((p, i) => i > 0 && p.inicio <= fimDe(ord[i - 1]))) return "Os períodos se sobrepõem.";
    if (saldo != null && total > saldo) return `O total (${total} dias, com abono) passa do saldo do período (${saldo} dias).`;
    return null;
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault(); setErro(null);
    const v = validar();
    if (v) { setErro(v); return; }
    setSalvando(true);
    const r = await fetch("/api/pessoas/ferias/programar", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        pessoa_id: pessoa.id, observacao: obs, aquisitivo_id: aq?.id ?? null, ja_no_questor: jaNoQuestor,
        periodos: preenchidos.map((p) => ({ inicio: p.inicio, fim: fimDe(p), dias_abono: Number(p.abono) || null })),
      }),
    });
    const j = await r.json().catch(() => ({}));
    setSalvando(false);
    if (!r.ok) { setErro(j.error ?? "Falha ao programar."); return; }
    if (jaNoQuestor) { onFim(`Férias de ${pessoa.nome} registradas no Núcleo (já lançadas no Questor, nada foi enviado para lá). Já estão na agenda.`); return; }
    const q = j.questor as { enviados: number; falhas: string[]; avisos: string[] } | undefined;
    const noQuestor = q && q.falhas.length === 0 && q.enviados > 0 ? " Também foram para a programação do Questor."
      : q?.falhas.length ? ` Não foram para o Questor: ${q.falhas.join(" · ")}` : "";
    onFim(`Férias de ${pessoa.nome} programadas. Já estão na agenda e ${pessoa.nome} foi avisado(a).${noQuestor}${q?.avisos.length ? ` Avisos do Questor: ${q.avisos.join(" · ")}` : ""}`);
  }

  return (
    <form className="fpg-form" onSubmit={salvar} style={{ marginBottom: 12 }}>
      <div>
        <strong>Programar férias de {pessoa.nome}</strong> <span className="sub-info">({pessoa.setor})</span>
        {aq && <div className="sub-info">Aquisitivo {dataBR(aq.inicio_aquisitivo)} a {dataBR(aq.fim_aquisitivo)} · iniciar até <strong>{dataBR(aq.limite_gozo)}</strong>{saldo != null ? ` · saldo ${saldo} dias` : ""}</div>}
      </div>
      {periodos.map((p, i) => (
        <div className="linha-add" key={i} style={{ marginTop: 0 }}>
          <span className="sub-info" style={{ minWidth: 70 }}>{i + 1}º período</span>
          <label className="campo-inline"><span>Início</span>
            <input className="search" type="date" required={i === 0} value={p.inicio} min={i === 0 ? undefined : periodos[i - 1].inicio}
                   onChange={(e) => set(i, "inicio", e.target.value)} />
          </label>
          <label className="campo-inline"><span>Dias de gozo</span>
            <input className="search" type="number" min={5} max={30} style={{ width: 90, minWidth: 90, flex: "none" }} value={p.dias}
                   onChange={(e) => set(i, "dias", e.target.value)} />
          </label>
          <label className="campo-inline"><span>Fim</span>
            <input className="search" type="date" value={fimDe(p)} min={p.inicio || undefined}
                   onChange={(e) => { if (p.inicio && e.target.value >= p.inicio) set(i, "dias", String(diasEntre(p.inicio, e.target.value))); }} />
          </label>
          <label className="campo-inline"><span>Abono (venda)</span>
            <input className="search" type="number" min={0} max={10} placeholder="0" style={{ width: 80, minWidth: 80, flex: "none" }} value={p.abono}
                   onChange={(e) => set(i, "abono", e.target.value)} />
          </label>
          {periodos.length > 1 && <button type="button" className="btn-remover" title="Tirar este período" onClick={() => setPeriodos((ps) => ps.filter((_, k) => k !== i))}>✕</button>}
        </div>
      ))}
      {periodos.length < 3 && (
        <div><button type="button" className="btn" onClick={() => setPeriodos((ps) => [...ps, { inicio: "", dias: "", abono: "" }])}>
          + {periodos.length === 1 ? "Segundo" : "Terceiro"} período
        </button></div>
      )}
      <label className="fpg-check">
        <input type="checkbox" checked={jaNoQuestor} onChange={(e) => setJaNoQuestor(e.target.checked)} />
        <span><strong>Já lançada no Questor</strong> — o DP já lançou estas férias lá; só registra no Núcleo (não envia ao Questor, para não duplicar).</span>
      </label>
      <label className="campo"><span>Observação (opcional)</span>
        <input className="search" value={obs} onChange={(e) => setObs(e.target.value)} placeholder="Ex.: combinado com a pessoa em 10/10" />
      </label>
      {periodos.some((p) => p.inicio && p.inicio >= hoje && !dentroDoPrazo(p.inicio, hoje)) && (
        <div className="banner">Fora do prazo normal de pedido (dia 15 do mês anterior, ex.: {dataBR(prazoParaSolicitar(periodos.find((p) => p.inicio)!.inicio))}). Como é programação do líder/RH, é permitido.</div>
      )}
      {foraDoLimite && <div className="banner error">Atenção: há início depois da data limite ({dataBR(aq!.limite_gozo)}) — férias em dobro.</div>}
      {erro && <div className="banner error">{erro}</div>}
      <div className="fp-acoes">
        <button className="btn primary" type="submit" disabled={salvando}>{salvando ? "Salvando…" : jaNoQuestor ? "Registrar" : "Programar"}</button>
        <button className="btn" type="button" onClick={onCancelar} disabled={salvando}>Cancelar</button>
        {total > 0 && <span className="sub-info">Total: <strong>{total} dias</strong>{saldo != null ? ` de ${saldo}` : ""}</span>}
      </div>
    </form>
  );
}

function FormAquisitivo({ pessoa, aq, onFim }: { pessoa: Pessoa; aq: Aquisitivo | null; onFim: (msg: string) => void }) {
  const [inicio, setInicio] = useState(aq?.inicio_aquisitivo ?? "");
  const [fim, setFim] = useState(aq?.fim_aquisitivo ?? "");
  const [limite, setLimite] = useState(aq?.limite_gozo ?? "");
  const [saldo, setSaldo] = useState(aq?.saldo != null ? String(aq.saldo) : "30");
  const [obs, setObs] = useState(aq?.observacao ?? "");
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, setSalvando] = useState(false);

  function mudarInicio(v: string) {
    setInicio(v);
    if (v && /^\d{4}-\d{2}-\d{2}$/.test(v)) {
      const f = fimAquisitivoSugerido(v);
      setFim(f); setLimite(limiteSugerido(f));
    }
  }

  async function salvar(e: React.FormEvent) {
    e.preventDefault(); setErro(null); setSalvando(true);
    const r = await fetch("/api/pessoas/ferias/aquisitivos", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ pessoa_id: pessoa.id, inicio_aquisitivo: inicio, fim_aquisitivo: fim, limite_gozo: limite, saldo: Number(saldo.replace(",", ".")) || null, observacao: obs }),
    });
    const j = await r.json().catch(() => ({}));
    setSalvando(false);
    if (!r.ok) { setErro(j.error ?? "Falha ao salvar."); return; }
    onFim(`Período aquisitivo de ${pessoa.nome} salvo.`);
  }

  return (
    <form className="fpg-form" onSubmit={salvar} style={{ marginBottom: 12 }}>
      <strong>Período aquisitivo de {pessoa.nome}</strong>
      <span className="sub-info"> · o fim e o limite são sugeridos (fim + 12 meses − 30 dias) e podem ser ajustados</span>
      <div className="linha-add">
        <label className="campo-inline"><span>Início aquisitivo</span><input className="search" type="date" value={inicio} onChange={(e) => mudarInicio(e.target.value)} /></label>
        <label className="campo-inline"><span>Fim aquisitivo</span><input className="search" type="date" value={fim} onChange={(e) => { setFim(e.target.value); if (e.target.value) setLimite(limiteSugerido(e.target.value)); }} /></label>
        <label className="campo-inline"><span>Limite p/ início do gozo</span><input className="search" type="date" value={limite} onChange={(e) => setLimite(e.target.value)} /></label>
        <label className="campo-inline"><span>Saldo (dias)</span><input className="search" style={{ width: 80 }} value={saldo} onChange={(e) => setSaldo(e.target.value)} /></label>
      </div>
      <label className="campo"><span>Observação (opcional)</span>
        <input className="search" value={obs} onChange={(e) => setObs(e.target.value)} />
      </label>
      {erro && <div className="banner error">{erro}</div>}
      <div className="fp-acoes"><button className="btn primary" type="submit" disabled={salvando}>{salvando ? "Salvando…" : "Salvar período"}</button></div>
    </form>
  );
}
