"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { createSupabaseBrowserClient } from "@/lib/societario/supabase-browser";

// Tipos e textos duplicados do servidor de propósito (lib/pessoas/oportunidades importa código só de servidor).
type StatusResposta = "novo" | "em_analise" | "contatado" | "encerrado";
interface Vaga {
  id: string; titulo: string; area: string; nivel: string; descricao: string;
  atribuicoes: string[]; conhecimentos: string[]; habilidades: string[]; aberta: boolean; created_at: string;
  confidencial?: boolean; divulgada_em?: string | null; divulgacao_erro?: string | null; total_respostas?: number;
}
interface Resposta {
  id: string; vaga_id: string; tipo: "interesse" | "indicacao"; autor_email: string; autor_nome: string | null;
  respostas: Record<string, string>; curriculo_path: string | null; curriculo_nome: string | null;
  status: StatusResposta; anotacao: string | null; created_at: string;
}
type Aba = "abertas" | "respostas" | "vagas";

const STATUS: Record<StatusResposta, string> = { novo: "Novo", em_analise: "Em análise", contatado: "Contatado", encerrado: "Encerrado" };
const PERG_INTERESSE = [
  { campo: "motivo", rotulo: "Por que essa oportunidade despertou seu interesse?", obrigatorio: true },
  { campo: "contribuicao", rotulo: "O que você acredita que poderia contribuir para essa área?", obrigatorio: true },
  { campo: "situacao", rotulo: "Existe alguma situação, dificuldade ou aspecto do trabalho atual que gostaria de compartilhar conosco e que seja importante considerarmos?", obrigatorio: false },
];
const PERG_INDICACAO = [
  { campo: "nome", rotulo: "Nome do profissional", obrigatorio: true, longo: false },
  { campo: "relacao", rotulo: "Qual é sua relação com essa pessoa?", obrigatorio: true, longo: false },
  { campo: "perfil", rotulo: "Por que você acredita que ela tem o perfil para essa oportunidade? Quais conhecimentos, habilidades ou atitudes você destacaria?", obrigatorio: true, longo: true },
  { campo: "cultura", rotulo: "Na sua opinião, quais características dessa pessoa têm afinidade com a cultura e os valores da PHD?", obrigatorio: true, longo: true },
  { campo: "telefone", rotulo: "Telefone/WhatsApp para contato", obrigatorio: true, longo: false },
];
const ROTULOS: Record<string, string> = Object.fromEntries([...PERG_INTERESSE, ...PERG_INDICACAO].map((p) => [p.campo, p.rotulo]));
const MAX = 10 * 1024 * 1024;

const dataBR = (iso: string) => new Date(iso).toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo", dateStyle: "short", timeStyle: "short" });

async function chamar(url: string, method: string, body: unknown): Promise<string | null> {
  const r = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (!r) return "Falha de conexão.";
  if (r.ok) return null;
  const j = await r.json().catch(() => ({}));
  return j.error || "Erro ao salvar.";
}

export default function Oportunidades({
  vagas, todasVagas, respostas, gestor, abaInicial,
}: { vagas: Vaga[]; todasVagas: Vaga[]; respostas: Resposta[]; gestor: boolean; abaInicial: Aba }) {
  const [aba, setAba] = useState<Aba>(gestor ? abaInicial : "abertas");
  return (
    <div className="opv">
      {gestor && (
        <div className="opv-abas">
          <button className={aba === "abertas" ? "on" : ""} onClick={() => setAba("abertas")}>Vagas abertas</button>
          <button className={aba === "respostas" ? "on" : ""} onClick={() => setAba("respostas")}>Respostas <span>{respostas.length}</span></button>
          <button className={aba === "vagas" ? "on" : ""} onClick={() => setAba("vagas")}>Vagas</button>
        </div>
      )}
      {aba === "abertas" && <VagasAbertas vagas={vagas} />}
      {aba === "respostas" && gestor && <Respostas vagas={todasVagas} respostas={respostas} />}
      {aba === "vagas" && gestor && <GestaoVagas vagas={todasVagas} />}
    </div>
  );
}

/* ---------------- Colaborador ---------------- */

