"use client";

// Página pública (sem login): o salão informa o faturamento do mês de cada profissional MEI.
import { useEffect, useMemo, useState } from "react";

interface Prof { cod: number; razao: string; cnpj: string; anual: number; limite: number; mesQuestor: number }
interface Resposta { enviadoEm: string; respondente: string; valores: Record<string, number>; novos: Novo[]; saidas: { cod: number; data: string }[]; obs: string }
interface Novo { nome: string; cnpj: string; senhaAParte: boolean }
interface Dados { salaoNome: string; comp: string; expira: string; profissionais: Prof[]; resposta: Resposta | null; vencido: boolean }

const brl = (v: number) => (v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const mmaaaa = (c: string) => `${c.slice(5, 7)}/${c.slice(0, 4)}`;
const paraNum = (s: string) => { const t = s.trim(); if (!t) return null; const n = Number(t.replace(/[R$\s.]/g, "").replace(",", ".")); return isFinite(n) ? n : NaN; };
const paraTxt = (n: number | undefined) => (n === undefined ? "" : n.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 }));

const cor = { fundo: "#f4f5f7", card: "#fff", borda: "#e3e5ea", texto: "#1b1f27", fraco: "#6b7280", roxo: "#5b3fd6", verm: "#dc2626", lar: "#d97706", verde: "#15803d" };
const card: React.CSSProperties = { background: cor.card, border: `1px solid ${cor.borda}`, borderRadius: 12, padding: 16, marginBottom: 14 };
const input: React.CSSProperties = { border: `1px solid ${cor.borda}`, borderRadius: 8, padding: "8px 10px", fontSize: 14, width: "100%", boxSizing: "border-box", background: "#fff", color: cor.texto };
const btn: React.CSSProperties = { border: "none", borderRadius: 8, padding: "10px 16px", fontSize: 14, background: cor.roxo, color: "#fff", cursor: "pointer", fontWeight: 600 };
const btn2: React.CSSProperties = { ...btn, background: "#fff", color: cor.roxo, border: `1px solid ${cor.roxo}` };

