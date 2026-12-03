"use client";

// Financeiro › Controle de Inadimplentes: títulos vencidos por cliente (Questor), com juros e multa.
import { Fragment, useEffect, useMemo, useState } from "react";

interface Titulo { id: string; documento: string; descricao: string; competencia: string; vencimento: string; valor_original: number; valor_atualizado: number; dias_atraso: number; situacao: string }
interface Cliente { codigocliente: number; codigoempresa: number | null; cnpj: string; razao: string; titulos: Titulo[]; totais: { qtd: number; valor_original: number; valor_atualizado: number } }

const brl = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dt = (v: string) => v.slice(0, 10).split("-").reverse().join("/");
const doc = (d: string) => { const x = (d ?? "").replace(/\D/g, ""); return x.length === 14 ? x.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5") : x.length === 11 ? x.replace(/^(\d{3})(\d{3})(\d{3})(\d{2})$/, "$1.$2.$3-$4") : d; };
const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

const FAIXAS = [
  { id: "todas", nome: "Todas", de: 1, ate: Infinity },
  { id: "30", nome: "Até 30 dias", de: 1, ate: 30 },
  { id: "60", nome: "31 a 60", de: 31, ate: 60 },
  { id: "90", nome: "61 a 90", de: 61, ate: 90 },
  { id: "180", nome: "91 a 180", de: 91, ate: 180 },
  { id: "mais", nome: "Mais de 180", de: 181, ate: Infinity },
] as const;
type Ordem = "valor" | "atraso" | "nome" | "qtd";

export default function Inadimplentes() {
  const [clientes, setClientes] = useState<Cliente[]>([]);
  const [em, setEm] = useState("");
  const [carregando, setCarregando] = useState(true);
  const [erro, setErro] = useState("");
  const [busca, setBusca] = useState("");
  const [faixa, setFaixa] = useState<(typeof FAIXAS)[number]["id"]>("todas");
  const [ordem, setOrdem] = useState<Ordem>("valor");
  const [aberto, setAberto] = useState<number | null>(null);

  async function carregar() {
    setCarregando(true); setErro("");
    try {
      const r = await fetch("/api/financeiro/inadimplentes", { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? `Erro ${r.status}`);
      setClientes(j.clientes ?? []); setEm(j.atualizado_em);
    } catch (e) { setErro((e as Error).message); } finally { setCarregando(false); }
  }
  useEffect(() => { void carregar(); }, []);

  // Só títulos vencidos; a faixa vale pelo título mais atrasado do cliente.
  const linhas = useMemo(() => clientes.map((c) => {
    const tit = c.titulos.filter((t) => t.dias_atraso > 0).sort((a, b) => b.dias_atraso - a.dias_atraso);
    return {
      ...c, tit, maior: tit[0]?.dias_atraso ?? 0,
      original: tit.reduce((s, t) => s + t.valor_original, 0), atualizado: tit.reduce((s, t) => s + t.valor_atualizado, 0),
    };
  }).filter((c) => c.tit.length), [clientes]);

  const porFaixa = useMemo(() => Object.fromEntries(FAIXAS.map((f) => {
    const l = linhas.filter((c) => c.maior >= f.de && c.maior <= f.ate);
    return [f.id, { qtd: l.length, valor: l.reduce((s, c) => s + c.atualizado, 0) }];
  })), [linhas]);

  const visiveis = useMemo(() => {
    const f = FAIXAS.find((x) => x.id === faixa)!;
    const b = semAcento(busca.trim()), bd = busca.replace(/\D/g, "");
    return linhas
      .filter((c) => c.maior >= f.de && c.maior <= f.ate)
      .filter((c) => !b || semAcento(c.razao).includes(b) || (bd.length >= 3 && (c.cnpj.includes(bd) || String(c.codigoempresa ?? "").startsWith(bd))))
      .sort((a, z) => ordem === "nome" ? a.razao.localeCompare(z.razao, "pt-BR") : ordem === "atraso" ? z.maior - a.maior : ordem === "qtd" ? z.tit.length - a.tit.length : z.atualizado - a.atualizado);
  }, [linhas, faixa, busca, ordem]);

  const tot = useMemo(() => ({
    clientes: visiveis.length, titulos: visiveis.reduce((s, c) => s + c.tit.length, 0),
    original: visiveis.reduce((s, c) => s + c.original, 0), atualizado: visiveis.reduce((s, c) => s + c.atualizado, 0),
  }), [visiveis]);

  function exportar() {
    const cab = ["Cód. empresa", "Razão social", "CNPJ/CPF", "Documento", "Descrição", "Competência", "Vencimento", "Dias de atraso", "Valor original", "Valor atualizado"];
    const v = (n: number) => n.toFixed(2).replace(".", ",");
    const linhasCsv = visiveis.flatMap((c) => c.tit.map((t) => [c.codigoempresa ?? "", c.razao, doc(c.cnpj), t.documento, t.descricao, t.competencia, dt(t.vencimento), t.dias_atraso, v(t.valor_original), v(t.valor_atualizado)]));
    const csv = [cab, ...linhasCsv].map((l) => l.map((x) => `"${String(x).replace(/"/g, '""')}"`).join(";")).join("\r\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
    a.download = `inadimplentes_${new Date().toISOString().slice(0, 10)}.csv`; a.click();
  }

  const Card = ({ r, v, s, cor }: { r: string; v: string; s?: string; cor?: string }) => (
    <div style={{ border: "1px solid var(--border)", borderRadius: 10, padding: "10px 12px", minWidth: 0 }}>
      <div style={{ fontSize: 12, color: "var(--muted)" }}>{r}</div>
      <div style={{ fontSize: 20, fontWeight: 700, color: cor ?? "var(--text)" }}>{v}</div>
      {s && <div style={{ fontSize: 12, color: "var(--muted)" }}>{s}</div>}
    </div>
  );
  const corAtraso = (d: number) => (d > 180 ? "#b91c1c" : d > 90 ? "#e5484d" : d > 30 ? "#d97706" : "var(--text)");
  const th: React.CSSProperties = { padding: "8px 10px", borderBottom: "1px solid var(--border)", whiteSpace: "nowrap", textAlign: "left", cursor: "pointer" };

  return (
    <div style={{ display: "grid", gap: 12 }}>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))", gap: 10 }}>
        <Card r="Clientes inadimplentes" v={String(tot.clientes)} s={`${tot.titulos} título(s) vencido(s)`} />
        <Card r="Valor original" v={brl(tot.original)} />
        <Card r="Valor com juros e multa" v={brl(tot.atualizado)} cor="#e5484d" />
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        {FAIXAS.map((f) => (
          <button key={f.id} className={faixa === f.id ? "btn primary" : "btn"} onClick={() => setFaixa(f.id)}>
            {f.nome} <span style={{ opacity: 0.75, fontSize: 12 }}>· {porFaixa[f.id]?.qtd ?? 0}</span>
          </button>
        ))}
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <input className="search" style={{ flex: "1 1 240px", minWidth: 0 }} placeholder="Buscar por nome, CNPJ ou código da empresa" value={busca} onChange={(e) => setBusca(e.target.value)} />
        <button className="btn" disabled={carregando} onClick={() => void carregar()}>{carregando ? "Atualizando…" : "Atualizar"}</button>
        <button className="btn" disabled={!visiveis.length} onClick={exportar}>Exportar (Excel/CSV)</button>
      </div>
      {erro && <div className="banner error">{erro}</div>}
      <div style={{ overflowX: "auto", border: "1px solid var(--border)", borderRadius: 10 }}>
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr style={{ color: "var(--muted)", fontSize: 12 }}>
              <th style={th} onClick={() => setOrdem("nome")}>Cliente {ordem === "nome" ? "▾" : ""}</th>
              <th style={th}>CNPJ/CPF</th>
              <th style={{ ...th, textAlign: "right" }} onClick={() => setOrdem("qtd")}>Títulos {ordem === "qtd" ? "▾" : ""}</th>
              <th style={{ ...th, textAlign: "right" }} onClick={() => setOrdem("atraso")}>Maior atraso {ordem === "atraso" ? "▾" : ""}</th>
              <th style={{ ...th, textAlign: "right" }}>Original</th>
              <th style={{ ...th, textAlign: "right" }} onClick={() => setOrdem("valor")}>Com juros {ordem === "valor" ? "▾" : ""}</th>
            </tr>
          </thead>
          <tbody>
            {visiveis.map((c) => (
              <Fragment key={c.codigocliente}>
                <tr onClick={() => setAberto(aberto === c.codigocliente ? null : c.codigocliente)} style={{ cursor: "pointer", borderBottom: "1px solid var(--border)" }}>
                  <td style={{ padding: "7px 10px", minWidth: 220 }}>{aberto === c.codigocliente ? "▾ " : "▸ "}<b>{c.razao}</b>{c.codigoempresa ? <span style={{ color: "var(--muted)" }}> · {c.codigoempresa}</span> : null}</td>
                  <td style={{ padding: "7px 10px", whiteSpace: "nowrap", color: "var(--muted)" }}>{doc(c.cnpj)}</td>
                  <td style={{ padding: "7px 10px", textAlign: "right" }}>{c.tit.length}</td>
                  <td style={{ padding: "7px 10px", textAlign: "right", whiteSpace: "nowrap", color: corAtraso(c.maior), fontWeight: 600 }}>{c.maior} dias</td>
                  <td style={{ padding: "7px 10px", textAlign: "right", whiteSpace: "nowrap" }}>{brl(c.original)}</td>
                  <td style={{ padding: "7px 10px", textAlign: "right", whiteSpace: "nowrap", fontWeight: 600 }}>{brl(c.atualizado)}</td>
                </tr>
                {aberto === c.codigocliente && (
                  <tr>
                    <td colSpan={6} style={{ padding: "6px 10px 12px 28px", background: "var(--surface-2, rgba(127,127,127,.06))" }}>
                      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
                        <thead><tr style={{ color: "var(--muted)" }}>
                          {["Documento", "Descrição", "Competência", "Vencimento", "Atraso", "Original", "Com juros"].map((h, i) => <th key={h} style={{ padding: "4px 6px", textAlign: i >= 4 ? "right" : "left", fontWeight: 500 }}>{h}</th>)}
                        </tr></thead>
                        <tbody>
                          {c.tit.map((t) => (
                            <tr key={t.id}>
                              <td style={{ padding: "3px 6px" }}>{t.documento}</td>
                              <td style={{ padding: "3px 6px" }}>{t.descricao}</td>
                              <td style={{ padding: "3px 6px" }}>{t.competencia.split("-").reverse().join("/")}</td>
                              <td style={{ padding: "3px 6px" }}>{dt(t.vencimento)}</td>
                              <td style={{ padding: "3px 6px", textAlign: "right", color: corAtraso(t.dias_atraso) }}>{t.dias_atraso} d</td>
                              <td style={{ padding: "3px 6px", textAlign: "right" }}>{brl(t.valor_original)}</td>
                              <td style={{ padding: "3px 6px", textAlign: "right" }}>{brl(t.valor_atualizado)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                      <div style={{ marginTop: 8 }}>
                        {c.codigoempresa
                          ? <a className="btn" href={`/m/financeiro/confissao-divida?codigoempresa=${c.codigoempresa}`}>Termo de Confissão de Dívida →</a>
                          : <span style={{ fontSize: 12, color: "var(--muted)" }}>Cliente sem empresa vinculada no Questor: escolha manualmente no Termo de Confissão.</span>}
                      </div>
                    </td>
                  </tr>
                )}
              </Fragment>
            ))}
            {!carregando && visiveis.length === 0 && <tr><td colSpan={6} style={{ padding: 16, textAlign: "center", color: "var(--muted)" }}>Nenhum cliente nesta faixa.</td></tr>}
            {carregando && !clientes.length && <tr><td colSpan={6} style={{ padding: 16, textAlign: "center", color: "var(--muted)" }}>Buscando no Questor…</td></tr>}
          </tbody>
        </table>
      </div>
      <div style={{ fontSize: 12, color: "var(--muted)" }}>
        Fonte: Questor Financeiro (relatório Inadimplentes e Contas a Receber), juros e multa calculados até hoje{em ? ` · atualizado às ${new Date(em).toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })}` : ""}.
      </div>
    </div>
  );
}
