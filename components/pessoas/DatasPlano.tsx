"use client";

// Datas e campanhas (Etapa 2): plano da comissão, convite à equipe, fechamento, histórico e avisos à gestão.
// O servidor já entrega só o que cada pessoa pode ver: `l.plano` é null para quem não está na comissão,
// e convite, fechamento e histórico só chegam para a gestão.
import { useState } from "react";
import type { LinhaDataVM, TarefaVM } from "@/lib/pessoas/datas-ideias";
import type { AvisoVM } from "@/lib/pessoas/datas-plano";
import { CONFIRMACAO, reais, STATUS_TAREFA, type StatusTarefa } from "@/lib/pessoas/datas-plano-regras";

export type Acao = (corpo: Record<string, unknown>, depois?: () => void) => Promise<boolean>;
const base = (l: LinhaDataVM) => ({ data_id: l.data_id, ano: l.ano, _rota: "plano" });
const dataBR = (iso: string) => iso.split("-").reverse().join("/");
const COR_CONF = { aceito: "#16a34a", ajuda: "#f59e0b" } as const;
const COR_STATUS: Record<StatusTarefa, string> = { a_fazer: "#64748b", em_andamento: "#2563eb", feita: "#16a34a" };

// ---------- plano da comissão -------------------------------------------------------------------
export function PainelPlano({ l, gestao, ocupado, acao }: { l: LinhaDataVM; gestao: boolean; ocupado: boolean; acao: Acao }) {
  const [roteiro, setRoteiro] = useState(l.plano?.roteiro ?? "");
  const [t, setT] = useState({ titulo: "", membro: "", prazo: "" });
  const plano = l.plano;

  if (!plano) {
    return <div className="di-aviso">🔒 O plano da comissão (roteiro e tarefas) aparece só para quem está na comissão desta data. Entre na comissão para ver.</div>;
  }
  const semResposta = plano.tarefas.filter((x) => !x.confirmacao).length;

  return (
    <>
      {gestao ? (
        <div className="di-gestao">
          <h4>Gestão · roteiro e comunicação</h4>
          <textarea className="di-input" style={{ minHeight: 120 }} value={roteiro} onChange={(e) => setRoteiro(e.target.value)} maxLength={6000}
            placeholder="Explique como vai ser: etapas, datas importantes, recados…" aria-label="Roteiro da comissão" />
          <div className="di-lin">
            <button type="button" className="btn dm-mini" disabled={ocupado || roteiro === plano.roteiro} onClick={() => acao({ acao: "salvar_roteiro", ...base(l), roteiro })}>Salvar roteiro</button>
          </div>
        </div>
      ) : (
        <div className="di-sec">
          <h4>Roteiro</h4>
          <div className="di-aviso" style={{ whiteSpace: "pre-wrap" }}>{plano.roteiro || "A gestão ainda não publicou o roteiro."}</div>
        </div>
      )}

      <div className="di-sec">
        <h4>Quem faz o quê</h4>
        {plano.tarefas.length === 0 && <p className="dm-vazio">Nenhuma tarefa ainda.</p>}
        {plano.tarefas.map((x) => <CartaoTarefa key={x.id} t={x} avisoEnviado={plano.aviso_enviado} gestao={gestao} ocupado={ocupado} acao={acao} />)}
      </div>

      {gestao && (
        <>
          <div className="di-gestao">
            <h4>Nova tarefa</h4>
            <div className="di-lin">
              <input className="di-input" style={{ flex: 2 }} value={t.titulo} onChange={(e) => setT({ ...t, titulo: e.target.value })} maxLength={160} placeholder="Ex.: Decoração e música" aria-label="Tarefa" />
              <select className="di-input" value={t.membro} onChange={(e) => setT({ ...t, membro: e.target.value })} aria-label="Responsável">
                <option value="">{l.membros.length ? "Responsável…" : "(sem voluntários)"}</option>
                {l.membros.map((m) => <option key={m.id} value={m.id}>{m.nome}</option>)}
              </select>
              <input className="di-input" type="date" style={{ maxWidth: 150 }} value={t.prazo} onChange={(e) => setT({ ...t, prazo: e.target.value })} aria-label="Prazo" />
              <button type="button" className="btn dm-mini" disabled={ocupado || !t.titulo.trim() || !t.membro}
                onClick={() => acao({ acao: "add_tarefa", ...base(l), titulo: t.titulo, membro_id: Number(t.membro), prazo: t.prazo || null }, () => setT({ titulo: "", membro: "", prazo: "" }))}>Adicionar</button>
            </div>
          </div>

          <div className="di-sec">
            <h4>Aviso à comissão</h4>
            <p className="dm-aviso" style={{ margin: "0 0 8px" }}>
              Cada voluntário recebe por e-mail o roteiro e a(s) tarefa(s) dele, com um botão para responder <strong>Aceito</strong> ou <strong>Preciso de ajuda</strong>.
              Se a resposta ficar pendente, ele recebe um lembrete 3 dias antes do prazo.
            </p>
            <div className="di-acoes">
              <button type="button" className="btn primary dm-mini" disabled={ocupado || l.membros.length === 0}
                onClick={() => { if (confirm(`Enviar o plano por e-mail a ${l.membros.length} ${l.membros.length === 1 ? "pessoa" : "pessoas"} da comissão?`)) acao({ acao: "enviar_plano", ...base(l) }); }}>
                📧 {plano.aviso_enviado ? "Enviar o aviso de novo" : "Enviar o aviso à comissão"}
              </button>
              {plano.aviso_enviado && <span className="dm-pilula" style={{ background: "#16a34a", marginLeft: 0 }}>aviso enviado{semResposta ? ` · ${semResposta} sem resposta` : ""}</span>}
            </div>
          </div>
          <Fechamento l={l} ocupado={ocupado} acao={acao} />
        </>
      )}
    </>
  );
}

