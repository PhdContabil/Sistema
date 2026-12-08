// Pessoas · aniversários e tempo de casa direto na agenda do Outlook.
// SERVIDOR.
//
// Liga/desliga e destinatários em lembretes_config (chave "agenda_outlook"). Todo dia, no
// cron dos lembretes, o Núcleo confere os próximos 12 meses e:
//   • cria na agenda de cada destinatário o evento (dia inteiro) que ainda não existe;
//   • apaga os que deixaram de valer (pessoa saiu, data corrigida) e ainda não passaram.
// O que já foi criado fica em pessoas_agenda_outlook, para não duplicar.
//
// Usa o token de aplicação do Graph (o mesmo dos e-mails). Precisa da permissão de
// APLICATIVO "Calendars.ReadWrite" no registro do app no Entra; sem ela o Graph responde 403.
import { admin } from "./ferias";
import { obterCredenciaisMS, tokenGraph } from "./msconfig";
import { eventosDoMes, partes, somaDias, type PessoaDatas } from "./datas-marcos";

const GRAPH = "https://graph.microsoft.com/v1.0";

interface Desejado { ref: string; data: string; titulo: string; detalhe: string }

/** Eventos de aniversário e tempo de casa de hoje até 12 meses à frente. */
export function eventosDesejados(hoje: string, pessoas: PessoaDatas[]): Desejado[] {
  const { a, m } = partes(hoje);
  const limite = somaDias(hoje, 366);
  const r: Desejado[] = [];
  for (let i = 0; i <= 12; i++) {
    const t = new Date(Date.UTC(a, m - 1 + i, 1));
    for (const e of eventosDoMes(t.getUTCFullYear(), t.getUTCMonth() + 1, { pessoas, datas: [], formaturas: [] })) {
      if (e.tipo !== "aniversario" || e.inicio < hoje || e.inicio > limite) continue;
      // A ref inclui o título: se a lista do dia mudar, o evento antigo sai e entra o novo.
      r.push({ ref: `${e.id}|${e.titulo}`, data: e.inicio, titulo: e.titulo, detalhe: `${e.detalhe ?? ""}${e.destaque ? " ⭐ marco" : ""}` });
    }
  }
  return r;
}

export interface ResultadoAgenda { email: string; criados: number; removidos: number; pendentes?: number; erro?: string }

async function graph(token: string, metodo: string, caminho: string, corpo?: unknown): Promise<Response> {
  return fetch(`${GRAPH}${caminho}`, {
    method: metodo,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json", Prefer: 'outlook.timezone="E. South America Standard Time"' },
    body: corpo ? JSON.stringify(corpo) : undefined,
    cache: "no-store",
  });
}

/** Para antes do limite da função (60 s na Vercel): o que faltar entra na próxima rodada. */
const ORCAMENTO_MS = 45_000;
const EM_PARALELO = 4;

export async function sincronizarAgendaOutlook(destinos: string[], pessoas: PessoaDatas[], hoje: string): Promise<ResultadoAgenda[]> {
  const inicio = Date.now();
  const temTempo = () => Date.now() - inicio < ORCAMENTO_MS;
  const sb = admin();
  if (!sb || !destinos.length) return [];
  const token = await tokenGraph(await obterCredenciaisMS());
  if (!token) return destinos.map((email) => ({ email, criados: 0, removidos: 0, erro: "sem token do Graph" }));

  const desejados = eventosDesejados(hoje, pessoas);
  const porRef = new Map(desejados.map((d) => [d.ref, d]));
  const resultados: ResultadoAgenda[] = [];

  for (const email of destinos) {
    const res: ResultadoAgenda = { email, criados: 0, removidos: 0 };
    try {
      const { data: existentes, error } = await sb.from("pessoas_agenda_outlook").select("ref, data, graph_id").eq("email", email);
      if (error) throw new Error(error.message);
      const ja = new Set((existentes ?? []).map((e) => e.ref));

      // 1) Remove o que deixou de valer (só datas de hoje em diante; o passado fica como histórico).
      for (const e of existentes ?? []) {
        if (porRef.has(e.ref) || e.data < hoje) continue;
        const r = await graph(token, "DELETE", `/users/${encodeURIComponent(email)}/events/${encodeURIComponent(e.graph_id)}`);
        if (!r.ok && r.status !== 404) throw new Error(`HTTP ${r.status} ao apagar: ${(await r.text()).slice(0, 200)}`);
        await sb.from("pessoas_agenda_outlook").delete().eq("email", email).eq("ref", e.ref);
        res.removidos++;
      }

      // 2) Cria o que falta, alguns por vez, enquanto houver tempo.
      const faltam = desejados.filter((d) => !ja.has(d.ref));
      const criar = async (d: Desejado) => {
        const r = await graph(token, "POST", `/users/${encodeURIComponent(email)}/events`, {
          subject: d.titulo,
          body: { contentType: "HTML", content: `${d.detalhe}<br><small>Criado automaticamente pelo Núcleo Contábil (Pessoas › Datas e Marcos).</small>` },
          start: { dateTime: `${d.data}T00:00:00`, timeZone: "E. South America Standard Time" },
          end: { dateTime: `${somaDias(d.data, 1)}T00:00:00`, timeZone: "E. South America Standard Time" },
          isAllDay: true,
          showAs: "free",
          categories: ["Núcleo · Pessoas"],
          // Lembrete às 9h do dia anterior (15h antes da meia-noite).
          isReminderOn: true,
          reminderMinutesBeforeStart: 900,
        });
        if (!r.ok) {
          const txt = (await r.text()).slice(0, 200);
          throw new Error(r.status === 403 ? "sem permissão (falta Calendars.ReadWrite de aplicativo no Entra)" : `HTTP ${r.status}: ${txt}`);
        }
        const ev = await r.json();
        await sb.from("pessoas_agenda_outlook").insert({ email, ref: d.ref, data: d.data, titulo: d.titulo, graph_id: ev.id });
        res.criados++;
      };
      let i = 0;
      while (i < faltam.length && temTempo()) {
        await Promise.all(faltam.slice(i, i + EM_PARALELO).map(criar));
        i += EM_PARALELO;
      }
      if (i < faltam.length) res.pendentes = faltam.length - i;
    } catch (e) {
      res.erro = e instanceof Error ? e.message : "falha";
    }
    resultados.push(res);
  }
  return resultados;
}