export default function FaturamentoSalao({ params }: { params: { token: string } }) {
  const [d, setD] = useState<Dados | null>(null);
  const [erro, setErro] = useState("");
  const [vals, setVals] = useState<Record<number, string>>({});
  const [saida, setSaida] = useState<Record<number, string>>({});
  const [novos, setNovos] = useState<Novo[]>([]);
  const [obs, setObs] = useState("");
  const [nome, setNome] = useState("");
  const [enviando, setEnviando] = useState(false);
  const [feito, setFeito] = useState("");

  useEffect(() => {
    fetch(`/api/publico/mei-faturamento/${params.token}`, { cache: "no-store" }).then(async (r) => {
      const j = await r.json();
      if (!r.ok) { setErro(j.error || "Link inválido."); return; }
      setD(j);
      const res: Resposta | null = j.resposta;
      if (res) {
        setVals(Object.fromEntries(Object.entries(res.valores).map(([k, v]) => [Number(k), paraTxt(v)])));
        setSaida(Object.fromEntries(res.saidas.map((s) => [s.cod, s.data])));
        setNovos(res.novos); setObs(res.obs); setNome(res.respondente);
      }
    }).catch(() => setErro("Não foi possível abrir o formulário. Tente de novo."));
  }, [params.token]);

  const linhas = useMemo(() => (d?.profissionais ?? []).map((p) => {
    const v = paraNum(vals[p.cod] ?? "");
    const mes = v === null || isNaN(v) ? p.mesQuestor : v;
    const restante = p.limite - p.anual - mes;
    return { p, v, restante, sit: restante < 0 ? "acima" : p.limite && p.anual + mes >= p.limite * 0.8 ? "elevado" : "ok" };
  }), [d, vals]);

  async function enviar() {
    setErro(""); setFeito("");
    if (linhas.some((l) => l.v !== null && isNaN(l.v))) { setErro("Confira os valores: use só números, por exemplo 3.250,00."); return; }
    if (!nome.trim()) { setErro("Informe o seu nome antes de enviar."); return; }
    setEnviando(true);
    try {
      const valores = Object.fromEntries(linhas.filter((l) => l.v !== null).map((l) => [l.p.cod, l.v]));
      const r = await fetch(`/api/publico/mei-faturamento/${params.token}`, {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ valores, respondente: nome, obs, novos: novos.filter((n) => n.nome.trim()), saidas: Object.entries(saida).filter(([, dt]) => dt).map(([cod, data]) => ({ cod: Number(cod), data })) }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Falha ao enviar.");
      setFeito(`Enviado em ${new Date().toLocaleString("pt-BR")}. Obrigado! Se precisar corrigir, é só alterar e enviar de novo até ${new Date(d!.expira).toLocaleDateString("pt-BR")}.`);
    } catch (e) { setErro(e instanceof Error ? e.message : "Falha ao enviar."); }
    finally { setEnviando(false); }
  }

  return (
    <div style={{ minHeight: "100vh", background: cor.fundo, color: cor.texto, fontFamily: "system-ui, -apple-system, Segoe UI, Roboto, sans-serif", padding: "24px 16px" }}>
      <div style={{ maxWidth: 980, margin: "0 auto" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 16 }}>
          <div style={{ width: 40, height: 40, borderRadius: 10, background: cor.roxo, color: "#fff", display: "grid", placeItems: "center", fontWeight: 700 }}>PhD</div>
          <div>
            <div style={{ fontSize: 18, fontWeight: 700 }}>{d ? `Faturamento ${d.salaoNome} – ref. ${mmaaaa(d.comp)}` : "Faturamento dos profissionais MEI"}</div>
            <div style={{ fontSize: 13, color: cor.fraco }}>PHD Contábil · setor MEI</div>
          </div>
        </div>

        {!d && !erro && <div style={card}>Carregando…</div>}
        {erro && !d && <div style={{ ...card, color: cor.verm }}>{erro}</div>}

        {d && (
          <>
            <div style={{ ...card, fontSize: 14, lineHeight: 1.5 }}>
              Informe o <b>faturamento de {mmaaaa(d.comp)}</b> de cada profissional. O “Anual” vai de janeiro até o mês anterior; o limite do MEI é de R$ 6.750 por mês de atividade no ano (até R$ 81.000).
              {d.vencido
                ? <div style={{ color: cor.verm, marginTop: 6 }}>Este link venceu. Peça um novo ao setor MEI da PHD.</div>
                : <div style={{ color: cor.fraco, marginTop: 6 }}>Pode enviar e corrigir até {new Date(d.expira).toLocaleDateString("pt-BR")}.</div>}
              {d.resposta && <div style={{ color: cor.verde, marginTop: 6 }}>Última resposta: {new Date(d.resposta.enviadoEm).toLocaleString("pt-BR")} por {d.resposta.respondente}.</div>}
            </div>

            <div style={{ ...card, padding: 0, overflowX: "auto" }}>
              <style>{`.fat-pub tbody tr td{background:#fff !important;color:#1b1f27}.fat-pub tbody tr:nth-child(even) td{background:#f8f8fb !important}`}</style>
              <table className="fat-pub" style={{ width: "100%", borderCollapse: "collapse", fontSize: 13.5, background: "#fff", color: cor.texto }}>
                <thead><tr style={{ background: cor.roxo, color: "#fff" }}>
                  {["Cód.", "Profissional", "CNPJ", "Anual", `Faturamento ${mmaaaa(d.comp)}`, "Limite", "Restante", "Saiu do salão em"].map((c) => <th key={c} style={{ padding: "10px 8px", textAlign: "left", whiteSpace: "nowrap" }}>{c}</th>)}
                </tr></thead>
                <tbody>
                  {linhas.map(({ p, restante, sit }) => (
                    <tr key={p.cod} style={{ borderTop: `1px solid ${cor.borda}`, background: "#fff", color: cor.texto }}>
                      <td style={{ padding: 8 }}>{p.cod}</td>
                      <td style={{ padding: 8, minWidth: 200 }}>{p.razao}</td>
                      <td style={{ padding: 8, whiteSpace: "nowrap" }}>{p.cnpj}</td>
                      <td style={{ padding: 8, whiteSpace: "nowrap" }}>{brl(p.anual)}</td>
                      <td style={{ padding: 8, minWidth: 130 }}>
                        <input style={input} inputMode="decimal" placeholder={p.mesQuestor ? paraTxt(p.mesQuestor) : "0,00"} disabled={d.vencido}
                          value={vals[p.cod] ?? ""} onChange={(e) => setVals({ ...vals, [p.cod]: e.target.value })} />
                      </td>
                      <td style={{ padding: 8, whiteSpace: "nowrap" }}>{brl(p.limite)}</td>
                      <td style={{ padding: 8, whiteSpace: "nowrap", fontWeight: 600, color: sit === "acima" ? cor.verm : sit === "elevado" ? cor.lar : cor.verde }}>
                        {brl(restante)}{sit === "acima" ? " · acima do limite" : sit === "elevado" ? " · elevado" : ""}
                      </td>
                      <td style={{ padding: 8, minWidth: 140 }}>
                        <input type="date" style={input} disabled={d.vencido} value={saida[p.cod] ?? ""} onChange={(e) => setSaida({ ...saida, [p.cod]: e.target.value })} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div style={card}>
              <div style={{ fontWeight: 600, marginBottom: 6 }}>Profissional novo no salão</div>
              <div style={{ fontSize: 13, color: cor.fraco, marginBottom: 10 }}>Inclua quem vai entrar na consultoria e emitir nota. Não escreva a senha aqui: mande a senha do Portal Nacional direto ao setor MEI. Sem a senha, a nota só sai no mês seguinte.</div>
              {novos.map((n, i) => (
                <div key={i} style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8, alignItems: "center" }}>
                  <input style={{ ...input, flex: "2 1 220px" }} placeholder="Nome completo" value={n.nome} onChange={(e) => setNovos(novos.map((x, j) => (j === i ? { ...x, nome: e.target.value } : x)))} />
                  <input style={{ ...input, flex: "1 1 160px" }} placeholder="CNPJ" value={n.cnpj} onChange={(e) => setNovos(novos.map((x, j) => (j === i ? { ...x, cnpj: e.target.value } : x)))} />
                  <label style={{ fontSize: 13, display: "flex", gap: 6, alignItems: "center" }}>
                    <input type="checkbox" checked={n.senhaAParte} onChange={(e) => setNovos(novos.map((x, j) => (j === i ? { ...x, senhaAParte: e.target.checked } : x)))} /> senha enviada à PHD
                  </label>
                  <button style={{ ...btn2, padding: "6px 10px" }} onClick={() => setNovos(novos.filter((_, j) => j !== i))}>Remover</button>
                </div>
              ))}
              {!d.vencido && <button style={btn2} onClick={() => setNovos([...novos, { nome: "", cnpj: "", senhaAParte: false }])}>+ Adicionar profissional</button>}
            </div>

            <div style={card}>
              <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
                <label style={{ flex: "1 1 240px", fontSize: 13, color: cor.fraco }}>Seu nome<input style={{ ...input, marginTop: 4 }} value={nome} onChange={(e) => setNome(e.target.value)} disabled={d.vencido} /></label>
                <label style={{ flex: "2 1 320px", fontSize: 13, color: cor.fraco }}>Observação (opcional)<input style={{ ...input, marginTop: 4 }} value={obs} onChange={(e) => setObs(e.target.value)} disabled={d.vencido} /></label>
              </div>
              <div style={{ fontSize: 12, color: cor.fraco, marginTop: 10 }}>Saída de profissional: comunique até o dia 25 do mês da saída; depois disso a mensalidade é cobrada normalmente.</div>
              {erro && <div style={{ color: cor.verm, marginTop: 10 }}>{erro}</div>}
              {feito && <div style={{ color: cor.verde, marginTop: 10 }}>{feito}</div>}
              {!d.vencido && <button style={{ ...btn, marginTop: 12 }} onClick={enviar} disabled={enviando}>{enviando ? "Enviando…" : "Enviar para a PHD"}</button>}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