function CartaoTarefa({ t, avisoEnviado, gestao, ocupado, acao }: { t: TarefaVM; avisoEnviado: boolean; gestao: boolean; ocupado: boolean; acao: Acao }) {
  const conf = t.confirmacao
    ? <span className="dm-pilula" style={{ background: COR_CONF[t.confirmacao], marginLeft: 0 }}>{CONFIRMACAO[t.confirmacao]}</span>
    : <span className="dm-pilula" style={{ background: "#64748b", marginLeft: 0 }}>{avisoEnviado ? "Aguardando resposta" : "Aviso não enviado"}</span>;
  return (
    <div className={`di-tarefa${t.minha ? " minha" : ""}`}>
      <div className="di-ideia-topo"><strong>{t.titulo}</strong>{conf}</div>
      <div className="di-sub">
        <span>Responsável: <strong>{t.resp_nome}{t.minha ? " (você)" : ""}</strong></span>
        {t.prazo && <span>prazo {dataBR(t.prazo)}</span>}
        <span className="dm-pilula" style={{ background: COR_STATUS[t.status], marginLeft: 0 }}>{STATUS_TAREFA[t.status]}</span>
      </div>
      {(gestao || t.minha) && (
        <div className="di-acoes" style={{ marginTop: 8 }}>
          {t.minha && !t.confirmacao && (
            <>
              <button type="button" className="btn primary dm-mini" disabled={ocupado} onClick={() => acao({ acao: "confirmar_tarefa", _rota: "plano", tarefa_id: t.id, resposta: "aceito" })}>✔ Aceito</button>
              <button type="button" className="btn dm-mini" disabled={ocupado} onClick={() => acao({ acao: "confirmar_tarefa", _rota: "plano", tarefa_id: t.id, resposta: "ajuda" })}>🆘 Preciso de ajuda</button>
            </>
          )}
          <select className="di-input" style={{ width: "auto" }} value={t.status} disabled={ocupado} aria-label="Andamento da tarefa"
            onChange={(e) => acao({ acao: "status_tarefa", _rota: "plano", tarefa_id: t.id, status: e.target.value })}>
            {(Object.keys(STATUS_TAREFA) as StatusTarefa[]).map((s) => <option key={s} value={s}>{STATUS_TAREFA[s]}</option>)}
          </select>
          {gestao && <button type="button" className="btn dm-mini" style={{ color: "var(--div)" }} disabled={ocupado}
            onClick={() => { if (confirm(`Remover a tarefa "${t.titulo}"?`)) acao({ acao: "rm_tarefa", _rota: "plano", tarefa_id: t.id }); }}>Remover</button>}
        </div>
      )}
    </div>
  );
}