function VagasAbertas({ vagas }: { vagas: Vaga[] }) {
  const [sel, setSel] = useState<Vaga | null>(null);
  if (sel) return <DetalheVaga vaga={sel} voltar={() => setSel(null)} />;
  if (!vagas.length) return <p className="opv-vazio">Nenhuma vaga aberta no momento.</p>;
  return (
    <div className="opv-grade">
      {vagas.map((v) => (
        <button key={v.id} className="opv-card" onClick={() => setSel(v)}>
          <strong>{v.titulo}</strong>
          <span>Área: {v.area || "—"}</span>
          <span>Nível: {v.nivel || "—"}</span>
          <span><b>{v.total_respostas ?? 0}</b> {(v.total_respostas ?? 0) === 1 ? "resposta" : "respostas"}</span>
          <em>{v.confidencial === false ? "Ver vaga / compartilhar no LinkedIn ›" : "Ver vaga ›"}</em>
        </button>
      ))}
    </div>
  );
}

function Lista({ titulo, itens }: { titulo: string; itens: string[] }) {
  if (!itens.length) return null;
  return (
    <section className="opv-sec">
      <h3>{titulo}</h3>
      <ul>{itens.map((i) => <li key={i}>{i}</li>)}</ul>
    </section>
  );
}

function CompartilharLinkedin({ vaga }: { vaga: Vaga }) {
  const [copiado, setCopiado] = useState(false);
  const texto = `A PHD Contábil está contratando: ${vaga.titulo}.\nInteressados: junior@phdcontabil.com.br | (11) 98787-0111\n#vagas #contabilidade #oportunidade`;
  const arte = (f: "png" | "pdf") => `/api/pessoas/oportunidades/vagas/${vaga.id}/arte?formato=${f}`;
  async function copiar() {
    await navigator.clipboard.writeText(texto).catch(() => null);
    setCopiado(true); setTimeout(() => setCopiado(false), 2000);
  }
  return (
    <section className="opv-sec">
      <h3>Compartilhar no LinkedIn</h3>
      <p className="opv-desc">
        1) Baixe a imagem da vaga. 2) Abra o LinkedIn (o texto já vai pronto) e <b>anexe a imagem baixada</b> ao post — o LinkedIn não permite anexar imagem por link.
      </p>
      <div className="opv-botoes">
        <a className="opv-mini" href={arte("png")} download>Baixar imagem (PNG)</a>
        <a className="opv-mini" href={arte("pdf")} download>Baixar PDF</a>
        <a className="opv-mini" href={`https://www.linkedin.com/feed/?shareActive=true&text=${encodeURIComponent(texto)}`} target="_blank" rel="noopener noreferrer">Abrir LinkedIn</a>
        <button type="button" className="opv-mini" onClick={copiar}>{copiado ? "Texto copiado!" : "Copiar texto"}</button>
      </div>
    </section>
  );
}

function DetalheVaga({ vaga, voltar }: { vaga: Vaga; voltar: () => void }) {
  const [modo, setModo] = useState<null | "interesse" | "indicacao" | "enviado">(null);
  return (
    <div className="opv-vaga">
      <button className="opv-voltar" onClick={voltar}>‹ Voltar às vagas</button>
      <h2 className="opv-titulo">OPORTUNIDADE DE EMPREGO e DESENVOLVIMENTO</h2>
      <p className="opv-intro">
        Este é um espaço confidencial, criado para que você possa indicar um amigo(a) ou profissional que considere ter o perfil para esta oportunidade.
      </p>
      <p className="opv-intro">
        Você também pode manifestar seu próprio interesse em atuar nessa área. Essa manifestação não significa que haverá remanejamento imediato ou futuro, mas permite que a PHD conheça melhor seus interesses, habilidades e objetivos de desenvolvimento profissional.
      </p>
      <section className="opv-sec">
        <h3>Características da vaga</h3>
        <ul className="opv-carac">
          <li><strong>Área:</strong> {vaga.area}</li>
          <li><strong>Nível:</strong> {vaga.nivel}</li>
        </ul>
        {vaga.descricao && <p className="opv-desc">{vaga.descricao}</p>}
      </section>
      <Lista titulo="Atribuições do cargo" itens={vaga.atribuicoes} />
      <Lista titulo="Conhecimentos necessários" itens={vaga.conhecimentos} />
      <Lista titulo="Habilidades e atitudes" itens={vaga.habilidades} />
      {vaga.confidencial === false && <CompartilharLinkedin vaga={vaga} />}

      <section className="opv-sec opv-part">
        <h3>Sua participação</h3>
        {modo === "enviado" ? (
          <p className="opv-ok">
            Obrigado por participar! Sua contribuição é importante para que possamos conhecer novos talentos e identificar oportunidades de desenvolvimento dentro da PHD.
            <br /><br />
            <button className="btn" onClick={() => setModo("indicacao")}>+ Indicar outro profissional</button>
          </p>
        ) : (
          <>
            <p>Como deseja participar?</p>
            <div className="opv-botoes">
              <button className={modo === "indicacao" ? "on" : ""} onClick={() => setModo("indicacao")}>Indicar um profissional</button>
              <button className={modo === "interesse" ? "on" : ""} onClick={() => setModo("interesse")}>Manifestar interesse</button>
            </div>
            {modo === "interesse" && <FormInteresse vagaId={vaga.id} pronto={() => setModo("enviado")} />}
            {modo === "indicacao" && <FormIndicacao vagaId={vaga.id} pronto={() => setModo("enviado")} />}
          </>
        )}
      </section>
    </div>
  );
}

