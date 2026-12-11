"use client";
// Financeiro › Régua de Cobrança: cobrança automática por WhatsApp (ticket #1461).
import { useEffect, useMemo, useState } from "react";

type Nivel = "primeira" | "lembrete" | "bloqueio" | "encerramento";
interface Config { ativo: boolean; intervalo: number; limite_dia: number; escritorios: number[]; textos: Record<Nivel, string> }
interface Envio { id: number; data: string; escritorio: number; codigocliente: number; cliente: string; telefone: string | null; nivel: Nivel; qtd: number; valor: number; documentos: string; texto: string; status: string; erro: string | null; enviado_em: string | null }
interface Pausa { escritorio: number; codigocliente: number; cliente: string; motivo: string; ate: string | null; criado_por: string }
interface Contato { escritorio: number; codigocliente: number; cliente: string; celular: string; atualizado_por: string }
interface Dados { hoje: string; config: Config; padroes: Record<Nivel, string>; conexao: string; envios: Envio[]; pausas: Pausa[]; contatos: Contato[]; error?: string }

const NOME_NIVEL: Record<Nivel, string> = { primeira: "1ª cobrança", lembrete: "Lembrete", bloqueio: "Aviso de bloqueio", encerramento: "Encerramento" };
const STATUS: Record<string, { nome: string; cor: string }> = {
  previa: { nome: "Prévia", cor: "#64748b" }, fila: { nome: "Na fila", cor: "#d97706" }, enviado: { nome: "Enviado", cor: "#16a34a" },
  erro: { nome: "Erro", cor: "#e5484d" }, sem_telefone: { nome: "Sem celular", cor: "#b45309" }, cancelado: { nome: "Cancelado", cor: "#6b7280" },
};
const ESC: Record<number, string> = { 1: "PHD Contábil", 893: "PHD Digital", 2: "PHD Negócios" };
const brl = (v: number) => (v ?? 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dt = (s: string) => s.slice(0, 10).split("-").reverse().join("/");

export default function ReguaCobranca() {
  const [d, setD] = useState<Dados | null>(null);
  const [aba, setAba] = useState<"hoje" | "historico" | "contatos" | "pausados" | "config">("hoje");
  const [fCel, setFCel] = useState("");
  const [fSit, setFSit] = useState("");
  const [cel, setCel] = useState<Record<string, string>>({});
  const [zap, setZap] = useState<{ nome: string; numero: string }[] | null>(null);
  const [cfg, setCfg] = useState<Config | null>(null);
  const [msg, setMsg] = useState("");
  const [ocupado, setOcupado] = useState(false);
  const [aberto, setAberto] = useState<number | null>(null);
  const [busca, setBusca] = useState("");
  const [teste, setTeste] = useState("");
  const [qr, setQr] = useState<string | null>(null);

  async function carregar() {
    const r = await fetch("/api/financeiro/regua-cobranca?dias=60"); const j = await r.json();
    setD(j); if (j.config) setCfg(j.config);
  }
  useEffect(() => { void carregar(); }, []);
  async function acao(corpo: object, ok?: string) {
    setOcupado(true); setMsg("");
    try {
      const r = await fetch("/api/financeiro/regua-cobranca", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) });
      const j = await r.json();
      setMsg(r.ok ? (ok ?? "Feito.") + (j.total != null ? ` ${j.total} cliente(s) na lista${j.semTelefone ? `, ${j.semTelefone} sem celular` : ""}.` : "") : j.error ?? "Falha.");
      await carregar();
    } finally { setOcupado(false); }
  }

  const filtrar = (l: Envio[]) => {
    const b = busca.trim().toLowerCase(), c = fCel.replace(/\D/g, "");
    return l.filter((e) => (!b || e.cliente?.toLowerCase().includes(b) || String(e.codigocliente) === b)
      && (!c || String(e.telefone ?? "").replace(/\D/g, "").includes(c)) && (!fSit || e.status === fSit));
  };
  const hojeTodos = useMemo(() => (d?.envios ?? []).filter((e) => e.data === d?.hoje), [d]);
  const hoje = useMemo(() => filtrar(hojeTodos), [hojeTodos, busca, fCel, fSit]); // eslint-disable-line react-hooks/exhaustive-deps
  const hist = useMemo(() => filtrar((d?.envios ?? []).filter((e) => e.status !== "previa")), [d, busca, fCel, fSit]); // eslint-disable-line react-hooks/exhaustive-deps
  const semCelular = useMemo(() => {
    const vistos = new Map<string, Envio>();
    for (const e of d?.envios ?? []) if (e.status === "sem_telefone") { const k = `${e.escritorio}-${e.codigocliente}`; if (!vistos.has(k)) vistos.set(k, e); }
    const ja = new Set((d?.contatos ?? []).map((c) => `${c.escritorio}-${c.codigocliente}`));
    return [...vistos.values()].filter((e) => !ja.has(`${e.escritorio}-${e.codigocliente}`));
  }, [d]);
  const filtros = (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
      <input className="search" placeholder="Cliente (código ou nome)" value={busca} onChange={(e) => setBusca(e.target.value)} style={{ width: 240 }} />
      <input className="search" placeholder="Celular" value={fCel} onChange={(e) => setFCel(e.target.value)} style={{ width: 150 }} />
      <select className="search" value={fSit} onChange={(e) => setFSit(e.target.value)}>
        <option value="">Situação: todas</option>
        {Object.entries(STATUS).map(([k, v]) => <option key={k} value={k}>{v.nome}</option>)}
      </select>
      {(busca || fCel || fSit) && <button className="btn" style={{ padding: "3px 10px", fontSize: 12 }} onClick={() => { setBusca(""); setFCel(""); setFSit(""); }}>Limpar</button>}
    </div>
  );
  const cont = (l: Envio[], s: string) => l.filter((e) => e.status === s).length;

  if (!d) return <div style={{ opacity: 0.7 }}>Carregando…</div>;
  if (d.error) return <div className="banner error">{d.error}</div>;
  const conectado = d.conexao === "open";

  const Tabela = ({ l, comData }: { l: Envio[]; comData?: boolean }) => (
    <div style={{ overflowX: "auto" }}>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead><tr style={{ textAlign: "left", color: "var(--muted)" }}>{[...(comData ? ["Data"] : []), "Cliente", "Celular", "Mensagem", "Boletos", "Total", "Situação", ""].map((h) => <th key={h} style={{ padding: "6px 8px", fontWeight: 500 }}>{h}</th>)}</tr></thead>
        <tbody>
          {l.map((e) => (
            <tr key={e.id} style={{ borderTop: "1px solid var(--border, #2a3756)", verticalAlign: "top" }}>
              {comData && <td style={{ padding: "6px 8px" }}>{dt(e.data)}</td>}
              <td style={{ padding: "6px 8px" }}><b>{e.codigocliente}</b> {e.cliente}<div style={{ fontSize: 11, opacity: 0.6 }}>{ESC[e.escritorio] ?? e.escritorio}</div></td>
              <td style={{ padding: "6px 8px", whiteSpace: "nowrap" }}>{e.telefone ?? "—"}</td>
              <td style={{ padding: "6px 8px" }}>
                <button className="btn" style={{ padding: "2px 8px", fontSize: 12 }} onClick={() => setAberto(aberto === e.id ? null : e.id)}>{NOME_NIVEL[e.nivel]}</button>
                {aberto === e.id && <div style={{ marginTop: 6, whiteSpace: "pre-wrap", fontSize: 12, opacity: 0.85, maxWidth: 420 }}>{e.texto}</div>}
              </td>
              <td style={{ padding: "6px 8px" }}>{e.qtd}<div style={{ fontSize: 11, opacity: 0.6 }}>{e.documentos}</div></td>
              <td style={{ padding: "6px 8px", whiteSpace: "nowrap" }}>{brl(e.valor)}</td>
              <td style={{ padding: "6px 8px", color: STATUS[e.status]?.cor, fontWeight: 600, whiteSpace: "nowrap" }} title={e.erro ?? ""}>{STATUS[e.status]?.nome ?? e.status}{e.erro && e.status !== "cancelado" ? <div style={{ fontSize: 11, fontWeight: 400, opacity: 0.8, maxWidth: 220, whiteSpace: "normal" }}>{e.erro}</div> : null}</td>
              <td style={{ padding: "6px 8px", whiteSpace: "nowrap" }}>
                {(e.status === "fila" || e.status === "previa") && <button className="btn" style={{ padding: "2px 8px", fontSize: 12 }} disabled={ocupado} onClick={() => { const motivo = window.prompt(`Pausar a cobrança de ${e.cliente}? Motivo (ex.: em acordo):`); if (motivo !== null) void acao({ acao: "pausar", escritorio: e.escritorio, codigocliente: e.codigocliente, cliente: e.cliente, motivo }, "Cliente pausado."); }}>Pausar</button>}{" "}
                {e.status === "fila" && <button className="btn" style={{ padding: "2px 8px", fontSize: 12 }} disabled={ocupado} onClick={() => void acao({ acao: "cancelar", id: e.id }, "Envio cancelado.")}>Cancelar</button>}
                {(e.status === "erro" || e.status === "cancelado") && d.config.ativo && <button className="btn" style={{ padding: "2px 8px", fontSize: 12 }} disabled={ocupado} onClick={() => void acao({ acao: "reenviar", id: e.id }, "Voltou para a fila.")}>Reenviar</button>}
              </td>
            </tr>
          ))}
          {!l.length && <tr><td colSpan={8} style={{ padding: 12, opacity: 0.7 }}>Nada por aqui.</td></tr>}
        </tbody>
      </table>
    </div>
  );

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <div className={`banner ${d.config.ativo ? "" : "error"}`} style={{ flex: "1 1 260px", fontSize: 13 }}>
          <b>{d.config.ativo ? "Régua LIGADA" : "Régua DESLIGADA (modo prévia)"}</b><br />
          {d.config.ativo ? "As mensagens da fila são enviadas nos dias úteis, das 9h às 13h, com intervalo entre elas." : "A lista mostra quem receberia mensagem hoje, mas nada é enviado."}
        </div>
        <div className={`banner ${conectado ? "" : "error"}`} style={{ flex: "1 1 260px", fontSize: 13 }}>
          <b>WhatsApp do Financeiro: {conectado ? "conectado" : d.conexao === "nao_configurado" ? "ainda não configurado" : "desconectado"}</b><br />
          {conectado ? "Pronto para enviar." : <>Leia o QR Code com o celular do Financeiro (WhatsApp › Aparelhos conectados › Conectar um aparelho).{" "}
            {d.conexao !== "nao_configurado" && <button className="btn" style={{ padding: "2px 8px", fontSize: 12 }} disabled={ocupado} onClick={async () => { setOcupado(true); const r = await fetch("/api/financeiro/regua-cobranca", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "qrcode" }) }); const j = await r.json().catch(() => ({})); setQr(j.qr ?? null); setMsg(j.qr ? "QR Code gerado: vale por cerca de 30 segundos. Depois de ler, clique em Atualizar a página." : "Não consegui gerar o QR Code."); setOcupado(false); }}>Mostrar QR Code</button>}
            {qr && <div style={{ marginTop: 8 }}><img src={qr.startsWith("data:") ? qr : `data:image/png;base64,${qr}`} alt="QR Code do WhatsApp" style={{ width: 240, height: 240, background: "#fff", padding: 8, borderRadius: 8 }} /></div>}</>}
        </div>
      </div>

      <div style={{ display: "flex", gap: 6, flexWrap: "wrap", borderBottom: "1px solid var(--border)", paddingBottom: 8 }}>
        {([["hoje", `Hoje (${hojeTodos.length})`], ["historico", "Histórico"], ["contatos", `Contatos${semCelular.length ? ` (${semCelular.length} sem celular)` : ""}`], ["pausados", `Pausados (${d.pausas.length})`], ["config", "Textos e configuração"]] as const).map(([id, nome]) =>
          <button key={id} className={aba === id ? "btn primary" : "btn"} onClick={() => setAba(id)}>{nome}</button>)}
      </div>
      {msg && <div className="banner" style={{ fontSize: 13 }}>{msg}</div>}

      {aba === "hoje" && (<>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", fontSize: 13 }}>
          <span>{dt(d.hoje)} · {cont(hojeTodos, "enviado")} enviado(s) · {cont(hojeTodos, "fila")} na fila · {cont(hojeTodos, "previa")} em prévia · {cont(hojeTodos, "sem_telefone")} sem celular · {cont(hojeTodos, "erro")} erro(s)</span>
          <button className="btn" disabled={ocupado} onClick={() => void acao({ acao: "previa" }, "Lista do dia atualizada.")}>{ocupado ? "Calculando…" : "Atualizar lista de hoje"}</button>
        </div>
        {filtros}
        <Tabela l={hoje} />
      </>)}

      {aba === "historico" && (<>
        {filtros}
        <Tabela l={hist} comData />
      </>)}

      {aba === "contatos" && (
        <div style={{ display: "grid", gap: 14 }}>
          <div style={{ fontSize: 13, opacity: 0.8 }}>O celular informado aqui vale antes do cadastro do Questor. Ao salvar, o Núcleo confere se o número tem WhatsApp.
            {" "}<button className="btn" style={{ padding: "2px 10px", fontSize: 12 }} disabled={ocupado || !conectado} onClick={async () => { setOcupado(true); const r = await fetch("/api/financeiro/regua-cobranca", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "contatos_zap" }) }); const j = await r.json().catch(() => ({})); setZap(j.contatos ?? []); setMsg(`${(j.contatos ?? []).length} contato(s) do WhatsApp carregado(s): comece a digitar o nome no campo do celular para escolher.`); setOcupado(false); }}>Carregar contatos do WhatsApp</button></div>
          <datalist id="zap-contatos">{(zap ?? []).map((z) => <option key={z.numero} value={z.numero.slice(2)}>{z.nome}</option>)}</datalist>
          <div>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>Clientes da régua sem celular válido ({semCelular.length})</div>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead><tr style={{ textAlign: "left", color: "var(--muted)" }}>{["Cliente", "No cadastro do Questor", "Celular (DDD + número)", ""].map((h) => <th key={h} style={{ padding: "6px 8px", fontWeight: 500 }}>{h}</th>)}</tr></thead>
              <tbody>
                {semCelular.map((e) => { const k = `${e.escritorio}-${e.codigocliente}`; return (
                  <tr key={k} style={{ borderTop: "1px solid var(--border, #2a3756)" }}>
                    <td style={{ padding: "6px 8px" }}><b>{e.codigocliente}</b> {e.cliente} <span style={{ fontSize: 11, opacity: 0.6 }}>{ESC[e.escritorio]}</span></td>
                    <td style={{ padding: "6px 8px", fontSize: 12, opacity: 0.75 }}>{e.erro?.replace(/^Sem celular válido no cadastro \((.*)\)$/, "$1") ?? "—"}</td>
                    <td style={{ padding: "6px 8px" }}><input className="search" list="zap-contatos" style={{ width: 200 }} placeholder="11 91234-5678" value={cel[k] ?? ""} onChange={(x) => setCel({ ...cel, [k]: x.target.value })} /></td>
                    <td style={{ padding: "6px 8px" }}><button className="btn" style={{ padding: "2px 10px", fontSize: 12 }} disabled={ocupado || !cel[k]} onClick={() => void acao({ acao: "contato", escritorio: e.escritorio, codigocliente: e.codigocliente, cliente: e.cliente, celular: cel[k] }, "Celular salvo.")}>Salvar</button></td>
                  </tr>); })}
                {!semCelular.length && <tr><td colSpan={4} style={{ padding: 12, opacity: 0.7 }}>Nenhum cliente sem celular. (Clique em "Atualizar lista de hoje" na aba Hoje para recalcular.)</td></tr>}
              </tbody>
            </table>
          </div>
          <div>
            <div style={{ fontWeight: 600, marginBottom: 6 }}>Celulares informados no Núcleo ({d.contatos.length})</div>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <tbody>
                {d.contatos.map((c) => (
                  <tr key={`${c.escritorio}-${c.codigocliente}`} style={{ borderTop: "1px solid var(--border, #2a3756)" }}>
                    <td style={{ padding: "6px 8px" }}><b>{c.codigocliente}</b> {c.cliente} <span style={{ fontSize: 11, opacity: 0.6 }}>{ESC[c.escritorio]}</span></td>
                    <td style={{ padding: "6px 8px" }}>{c.celular}</td>
                    <td style={{ padding: "6px 8px", fontSize: 12, opacity: 0.7 }}>por {c.atualizado_por?.split("@")[0]}</td>
                    <td style={{ padding: "6px 8px" }}><button className="btn" style={{ padding: "2px 10px", fontSize: 12 }} disabled={ocupado} onClick={() => void acao({ acao: "contato", escritorio: c.escritorio, codigocliente: c.codigocliente, celular: "" }, "Celular removido (volta a usar o do Questor).")}>Remover</button></td>
                  </tr>
                ))}
                {!d.contatos.length && <tr><td style={{ padding: 12, opacity: 0.7 }}>Nenhum.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {aba === "pausados" && (
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead><tr style={{ textAlign: "left", color: "var(--muted)" }}>{["Cliente", "Motivo", "Até", "Por", ""].map((h) => <th key={h} style={{ padding: "6px 8px", fontWeight: 500 }}>{h}</th>)}</tr></thead>
          <tbody>
            {d.pausas.map((p) => (
              <tr key={`${p.escritorio}-${p.codigocliente}`} style={{ borderTop: "1px solid var(--border, #2a3756)" }}>
                <td style={{ padding: "6px 8px" }}><b>{p.codigocliente}</b> {p.cliente} <span style={{ fontSize: 11, opacity: 0.6 }}>{ESC[p.escritorio]}</span></td>
                <td style={{ padding: "6px 8px" }}>{p.motivo || "—"}</td>
                <td style={{ padding: "6px 8px" }}>{p.ate ? dt(p.ate) : "sem data"}</td>
                <td style={{ padding: "6px 8px" }}>{p.criado_por?.split("@")[0]}</td>
                <td style={{ padding: "6px 8px" }}><button className="btn" style={{ padding: "2px 8px", fontSize: 12 }} disabled={ocupado} onClick={() => void acao({ acao: "retomar", escritorio: p.escritorio, codigocliente: p.codigocliente }, "Cobrança retomada.")}>Retomar</button></td>
              </tr>
            ))}
            {!d.pausas.length && <tr><td colSpan={5} style={{ padding: 12, opacity: 0.7 }}>Nenhum cliente pausado. Use "Pausar" na lista de hoje (ex.: cliente em acordo).</td></tr>}
          </tbody>
        </table>
      )}

      {aba === "config" && cfg && (
        <div style={{ display: "grid", gap: 12 }}>
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}>
            <input type="checkbox" checked={cfg.ativo} onChange={(e) => setCfg({ ...cfg, ativo: e.target.checked })} /> <b>Régua ligada</b> (envia de verdade pelo WhatsApp)
          </label>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", fontSize: 13 }}>
            <label>Lembrete a cada <input className="search" type="number" min={1} max={15} style={{ width: 70 }} value={cfg.intervalo} onChange={(e) => setCfg({ ...cfg, intervalo: Number(e.target.value) })} /> dia(s)</label>
            <label>Máximo por dia <input className="search" type="number" min={1} max={200} style={{ width: 80 }} value={cfg.limite_dia} onChange={(e) => setCfg({ ...cfg, limite_dia: Number(e.target.value) })} /> cliente(s)</label>
            {[1, 893, 2].map((e) => <label key={e} style={{ display: "flex", gap: 4, alignItems: "center" }}><input type="checkbox" checked={cfg.escritorios.includes(e)} onChange={(x) => setCfg({ ...cfg, escritorios: x.target.checked ? [...cfg.escritorios, e] : cfg.escritorios.filter((y) => y !== e) })} /> {ESC[e]}</label>)}
          </div>
          <div style={{ fontSize: 12, opacity: 0.75 }}>Nos textos dá para usar: <code>{"{nome}"}</code> <code>{"{qtd}"}</code> <code>{"{valor}"}</code> (total atualizado) <code>{"{vencimento}"}</code> (boleto mais antigo) <code>{"{documentos}"}</code>. Os boletos em PDF vão logo depois da mensagem (até 3).</div>
          {(Object.keys(NOME_NIVEL) as Nivel[]).map((n) => (
            <label key={n} style={{ display: "grid", gap: 4, fontSize: 13 }}>
              <span><b>{NOME_NIVEL[n]}</b> <span style={{ opacity: 0.65 }}>{n === "primeira" ? "· 1 boleto vencido, 1º envio" : n === "lembrete" ? "· repete a cada N dias enquanto não pagar" : n === "bloqueio" ? "· ao chegar em 2 boletos (1 vez)" : "· ao chegar em 3 boletos (1 vez)"}</span>
                <button className="btn" style={{ marginLeft: 8, padding: "1px 8px", fontSize: 11 }} onClick={(e) => { e.preventDefault(); setCfg({ ...cfg, textos: { ...cfg.textos, [n]: d.padroes[n] } }); }}>Texto padrão</button></span>
              <textarea className="search" style={{ minHeight: 80 }} value={cfg.textos[n]} onChange={(e) => setCfg({ ...cfg, textos: { ...cfg.textos, [n]: e.target.value } })} />
            </label>
          ))}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <button className="btn primary" disabled={ocupado} onClick={() => { if (cfg.ativo && !d.config.ativo && !window.confirm("Ligar a régua? A partir do próximo dia útil as mensagens serão enviadas de verdade.")) return; void acao({ acao: "salvar", config: cfg }, "Configuração salva."); }}>Salvar</button>
            <span style={{ flex: 1 }} />
            <input className="search" placeholder="Seu celular para teste (DDD + número)" value={teste} onChange={(e) => setTeste(e.target.value)} style={{ width: 260 }} />
            <button className="btn" disabled={ocupado || !conectado || !teste} onClick={() => void acao({ acao: "testar", numero: teste, texto: cfg.textos.primeira.replace(/\{[^}]+\}/g, "(exemplo)") }, "Mensagem de teste enviada.")}>Enviar teste</button>
          </div>
        </div>
      )}
    </div>
  );
}
