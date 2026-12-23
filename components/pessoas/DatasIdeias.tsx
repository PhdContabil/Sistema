"use client";

// Datas e campanhas: ideias da equipe e comissão de cada data.
// Todos participam; a gestão (Júnior, Julia Rodrigues e T.I.) aprova, modera e configura vagas, prazo e orçamento.
// O servidor já entrega só o que cada pessoa pode ver (o orçamento, por exemplo).
import { useState } from "react";
import { useRouter } from "next/navigation";
import type { IdeiaVM, LinhaDataVM } from "@/lib/pessoas/datas-ideias";
import type { AvisoVM } from "@/lib/pessoas/datas-plano";
import { PUBLICOS, STATUS_IDEIA, type StatusIdeia } from "@/lib/pessoas/datas-ideias-regras";
import { CartaoAvisos, Historico, PainelConvite, PainelPlano } from "./DatasPlano";

const CRITERIOS: [string, string][] = [
  ["Aderência ao objetivo", "A proposta faz sentido para a ocasião e para a cultura da PHD?"],
  ["Participação e inclusão", "Permite a participação de diferentes perfis e setores? Há alternativa para quem não puder participar?"],
  ["Orçamento", "O custo estimado cabe no limite aprovado?"],
  ["Operação", "A ação interfere em fechamentos, prazos fiscais ou atendimento ao cliente?"],
  ["Viabilidade", "Há tempo, pessoas, espaço e fornecedores para executar a proposta?"],
  ["Experiência", "A ação tende a gerar integração, reconhecimento, aprendizado ou bem-estar?"],
];
const COR_STATUS: Record<StatusIdeia, string> = { aprovada: "#16a34a", analise: "#64748b", guardada: "#f59e0b", nao: "#dc2626" };
const brl = (v: number | null) => (v == null ? "" : v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));
const dataBR = (iso: string) => iso.split("-").reverse().join("/");