function FormInteresse({ vagaId, pronto }: { vagaId: string; pronto: () => void }) {
  const [v, setV] = useState<Record<string, string>>({});
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);
  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setEnviando(true); setErro("");
    const err = await chamar("/api/pessoas/oportunidades/respostas", "POST", { vaga_id: vagaId, tipo: "interesse", ...v });
    setEnviando(false);
    if (err) setErro(err); else pronto();
  }
  return (
    <form className="opv-form" onSubmit={enviar}>
      {PERG_INTERESSE.map((p, i) => (
        <label key={p.campo}>
          <span>{i + 1}. {p.rotulo}{p.obrigatorio ? " *" : " (opcional)"}</span>
          <textarea rows={4} required={p.obrigatorio} value={v[p.campo] ?? ""} onChange={(e) => setV({ ...v, [p.campo]: e.target.value })} />
        </label>
      ))}
      <p className="opv-nota">Seu nome e e-mail são registrados automaticamente pelo login.</p>
      {erro && <p className="opv-erro">{erro}</p>}
      <button type="submit" className="opv-enviar" disabled={enviando}>{enviando ? "Enviando…" : "Enviar manifestação"}</button>
    </form>
  );
}

function FormIndicacao({ vagaId, pronto }: { vagaId: string; pronto: () => void }) {
  const [v, setV] = useState<Record<string, string>>({});
  const [arq, setArq] = useState<File | null>(null);
  const [erro, setErro] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function enviar(e: React.FormEvent) {
    e.preventDefault();
    setErro("");
    let curriculo_path = "";
    if (arq) {
      if (!/\.(pdf|docx?)$/i.test(arq.name)) return setErro("Currículo deve ser PDF, DOC ou DOCX.");
      if (arq.size > MAX) return setErro("Currículo acima de 10 MB.");
    }
    setEnviando(true);
    if (arq) {
      const r = await fetch("/api/pessoas/oportunidades/upload", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ vaga_id: vagaId, nome: arq.name, tamanho: arq.size }),
      }).catch(() => null);
      const j = r ? await r.json().catch(() => ({})) : {};
      if (!r?.ok) { setEnviando(false); return setErro(j.error || "Falha ao preparar o envio do currículo."); }
      const up = await createSupabaseBrowserClient().storage.from("opv-curriculos").uploadToSignedUrl(j.path, j.token, arq);
      if (up.error) { setEnviando(false); return setErro("Falha ao enviar o currículo."); }
      curriculo_path = j.path;
    }
    const err = await chamar("/api/pessoas/oportunidades/respostas", "POST", {
      vaga_id: vagaId, tipo: "indicacao", ...v, curriculo_path, curriculo_nome: arq?.name ?? "",
    });
    setEnviando(false);
    if (err) setErro(err); else pronto();
  }

  return (
    <form className="opv-form" onSubmit={enviar}>
      <h4>Conte um pouco sobre a sua indicação:</h4>
      {PERG_INDICACAO.map((p) => (
        <label key={p.campo}>
          <span>{p.rotulo} *</span>
          {p.longo
            ? <textarea rows={4} required value={v[p.campo] ?? ""} onChange={(e) => setV({ ...v, [p.campo]: e.target.value })} />
            : <input required type={p.campo === "telefone" ? "tel" : "text"} value={v[p.campo] ?? ""} onChange={(e) => setV({ ...v, [p.campo]: e.target.value })} />}
        </label>
      ))}
      <label>
        <span>Currículo (opcional — PDF, DOC ou DOCX, até 10 MB)</span>
        <input type="file" accept=".pdf,.doc,.docx" onChange={(e) => setArq(e.target.files?.[0] ?? null)} />
      </label>
      {erro && <p className="opv-erro">{erro}</p>}
      <button type="submit" className="opv-enviar" disabled={enviando}>{enviando ? "Enviando…" : "Enviar indicação"}</button>
    </form>
  );
}

