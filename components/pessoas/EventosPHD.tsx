"use client";

// Pessoas › Programação - Eventos: agenda com "Próximos" e "Histórico".
// Clicar num evento abre a página dele (?evento=id). O cadastro fica em lib/pessoas/eventos.ts.

import { useRouter, useSearchParams, usePathname } from "next/navigation";
import EventoCircuito from "./EventoCircuito";
import EventoPadrao from "./EventoPadrao";
import EventoConfraternizacao from "./EventoConfraternizacao";
import { EVENTOS_PHD, PASTA_FOTOS, eventoPorId, hojeSP, type EventoPHD } from "@/lib/pessoas/eventos";

const MESES = ["JAN", "FEV", "MAR", "ABR", "MAI", "JUN", "JUL", "AGO", "SET", "OUT", "NOV", "DEZ"];
const SEMANA = ["dom", "seg", "ter", "qua", "qui", "sex", "sáb"];
const dataCurta = (iso: string) => { const [a, m, d] = iso.split("-").map(Number); return { d, mes: MESES[m - 1], a, sem: SEMANA[new Date(Date.UTC(a, m - 1, d)).getUTCDay()] }; };

function Cartao({ e, abrir, passado, hoje }: { e: EventoPHD; abrir: () => void; passado: boolean; hoje: string }) {
  const d = dataCurta(e.data);
  const aberta = !!e.inscricao && hoje <= e.inscricao.encerra;
  return (
    <button type="button" className={`evl-card${passado ? " passado" : ""}`} onClick={abrir} style={{ ["--c" as string]: e.cor }}>
      <span className="evl-data"><strong>{String(d.d).padStart(2, "0")}</strong><span>{d.mes}</span><small>{d.a}</small></span>
      <span className="evl-info">
        {e.tema && <span className="evl-tema">{e.tema}</span>}
        <span className="evl-titulo">{e.titulo}</span>
        <span className="evl-meta">{[`${d.sem}, ${String(d.d).padStart(2, "0")}/${e.data.slice(5, 7)}`, e.horario, e.local].filter(Boolean).join(" · ")}</span>
        <span className="evl-resumo">{e.resumo}</span>
      </span>
      <span className="evl-status">
        {passado ? <span className="evl-selo">Realizado</span>
          : aberta ? <span className="evl-selo on">{e.inscricao!.tipo === "presenca" ? "Confirme presença" : "Inscrições abertas"}</span>
          : e.inscricao ? <span className="evl-selo">Inscrições encerradas</span> : null}
        <span className="evl-abrir">Abrir ›</span>
      </span>
    </button>
  );
}

export default function EventosPHD() {
  const sp = useSearchParams();
  const router = useRouter();
  const pathname = usePathname();
  const hoje = hojeSP();
  const sel = sp.get("evento");
  const ev = sel ? eventoPorId(sel) : undefined;
  const ir = (id?: string) => router.push(id ? `${pathname}?evento=${encodeURIComponent(id)}` : pathname, { scroll: true });

  if (ev) {
    return (
      <div className="evl">
        <div className="evl-voltar">
          <button type="button" className="btn" onClick={() => ir()}>← Todos os eventos</button>
          {ev.fotos && ev.data < hoje && <a className="btn" href={ev.fotos} target="_blank" rel="noopener noreferrer">📷 Fotos do evento ↗</a>}
        </div>
        {ev.pagina === "circuito" ? <EventoCircuito /> : ev.pagina === "confraternizacao" ? <EventoConfraternizacao /> : <EventoPadrao evento={ev} />}
      </div>
    );
  }

  const proximos = EVENTOS_PHD.filter((e) => e.data >= hoje).sort((a, b) => a.data.localeCompare(b.data));
  const historico = EVENTOS_PHD.filter((e) => e.data < hoje).sort((a, b) => b.data.localeCompare(a.data));
  return (
    <div className="evl">
      <div className="section-label mono">Próximos eventos · {proximos.length}</div>
      {proximos.length ? (
        <div className="evl-lista">{proximos.map((e) => <Cartao key={e.id} e={e} hoje={hoje} passado={false} abrir={() => ir(e.id)} />)}</div>
      ) : <p className="evc-vazio">Nenhum evento agendado no momento. Fique de olho: novidades aparecem aqui.</p>}

      <div className="evl-historico-topo">
        <div className="section-label mono">Histórico · {historico.length}</div>
        <a className="btn" href={PASTA_FOTOS} target="_blank" rel="noopener noreferrer">📷 Álbum de fotos de todos os eventos ↗</a>
      </div>
      {historico.length ? (
        <div className="evl-lista">{historico.map((e) => <Cartao key={e.id} e={e} hoje={hoje} passado abrir={() => ir(e.id)} />)}</div>
      ) : <p className="evc-vazio">Os eventos que já aconteceram ficam guardados aqui.</p>}
    </div>
  );
}
