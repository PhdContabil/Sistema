"use client";

// Conferência do faturamento anual MEI (pedido do setor MEI): substitui a planilha mensal por salão.
// Anual = notas de saída do Questor (mesma fonte do Painel MEI). Limite proporcional igual ao BI:
// R$ 6.750 por mês de atividade no ano (abriu em março = 10 meses = R$ 67.500).
// O setor baixa a planilha do salão, o salão preenche o faturamento do mês e a planilha volta por "Importar".
import { useEffect, useMemo, useState } from "react";
import { ler, st, Campo, SelectSalao, saloesDe, brl, AVULSO, soNumeros, type Mei } from "./ui";

const LIMITE_MES = 6750;
const ALERTA = 0.8; // 80% do limite = "faturamento elevado"
interface RespostaSalao { enviadoEm: string; respondente: string; valores: Record<string, number>; novos: { nome: string; cnpj: string; senhaAParte: boolean }[]; saidas: { cod: number; data: string }[]; obs: string }
interface LinkInfo { token: string; expira: string; resposta: RespostaSalao | null }
interface Nota { codigoempresa: number; valorcontabil: number; datalctofis: string }

const mesAtual = () => new Date(Date.now() - 3 * 3600_000).toISOString().slice(0, 7);
const mmaaaa = (c: string) => `${c.slice(5, 7)}/${c.slice(0, 4)}`;
const ultimoDia = (c: string) => { const [a, m] = c.split("-").map(Number); return new Date(Date.UTC(a, m, 0)).toISOString().slice(0, 10); };

/** Meses de atividade no ano: do mês de abertura (se for no próprio ano) até dezembro. */
function mesesNoAno(m: Mei, ano: number): number {
  const ini = m.inicio ? m.inicio.slice(0, 7) : null;
  if (!ini || Number(ini.slice(0, 4)) < ano) return 12;
  if (Number(ini.slice(0, 4)) > ano) return 0;
  return 13 - Number(ini.slice(5, 7));
}

/** Busca as notas de saída do salão em partes de até 90 dias (limite da API). */
async function notasDoSalao(sal: string, de: string, ate: string): Promise<{ notas: Nota[]; truncado: boolean }> {
  const notas: Nota[] = []; let truncado = false;
  for (let ini = new Date(de + "T12:00:00"); ini.toISOString().slice(0, 10) <= ate; ) {
    const fim = new Date(ini); fim.setDate(fim.getDate() + 89);
    const f = fim.toISOString().slice(0, 10) > ate ? ate : fim.toISOString().slice(0, 10);
    const j = await ler<{ dados: Nota[]; truncado: boolean }>("/fiscal/lancamentos", { tipo: "saida", salao: sal, data_inicio: ini.toISOString().slice(0, 10), data_fim: f });
    notas.push(...(j.dados ?? [])); truncado = truncado || !!j.truncado;
    ini = new Date(f + "T12:00:00"); ini.setDate(ini.getDate() + 1);
  }
  return { notas, truncado };
}

interface Linha {
  m: Mei; anual: number; mesQuestor: number; informado: number | null; limite: number; restante: number;
  media: number; mesesComNota: number; situacao: "ok" | "elevado" | "acima";
}

// ---------- planilha .xlsx (mesmo modelo que o setor manda hoje) ----------
const xmlEsc = (s: unknown) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]!));
const colL = (i: number) => String.fromCharCode(65 + i);
type Cel = string | number | null | { f: string } | { b: string };