// ---------- fechamento e histórico (gestão) ------------------------------------------------------
function Fechamento({ l, ocupado, acao }: { l: LinhaDataVM; ocupado: boolean; acao: Acao }) {
  const [custo, setCusto] = useState("");
  const [nota, setNota] = useState("");
  const f = l.fechar;
  if (!f || !f.pode) return null;
  const alvo = { data_id: l.data_id, ano: f.ano, _rota: "plano" };
  return (
    <div className="di-gestao">
      <h4>Fechamento da data · edição de {f.ano}</h4>
      {f.feito ? (
        <>
          <div><span className="dm-pilula" style={{ background: "#16a34a", marginLeft: 0 }}>Encerrada</span> Custo real <strong>{reais(f.feito.custo)}</strong>{f.feito.nota && <><br /><small>{f.feito.nota}</small></>}</div>
          <small>Já está no histórico desta data.</small>
          <div><button type="button" className="btn dm-mini" disabled={ocupado} onClick={() => { if (confirm("Reabrir o fechamento para corrigir os valores?")) acao({ acao: "reabrir", ...alvo }); }}>Reabrir para corrigir</button></div>
        </>
      ) : (
        <>
          <div className="di-lin">
            <input className="di-input di-peq" style={{ width: 140 }} value={custo} onChange={(e) => setCusto(e.target.value)} inputMode="decimal" placeholder="Custo real (R$)" aria-label="Custo real" />
            <input className="di-input" value={nota} onChange={(e) => setNota(e.target.value)} maxLength={1000} placeholder="O que funcionou e o que melhorar" aria-label="Nota" />
            <button type="button" className="btn dm-mini" disabled={ocupado || !custo.trim()} onClick={() => acao({ acao: "fechar", ...alvo, custo_real: custo, nota }, () => { setCusto(""); setNota(""); })}>Registrar fechamento</button>
          </div>
          <small>Depois do evento, registre o custo real e uma nota curta. Isso alimenta o histórico dos próximos anos.</small>
        </>
      )}
    </div>
  );
}

export function Historico({ l }: { l: LinhaDataVM }) {
  if (!l.historico.length && !(l.fechar?.pode)) return null;
  return (
    <div className="di-sec">
      <h4>Histórico de anos anteriores · só gestão</h4>
      {l.historico.length === 0 && <p className="dm-vazio">Ainda não há registro de anos anteriores.</p>}
      {l.historico.map((h) => (
        <div key={h.ano} className="di-membro">
          <div><strong>{h.ano}: {h.fez}</strong><small>{h.custo != null ? `Custo real ${reais(h.custo)}` : "Fechamento não registrado"}{h.nota ? ` · ${h.nota}` : ""}</small></div>
        </div>
      ))}
    </div>
  );
}

