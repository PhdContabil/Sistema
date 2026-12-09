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
    </div>
  );
}