/* ---------------- Gestão ---------------- */

function Respostas({ vagas, respostas }: { vagas: Vaga[]; respostas: Resposta[] }) {
  const [filtro, setFiltro] = useState("");
  const lista = filtro ? respostas.filter((r) => r.vaga_id === filtro) : respostas;
  const titulo = (id: string) => vagas.find((v) => v.id === id)?.titulo ?? "—";
  return (
    <>
      <div className="opv-barra">
        <select value={filtro} onChange={(e) => setFiltro(e.target.value)}>
          <option value="">Todas as vagas</option>
          {vagas.map((v) => <option key={v.id} value={v.id}>{v.titulo}{v.aberta ? "" : " (fechada)"}</option>)}
        </select>
        <span className="opv-nota">Confidencial — visível só para a gestão (T.I. e Junior).</span>
      </div>
      {!lista.length ? <p className="opv-vazio">Nenhuma resposta ainda.</p> : (
        <div className="opv-respostas">
          {lista.map((r) => <LinhaResposta key={r.id} r={r} vaga={titulo(r.vaga_id)} />)}
        </div>
      )}
    </>
  );
}

function LinhaResposta({ r, vaga }: { r: Resposta; vaga: string }) {
  const router = useRouter();
  const [status, setStatus] = useState<StatusResposta>(r.status);
  const [nota, setNota] = useState(r.anotacao ?? "");
  const [msg, setMsg] = useState("");
  async function salvar(patch: Record<string, unknown>) {
    setMsg("Salvando…");
    const err = await chamar("/api/pessoas/oportunidades/respostas", "PATCH", { id: r.id, ...patch });
    setMsg(err ?? "Salvo.");
    if (!err) router.refresh();
  }
  return (
    <div className="opv-resp">
      <div className="opv-resp-cab">
        <span className={`opv-tipo ${r.tipo}`}>{r.tipo === "interesse" ? "Manifestação de interesse" : "Indicação"}</span>
        <strong>{r.autor_nome || r.autor_email}</strong>
        <span className="opv-cinza">{r.autor_email}</span>
        <span className="opv-cinza">{vaga}</span>
        <span className="opv-cinza">{dataBR(r.created_at)}</span>
        <select className={`opv-st ${status}`} value={status} onChange={(e) => { const s = e.target.value as StatusResposta; setStatus(s); salvar({ status: s }); }}>
          {Object.entries(STATUS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
        </select>
      </div>
      <details>
        <summary>Ver detalhes</summary>
        <dl>
          {Object.entries(r.respostas).map(([k, val]) => (
            <div key={k}><dt>{ROTULOS[k] ?? k}</dt><dd>{val}</dd></div>
          ))}
        </dl>
        {r.curriculo_path && (
          <a className="opv-download" href={`/api/pessoas/oportunidades/curriculo?id=${r.id}`} target="_blank" rel="noreferrer">
            Baixar currículo ({r.curriculo_nome})
          </a>
        )}
        <label className="opv-anot">
          <span>Anotação interna</span>
          <textarea rows={2} value={nota} onChange={(e) => setNota(e.target.value)} />
        </label>
        <button className="opv-mini" onClick={() => salvar({ anotacao: nota })}>Salvar anotação</button>
        {msg && <span className="opv-cinza"> {msg}</span>}
      </details>
    </div>
  );
}

const VAZIA = { id: "", titulo: "", area: "", nivel: "", descricao: "", atribuicoes: "", conhecimentos: "", habilidades: "", aberta: true, confidencial: true };
type Edicao = typeof VAZIA;

function GestaoVagas({ vagas }: { vagas: Vaga[] }) {
  const router = useRouter();
  const [ed, setEd] = useState<Edicao | null>(null);
  const [erro, setErro] = useState("");

  function editar(v: Vaga) {
    setErro("");
    setEd({ ...v, atribuicoes: v.atribuicoes.join("\n"), conhecimentos: v.conhecimentos.join("\n"), habilidades: v.habilidades.join("\n"), confidencial: v.confidencial !== false });
  }
  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (!ed) return;
    const err = await chamar("/api/pessoas/oportunidades/vagas", ed.id ? "PATCH" : "POST", ed);
    if (err) return setErro(err);
    setEd(null); router.refresh();
  }
  async function alternar(v: Vaga) {
    const err = await chamar("/api/pessoas/oportunidades/vagas", "PATCH", { id: v.id, aberta: !v.aberta });
    if (err) setErro(err); else router.refresh();
  }
  async function reenviar(v: Vaga) {
    if (!confirm(`Reenviar a divulgação da vaga "${v.titulo}" por e-mail para geral@phdcontabil.com.br (com o PDF anexo)?`)) return;
    setErro("");
    const err = await chamar("/api/pessoas/oportunidades/vagas", "PUT", { id: v.id });
    if (err) setErro(err);
    router.refresh();
  }

  if (ed) {
    const campo = (k: keyof Edicao, rot: string, longo = false) => (
      <label>
        <span>{rot}</span>
        {longo
          ? <textarea rows={5} value={String(ed[k])} onChange={(e) => setEd({ ...ed, [k]: e.target.value })} />
          : <input value={String(ed[k])} onChange={(e) => setEd({ ...ed, [k]: e.target.value })} />}
      </label>
    );
    return (
      <form className="opv-form opv-edvaga" onSubmit={salvar}>
        <h4>{ed.id ? "Editar vaga" : "Nova vaga"}</h4>
        {campo("titulo", "Título *")}
        {campo("area", "Área")}
        {campo("nivel", "Nível")}
        {campo("descricao", "Texto adicional (opcional)", true)}
        {campo("atribuicoes", "Atribuições do cargo (uma por linha)", true)}
        {campo("conhecimentos", "Conhecimentos necessários (um por linha)", true)}
        {campo("habilidades", "Habilidades e atitudes (uma por linha)", true)}
        <label className="opv-check">
          <input type="checkbox" checked={ed.aberta} onChange={(e) => setEd({ ...ed, aberta: e.target.checked })} /> Vaga aberta
        </label>
        <label className="opv-check">
          <input type="checkbox" checked={ed.confidencial} onChange={(e) => setEd({ ...ed, confidencial: e.target.checked })} /> Vaga confidencial (não divulgar por e-mail)
        </label>
        {!ed.confidencial && <p className="opv-vazio">Ao salvar, a vaga aberta será divulgada uma única vez por e-mail para geral@phdcontabil.com.br, com o PDF anexo.</p>}
        {erro && <p className="opv-erro">{erro}</p>}
        <div className="opv-botoes">
          <button type="submit" className="on">Salvar</button>
          <button type="button" onClick={() => setEd(null)}>Cancelar</button>
        </div>
      </form>
    );
  }

  return (
    <>
      <div className="opv-barra"><button className="opv-mini" onClick={() => { setErro(""); setEd({ ...VAZIA }); }}>+ Nova vaga</button></div>
      {erro && <p className="opv-erro">{erro}</p>}
      <table className="opv-tab">
        <thead><tr><th>Vaga</th><th>Área</th><th>Nível</th><th>Situação</th><th>Divulgação</th><th /></tr></thead>
        <tbody>
          {vagas.map((v) => (
            <tr key={v.id}>
              <td><strong>{v.titulo}</strong></td><td>{v.area}</td><td>{v.nivel}</td>
              <td><span className={`opv-sit ${v.aberta ? "aberta" : "fechada"}`}>{v.aberta ? "Aberta" : "Fechada"}</span></td>
              <td>
                {v.divulgada_em ? `Divulgada em ${dataBR(v.divulgada_em)}` : v.confidencial !== false ? "Confidencial" : "Não divulgada"}
                {v.divulgacao_erro && <div className="opv-erro">Erro na divulgação: {v.divulgacao_erro}</div>}
              </td>
              <td className="opv-acoes">
                <button className="opv-mini" onClick={() => editar(v)}>Editar</button>
                <button className="opv-mini" onClick={() => alternar(v)}>{v.aberta ? "Fechar" : "Abrir"}</button>
                {v.confidencial === false && v.aberta && <button className="opv-mini" onClick={() => reenviar(v)}>Reenviar divulgação</button>}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