// ---------- convite à equipe (gestão) ------------------------------------------------------------
export function PainelConvite({ l, ocupado, acao }: { l: LinhaDataVM; ocupado: boolean; acao: Acao }) {
  const c = l.convite;
  const [dias, setDias] = useState(String(c?.dias ?? 45));
  const [folder, setFolder] = useState<{ assunto: string; html: string } | null>(null);
  const [msg, setMsg] = useState("");
  if (!c) return null;

  async function verFolder() {
    if (folder) { setFolder(null); return; }
    try {
      const r = await fetch("/api/pessoas/datas-marcos/plano", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "convite_ver", data_id: l.data_id, ano: l.ano }) });
      const d = await r.json();
      if (r.ok) setFolder({ assunto: d.assunto, html: d.html }); else alert(d.error ?? "Não consegui montar o folder.");
    } catch { alert("Sem conexão. Tente de novo."); }
  }
  const enviadoEm = c.enviado_em ? new Date(c.enviado_em).toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" }) : null;

  return (
    <>
      <div className="di-gestao">
        <h4>Convite à equipe · só gestão</h4>
        <small>Um e-mail em formato de folder, com as cores da data, enviado a todos os colaboradores: avisa que a data está chegando e convida a dar ideias ou entrar na comissão.</small>
        <div className="di-lin">
          <label className="di-chk">
            <input type="checkbox" checked={c.auto} disabled={ocupado} onChange={(e) => acao({ acao: "convite_config", ...base(l), auto: e.target.checked, dias: Number(dias) || 45 })} /> Enviar automaticamente
          </label>
          <input className="di-input di-min" type="number" min={1} max={365} value={dias} onChange={(e) => setDias(e.target.value)}
            onBlur={() => Number(dias) !== c.dias && acao({ acao: "convite_config", ...base(l), dias: Number(dias) || 45 })} aria-label="Dias antes da data" />
          <span>dias antes da data</span>
        </div>
        <div className="di-lin">
          <button type="button" className="btn dm-mini" onClick={verFolder}>{folder ? "Ocultar folder" : "👀 Ver o folder"}</button>
          <button type="button" className="btn dm-mini" disabled={ocupado}
            onClick={async () => { if (await acao({ acao: "convite_para_mim", ...base(l) })) setMsg("Prévia enviada para o seu e-mail."); }}>📨 Enviar prévia para mim</button>
          <button type="button" className="btn primary dm-mini" disabled={ocupado}
            onClick={async () => {
              if (!confirm(enviadoEm ? "O convite já foi enviado. Enviar de novo a todos os colaboradores?" : "Enviar o convite agora a todos os colaboradores?")) return;
              if (await acao({ acao: "convite_enviar", ...base(l), reenviar: Boolean(enviadoEm) })) setMsg("Convite enviado a toda a equipe.");
            }}>📧 Enviar agora a todos</button>
          {enviadoEm && <span className="dm-pilula" style={{ background: "#16a34a", marginLeft: 0 }}>enviado em {enviadoEm}</span>}
        </div>
        {msg && <small style={{ color: "#16a34a" }}>{msg}</small>}
        <small>Se ainda houver vaga ou prazo aberto, sai um lembrete 7 dias antes do fim do prazo. Só e-mail por enquanto. O envio automático começa desligado.</small>
      </div>
      {folder && (
        <div className="di-sec">
          <small className="dm-aviso">Assunto: {folder.assunto}</small>
          <iframe title="Folder do convite" sandbox="" srcDoc={folder.html} className="di-folder" />
        </div>
      )}
    </>
  );
}

// ---------- avisos à gestão ----------------------------------------------------------------------
export function CartaoAvisos({ avisos }: { avisos: AvisoVM[] }) {
  return (
    <div className="dm-card" style={{ marginBottom: 16 }}>
      <h3>🔔 Avisos à gestão <span>resumo por e-mail todo dia às 8h30, só quando há novidade</span></h3>
      <div style={{ padding: "16px 18px 18px", display: "grid", gap: 10 }}>
        {avisos.length === 0 && <p className="dm-vazio" style={{ margin: 0, padding: 0 }}>Sem novidades desde o último resumo.</p>}
        {avisos.map((a) => <div key={a.id}><strong>{a.evento}:</strong> {a.texto} <small style={{ color: "var(--muted)" }}>({a.quando})</small></div>)}
        <small style={{ color: "var(--muted)" }}>O e-mail só sai depois que o RH ligar o lembrete &quot;Novidades de Datas e campanhas&quot; na aba Lembretes. Enquanto estiver desligado, as novidades ficam guardadas aqui.</small>
      </div>
    </div>
  );
}