async function baixarXlsx(nome: string, linhas: Cel[][], larguras: number[]) {
  const { default: JSZip } = await import("jszip");
  const rows = linhas.map((l, r) => `<row r="${r + 1}">${l.map((v, c) => {
    const ref = `${colL(c)}${r + 1}`;
    if (v === null || v === "") return "";
    if (typeof v === "number") return `<c r="${ref}" s="2"><v>${v}</v></c>`;
    if (typeof v === "object" && "f" in v) return `<c r="${ref}" s="2"><f>${xmlEsc(v.f)}</f></c>`;
    if (typeof v === "object" && "b" in v) return `<c r="${ref}" t="inlineStr" s="1"><is><t>${xmlEsc(v.b)}</t></is></c>`;
    return `<c r="${ref}" t="inlineStr"><is><t xml:space="preserve">${xmlEsc(v)}</t></is></c>`;
  }).join("")}</row>`).join("");
  const z = new JSZip();
  z.file("[Content_Types].xml", `<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`);
  z.file("_rels/.rels", `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  z.file("xl/workbook.xml", `<?xml version="1.0" encoding="UTF-8"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Faturamento" sheetId="1" r:id="rId1"/></sheets></workbook>`);
  z.file("xl/_rels/workbook.xml.rels", `<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`);
  z.file("xl/styles.xml", `<?xml version="1.0" encoding="UTF-8"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border/></borders><cellStyleXfs count="1"><xf/></cellStyleXfs><cellXfs count="3"><xf/><xf fontId="1" applyFont="1"/><xf numFmtId="164" applyNumberFormat="1"/></cellXfs></styleSheet>`);
  z.file("xl/worksheets/sheet1.xml", `<?xml version="1.0" encoding="UTF-8"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><cols>${larguras.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${rows}</sheetData></worksheet>`);
  const blob = await z.generateAsync({ type: "blob", mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const a = document.createElement("a"); a.href = URL.createObjectURL(blob); a.download = nome; a.click(); URL.revokeObjectURL(a.href);
}

const AVISOS_SALAO = [
  "1. CASO HAJA ALGUM NOVO PROFISSIONAL NO SALÃO QUE IRÁ FAZER PARTE DA NOSSA CONSULTORIA E IRÁ EMITIR NF, FAVOR INCLUIR NA PLANILHA, JUNTAMENTE COM O CNPJ E SENHA DE ACESSO AO PORTAL NACIONAL. CASO A SENHA NÃO SEJA INFORMADA OU NÃO ESTEJA CADASTRADA, PODEREMOS EMITIR A NF APENAS NO MÊS SEGUINTE.",
  "2. CASO ALGUM PROFISSIONAL MENCIONADO ACIMA TENHA SAÍDO DO SALÃO, FAVOR COMUNICAR, JUNTAMENTE COM A DATA DE SAÍDA DO MESMO. O COMUNICADO DEVE SER FEITO ATÉ O DIA 25 DO MÊS DA SAÍDA; CASO SEJA POSTERIOR A ESSE PERÍODO, IREMOS GERAR A COBRANÇA DA MENSALIDADE NORMALMENTE.",
];

export default function FaturamentoAnual({ mei }: { mei: Mei[] }) {
  const [comp, setComp] = useState(mesAtual());
  const [sal, setSal] = useState("");
  const [notas, setNotas] = useState<Nota[] | null>(null);
  const [info, setInfo] = useState("");
  const [informado, setInformado] = useState<Map<number, number>>(new Map());
  const [novos, setNovos] = useState<string[]>([]);
  const [msgImp, setMsgImp] = useState("");
  const [filtro, setFiltro] = useState<"" | "alerta">("");
  const [link, setLink] = useState<LinkInfo | null>(null);
  const [msgLink, setMsgLink] = useState("");

  // O select de salão não tem "Todos" aqui: começa no primeiro da lista.
  useEffect(() => { if (!sal) { const s = saloesDe(mei)[0]; if (s) setSal(String(s.cod)); } }, [mei, sal]);

  const ano = Number(comp.slice(0, 4));
  const iniMes = `${comp}-01`;
  const prof = useMemo(() => mei
    .filter((m) => sal && String(m.salaoCod ?? AVULSO) === sal)
    .filter((m) => (m.fim ?? "9999").slice(0, 10) >= iniMes && (m.inicio ?? "0000").slice(0, 10) <= ultimoDia(comp))
    .sort((a, b) => a.razao.localeCompare(b.razao)), [mei, sal, comp, iniMes]);
  const nomeSalao = prof[0]?.salao ?? "";

  useEffect(() => {
    setInformado(new Map()); setNovos([]); setMsgImp(""); setLink(null); setMsgLink("");
    if (!sal) { setNotas(null); setInfo(""); return; }
    let vivo = true;
    fetch(`/api/mei/faturamento-link?salao=${sal}&comp=${comp}`, { cache: "no-store" }).then((r) => r.json()).then((j) => {
      if (!vivo || !j.link) return;
      setLink(j.link);
      if (j.link.resposta) setInformado(new Map(Object.entries(j.link.resposta.valores as Record<string, number>).map(([k, v]) => [Number(k), v])));
    }).catch(() => undefined);
    setNotas(null); setInfo("Consultando as notas do ano no Questor…");
    notasDoSalao(sal, `${ano}-01-01`, ultimoDia(comp))
      .then(({ notas, truncado }) => { if (!vivo) return; setNotas(notas); setInfo(truncado ? "Atenção: a API cortou parte das notas (limite de 5000 por consulta). Os valores podem estar menores." : ""); })
      .catch((e) => { if (vivo) { setNotas(null); setInfo(`Não consegui buscar as notas no Questor: ${e instanceof Error ? e.message : "falha na consulta"}. Tente de novo em alguns minutos.`); } });
    return () => { vivo = false; };
  }, [sal, comp, ano]);

  const linhas: Linha[] = useMemo(() => {
    if (!notas) return [];
    return prof.map((m) => {
      const minhas = notas.filter((n) => n.codigoempresa === m.cod);
      const antes = minhas.filter((n) => n.datalctofis.slice(0, 7) < comp);
      const anual = antes.reduce((a, n) => a + (n.valorcontabil || 0), 0);
      const mesQuestor = minhas.filter((n) => n.datalctofis.slice(0, 7) === comp).reduce((a, n) => a + (n.valorcontabil || 0), 0);
      const inf = informado.get(m.cod) ?? null;
      const doMes = inf ?? mesQuestor;
      const limite = LIMITE_MES * mesesNoAno(m, ano);
      const total = anual + doMes;
      const restante = limite - total;
      const mesesComNota = new Set(minhas.map((n) => n.datalctofis.slice(0, 7))).size;
      const media = mesesComNota ? minhas.reduce((a, n) => a + (n.valorcontabil || 0), 0) / mesesComNota : 0;
      const situacao = restante < 0 ? "acima" : limite && total >= limite * ALERTA ? "elevado" : "ok";
      return { m, anual, mesQuestor, informado: inf, limite, restante, media, mesesComNota, situacao };
    });
  }, [notas, prof, comp, ano, informado]);

  const visiveis = filtro === "alerta" ? linhas.filter((l) => l.situacao !== "ok") : linhas;
  const nAcima = linhas.filter((l) => l.situacao === "acima").length;
  const nElev = linhas.filter((l) => l.situacao === "elevado").length;

  async function baixarPlanilha() {
    const titulo = `FATURAMENTO ${nomeSalao} REF. ${mmaaaa(comp)}`;
    const cab = ["COD", "PROFISSIONAL", "CNPJ", `FATURAMENTO ${mmaaaa(comp)}`, "FATURAMENTO ANUAL", "LIMITE ANUAL MEI", "VALOR RESTANTE", "OBSERVAÇÃO"];
    const corpo: Cel[][] = linhas.map((l, i) => {
      const r = i + 3;
      return [l.m.cod, l.m.razao, l.m.cnpj, l.informado ?? (l.mesQuestor ? Math.round(l.mesQuestor * 100) / 100 : null), Math.round(l.anual * 100) / 100, l.limite, { f: `F${r}-E${r}-D${r}` },
        l.situacao === "acima" ? "LIMITE ANUAL ULTRAPASSADO!" : l.situacao === "elevado" ? "FATURAMENTO ANUAL ELEVADO!" : ""];
    });
    await baixarXlsx(`FATURAMENTO ${nomeSalao} REF. ${mmaaaa(comp).replace("/", "_")}.xlsx`,
      [[{ b: titulo }], cab.map((c) => ({ b: c })), ...corpo, [], ...AVISOS_SALAO.map((t) => [t])],
      [8, 46, 20, 18, 18, 16, 16, 30]);
  }

  const urlLink = link ? `${typeof window !== "undefined" ? window.location.origin : ""}/mei/faturamento/${link.token}` : "";
  async function gerarLink() {
    setMsgLink("Gerando o link…");
    try {
      const r = await fetch("/api/mei/faturamento-link", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ salaoCod: Number(sal), salaoNome: nomeSalao, comp, profissionais: linhas.map((l) => ({ cod: l.m.cod, razao: l.m.razao, cnpj: l.m.cnpj, anual: Math.round(l.anual * 100) / 100, limite: l.limite, mesQuestor: Math.round(l.mesQuestor * 100) / 100 })) }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error || "Falha ao gerar o link.");
      setLink({ token: j.token, expira: j.expira, resposta: j.resposta });
      setMsgLink(link ? "Link atualizado com a lista e os valores de hoje (o endereço continua o mesmo)." : "Link criado. Copie e mande ao salão.");
    } catch (e) { setMsgLink(e instanceof Error ? e.message : "Falha ao gerar o link."); }
  }
  async function copiarLink() {
    try { await navigator.clipboard.writeText(urlLink); setMsgLink("Link copiado."); } catch { setMsgLink(urlLink); }
  }

  async function importar(arq: File) {
    setMsgImp("Lendo a planilha…");
    try {
      const { default: lerXlsx } = await import("read-excel-file");
      const rows = (await lerXlsx(arq)) as unknown[][];
      const norm = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().trim();
      const iCab = rows.findIndex((r) => r.some((c) => norm(c) === "COD"));
      if (iCab < 0) throw new Error("Não achei a linha de cabeçalho com a coluna COD.");
      const cab = rows[iCab].map(norm);
      const iCod = cab.indexOf("COD");
      const iCnpj = cab.findIndex((c) => c === "CNPJ");
      const iNome = cab.findIndex((c) => c.startsWith("PROFISSIONAL") || c.startsWith("NOME") || c.startsWith("RAZAO"));
      const iMes = cab.findIndex((c) => c.startsWith("FATURAMENTO") && !c.includes("ANUAL"));
      if (iMes < 0) throw new Error("Não achei a coluna do faturamento do mês (ex.: FATURAMENTO 12/2026).");
      const porCnpj = new Map(prof.map((m) => [soNumeros(m.cnpj), m.cod]));
      const codsSalao = new Set(prof.map((m) => m.cod));
      const novoMap = new Map<number, number>(); const extras: string[] = []; let fora = 0;
      for (const r of rows.slice(iCab + 1)) {
        const nome = iNome >= 0 ? String(r[iNome] ?? "").trim() : "";
        const cod = Number(r[iCod]) || porCnpj.get(soNumeros(iCnpj >= 0 ? r[iCnpj] : "")) || 0;
        const bruto = r[iMes];
        const valor = typeof bruto === "number" ? bruto : Number(String(bruto ?? "").replace(/[R$\s.]/g, "").replace(",", "."));
        if (!cod) { if (nome && nome.length < 120) extras.push(`${nome}${iCnpj >= 0 && r[iCnpj] ? ` (${r[iCnpj]})` : ""}`); continue; }
        if (!codsSalao.has(cod)) { fora++; continue; }
        if (bruto !== null && bruto !== "" && !isNaN(valor)) novoMap.set(cod, valor);
      }
      setInformado(novoMap); setNovos(extras);
      setMsgImp(`${novoMap.size} profissional(is) com faturamento do mês informado.${fora ? ` ${fora} código(s) não são deste salão e foram ignorados.` : ""}`);
    } catch (e) { setMsgImp(e instanceof Error ? e.message : "Falha ao ler a planilha."); }
  }

  const cor = { ok: "var(--ok)", elevado: "#d97706", acima: "var(--div)" } as const;
  const rot = { ok: "OK", elevado: "Elevado", acima: "Acima do limite" } as const;

  return (
    <div>
      <div style={st.card}>
        <div style={st.bar}>
          <SelectSalao mei={mei} valor={sal} onChange={setSal} todos={false} />
          <Campo label="Mês de referência"><input type="month" style={st.input} value={comp} onChange={(e) => e.target.value && setComp(e.target.value)} /></Campo>
          <Campo label="Mostrar">
            <select style={st.input} value={filtro} onChange={(e) => setFiltro(e.target.value as "" | "alerta")}><option value="">Todos</option><option value="alerta">Só elevados / acima</option></select>
          </Campo>
          <button style={st.btnP} disabled={!linhas.length} onClick={baixarPlanilha}>↓ Planilha do salão (.xlsx)</button>
          <label style={{ ...st.btn, opacity: sal ? 1 : 0.5 }}>
            ↑ Importar planilha preenchida
            <input type="file" accept=".xlsx" hidden disabled={!sal || !notas} onChange={(e) => { const f = e.target.files?.[0]; if (f) importar(f); e.target.value = ""; }} />
          </label>
        </div>
        <div style={{ fontSize: 12, color: "var(--muted)" }}>
          Faturamento anual = notas de saída do Questor de janeiro até o mês anterior. Limite = R$ 6.750 por mês de atividade no ano (igual ao Painel MEI).
          Restante = limite − anual − faturamento do mês (o informado pelo salão; sem ele, as notas do mês já lançadas).
        </div>
        {info && <div style={{ ...st.aviso, marginTop: 10, marginBottom: 0 }}>{info}</div>}
        {msgImp && <div style={{ ...st.aviso, marginTop: 10, marginBottom: 0 }}>{msgImp}</div>}
        {novos.length > 0 && (
          <div style={{ ...st.aviso, marginTop: 10, marginBottom: 0 }}>
            <b>Profissionais novos na planilha (sem código):</b> {novos.join("; ")}. Cadastre antes de emitir as notas.
          </div>
        )}
      </div>

      {sal && notas && (
        <div style={st.card}>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
            <b style={{ fontSize: 14 }}>Link para o salão preencher</b>
            <button style={link ? st.btn : st.btnP} disabled={!linhas.length} onClick={gerarLink}>{link ? "Atualizar link" : "Gerar link para o salão"}</button>
            {link && <>
              <input readOnly style={{ ...st.input, flex: "1 1 320px" }} value={urlLink} onFocus={(e) => e.target.select()} />
              <button style={st.btnP} onClick={copiarLink}>Copiar</button>
              <span style={{ fontSize: 12, color: "var(--muted)" }}>vale até {new Date(link.expira).toLocaleDateString("pt-BR")}</span>
            </>}
          </div>
          {msgLink && <div style={{ fontSize: 12.5, marginTop: 8 }}>{msgLink}</div>}
          {link?.resposta ? (
            <div style={{ ...st.aviso, marginTop: 10, marginBottom: 0 }}>
              <b>Resposta do salão:</b> {new Date(link.resposta.enviadoEm).toLocaleString("pt-BR")} por {link.resposta.respondente} · {Object.keys(link.resposta.valores).length} valor(es) informado(s).
              {link.resposta.saidas.length > 0 && <div>Saídas: {link.resposta.saidas.map((x) => `${x.cod} (${x.data.split("-").reverse().join("/")})`).join("; ")}</div>}
              {link.resposta.novos.length > 0 && <div>Novos: {link.resposta.novos.map((n) => `${n.nome}${n.cnpj ? ` – ${n.cnpj}` : ""}${n.senhaAParte ? " (senha enviada à parte)" : " (sem senha)"}`).join("; ")}</div>}
              {link.resposta.obs && <div>Obs.: {link.resposta.obs}</div>}
            </div>
          ) : link ? <div style={{ fontSize: 12.5, color: "var(--muted)", marginTop: 8 }}>O salão ainda não respondeu.</div> : null}
        </div>
      )}

      {!sal && <div style={st.card}>Escolha o salão para montar a conferência.</div>}
      {sal && !notas && !info && <div style={st.card}>Consultando…</div>}

      {sal && notas && (
        <div style={st.card}>
          <div style={{ display: "flex", gap: 16, marginBottom: 10, fontSize: 13 }}>
            <span><b>{linhas.length}</b> profissional(is)</span>
            <span style={{ color: cor.elevado }}><b>{nElev}</b> elevado(s)</span>
            <span style={{ color: cor.acima }}><b>{nAcima}</b> acima do limite</span>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead><tr>{["Cód.", "Profissional", "CNPJ", "Anual (até mês ant.)", `Notas ${mmaaaa(comp)}`, `Informado ${mmaaaa(comp)}`, "Média mensal", "Limite", "Restante", "Situação"].map((c) =>
                <th key={c} style={{ textAlign: c === "Profissional" || c === "CNPJ" || c === "Cód." || c === "Situação" ? "left" : "right", padding: 8, borderBottom: "1px solid var(--border)", color: "var(--muted)", fontWeight: 600, whiteSpace: "nowrap" }}>{c}</th>)}</tr></thead>
              <tbody>
                {visiveis.map((l) => {
                  const td: React.CSSProperties = { padding: "6px 8px", borderBottom: "1px solid var(--border)", textAlign: "right", whiteSpace: "nowrap" };
                  return (
                    <tr key={l.m.cod}>
                      <td style={{ ...td, textAlign: "left", fontWeight: 600, color: l.media > LIMITE_MES ? "var(--div)" : undefined }} title={l.media > LIMITE_MES ? "Média mensal acima de R$ 6.750" : undefined}>{l.m.cod}</td>
                      <td style={{ ...td, textAlign: "left", whiteSpace: "normal" }}>{l.m.razao}{l.m.bloqueado ? <span style={{ color: "var(--div)", fontSize: 11 }}> · bloqueado</span> : null}</td>
                      <td style={{ ...td, textAlign: "left" }}>{l.m.cnpj}</td>
                      <td style={td}>{brl(l.anual)}</td>
                      <td style={td}>{brl(l.mesQuestor)}</td>
                      <td style={{ ...td, color: l.informado !== null && l.mesQuestor > 0 && Math.abs(l.informado - l.mesQuestor) > 0.01 ? "var(--div)" : undefined, fontWeight: l.informado !== null && l.mesQuestor > 0 && Math.abs(l.informado - l.mesQuestor) > 0.01 ? 600 : 400 }}
                        title={l.informado !== null && l.mesQuestor > 0 && Math.abs(l.informado - l.mesQuestor) > 0.01 ? `Diferente das notas lançadas (${brl(l.mesQuestor)}): confira a nota` : undefined}>
                        {l.informado === null ? "—" : brl(l.informado)}{l.informado !== null && l.mesQuestor > 0 && Math.abs(l.informado - l.mesQuestor) > 0.01 ? " ≠" : ""}</td>
                      <td style={{ ...td, color: l.media > LIMITE_MES ? "var(--div)" : undefined }}>{brl(l.media)}</td>
                      <td style={td} title={`${mesesNoAno(l.m, ano)} mês(es) de atividade em ${ano}`}>{brl(l.limite)}</td>
                      <td style={{ ...td, fontWeight: 600, color: cor[l.situacao] }}>{brl(l.restante)}</td>
                      <td style={{ ...td, textAlign: "left", color: cor[l.situacao], fontWeight: l.situacao === "ok" ? 400 : 600 }}>{rot[l.situacao]}</td>
                    </tr>
                  );
                })}
                {!visiveis.length && <tr><td colSpan={10} style={{ padding: 12, color: "var(--muted)" }}>Nenhum profissional para mostrar.</td></tr>}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
