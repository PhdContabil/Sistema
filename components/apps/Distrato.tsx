"use client";

import { useEffect, useRef, useState } from "react";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** Distrato de Prestação de Serviços Profissionais (modelo 9 do Access), com dados do Questor. */
type Emp = { codigoempresa: number; nome: string | null; cnpj: string | null; ativa: boolean };

export default function Distrato({ inicial, empresas }: { inicial: number | null; empresas: Emp[] }) {
  const rotulo = (e: Emp) => `${e.codigoempresa} - ${e.nome ?? ""}${e.ativa ? "" : " (encerrada)"}`;
  const ini = inicial ? empresas.find((e) => e.codigoempresa === inicial) : undefined;
  const [busca, setBusca] = useState(ini ? rotulo(ini) : inicial ? String(inicial) : "");
  // Aceita "1104", "1104 - NOME" (da lista) ou só parte do nome (se só uma empresa bater).
  const cod = (() => {
    const t = busca.trim(); const m = t.match(/^(\d+)/);
    if (m) return m[1];
    if (t.length < 3) return "";
    const n = t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
    const achadas = empresas.filter((e) => (e.nome ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().includes(n));
    return achadas.length === 1 ? String(achadas[0].codigoempresa) : "";
  })();
  const [mes, setMes] = useState(""); // vazio = automático (último encerramento dos serviços)
  const [texto, setTexto] = useState("");
  const [info, setInfo] = useState("");
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [encFin, setEncFin] = useState(true);
  const [clientes, setClientes] = useState<{ codigo: number; nome: string; profissionais: boolean }[]>([]);
  const [sel, setSel] = useState<number[]>([]);
  const [extra, setExtra] = useState("");
  // Depois de gerar: pergunta se quer encerrar a empresa no Questor (Baixar Matriz / Filiais).
  const [enc, setEnc] = useState<{ aberto: boolean; data: string; msg: string; erro: string; simOk: boolean; feito: boolean; ocupado: boolean }>({ aberto: false, data: "", msg: "", erro: "", simOk: false, feito: false, ocupado: false });
  const ultimoDia = (m: string) => { const [a, mm] = m.split("-").map(Number); return new Date(a, mm, 0).toLocaleDateString("en-CA"); };
  async function encerrar(simular: boolean) {
    if (!simular && !window.confirm(`Encerrar a empresa ${cod} no Questor com data de ${enc.data.split("-").reverse().join("/")}? Isso grava a data de encerramento na matriz e nas filiais.`)) return;
    setEnc((x) => ({ ...x, ocupado: true, erro: "", msg: "" }));
    try {
      const r = await fetch("/api/financeiro/distrato/encerrar", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codigoempresa: cod, data_encerramento: enc.data, simular }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Falha.");
      // Também encerra os serviços fixos e baixa o cadastro no financeiro de cada cliente marcado (opção do quadro).
      const extras: string[] = [];
      if (encFin) {
        for (const c of sel) {
          const rf = await fetch(`/api/financeiro/lote?rota=encerrar-cliente&escritorio=1`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codigocliente: c, competencia_final: enc.data.slice(0, 7), baixar_cadastro: true, motivo: `Distrato ${enc.data.split("-").reverse().join("/")}`, simular }) });
          const jf = await rf.json().catch(() => ({}));
          extras.push(rf.ok ? `cliente ${c}: ${(jf.servicos ?? []).length} serviço(s) fixo(s) encerrado(s)${jf.cadastro_baixado ? " e cadastro baixado" : ""}` : `cliente ${c}: ${jf.error ?? "falha"}`);
        }
      }
      const av = [...((j.avisos ?? []) as string[]), ...extras].join(" · ");
      setEnc((x) => ({ ...x, ocupado: false, simOk: simular ? true : x.simOk, feito: !simular, msg: simular ? `Simulação OK${av ? `: ${av}` : ""}. Confira e clique em Encerrar.` : `Empresa encerrada no Questor${av ? `: ${av}` : ""}.` }));
    } catch (e) { setEnc((x) => ({ ...x, ocupado: false, erro: e instanceof Error ? e.message : String(e) })); }
  }
  const caixa = useRef<HTMLDivElement>(null);

  async function gerar(escolha?: number[]) {
    setErro(""); setInfo(""); setCarregando(true);
    try {
      const r = await fetch("/api/financeiro/distrato", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codigoempresa: cod, dataIso: mes || undefined, mesVigencia: mes ? mes.slice(0, 7) : undefined, clientes: escolha ?? (sel.length ? sel : undefined) }) });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Erro ao gerar.");
      const fimSug = mes || ultimoDia(j.mesVigencia);
      setEnc({ aberto: true, data: fimSug, msg: "", erro: "", simOk: false, feito: false, ocupado: false });
      setClientes(j.clientes ?? []); setSel(j.selecionados ?? []);
      setTexto(j.texto); if (!mes) setMes(fimSug); setInfo(`${j.razao} · ${j.servicos} serviço(s) do contrato · ${j.boletos} boleto(s) em aberto no Questor`);
    } catch (e) { setErro(e instanceof Error ? e.message : String(e)); setTexto(""); }
    setCarregando(false);
  }
  useEffect(() => { if (inicial) void gerar(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function imprimir() {
    const corpo = caixa.current?.innerText ?? texto;
    const w = window.open("", "_blank");
    if (!w) { alert("O navegador bloqueou a janela de impressão. Permita pop-ups para gerar o PDF."); return; }
    w.document.write(
      '<!DOCTYPE html><html lang="pt-br"><head><meta charset="UTF-8"><title>Distrato de Prestação de Serviços Profissionais</title><style>' +
      "@page { size: A4; margin: 2.3cm 2cm; } body { font-family: 'Times New Roman', Times, serif; font-size: 13px; color: #111; line-height: 1.45; max-width: 800px; margin: 0 auto; } .t { white-space: pre-wrap; text-align: justify; }" +
      "</style></head><body><div class=\"t\">" + esc(corpo) + "</div><script>window.onload=function(){window.print();};</script></body></html>");
    w.document.close();
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "flex-end" }}>
        <label style={{ fontSize: 13, display: "flex", flexDirection: "column", gap: 4, flex: "1 1 360px" }}>Empresa (código ou nome)
          <input className="search" list="distrato-empresas" value={busca} onChange={(e) => { setBusca(e.target.value); setMes(""); setSel([]); setClientes([]); }} placeholder="ex.: 1104 ou FOCASP" onKeyDown={(e) => e.key === "Enter" && cod && void gerar()} />
          <datalist id="distrato-empresas">{empresas.map((e) => <option key={e.codigoempresa} value={rotulo(e)} />)}</datalist>
          {busca && !cod && <span style={{ fontSize: 11, color: "var(--muted)" }}>Escolha uma empresa da lista ou digite o código.</span>}</label>
        <label style={{ fontSize: 13, display: "flex", flexDirection: "column", gap: 4 }}>Último dia de vigência
          <input className="search" type="date" value={mes} onChange={(e) => { setMes(e.target.value); setEnc((x) => ({ ...x, aberto: false })); }} title="É a data do distrato e a data de encerramento no Gerenciador. Vazio = automático: último dia do mês do último encerramento dos serviços no Questor." /></label>
        <button className="btn primary" onClick={() => void gerar(sel.length ? sel : undefined)} disabled={!cod || carregando}>{carregando ? "Gerando…" : "Gerar distrato"}</button>
        {texto && <button className="btn" onClick={imprimir}>Imprimir / PDF</button>}
      </div>
      {clientes.length > 0 && (
        <div style={{ fontSize: 13, display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center" }}>
          <span style={{ opacity: 0.75 }}>Cadastros de cliente desta empresa (os serviços dos marcados entram no distrato):</span>
          {clientes.map((c) => (
            <label key={c.codigo} style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input type="checkbox" checked={sel.includes(c.codigo)} disabled={carregando}
                onChange={(e) => { const n = e.target.checked ? [...sel, c.codigo] : sel.filter((x) => x !== c.codigo); if (!n.length) return; setSel(n); void gerar(n); }} />
              <b>{c.codigo}</b> {c.nome}
            </label>
          ))}
          <span style={{ display: "flex", gap: 6, alignItems: "center" }}>
            <input className="search" style={{ width: 130 }} placeholder="Outro cliente (cód.)" value={extra} onChange={(e) => setExtra(e.target.value.replace(/\D/g, ""))} />
            <button className="btn" style={{ padding: "3px 10px", fontSize: 12 }} disabled={!extra || carregando} onClick={() => { const n = [...new Set([...sel, Number(extra)])]; setExtra(""); void gerar(n); }}>Incluir</button>
          </span>
        </div>
      )}
      {erro && <p style={{ color: "#e0645c", margin: 0 }}>{erro}</p>}
      {info && <p style={{ fontSize: 13, opacity: 0.75, margin: 0 }}>{info}. Dá para editar o texto abaixo antes de imprimir.</p>}
      {texto && enc.aberto && (
        <div className="banner" style={{ fontSize: 13, display: "grid", gap: 8, maxWidth: 860 }}>
          <b>Deseja encerrar a empresa no Questor?</b>
          <span>Grava a data de encerramento na matriz e nas filiais (como o processo "Baixar Matriz / Filiais" do Gerenciador de Empresas).</span>
          <label style={{ display: "flex", gap: 6, alignItems: "center" }}><input type="checkbox" checked={encFin} onChange={(e) => setEncFin(e.target.checked)} /> Encerrar também os serviços fixos (mensalidade) até o último mês de vigência e baixar o cadastro no financeiro dos clientes marcados</label>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            <span>Data de encerramento: <b>{enc.data.split("-").reverse().join("/")}</b> (o último dia de vigência)</span>
            {!enc.feito && <button className="btn" disabled={enc.ocupado || !enc.data} onClick={() => void encerrar(true)}>{enc.ocupado ? "Aguarde…" : "Simular"}</button>}
            {!enc.feito && <button className="btn primary" disabled={enc.ocupado || !enc.simOk} title={enc.simOk ? "" : "Simule primeiro"} onClick={() => void encerrar(false)}>Encerrar empresa</button>}
            {!enc.feito && <button className="btn" onClick={() => setEnc({ ...enc, aberto: false })}>Agora não</button>}
          </div>
          {enc.msg && <span>{enc.msg}</span>}
          {enc.erro && <span style={{ color: "#e0645c" }}>{enc.erro}</span>}
        </div>
      )}
      {texto && (
        <div ref={caixa} contentEditable suppressContentEditableWarning
          style={{ whiteSpace: "pre-wrap", textAlign: "justify", lineHeight: 1.5, fontFamily: "'Times New Roman', serif", fontSize: 14, background: "#fbfbf8", color: "#111", borderRadius: 10, padding: "28px 34px", maxWidth: 860 }}>
          {texto}
        </div>
      )}
    </div>
  );
}