async function enviar(corpo: Record<string, unknown>): Promise<{ ok: boolean; dados: Record<string, unknown> }> {
  try {
    // `_rota: "plano"` manda para o plano da comissão, convite e fechamento; o resto é de ideias e comissão.
    const { _rota, ...dados } = corpo;
    const r = await fetch(`/api/pessoas/datas-marcos/${_rota === "plano" ? "plano" : "ideias"}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(dados) });
    return { ok: r.ok, dados: await r.json().catch(() => ({})) };
  } catch {
    return { ok: false, dados: { error: "Sem conexão. Tente de novo." } };
  }
}

type Aberto = { tipo: "ideia" | "comissao" | "convite"; chave: string; aba?: "com" | "plano" };
export interface AberturaInicial { chave: string; painel: "ideia" | "comissao" | "plano" }

export default function DatasIdeias({ linhas, gestao, pessoas, avisos = [], abrirInicial = null }: {
  linhas: LinhaDataVM[]; gestao: boolean; pessoas: { email: string; nome: string }[]; avisos?: AvisoVM[]; abrirInicial?: AberturaInicial | null;
}) {
  const router = useRouter();
  // Os e-mails (convite, plano) abrem direto a data e o painel certos.
  const [aberto, setAberto] = useState<Aberto | null>(() =>
    abrirInicial && linhas.some((l) => `${l.data_id}-${l.ano}` === abrirInicial.chave)
      ? { tipo: abrirInicial.painel === "ideia" ? "ideia" : "comissao", chave: abrirInicial.chave, aba: abrirInicial.painel === "plano" ? "plano" : "com" }
      : null);
  const [ocupado, setOcupado] = useState(false);
  const [aviso, setAviso] = useState("");

  const linha = aberto ? linhas.find((l) => `${l.data_id}-${l.ano}` === aberto.chave) ?? null : null;
  const ordenadas = [...linhas].sort((a, b) => a.ordem.localeCompare(b.ordem));

  async function acao(corpo: Record<string, unknown>, depois?: () => void): Promise<boolean> {
    setOcupado(true);
    const r = await enviar(corpo);
    setOcupado(false);
    if (!r.ok) { alert(String(r.dados.error ?? "Não consegui salvar.")); return false; }
    if (r.dados.avisado) setAviso("Ideia aprovada. O autor foi avisado por e-mail.");
    if (corpo.acao === "enviar_plano") setAviso(`Plano enviado por e-mail a ${r.dados.enviados} ${r.dados.enviados === 1 ? "pessoa" : "pessoas"} da comissão.`);
    if (corpo.acao === "convite_enviar") setAviso(`Convite enviado por e-mail a ${r.dados.enviados} colaboradores.`);
    depois?.();
    router.refresh();
    return true;
  }

  return (
    <>
      {gestao && <CartaoAvisos avisos={avisos} />}
      <div className="dm-card">
        <h3>Datas comemorativas, campanhas e festas <span>Escolha uma data para dar ideias ou entrar na comissão</span></h3>
        <table className="dm-tab">
          <thead>
            <tr>
              <th>Quando</th><th>Evento</th><th>Comissão</th><th>Participe</th>
              {gestao && <><th>Orçamento (R$)</th><th>Meta de vagas</th></>}
            </tr>
          </thead>
          <tbody>
            {ordenadas.map((l) => {
              const chave = `${l.data_id}-${l.ano}`;
              const aprov = l.ideias.filter((i) => i.status === "aprovada").length;
              return (
                <tr key={chave}>
                  <td><strong>{l.quando}</strong></td>
                  <td>
                    {l.titulo}
                    <div className="di-sub">
                      {aprov > 0 && <span className="dm-pilula" style={{ background: "#16a34a", marginLeft: 0 }}>✅ {aprov} {aprov === 1 ? "ideia aprovada" : "ideias aprovadas"}</span>}
                      {l.prazo_ideias && <span>{l.ideias_encerradas ? `ideias encerradas em ${dataBR(l.prazo_ideias)}` : `ideias até ${dataBR(l.prazo_ideias)}`}</span>}
                      {gestao && l.fechar?.pode && !l.fechar.feito && <span className="dm-pilula" style={{ background: "#f59e0b", marginLeft: 0 }}>fechar a edição de {l.fechar.ano}</span>}
                    </div>
                  </td>
                  <td>
                    {l.meta_vagas ? `${l.membros.length} de ${l.meta_vagas} ${l.meta_vagas === 1 ? "vaga" : "vagas"}` : `${l.membros.length} ${l.membros.length === 1 ? "voluntário" : "voluntários"}`}
                    {!l.aberta && <span className="dm-pilula" style={{ background: "#dc2626" }}>fechada</span>}
                  </td>
                  <td>
                    <div className="di-acoes">
                      <button type="button" className="btn primary dm-mini" onClick={() => setAberto({ tipo: "ideia", chave })}>
                        💡 {l.ideias_encerradas ? "Ver ideias" : "Quero dar uma ideia"}{l.ideias.length ? ` (${l.ideias.length})` : ""}
                      </button>
                      <button type="button" className="btn dm-mini" onClick={() => setAberto({ tipo: "comissao", chave, aba: "com" })}>
                        {l.eu_na_comissao ? "✓ Na comissão" : l.eu_na_espera ? "⏳ Na lista de espera" : l.aberta ? "🙋 Quero ajudar" : "⏳ Lista de espera"}
                      </button>
                      {gestao && <button type="button" className="btn dm-mini" onClick={() => setAberto({ tipo: "convite", chave })}>📧 Convite{l.convite?.enviado_em ? " ✓" : ""}</button>}
                    </div>
                  </td>
                  {gestao && (
                    <>
                      <td>
                        <input
                          className="di-input di-peq" defaultValue={brl(l.orcamento)} placeholder="0,00" inputMode="decimal" aria-label={`Orçamento de ${l.titulo}`}
                          onBlur={(e) => { if (e.target.value !== brl(l.orcamento)) acao({ acao: "config", data_id: l.data_id, ano: l.ano, orcamento: e.target.value.trim() || null }); }}
                        />
                      </td>
                      <td>
                        <input
                          className="di-input di-min" type="number" min={1} defaultValue={l.meta_vagas ?? ""} placeholder="—" aria-label={`Meta de vagas de ${l.titulo}`}
                          onBlur={(e) => { if (e.target.value !== String(l.meta_vagas ?? "")) acao({ acao: "config", data_id: l.data_id, ano: l.ano, meta_vagas: e.target.value ? Number(e.target.value) : null }); }}
                        />
                      </td>
                    </>
                  )}
                </tr>
              );
            })}
          </tbody>
        </table>
        {aviso && <p className="dm-aviso" style={{ padding: "0 16px 12px" }}>{aviso}</p>}
      </div>

      {linha && aberto && (
        <>
          <div className="di-veu" onClick={() => setAberto(null)} />
          <aside className="di-gaveta" role="dialog" aria-label={aberto.tipo === "ideia" ? "Ideias" : "Comissão"}>
            <div className="di-topo">
              <div>
                <h2>{aberto.tipo === "ideia" ? "💡 Ideias para" : aberto.tipo === "convite" ? "📧 Convite à equipe:" : "🙋 Comissão:"} {linha.titulo}</h2>
                <small>{linha.quando}{linha.ano ? ` de ${linha.ano}` : ""}</small>
              </div>
              <button type="button" className="di-x" onClick={() => setAberto(null)} aria-label="Fechar">×</button>
            </div>
            {aberto.tipo === "comissao" && (
              <div className="di-abas">
                <button type="button" className={aberto.aba !== "plano" ? "on" : ""} onClick={() => setAberto({ ...aberto, aba: "com" })}>Comissão</button>
                <button type="button" className={aberto.aba === "plano" ? "on" : ""} onClick={() => setAberto({ ...aberto, aba: "plano" })}>Plano da comissão{linha.plano ? "" : " 🔒"}</button>
              </div>
            )}
            <div className="di-corpo">
              {aberto.tipo === "ideia" && <PainelIdeias l={linha} gestao={gestao} ocupado={ocupado} acao={acao} />}
              {aberto.tipo === "convite" && <PainelConvite l={linha} ocupado={ocupado} acao={acao} />}
              {aberto.tipo === "comissao" && (aberto.aba === "plano"
                ? <PainelPlano l={linha} gestao={gestao} ocupado={ocupado} acao={acao} />
                : <PainelComissao l={linha} gestao={gestao} ocupado={ocupado} acao={acao} pessoas={pessoas} />)}
            </div>
          </aside>
        </>
      )}
    </>
  );
}

type Acao = (corpo: Record<string, unknown>, depois?: () => void) => Promise<boolean>;
const base = (l: LinhaDataVM) => ({ data_id: l.data_id, ano: l.ano });

// ---------- ideias ------------------------------------------------------------------------------
function PainelIdeias({ l, gestao, ocupado, acao }: { l: LinhaDataVM; gestao: boolean; ocupado: boolean; acao: Acao }) {
  const vazio = { nome: "", descricao: "", objetivo: "", positivos: "", atencao: "", custo: "", publico: PUBLICOS[0] };
  const [f, setF] = useState(vazio);
  const set = (k: keyof typeof vazio) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  return (
    <>
      {gestao && (
        <div className="di-gestao">
          <h4>Gestão</h4>
          <div className="di-lin">
            <label>Receber ideias até</label>
            <input type="date" className="di-input" defaultValue={l.prazo_ideias ?? ""} id="di-prazo" />
            <button type="button" className="btn dm-mini" disabled={ocupado}
              onClick={() => acao({ acao: "config", ...base(l), prazo_ideias: (document.getElementById("di-prazo") as HTMLInputElement).value || null })}>Salvar</button>
          </div>
          <small>Depois do prazo o formulário fecha para os colaboradores; você pode estender quando quiser. Marque em cada ideia se foi aprovada: ela fica fixada para a comissão e o autor recebe um e-mail.</small>
        </div>
      )}

      {l.ideias_encerradas ? (
        <div className="di-aviso">⏰ O prazo para novas ideias desta data terminou. Você ainda pode ver as ideias, reagir e comentar.</div>
      ) : (
        <>
          <details className="di-refl" open>
            <summary>🧭 Como avaliamos as ideias (leia antes de enviar)</summary>
            <p>Estas perguntas ajudam a entender quando uma ideia pode ser viabilizada ou não.</p>
            <table className="dm-tab"><tbody>{CRITERIOS.map(([c, q]) => <tr key={c}><td><strong>{c}</strong></td><td>{q}</td></tr>)}</tbody></table>
          </details>
          <div className="di-sec">
            <h4>Sua ideia</h4>
            <label className="di-campo">Nome da ideia<input className="di-input" value={f.nome} onChange={set("nome")} maxLength={120} placeholder="Ex.: Amigo chocolate (para a Páscoa)" /></label>
            <label className="di-campo">Descrição resumida da proposta<textarea className="di-input" value={f.descricao} onChange={set("descricao")} placeholder="Ex.: cada um traz uma caixa de bombom ou barra de chocolate e sorteamos no dia" /></label>
            <label className="di-campo">Qual é o objetivo da ideia e como ela melhora a experiência dos colaboradores?<textarea className="di-input" value={f.objetivo} onChange={set("objetivo")} /></label>
            <label className="di-campo">Pontos positivos / benefícios esperados<textarea className="di-input" value={f.positivos} onChange={set("positivos")} /></label>
            <label className="di-campo">Pontos de atenção / possíveis dificuldades<textarea className="di-input" value={f.atencao} onChange={set("atencao")} /></label>
            <label className="di-campo">Estimativa de custo, materiais ou fornecedores (se souber)<input className="di-input" value={f.custo} onChange={set("custo")} maxLength={500} placeholder="Ex.: não sei" /></label>
            <label className="di-campo">Público
              <select className="di-input" value={f.publico} onChange={set("publico")}>{PUBLICOS.map((p) => <option key={p}>{p}</option>)}</select>
            </label>
            <button type="button" className="btn primary" disabled={ocupado || !f.nome.trim() || !f.descricao.trim()}
              onClick={() => acao({ acao: "enviar_ideia", ...base(l), ...f }, () => setF(vazio))}>Enviar ideia</button>
          </div>
        </>
      )}

      <div className="di-sec">
        <h4>Ideias já enviadas ({l.ideias.length})</h4>
        {l.ideias.length === 0 && <p className="dm-vazio">Ainda não há ideias para esta data. Seja a primeira pessoa!</p>}
        {l.ideias.map((i) => <CartaoIdeia key={i.id} i={i} l={l} gestao={gestao} ocupado={ocupado} acao={acao} />)}
      </div>
    </>
  );
}

function CartaoIdeia({ i, l, gestao, ocupado, acao }: { i: IdeiaVM; l: LinhaDataVM; gestao: boolean; ocupado: boolean; acao: Acao }) {
  const [texto, setTexto] = useState("");
  return (
    <div className={`di-ideia${i.status === "aprovada" ? " aprovada" : ""}`}>
      <div className="di-ideia-topo">
        <strong>{i.nome}</strong>
        {gestao && <button type="button" className="btn dm-mini" style={{ color: "var(--div)" }} disabled={ocupado}
          onClick={() => { if (confirm(`Apagar a ideia "${i.nome}" e seus comentários?`)) acao({ acao: "apagar_ideia", ideia_id: i.id }); }}>🗑️ Apagar</button>}
      </div>
      <div className="di-sub">
        <span>Ideia de {i.autor_nome}{i.minha ? " (você)" : ""}</span>
        <span className="dm-pilula" style={{ background: COR_STATUS[i.status], marginLeft: 0 }}>{STATUS_IDEIA[i.status]}</span>
      </div>
      {i.minha && i.status === "aprovada" && <div className="di-aviso">🎉 Sua ideia foi aprovada! Você recebeu um aviso por e-mail.</div>}
      {gestao && (
        <div className="di-acoes" style={{ margin: "8px 0" }}>
          {(["aprovada", "analise", "guardada", "nao"] as StatusIdeia[]).map((s) => (
            <button key={s} type="button" disabled={ocupado} className={`btn dm-mini${i.status === s ? " primary" : ""}`}
              onClick={() => i.status !== s && acao({ acao: "status_ideia", ideia_id: i.id, status: s })}>
              {s === "aprovada" ? "✅ Aprovar" : s === "analise" ? "Em análise" : s === "guardada" ? "Guardar" : "Não será feita"}
            </button>
          ))}
          {i.status === "aprovada" && !l.membros.some((m) => m.nome === i.autor_nome) && (
            <button type="button" className="btn dm-mini" disabled={ocupado} onClick={() => acao({ acao: "convidar_autor", ideia_id: i.id })}>Convidar {i.autor_nome.split(" ")[0]} para a comissão</button>
          )}
        </div>
      )}
      <dl className="di-dl">
        <dt>Proposta</dt><dd>{i.descricao}</dd>
        {i.objetivo && <><dt>Objetivo</dt><dd>{i.objetivo}</dd></>}
        {i.positivos && <><dt>Pontos positivos</dt><dd>{i.positivos}</dd></>}
        {i.atencao && <><dt>Pontos de atenção</dt><dd>{i.atencao}</dd></>}
        {i.custo && <><dt>Custo estimado</dt><dd>{i.custo}</dd></>}
        <dt>Público</dt><dd>{i.publico}</dd>
      </dl>
      <div className="di-acoes">
        <button type="button" disabled={ocupado} className={`btn dm-mini${i.minha_reacao === "curti" ? " primary" : ""}`} onClick={() => acao({ acao: "reagir", ideia_id: i.id, tipo: "curti" })}>😎 Curti! {i.curti}</button>
        <button type="button" disabled={ocupado} className={`btn dm-mini${i.minha_reacao === "chuva" ? " primary" : ""}`} onClick={() => acao({ acao: "reagir", ideia_id: i.id, tipo: "chuva" })}>🌧️ Vai chover! {i.chuva}</button>
        <span className="di-sub">{i.comentarios.length} {i.comentarios.length === 1 ? "comentário" : "comentários"}</span>
      </div>
      <div className="di-coments">
        {i.comentarios.map((c) => (
          <p key={c.id}><span><strong>{c.autor}:</strong> {c.texto}</span>
            {gestao && <button type="button" className="btn dm-mini" disabled={ocupado} aria-label="Apagar comentário" onClick={() => acao({ acao: "apagar_comentario", comentario_id: c.id })}>🗑️</button>}
          </p>
        ))}
        <div className="di-lin">
          <input className="di-input" value={texto} maxLength={1000} onChange={(e) => setTexto(e.target.value)} placeholder="Comente: complemente ou lance outra ideia…" />
          <button type="button" className="btn dm-mini" disabled={ocupado || !texto.trim()} onClick={() => acao({ acao: "comentar", ideia_id: i.id, texto }, () => setTexto(""))}>Comentar</button>
        </div>
      </div>
    </div>
  );
}

// ---------- comissão ----------------------------------------------------------------------------
function PainelComissao({ l, gestao, ocupado, acao, pessoas }: { l: LinhaDataVM; gestao: boolean; ocupado: boolean; acao: Acao; pessoas: { email: string; nome: string }[] }) {
  const [nota, setNota] = useState("");
  const [novo, setNovo] = useState("");
  const aprovadas = l.ideias.filter((i) => i.status === "aprovada");
  const n = l.membros.length;
  const pct = l.meta_vagas ? Math.min(100, Math.round((n / l.meta_vagas) * 100)) : 0;
  const disponiveis = pessoas.filter((p) => !l.membros.some((m) => m.nome === p.nome) && !l.espera.some((m) => m.nome === p.nome));

  return (
    <>
      {gestao && (
        <div className="di-gestao">
          <h4>Gestão</h4>
          <div className="di-lin">
            <label>Meta de vagas</label>
            <input type="number" min={1} className="di-input di-min" id="di-meta" defaultValue={l.meta_vagas ?? ""} placeholder="sem limite" />
            <button type="button" className="btn dm-mini" disabled={ocupado}
              onClick={() => { const v = (document.getElementById("di-meta") as HTMLInputElement).value; acao({ acao: "config", ...base(l), meta_vagas: v ? Number(v) : null }); }}>Salvar</button>
            {l.aberta
              ? <button type="button" className="btn dm-mini" disabled={ocupado} onClick={() => acao({ acao: "config", ...base(l), candidaturas: "fechada" })}>🔒 Fechar candidaturas</button>
              : <button type="button" className="btn dm-mini" disabled={ocupado} onClick={() => acao({ acao: "config", ...base(l), candidaturas: "aberta" })}>🔓 Reabrir candidaturas</button>}
          </div>
          <div className="di-lin">
            <select className="di-input" value={novo} onChange={(e) => setNovo(e.target.value)} aria-label="Adicionar pessoa à comissão">
              <option value="">Adicionar uma pessoa à comissão…</option>
              {disponiveis.map((p) => <option key={p.email} value={p.email}>{p.nome}</option>)}
            </select>
            <button type="button" className="btn dm-mini" disabled={ocupado || !novo} onClick={() => acao({ acao: "add_membro", ...base(l), email: novo }, () => setNovo(""))}>Adicionar</button>
          </div>
          <div className="di-lin">
            <label>Orçamento (R$)</label>
            <input className="di-input di-peq" id="di-orc" inputMode="decimal" defaultValue={brl(l.orcamento)} placeholder="0,00" />
            <button type="button" className="btn dm-mini" disabled={ocupado}
              onClick={() => acao({ acao: "config", ...base(l), orcamento: (document.getElementById("di-orc") as HTMLInputElement).value.trim() || null })}>Salvar</button>
            <label className="di-chk"><input type="checkbox" checked={l.mostra_orcamento} disabled={ocupado} onChange={(e) => acao({ acao: "config", ...base(l), mostra_orcamento: e.target.checked })} /> mostrar à comissão</label>
          </div>
          <small>A meta é uma referência, não uma regra: fecha sozinha quando chega ao número, e quem entrou ao mesmo tempo continua na comissão.</small>
        </div>
      )}

      {aprovadas.length === 0
        ? <div className="di-aviso">💡 Ainda não há ideia aprovada para esta data. Quando a gestão aprovar, ela aparece aqui para a comissão.</div>
        : (
          <div className="di-sec">
            <h4>{aprovadas.length > 1 ? "Ideias aprovadas" : "Ideia aprovada"} · o que vai ser feito</h4>
            {aprovadas.map((i) => (
              <div key={i.id} className="di-ideia aprovada">
                <div className="di-ideia-topo"><strong>✅ {i.nome}</strong></div>
                <div className="di-sub"><span>Ideia de {i.autor_nome}</span></div>
                <dl className="di-dl">
                  <dt>Proposta</dt><dd>{i.descricao}</dd>
                  {i.objetivo && <><dt>Objetivo</dt><dd>{i.objetivo}</dd></>}
                  {i.atencao && <><dt>Pontos de atenção</dt><dd>{i.atencao}</dd></>}
                  {i.custo && <><dt>Custo estimado</dt><dd>{i.custo}</dd></>}
                  <dt>Público</dt><dd>{i.publico}</dd>
                </dl>
              </div>
            ))}
          </div>
        )}

      <div className="di-sec">
        <h4>Vagas</h4>
        {l.meta_vagas ? (
          <>
            <div><strong>{n} de {l.meta_vagas}</strong> {l.aberta ? "· abertas" : <span className="dm-pilula" style={{ background: "#dc2626", marginLeft: 0 }}>candidaturas fechadas</span>}</div>
            <div className="dm-barra" style={{ margin: "6px 0" }}><div style={{ width: `${pct}%`, background: l.aberta ? "var(--accent)" : "var(--div)" }} /></div>
            <small className="dm-aviso">{l.aberta ? "A meta é uma referência. Quando chegar ao número, as candidaturas fecham." : "Quando alguém sair, o primeiro da lista de espera entra."}</small>
          </>
        ) : <div><strong>{n}</strong> {n === 1 ? "voluntário" : "voluntários"} · sem meta definida</div>}
      </div>

      {l.eu_na_comissao ? (
        <div className="di-sec"><span className="dm-pilula" style={{ background: "#16a34a", marginLeft: 0 }}>Você está na comissão</span>{" "}
          <button type="button" className="btn dm-mini" disabled={ocupado} onClick={() => acao({ acao: "sair", ...base(l) })}>Sair da comissão</button></div>
      ) : l.eu_na_espera ? (
        <div className="di-sec"><div className="di-aviso">Você está na lista de espera.
          <div style={{ marginTop: 8 }}><button type="button" className="btn dm-mini" disabled={ocupado} onClick={() => acao({ acao: "sair", ...base(l) })}>Sair da lista de espera</button></div></div></div>
      ) : l.aberta ? (
        <div className="di-sec">
          <h4>Quero ajudar</h4>
          <label className="di-campo">Tem alguma ideia ou algo que gostaria de cuidar? (opcional)
            <textarea className="di-input" value={nota} onChange={(e) => setNota(e.target.value)} maxLength={500} placeholder="Ex.: posso cuidar da decoração, ou conheço um fornecedor" /></label>
          <button type="button" className="btn primary" disabled={ocupado} onClick={() => acao({ acao: "candidatar", ...base(l), nota }, () => setNota(""))}>Quero fazer parte da comissão</button>
        </div>
      ) : (
        <div className="di-sec"><div className="di-aviso">As candidaturas desta data estão fechadas. Você pode entrar na lista de espera: se alguém sair, o primeiro da fila entra.
          <div style={{ marginTop: 8 }}><button type="button" className="btn primary dm-mini" disabled={ocupado} onClick={() => acao({ acao: "entrar_espera", ...base(l) })}>⏳ Entrar na lista de espera</button></div></div></div>
      )}

      <div className="di-sec">
        <h4>Comissão ({n})</h4>
        {n === 0 && <p className="dm-vazio">Ninguém ainda.</p>}
        {l.membros.map((m) => (
          <div key={m.id} className="di-membro">
            <div><strong>{m.nome}{m.sou_eu ? " (você)" : ""}</strong>{m.nota && <small>“{m.nota}”</small>}</div>
            {gestao && <button type="button" className="btn dm-mini" style={{ color: "var(--div)" }} disabled={ocupado} onClick={() => acao({ acao: "rm_membro", membro_id: m.id })}>Remover</button>}
          </div>
        ))}
      </div>

      {l.espera.length > 0 && (
        <div className="di-sec">
          <h4>Lista de espera ({l.espera.length})</h4>
          {gestao
            ? l.espera.map((m) => (
              <div key={m.id} className="di-membro"><strong>{m.nome}</strong>
                <span className="di-acoes">
                  <button type="button" className="btn dm-mini" disabled={ocupado} onClick={() => acao({ acao: "chamar", membro_id: m.id })}>Chamar agora</button>
                  <button type="button" className="btn dm-mini" style={{ color: "var(--div)" }} disabled={ocupado} onClick={() => acao({ acao: "rm_membro", membro_id: m.id })}>Remover</button>
                </span></div>))
            : <p className="dm-vazio">{l.espera.length} {l.espera.length === 1 ? "pessoa aguardando" : "pessoas aguardando"}.</p>}
        </div>
      )}

      {!gestao && l.orcamento_liberado && <div className="di-aviso">💰 Orçamento definido para esta data: <strong>R$ {brl(l.orcamento) || "a definir"}</strong></div>}
      {gestao && <Historico l={l} />}
    </>
  );
}
