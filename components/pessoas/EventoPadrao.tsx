"use client";

// Página padrão de um evento (sem slides): dados, texto e confirmação de presença/inscrição
// com a lista de quem já confirmou. Usa a mesma API de inscrições do Circuito.

import { useCallback, useEffect, useState } from "react";
import { hojeSP, type EventoPHD } from "@/lib/pessoas/eventos";

interface Inscrito { nome: string; setor: string | null; modalidade: string; acompanhantes: number; minha: boolean }
const iniciais = (n: string) => n.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]?.toUpperCase()).join("");
const dataBR = (iso: string) => iso.split("-").reverse().join("/");

export default function EventoPadrao({ evento: e }: { evento: EventoPHD }) {
  const insc = e.inscricao;
  const presenca = insc?.tipo === "presenca";
  const aberta = !!insc && hojeSP() <= insc.encerra;
  const [inscritos, setInscritos] = useState<Inscrito[]>([]);
  const [minha, setMinha] = useState<Inscrito | null>(null);
  const [modalidade, setModalidade] = useState(presenca ? "presenca" : "");
  const [acomp, setAcomp] = useState(0);
  const [carregado, setCarregado] = useState(false);
  const [salvando, setSalvando] = useState(false);
  const [msg, setMsg] = useState<{ tipo: "ok" | "erro"; texto: string } | null>(null);

  const aplicar = useCallback((j: { inscritos?: Inscrito[]; minha?: Inscrito | null }) => {
    setInscritos(j.inscritos ?? []); setMinha(j.minha ?? null);
    if (j.minha) { setModalidade(j.minha.modalidade); setAcomp(j.minha.acompanhantes); }
  }, []);
  useEffect(() => {
    if (!insc) return;
    fetch(`/api/pessoas/eventos/${e.id}/inscricoes`, { cache: "no-store" })
      .then((r) => r.json()).then(aplicar).catch(() => {}).finally(() => setCarregado(true));
  }, [e.id, insc, aplicar]);

  async function enviar(metodo: "POST" | "DELETE") {
    if (metodo === "POST" && !modalidade) { setMsg({ tipo: "erro", texto: "Escolha uma opção." }); return; }
    if (metodo === "DELETE" && !window.confirm(presenca ? "Desmarcar a sua presença?" : "Cancelar a sua inscrição?")) return;
    setSalvando(true); setMsg(null);
    try {
      const r = await fetch(`/api/pessoas/eventos/${e.id}/inscricoes`, {
        method: metodo, headers: { "Content-Type": "application/json" },
        body: metodo === "POST" ? JSON.stringify({ modalidade, acompanhantes: acomp }) : undefined,
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Não foi possível salvar.");
      aplicar(j);
      if (metodo === "DELETE") { setModalidade(presenca ? "presenca" : ""); setAcomp(0); }
      setMsg({ tipo: "ok", texto: metodo === "DELETE" ? (presenca ? "Presença desmarcada." : "Inscrição cancelada.") : (presenca ? "Presença confirmada! Nos vemos lá 🎉" : "Inscrição feita!") });
    } catch (err) {
      setMsg({ tipo: "erro", texto: err instanceof Error ? err.message : "Falha." });
    } finally { setSalvando(false); }
  }

  const pessoas = inscritos.reduce((a, x) => a + 1 + (x.acompanhantes || 0), 0);
  return (
    <div className="evc">
      <div className="evc-topo">
        <div className="evc-chips">
          {e.tema && <span className="evc-chip" style={{ background: e.cor, color: "#fff" }}>{e.tema}</span>}
          <span className="evc-chip">{dataBR(e.data)}{e.horario ? ` · ${e.horario}` : ""}</span>
          {e.local && <span className="evc-chip">{e.local}</span>}
        </div>
      </div>

      {!insc && e.destaque ? (
        <div className="evk">
          <Decoracao />
          <div className="evk-cartao">
            {e.destaque.saudacao && <h2 className="evk-script">{e.destaque.saudacao}</h2>}
            <svg className="evk-traco" viewBox="0 0 120 12" aria-hidden><path d="M2 9 C 30 2, 70 2, 118 6" /></svg>
            {(e.texto ?? [e.resumo]).map((t, k, l) => <p key={k} className={k === l.length - 1 ? "evk-fecho" : undefined}>{t}</p>)}
          </div>
          <aside className="evk-selo">
            <img src="/phd-logo-branco.png" alt="PHD Contábil" />
            <strong>{e.destaque.numero}</strong>
            <span>{e.destaque.rotulo}</span>
            {e.destaque.sub && <small>{e.destaque.sub}</small>}
          </aside>
        </div>
      ) : (
      <div className="evp" style={{ ["--c" as string]: e.cor }}>
        <div className="evp-texto">
          <h2>{e.titulo}</h2>
          {(e.texto ?? [e.resumo]).map((t, k) => <p key={k}>{t}</p>)}
          {insc && (
            <div className="evp-acao">
              {aberta ? (
                <>
                  {!presenca && (
                    <div className="evp-opcoes">
                      {(insc.modalidades ?? []).map((m) => (
                        <label key={m.id} className={`evp-opcao${modalidade === m.id ? " sel" : ""}`} style={{ ["--c" as string]: m.cor }}>
                          <input type="radio" name="modalidade" checked={modalidade === m.id} onChange={() => setModalidade(m.id)} />
                          <strong>{m.titulo}</strong>{m.sub && <span>{m.sub}</span>}
                        </label>
                      ))}
                    </div>
                  )}
                  {insc.acompanhantes && (
                    <div className="evp-acomp">
                      <span>Acompanhantes</span>
                      <button type="button" className="btn" onClick={() => setAcomp(Math.max(0, acomp - 1))} aria-label="Menos">−</button>
                      <strong>{acomp}</strong>
                      <button type="button" className="btn" onClick={() => setAcomp(Math.min(10, acomp + 1))} aria-label="Mais">+</button>
                    </div>
                  )}
                  <div className="evp-botoes">
                    <button type="button" className="btn primary" disabled={salvando || !carregado} onClick={() => enviar("POST")}>
                      {salvando ? "Salvando…" : minha ? (presenca ? "Presença confirmada ✓" : "Atualizar inscrição") : (presenca ? "Confirmar presença" : "Inscrever-se")}
                    </button>
                    {minha && <button type="button" className="btn" disabled={salvando} onClick={() => enviar("DELETE")}>{presenca ? "Não vou mais" : "Cancelar inscrição"}</button>}
                  </div>
                  <small className="evp-prazo">{presenca ? "Confirmação" : "Inscrições"} até {dataBR(insc.encerra)}.</small>
                </>
              ) : (
                <div className="banner ok">{e.data < hojeSP() ? "Este evento já aconteceu. Obrigado a todos que participaram!" : `${presenca ? "Confirmações" : "Inscrições"} encerradas em ${dataBR(insc.encerra)}.`}</div>
              )}
              {msg && <div className={`banner ${msg.tipo === "ok" ? "ok" : "error"}`}>{msg.texto}</div>}
            </div>
          )}
        </div>


        {insc && (
          <div className="evc-lista">
            <div className="evc-lista-head">
              <strong>{presenca ? "Presenças confirmadas" : "Já inscritos"}</strong>
              <span>{inscritos.length} {inscritos.length === 1 ? "colaborador" : "colaboradores"}{insc.acompanhantes ? ` · ${pessoas} ${pessoas === 1 ? "pessoa" : "pessoas"} no total` : ""}</span>
            </div>
            {!carregado ? <p className="evc-vazio">Carregando…</p>
              : inscritos.length === 0 ? <p className="evc-vazio">{aberta ? "Seja a primeira pessoa a confirmar!" : "Ninguém se inscreveu."}</p>
              : (
                <ul>
                  {inscritos.map((x, k) => (
                    <li key={k} className={x.minha ? "eu" : ""}>
                      <span className="evc-av" style={{ background: e.cor }}>{iniciais(x.nome)}</span>
                      <span className="evc-nome">{x.nome}{x.minha ? " (você)" : ""}<small>{x.setor ?? ""}{x.acompanhantes > 0 ? `${x.setor ? " · " : ""}+${x.acompanhantes}` : ""}</small></span>
                    </li>
                  ))}
                </ul>
              )}
          </div>
        )}
      </div>
      )}
    </div>
  );
}

// Decoração do cartão de aniversário (canetas à esquerda, bombons e caixinha dourada no canto), toda em SVG.
function Decoracao() {
  return (
    <>
      <svg className="evk-canetas" viewBox="0 0 120 420" aria-hidden>
        <defs>
          <linearGradient id="evkPrata" x1="0" x2="1"><stop offset="0" stopColor="#6f757e" /><stop offset=".35" stopColor="#f4f6f9" /><stop offset=".6" stopColor="#a9afb8" /><stop offset="1" stopColor="#5f646c" /></linearGradient>
          <linearGradient id="evkPreto" x1="0" x2="1"><stop offset="0" stopColor="#050505" /><stop offset=".4" stopColor="#3a3a3e" /><stop offset=".7" stopColor="#111" /><stop offset="1" stopColor="#000" /></linearGradient>
        </defs>
        <g transform="rotate(-8 40 210)">
          <rect x="30" y="20" width="18" height="250" rx="9" fill="url(#evkPrata)" />
          <rect x="30" y="150" width="18" height="10" fill="#4c5057" opacity=".55" />
          <path d="M30 268 L48 268 L42 330 L39 345 L36 330 Z" fill="url(#evkPrata)" />
          <rect x="27" y="40" width="4" height="80" rx="2" fill="#9aa0a8" />
        </g>
        <g transform="rotate(4 85 200)">
          <rect x="74" y="0" width="20" height="290" rx="10" fill="url(#evkPreto)" />
          <rect x="74" y="160" width="20" height="9" fill="url(#evkPrata)" />
          <rect x="70" y="18" width="5" height="95" rx="2.5" fill="url(#evkPrata)" />
          <path d="M74 288 L94 288 L88 350 L84 366 L80 350 Z" fill="url(#evkPrata)" />
        </g>
      </svg>
      <svg className="evk-doces" viewBox="0 0 260 200" aria-hidden>
        <defs>
          <radialGradient id="evkChoc" cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#7a4a2e" /><stop offset=".6" stopColor="#3b2014" /><stop offset="1" stopColor="#1c0e08" /></radialGradient>
          <radialGradient id="evkChoc2" cx=".35" cy=".3" r=".8"><stop offset="0" stopColor="#a36a40" /><stop offset=".7" stopColor="#5a321c" /><stop offset="1" stopColor="#2a160c" /></radialGradient>
          <linearGradient id="evkPapel" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#f3f5f8" /><stop offset=".3" stopColor="#a9afb8" /><stop offset=".55" stopColor="#ffffff" /><stop offset=".8" stopColor="#868c95" /><stop offset="1" stopColor="#d9dde3" /></linearGradient>
        </defs>
        <circle cx="70" cy="34" r="26" fill="url(#evkChoc2)" />
        <circle cx="70" cy="34" r="17" fill="none" stroke="#c48a55" strokeWidth="1.2" strokeDasharray="3 4" opacity=".7" />
        <rect x="150" y="-10" width="70" height="52" rx="6" transform="rotate(12 185 16)" fill="#efe2c4" />
        <rect x="156" y="0" width="58" height="10" rx="3" transform="rotate(12 185 16)" fill="#d8c39a" opacity=".7" />
        <circle cx="128" cy="78" r="24" fill="url(#evkChoc)" />
        <path d="M112 74 q16 -14 32 0" fill="none" stroke="#8a5a38" strokeWidth="2" opacity=".8" />
        <rect x="104" y="112" width="74" height="70" rx="8" transform="rotate(-14 141 147)" fill="url(#evkPapel)" />
        <path d="M112 128 L170 168 M170 124 L114 172 M141 112 L141 182" transform="rotate(-14 141 147)" stroke="#6b7079" strokeWidth="1.4" opacity=".55" />
        <circle cx="236" cy="104" r="22" fill="url(#evkChoc)" />
        <rect x="196" y="40" width="48" height="40" rx="5" transform="rotate(-20 220 60)" fill="#3a2215" />
        <rect x="204" y="48" width="32" height="6" rx="3" transform="rotate(-20 220 60)" fill="#efe2c4" opacity=".85" />
      </svg>
    </>
  );
}
