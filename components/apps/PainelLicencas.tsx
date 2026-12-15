"use client";

// Paralegal · Painel de Licenças (VISA, C.L.I. e licença Municipal).
// O controle é feito aqui, pelo Núcleo (a planilha da Legalização deixou de ser usada): o paralegal edita as
// licenças no detalhe da empresa e tudo fica no histórico. Empresas novas entram sozinhas a partir do Questor.
// A situação (em dia, vencendo, vencida...) é recalculada a cada abertura, pela data de hoje.
// Layout: o mesmo padrão do DCTFWeb / Procurações (PainelPadrao.module.css).

import { useCallback, useEffect, useMemo, useState, type CSSProperties } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatCNPJ } from "@/lib/conciliacao";
import {
  DIAS_ALERTA_PADRAO, ESTADO_ROTULO, ESTADO_TOM, GERAL_ROTULO, GERAL_TOM, JANELAS_ALERTA, ORDEM_GERAL,
  cnpjValido, prazoTexto, situacaoEmpresa, temCremesp,
  type Estado, type Geral, type Situacao, type SituacaoEmpresa, type TipoLicenca,
} from "@/lib/licencas-calculo";
import type { ConselhoCnae, LicencaEmpresa, LinhaHistorico } from "@/lib/licencas";
import PainelLicencasEditor from "./PainelLicencasEditor";
import s from "./PainelPadrao.module.css";
import l from "./PainelLicencas.module.css";

type Aba = "painel" | "empresas" | "licencas" | "medicos" | "conselhos";
type OrdemLic = "prox" | "longe" | "alfa";
type Linha = LicencaEmpresa & { sit: SituacaoEmpresa };

const POR_PAGINA = 50;
const TIPOS: { id: TipoLicenca; rotulo: string }[] = [
  { id: "visa", rotulo: "VISA" },
  { id: "cli", rotulo: "C.L.I." },
  { id: "municipal", rotulo: "Municipal" },
  { id: "conselho", rotulo: "Conselho de classe" },
];
const NOME_TIPO: Record<TipoLicenca, string> = { visa: "VISA", cli: "C.L.I.", municipal: "Municipal", conselho: "Conselho de classe" };

const ROTULO_CAMPO: Record<string, string> = {
  visa: "VISA", cli: "C.L.I.", municipal: "Municipal", conselho_venc: "Conselho de classe (vencimento)", conselho: "Conselho",
  inscricao: "Inscrição", observacoes: "Observações", municipio: "Município", uf: "UF", cnae: "CNAE", cadastro: "Cadastro", exclusao: "Exclusão",
};
const semAcento = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const hoje = () => new Date().toLocaleDateString("sv-SE");
const dataBR = (iso: string | null) => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso ?? "");
  return m ? `${m[3]}/${m[2]}/${m[1]}` : "—";
};
const tom = (cor: string) => ({ "--tom": cor }) as CSSProperties;
const iniciais = (nome: string | null) => {
  const p = (nome ?? "").replace(/^[\d.\s]+/, "").split(/\s+/).filter((x) => x.length > 1);
  return ((p[0]?.[0] ?? "") + (p[1]?.[0] ?? "")).toUpperCase() || "—";
};
const cnpjTexto = (c: string | null) => (c && cnpjValido(c) ? formatCNPJ(c) : c ?? "—");
const semConselho = (c: string | null) => !c || /^n[aã]o\s*(se\s*aplica|inscrito)/i.test(c.trim()) || /^n[aã]\s*se/i.test(c.trim());

/** Agrupa os 12 estados em poucas faixas para os gráficos. */
type Faixa = "em_dia" | "vencendo" | "vencida" | "sem_licenca" | "conferir" | "nao_se_aplica";
const FAIXA_ROTULO: Record<Faixa, string> = {
  em_dia: "Em dia", vencendo: "Vencendo", vencida: "Vencida / cassada",
  sem_licenca: "Sem licença", conferir: "A conferir", nao_se_aplica: "Não se aplica",
};
const FAIXA_TOM: Record<Faixa, string> = {
  em_dia: "#16a34a", vencendo: "#d97706", vencida: "#dc2626",
  sem_licenca: "#9333ea", conferir: "#0891b2", nao_se_aplica: "#94a3b8",
};
const FAIXAS = Object.keys(FAIXA_ROTULO) as Faixa[];
function faixaDe(e: Estado): Faixa {
  switch (e) {
    case "vigente": return "em_dia";
    case "vencendo": return "vencendo";
    case "vencida": case "cassada": case "pendente_avcb": return "vencida";
    case "sem_licenca": return "sem_licenca";
    case "nao_se_aplica": case "pessoa_fisica": return "nao_se_aplica";
    default: return "conferir"; // deferida, em análise, sem informação, outro
  }
}

const Ico = {
  busca: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round"><circle cx="11" cy="11" r="7" /><path d="m20 20-3.5-3.5" /></svg>,
  olho: <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12Z" /><circle cx="12" cy="12" r="3" /></svg>,
  csv: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 3v12m0 0-4-4m4 4 4-4M5 21h14" /></svg>,
  atualizar: <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M21 12a9 9 0 1 1-3-6.7L21 8" /><path d="M21 3v5h-5" /></svg>,
};

/** Célula de uma licença: situação em pill + data/prazo embaixo. */
function CelulaLicenca({ sit, via }: { sit: Situacao; via?: boolean }) {
  const cor = ESTADO_TOM[sit.estado];
  const temData = !!sit.data;
  return (
    <div className={l.lic}>
      <span className={s.pill} style={tom(cor)} title={sit.raw || undefined}>
        <i />{ESTADO_ROTULO[sit.estado]}
      </span>
      {temData && <span className={l.licData}>{dataBR(sit.data)} · {prazoTexto(sit.dias)}</span>}
      {!temData && sit.estado === "outro" && sit.raw && <span className={l.licData}>“{sit.raw}”</span>}
      {via && <span className={l.licData}>{temData ? "= C.L.I." : "junto com a C.L.I."}</span>}
    </div>
  );
}

export default function PainelLicencas() {
  const [empresas, setEmpresas] = useState<LicencaEmpresa[]>([]);
  const [conselhos, setConselhos] = useState<ConselhoCnae[]>([]);
  const [atualizadoEm, setAtualizadoEm] = useState<string | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const [carregando, setCarregando] = useState(true);

  const [aba, setAba] = useState<Aba>("painel");
  const [diasAlerta, setDiasAlerta] = useState<number>(DIAS_ALERTA_PADRAO);
  const [busca, setBusca] = useState("");
  const [filtroGeral, setFiltroGeral] = useState<"" | Geral>("");
  const [filtroMunicipio, setFiltroMunicipio] = useState("");
  const [soAcao, setSoAcao] = useState(false);
  const [atencao, setAtencao] = useState<"vencendo" | "vencida">("vencendo");
  const [pagina, setPagina] = useState(0);
  const [tipoLic, setTipoLic] = useState<TipoLicenca>("visa");
  const [ordemLic, setOrdemLic] = useState<OrdemLic>("prox");
  const [faixaLic, setFaixaLic] = useState<"" | Faixa>("");
  const [detalheId, setDetalheId] = useState<number | null>(null);
  const [editando, setEditando] = useState(false);
  const [historico, setHistorico] = useState<LinhaHistorico[] | null>(null);
  const [soPreencher, setSoPreencher] = useState(false);
  const [avisoSync, setAvisoSync] = useState<string | null>(null);
  const [excluindo, setExcluindo] = useState(false);
  const [motivoExclusao, setMotivoExclusao] = useState("Empresa baixada / encerrada");
  const [erroExclusao, setErroExclusao] = useState<string | null>(null);
  const [salvandoExclusao, setSalvandoExclusao] = useState(false);

  const carregar = useCallback(async () => {
    setCarregando(true);
    setErro(null);
    try {
      const r = await fetch("/api/paralegal/licencas", { cache: "no-store" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? j.erro ?? "Falha ao carregar.");
      setEmpresas(j.empresas);
      setConselhos(j.conselhos);
      setAtualizadoEm(j.atualizadoEm);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Falha ao carregar.");
    } finally {
      setCarregando(false);
    }
  }, []);
  // Traz do Questor as empresas que entraram (ou saíram) da carteira ativa e recarrega se mudou algo.
  const sincronizar = useCallback(async (forcar: boolean) => {
    try {
      const r = await fetch(`/api/paralegal/licencas/sincronizar${forcar ? "?forcar=1" : ""}`, { method: "POST" });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Falha ao sincronizar com o Questor.");
      setAvisoSync(j.aviso ?? (j.criadas ? `${j.criadas} empresa(s) nova(s) entraram do Questor e estão “A preencher”.` : null));
      if (j.criadas || j.inativadas || j.reativadas || j.meis) await carregar();
    } catch (e) {
      setAvisoSync(e instanceof Error ? e.message : "Falha ao sincronizar com o Questor.");
    }
  }, [carregar]);
  useEffect(() => { carregar().then(() => sincronizar(false)); }, [carregar, sincronizar]);

  const h = hoje();

  // Aba "Todas as Empresas": cada linha com a situação calculada.
  const todas: Linha[] = useMemo(() => empresas.filter((e) => e.aba === "todas" && e.ativa_questor && !e.mei && !e.excluida)
    .map((e) => ({ ...e, sit: situacaoEmpresa(e, h, diasAlerta) }))
    .filter((e) => e.sit.geral !== "pessoa_fisica"), [empresas, h, diasAlerta]);

  // Aba "Serviços médicos": só VISA e C.L.I. (não tem coluna Municipal).
  const medicos: Linha[] = useMemo(() => empresas.filter((e) => e.aba === "medicos" && !e.excluida)
    .map((e) => ({ ...e, sit: situacaoEmpresa({ visa: e.visa, cli: e.cli, municipal: "Não se aplica" }, h, diasAlerta) })),
  [empresas, h, diasAlerta]);

  const detalhe: Linha | null = useMemo(
    () => (detalheId == null ? null : todas.find((e) => e.id === detalheId) ?? medicos.find((e) => e.id === detalheId) ?? null),
    [detalheId, todas, medicos]);
  const qtdPreencher = useMemo(() => todas.filter((e) => e.a_preencher).length, [todas]);
  const conselhosConhecidos = useMemo(() => [...new Set(empresas.map((e) => (e.conselho ?? "").trim()).filter((c) => c && !semConselho(c)))].sort(), [empresas]);

  // Ao abrir outra empresa: sai da edição e busca o histórico dela.
  useEffect(() => {
    setEditando(false);
    setExcluindo(false);
    setErroExclusao(null);
    setMotivoExclusao("Empresa baixada / encerrada");
    setHistorico(null);
    if (detalheId == null) return;
    let vivo = true;
    fetch(`/api/paralegal/licencas/${detalheId}`, { cache: "no-store" }).then((r) => r.json())
      .then((j) => { if (vivo) setHistorico(j.historico ?? []); }).catch(() => { if (vivo) setHistorico([]); });
    return () => { vivo = false; };
  }, [detalheId]);

  const aoSalvar = useCallback((nova: LicencaEmpresa) => {
    setEmpresas((lista) => lista.map((e) => (e.id === nova.id ? nova : e)));
    setEditando(false);
    fetch(`/api/paralegal/licencas/${nova.id}`, { cache: "no-store" }).then((r) => r.json()).then((j) => setHistorico(j.historico ?? [])).catch(() => {});
  }, []);

  async function confirmarExclusao() {
    if (detalheId == null) return;
    setSalvandoExclusao(true);
    setErroExclusao(null);
    try {
      const r = await fetch(`/api/paralegal/licencas/${detalheId}`, {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ motivo: motivoExclusao }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Não foi possível excluir.");
      const id = detalheId;
      setEmpresas((lista) => lista.map((e) => (e.id === id ? { ...e, excluida: true, excluida_motivo: motivoExclusao.trim() } : e)));
      setDetalheId(null);
    } catch (e) {
      setErroExclusao(e instanceof Error ? e.message : "Não foi possível excluir.");
    } finally {
      setSalvandoExclusao(false);
    }
  }

  const municipios = useMemo(() => [...new Set(todas.map((e) => e.municipio).filter((m): m is string => !!m))]
    .sort((a, b) => a.localeCompare(b, "pt-BR")), [todas]);

  const contagem = useMemo(() => {
    const c: Record<Geral, number> = { vencida: 0, vencendo: 0, sem_licenca: 0, pendente: 0, em_dia: 0, sem_exigencia: 0, pessoa_fisica: 0 };
    todas.forEach((e) => { c[e.sit.geral]++; });
    return c;
  }, [todas]);

  // Aba "Licenças": uma licença por vez (VISA, C.L.I. ou Municipal), só as empresas onde ela se aplica.
  const aplica = (e: Linha, t: TipoLicenca) => !["nao_se_aplica", "pessoa_fisica"].includes(e.sit[t].estado);
  const qtdPorTipo = useMemo(() => Object.fromEntries(TIPOS.map((t) => [t.id, todas.filter((e) => aplica(e, t.id)).length])) as Record<TipoLicenca, number>, [todas]);
  const baseLic = useMemo(() => todas.filter((e) => aplica(e, tipoLic)).map((e) => ({ e, sit: e.sit[tipoLic] })), [todas, tipoLic]);
  const contFaixaLic = useMemo(() => {
    const c = {} as Record<Faixa, number>;
    FAIXAS.forEach((f) => { c[f] = 0; });
    baseLic.forEach(({ sit }) => { c[faixaDe(sit.estado)]++; });
    return c;
  }, [baseLic]);
  const listaLic = useMemo(() => {
    const q = semAcento(busca.trim());
    const qDig = busca.replace(/\D/g, "");
    const chave = (d: number | null) => d == null ? null : d >= 0 ? d : 1_000_000 - d; // futuras primeiro; depois as vencidas mais recentes
    const alfa = (a: { e: Linha }, b: { e: Linha }) => a.e.empresa.localeCompare(b.e.empresa, "pt-BR");
    return baseLic.filter(({ e, sit }) => {
      if (faixaLic && faixaDe(sit.estado) !== faixaLic) return false;
      if (filtroMunicipio && e.municipio !== filtroMunicipio) return false;
      if (!q) return true;
      return semAcento(e.empresa).includes(q)
        || (qDig.length >= 3 && (e.cnpj ?? "").replace(/\D/g, "").includes(qDig))
        || String(e.cod_empresa) === busca.trim();
    }).sort((a, b) => {
      if (ordemLic === "alfa") return alfa(a, b);
      const ka = chave(a.sit.dias), kb = chave(b.sit.dias);
      if (ka == null && kb == null) return alfa(a, b);
      if (ka == null) return 1;   // sem data sempre no fim
      if (kb == null) return -1;
      return (ordemLic === "prox" ? ka - kb : kb - ka) || alfa(a, b);
    });
  }, [baseLic, busca, faixaLic, filtroMunicipio, ordemLic]);
  const totalPagLic = Math.max(1, Math.ceil(listaLic.length / POR_PAGINA));
  const visiveisLic = listaLic.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA);

  const filtrar = useCallback((base: Linha[], opts: { geral?: "" | Geral; municipio?: string; soAcao?: boolean; soPreencher?: boolean }) => {
    const q = semAcento(busca.trim());
    const qDig = busca.replace(/\D/g, "");
    return base.filter((e) => {
      if (opts.geral && e.sit.geral !== opts.geral) return false;
      if (opts.soAcao && !["vencida", "vencendo", "sem_licenca"].includes(e.sit.geral)) return false;
      if (opts.municipio && e.municipio !== opts.municipio) return false;
      if (opts.soPreencher && !e.a_preencher) return false;
      if (!q) return true;
      return semAcento(e.empresa).includes(q)
        || (qDig.length >= 3 && (e.cnpj ?? "").replace(/\D/g, "").includes(qDig))
        || String(e.cod_empresa) === busca.trim();
    }).sort((a, b) => ORDEM_GERAL[a.sit.geral] - ORDEM_GERAL[b.sit.geral]
      || (a.sit.proximaData ?? "9999").localeCompare(b.sit.proximaData ?? "9999")
      || a.empresa.localeCompare(b.empresa, "pt-BR"));
  }, [busca]);

  const filtradas = useMemo(() => filtrar(todas, { geral: filtroGeral, municipio: filtroMunicipio, soAcao, soPreencher }),
    [filtrar, todas, filtroGeral, filtroMunicipio, soAcao, soPreencher]);
  const medicosFiltrados = useMemo(() => filtrar(medicos, {}), [filtrar, medicos]);

  useEffect(() => { setPagina(0); }, [busca, filtroGeral, filtroMunicipio, soAcao, soPreencher, aba, tipoLic, ordemLic, faixaLic]);

  const totalPaginas = Math.max(1, Math.ceil(filtradas.length / POR_PAGINA));
  const visiveis = filtradas.slice(pagina * POR_PAGINA, (pagina + 1) * POR_PAGINA);

  // ---- gráficos ----
  const porTipo = useMemo(() => TIPOS.map((t) => {
    const linha: Record<string, number | string> = { tipo: t.rotulo };
    FAIXAS.forEach((f) => { linha[f] = 0; });
    todas.forEach((e) => {
      const sit = e.sit[t.id];
      // Conselho de classe só existe para quem tem o registro: não conta quem "não se aplica".
      if (t.id === "conselho" && sit.estado === "nao_se_aplica") return;
      linha[faixaDe(sit.estado)] = (linha[faixaDe(sit.estado)] as number) + 1;
    });
    return linha;
  }), [todas]);

  const porMunicipio = useMemo(() => {
    const m = new Map<string, Record<string, number | string>>();
    todas.forEach((e) => {
      const k = e.municipio ?? "—";
      const linha = m.get(k) ?? { municipio: k, vencida: 0, vencendo: 0, sem_licenca: 0, total: 0 };
      if (e.sit.geral === "vencida" || e.sit.geral === "vencendo" || e.sit.geral === "sem_licenca") {
        linha[e.sit.geral] = (linha[e.sit.geral] as number) + 1;
        linha.total = (linha.total as number) + 1;
      }
      m.set(k, linha);
    });
    return [...m.values()].filter((x) => (x.total as number) > 0)
      .sort((a, b) => (b.total as number) - (a.total as number)).slice(0, 8);
  }, [todas]);

  // ---- "precisa de atenção" ----
  const listaAtencao = useMemo(() => {
    const alvo = atencao;
    const itens = todas.filter((e) => e.sit.geral === alvo).map((e) => {
      const tipos = TIPOS.map((t) => ({ t, sit: t.id === "visa" ? e.sit.visa : t.id === "cli" ? e.sit.cli : e.sit.municipal }))
        .filter(({ sit }) => (alvo === "vencendo" ? sit.estado === "vencendo" : sit.estado === "vencida" || sit.estado === "cassada" || sit.estado === "pendente_avcb"));
      const comData = tipos.filter(({ sit }) => sit.dias != null);
      const dias = comData.length ? (alvo === "vencendo" ? Math.min(...comData.map(({ sit }) => sit.dias as number)) : Math.max(...comData.map(({ sit }) => sit.dias as number))) : null;
      return { e, tipos, dias };
    });
    // vencendo: o mais próximo primeiro; vencidas: as que venceram há menos tempo primeiro (mais fáceis de recuperar).
    itens.sort((a, b) => (alvo === "vencendo" ? (a.dias ?? 9999) - (b.dias ?? 9999) : (b.dias ?? -99999) - (a.dias ?? -99999)));
    return itens;
  }, [todas, atencao]);

  // ---- CNAE x conselho (aba Conselhos) ----
  const conselhosLinhas = useMemo(() => {
    const porCnae = new Map<string, number>();
    todas.forEach((e) => { if (e.cnae) porCnae.set(e.cnae, (porCnae.get(e.cnae) ?? 0) + 1); });
    const q = semAcento(busca.trim());
    return conselhos.map((c) => ({ ...c, empresas: porCnae.get(c.cnae) ?? 0 }))
      .filter((c) => !q || semAcento(c.cnae + " " + c.conselho).includes(q));
  }, [conselhos, todas, busca]);

  function irParaEmpresas(g: "" | Geral) {
    setFiltroGeral(g);
    setSoAcao(false);
    setBusca("");
    setAba("empresas");
  }

  async function enviarTeste() {
    try {
      const r = await fetch("/api/paralegal/licencas/cron", { method: "POST" });
      const j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.error ?? "Não consegui enviar.");
      setAvisoSync(j.enviados?.length ? `Relatório enviado para o seu e-mail (${j.itens} licença(s) vencendo em 30 dias).` : (j.aviso ?? "O e-mail não foi enviado."));
    } catch (e) {
      setAvisoSync(e instanceof Error ? e.message : "Não consegui enviar.");
    }
  }

  function baixarCsv() {
    if (aba === "licencas") {
      const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
      const cab = ["Código", "Filial", "Empresa", "CNPJ", "Município", "Licença", "Situação", "Vencimento", "Dias", "Texto gravado"];
      const corpo = listaLic.map(({ e, sit }) => [
        e.cod_empresa, e.filial, e.empresa, cnpjTexto(e.cnpj), e.municipio, NOME_TIPO[tipoLic],
        ESTADO_ROTULO[sit.estado], sit.data ? dataBR(sit.data) : "", sit.dias ?? "", sit.raw,
      ].map(esc).join(";"));
      const blob = new Blob(["\uFEFF" + [cab.map(esc).join(";"), ...corpo].join("\r\n")], { type: "text/csv;charset=utf-8" });
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `licencas_${tipoLic}_${hoje()}.csv`;
      a.click();
      URL.revokeObjectURL(a.href);
      return;
    }
    const cab = ["Código", "Filial", "Empresa", "CNPJ", "Município", "UF", "VISA", "C.L.I.", "Municipal", "Situação geral", "Ação", "Conselho", "Inscrição"];
    const esc = (v: unknown) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const fonte = aba === "medicos" ? medicosFiltrados : filtradas;
    const corpo = fonte.map((e) => [
      e.cod_empresa, e.filial, e.empresa, cnpjTexto(e.cnpj), e.municipio, e.uf, e.visa, e.cli, e.municipal,
      GERAL_ROTULO[e.sit.geral], e.sit.acao, e.conselho, e.inscricao,
    ].map(esc).join(";"));
    const blob = new Blob(["﻿" + [cab.map(esc).join(";"), ...corpo].join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `licencas_${aba === "medicos" ? "servicos_medicos_" : ""}${hoje()}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  const total = todas.length;
  const pct = (n: number) => (total ? Math.round((n / total) * 100) : 0);

  const kpi = (g: "" | Geral, rotulo: string, valor: number, desc: string, cor: string) => (
    <button type="button" className={`${s.kpi} ${aba === "empresas" && filtroGeral === g && g ? s.ativo : ""}`} style={tom(cor)}
            onClick={() => irParaEmpresas(g)}>
      <div className={s.kpiRotulo}>{rotulo}</div>
      <div className={s.kpiValor}>{valor.toLocaleString("pt-BR")}</div>
      <div className={s.kpiDesc}>{desc}</div>
      {g && <div className={s.kpiBarra}><span style={{ width: `${pct(valor)}%` }} /></div>}
    </button>
  );

  const abaBotao = (id: Aba, rotulo: string) => (
    <button type="button" className={`${s.toggle} ${aba === id ? s.on : ""}`} onClick={() => setAba(id)}>{rotulo}</button>
  );

  const filtros = (
    <div className={s.barra}>
      <label className={s.busca}>
        {Ico.busca}
        <input placeholder={aba === "conselhos" ? "Buscar por CNAE ou conselho" : "Buscar por razão social, CNPJ ou código"}
               value={busca} onChange={(e) => setBusca(e.target.value)} />
      </label>
      {aba === "empresas" && (
        <>
          <select className={s.select} value={filtroGeral} onChange={(e) => setFiltroGeral(e.target.value as "" | Geral)}>
            <option value="">Todas as situações</option>
            {(["vencida", "vencendo", "sem_licenca", "pendente", "em_dia", "sem_exigencia"] as Geral[]).map((g) =>
              <option key={g} value={g}>{GERAL_ROTULO[g]}</option>)}
          </select>
          <select className={s.select} value={filtroMunicipio} onChange={(e) => setFiltroMunicipio(e.target.value)}>
            <option value="">Todos os municípios</option>
            {municipios.map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
          <button type="button" className={`${s.toggle} ${soAcao ? s.on : ""}`} onClick={() => setSoAcao((v) => !v)}>
            Só o que precisa de ação
          </button>
          <button type="button" className={`${s.toggle} ${soPreencher ? s.on : ""}`} onClick={() => setSoPreencher((v) => !v)}
                  title="Empresas que entraram do Questor e ainda não tiveram as licenças preenchidas">
            A preencher ({qtdPreencher})
          </button>
        </>
      )}
      <span className={s.espaco} />
      {aba !== "conselhos" && (
        <label className={s.custo} title="Quantos dias antes do vencimento a licença passa a aparecer como “Vencendo”">
          Alerta:
          <select className={s.select} value={diasAlerta} onChange={(e) => setDiasAlerta(Number(e.target.value))}>
            {JANELAS_ALERTA.map((d) => <option key={d} value={d}>{d} dias</option>)}
          </select>
        </label>
      )}
      {(aba === "empresas" || aba === "medicos") && (
        <button className={s.botao} onClick={baixarCsv} disabled={!(aba === "medicos" ? medicosFiltrados : filtradas).length}>{Ico.csv} Exportar CSV</button>
      )}
    </div>
  );

  const tabelaEmpresas = (linhas: Linha[], medico: boolean) => (
    <div className={s.tabelaWrap}>
      <table className={s.tabela}>
        <thead>
          <tr>
            <th>Empresa</th>
            <th>Município</th>
            <th>VISA</th>
            <th>C.L.I.</th>
            {!medico && <th>Municipal</th>}
            {medico ? <th>Atividade</th> : <th>Conselho</th>}
            <th>Ação necessária</th>
            <th className={s.colAcoes}>Ver</th>
          </tr>
        </thead>
        <tbody>
          {carregando && <tr><td className={s.vazio} colSpan={8}>Carregando licenças…</td></tr>}
          {!carregando && linhas.length === 0 && <tr><td className={s.vazio} colSpan={8}>Nenhuma empresa com esses filtros.</td></tr>}
          {!carregando && linhas.map((e) => (
            <tr key={e.id}>
              <td>
                <div className={s.empresa}>
                  <span className={s.avatar}>{iniciais(e.empresa)}</span>
                  <div>
                    <div className={s.empresaNome}>{e.empresa}{e.a_preencher && <span className={l.seloPreencher}>A preencher</span>}</div>
                    <div className={s.empresaSub}>
                      {cnpjTexto(e.cnpj)} · cód. {e.cod_empresa}{e.filial > 1 && <> · filial {e.filial}</>}
                      {e.cnpj && !cnpjValido(e.cnpj) && <span className={s.fora}>CNPJ fora do padrão</span>}
                    </div>
                  </div>
                </div>
              </td>
              <td>
                <div>{e.municipio ?? "—"}</div>
                <div className={s.dataSub}>{e.uf ?? ""}</div>
              </td>
              <td><CelulaLicenca sit={e.sit.visa} /></td>
              <td><CelulaLicenca sit={e.sit.cli} /></td>
              {!medico && <td><CelulaLicenca sit={e.sit.municipal} via={e.sit.municipal.viaCli} /></td>}
              {medico ? (
                <td>
                  <div>{e.tipo_atividade ?? "—"}</div>
                  <div className={s.dataSub}>{e.estabelecimento ?? ""}</div>
                </td>
              ) : (
                <td>
                  {semConselho(e.conselho)
                    ? <span className={s.dataSub}>{e.conselho?.trim() || "—"}</span>
                    : <><span className={`${s.pill} ${s.pillSuave}`}>{e.conselho}</span>
                        <div className={s.dataSub}>{e.inscricao ? `Inscrição: ${e.inscricao}` : ""}</div></>}
                </td>
              )}
              <td>
                {e.sit.acao
                  ? <span className={l.acaoTxt} style={tom(GERAL_TOM[e.sit.geral])}>{e.sit.acao}</span>
                  : <span className={l.acaoNenhuma}>{e.sit.geral === "em_dia" ? "Nada a fazer" : "—"}</span>}
              </td>
              <td className={s.colAcoes}>
                <button className={s.icone} title="Ver detalhes" onClick={() => setDetalheId(e.id)}>{Ico.olho}</button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );

  return (
    <div className={s.wrap}>
      {erro && <div className={`${s.aviso} ${s.erro}`}><strong>Erro:</strong> {erro}</div>}
      {avisoSync && <div className={`${s.aviso} ${s.info}`}>{avisoSync}<button className={s.avisoFechar} onClick={() => setAvisoSync(null)} aria-label="Fechar aviso">×</button></div>}
      {!carregando && !erro && empresas.length === 0 && (
        <div className={s.aviso}>Nenhuma licença cadastrada ainda. Elas entram sozinhas a partir da carteira ativa do Questor.</div>
      )}

      <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
        {abaBotao("painel", "Visão geral")}
        {abaBotao("empresas", "Empresas")}
        {abaBotao("medicos", "Serviços médicos")}
        {abaBotao("conselhos", "Conselhos por CNAE")}
        {abaBotao("licencas", "Licenças")}
        <span className={s.espaco} />
        {atualizadoEm && <span className={s.custo}>Atualizado em {dataBR(atualizadoEm)}</span>}
        <button className={s.botao} onClick={() => carregar().then(() => sincronizar(true))} disabled={carregando}>{Ico.atualizar} Atualizar</button>
      </div>

      {(aba === "painel" || aba === "empresas") && (
        <div className={s.kpis}>
          {kpi("", "Empresas", total, `${qtdPreencher} a preencher · ${contagem.pendente} a conferir`, "#475569")}
          {kpi("em_dia", "Em dia", contagem.em_dia, `${pct(contagem.em_dia)}% das empresas`, GERAL_TOM.em_dia)}
          {kpi("vencendo", "Vencendo", contagem.vencendo, `em até ${diasAlerta} dias`, GERAL_TOM.vencendo)}
          {kpi("vencida", "Vencidas / cassadas", contagem.vencida, "precisam ser renovadas", GERAL_TOM.vencida)}
          {kpi("sem_licenca", "Sem licença", contagem.sem_licenca, "nenhuma licença registrada", GERAL_TOM.sem_licenca)}
        </div>
      )}

      {aba === "painel" && !carregando && (
        <div className={l.grade}>
          <div className={l.cartao}>
            <div className={l.cartaoTopo}>
              <h3>Precisa de atenção</h3>
              <span className={l.cartaoSub}>clique para ver os detalhes</span>
              <span className={s.espaco} />
              <button type="button" className={`${s.toggle} ${atencao === "vencendo" ? s.on : ""}`} onClick={() => setAtencao("vencendo")}>
                Vencendo ({contagem.vencendo})
              </button>
              <button type="button" className={`${s.toggle} ${atencao === "vencida" ? s.on : ""}`} onClick={() => setAtencao("vencida")}>
                Vencidas ({contagem.vencida})
              </button>
            </div>
            {listaAtencao.length === 0 ? (
              <div className={l.nota} style={{ padding: 24, textAlign: "center" }}>
                {atencao === "vencendo" ? `Nenhuma licença vence nos próximos ${diasAlerta} dias.` : "Nenhuma licença vencida."}
              </div>
            ) : (
              <ul className={l.lista}>
                {listaAtencao.slice(0, 10).map(({ e, tipos, dias }) => (
                  <li key={e.id} className={l.item} onClick={() => setDetalheId(e.id)}>
                    <span className={s.avatar}>{iniciais(e.empresa)}</span>
                    <div className={l.itemTexto}>
                      <div className={l.itemNome}>{e.empresa}</div>
                      <div className={l.itemSub}>
                        {tipos.filter(({ t }) => !(t.id === "municipal" && e.sit.municipal.viaCli)).map(({ t, sit }) => `${NOME_TIPO[t.id]}${sit.data ? ` ${dataBR(sit.data)}` : (sit.estado === "pendente_avcb" ? " (pendente de AVCB/CLCB)" : " (cassada)")}`).join(" · ")}
                        {e.municipio ? ` · ${e.municipio}` : ""}
                      </div>
                    </div>
                    <div className={l.itemPrazo} style={{ color: GERAL_TOM[atencao] }}>
                      {dias == null ? "sem data" : prazoTexto(dias)}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            {listaAtencao.length > 10 && (
              <div className={l.rodapeLista}>
                <button className={s.botao} onClick={() => irParaEmpresas(atencao)}>Ver as {listaAtencao.length} empresas</button>
              </div>
            )}
          </div>

          <div className={l.coluna}>
            <div className={l.cartao}>
              <div className={l.cartaoTopo}><h3>Situação por tipo de licença</h3></div>
              <div className={l.cartaoCorpo} style={{ height: 190 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={porTipo} layout="vertical" margin={{ left: 4, right: 12, top: 0, bottom: 0 }}>
                    <CartesianGrid horizontal={false} stroke="var(--border)" />
                    <XAxis type="number" tick={{ fill: "var(--muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="tipo" width={118} tick={{ fill: "var(--text)", fontSize: 12 }} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{ fill: "transparent" }} contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, fontSize: 12 }}
                             formatter={(v: number, n: string) => [v, FAIXA_ROTULO[n as Faixa] ?? n]} />
                    {FAIXAS.map((f) => <Bar key={f} dataKey={f} stackId="a" fill={FAIXA_TOM[f]} />)}
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className={l.legenda}>
                {FAIXAS.map((f) => <span key={f} style={tom(FAIXA_TOM[f])}><i />{FAIXA_ROTULO[f]}</span>)}
              </div>
            </div>

            <div className={l.cartao}>
              <div className={l.cartaoTopo}>
                <h3>Onde há pendências</h3>
                <span className={l.cartaoSub}>empresas com licença vencida, vencendo ou ausente · top 8 municípios</span>
              </div>
              <div className={l.cartaoCorpo} style={{ height: 270 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={porMunicipio} layout="vertical" margin={{ left: 4, right: 12, top: 0, bottom: 0 }}>
                    <CartesianGrid horizontal={false} stroke="var(--border)" />
                    <XAxis type="number" allowDecimals={false} tick={{ fill: "var(--muted)", fontSize: 11 }} axisLine={false} tickLine={false} />
                    <YAxis type="category" dataKey="municipio" width={110} tick={{ fill: "var(--text)", fontSize: 12 }} axisLine={false} tickLine={false} />
                    <Tooltip cursor={{ fill: "transparent" }} contentStyle={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 10, fontSize: 12 }}
                             formatter={(v: number, n: string) => [v, GERAL_ROTULO[n as Geral] ?? n]} />
                    <Bar dataKey="vencida" stackId="m" fill={GERAL_TOM.vencida} />
                    <Bar dataKey="vencendo" stackId="m" fill={GERAL_TOM.vencendo} />
                    <Bar dataKey="sem_licenca" stackId="m" fill={GERAL_TOM.sem_licenca} />
                  </BarChart>
                </ResponsiveContainer>
              </div>
              <div className={l.legenda}>
                {(["vencida", "vencendo", "sem_licenca"] as Geral[]).map((g) => <span key={g} style={tom(GERAL_TOM[g])}><i />{GERAL_ROTULO[g]}</span>)}
              </div>
            </div>
          </div>
        </div>
      )}

      {aba === "painel" && carregando && <div className={s.painel}><div className={s.vazio} style={{ padding: 40, textAlign: "center" }}>Carregando licenças…</div></div>}

      {aba === "empresas" && (
        <div className={s.painel}>
          {filtros}
          {tabelaEmpresas(visiveis, false)}
          <div className={s.rodape}>
            <span>
              {filtradas.length ? `${pagina * POR_PAGINA + 1}–${Math.min((pagina + 1) * POR_PAGINA, filtradas.length)} de ` : ""}
              {filtradas.length.toLocaleString("pt-BR")} empresa(s)
              {filtradas.length !== todas.length && ` · ${todas.length.toLocaleString("pt-BR")} no total`}
            </span>
            <div className={s.paginas}>
              <button className={s.botao} disabled={pagina === 0} onClick={() => setPagina((p) => p - 1)}>‹ Anterior</button>
              <span>{pagina + 1} / {totalPaginas}</span>
              <button className={s.botao} disabled={pagina >= totalPaginas - 1} onClick={() => setPagina((p) => p + 1)}>Próxima ›</button>
            </div>
          </div>
        </div>
      )}

      {aba === "licencas" && (
        <div className={s.painel}>
          <div className={s.barra}>
            {TIPOS.map((t) => (
              <button key={t.id} type="button" className={`${s.toggle} ${tipoLic === t.id ? s.on : ""}`}
                      onClick={() => { setTipoLic(t.id); setFaixaLic(""); }}>
                {t.rotulo} · {qtdPorTipo[t.id].toLocaleString("pt-BR")} empresas
              </button>
            ))}
          </div>
          <div className={s.barra}>
            <label className={s.busca}>
              {Ico.busca}
              <input placeholder="Buscar por razão social, CNPJ ou código" value={busca} onChange={(e) => setBusca(e.target.value)} />
            </label>
            <select className={s.select} value={faixaLic} onChange={(e) => setFaixaLic(e.target.value as "" | Faixa)}>
              <option value="">Todas as situações</option>
              {FAIXAS.filter((f) => contFaixaLic[f] > 0).map((f) => <option key={f} value={f}>{FAIXA_ROTULO[f]} ({contFaixaLic[f]})</option>)}
            </select>
            <select className={s.select} value={filtroMunicipio} onChange={(e) => setFiltroMunicipio(e.target.value)}>
              <option value="">Todos os municípios</option>
              {municipios.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <select className={s.select} value={ordemLic} onChange={(e) => setOrdemLic(e.target.value as OrdemLic)} title="Ordenar a lista">
              <option value="prox">Vencimento: do mais próximo ao mais distante</option>
              <option value="longe">Vencimento: do mais distante ao mais próximo</option>
              <option value="alfa">Ordem alfabética</option>
            </select>
            <span className={s.espaco} />
            <label className={s.custo} title="Quantos dias antes do vencimento a licença passa a aparecer como “Vencendo”">
              Alerta:
              <select className={s.select} value={diasAlerta} onChange={(e) => setDiasAlerta(Number(e.target.value))}>
                {JANELAS_ALERTA.map((d) => <option key={d} value={d}>{d} dias</option>)}
              </select>
            </label>
            <button className={s.botao} onClick={baixarCsv} disabled={!listaLic.length}>{Ico.csv} Exportar CSV</button>
            <button className={s.botao} onClick={enviarTeste} title="Manda para o seu e-mail o relatório das licenças que vencem em 30 dias (o oficial sai todo dia 15 para Rafael e Flávia)">
              Enviar relatório para mim
            </button>
          </div>
          <div className={l.nota} style={{ paddingTop: 12 }}>
            <strong>{NOME_TIPO[tipoLic]}</strong> – {qtdPorTipo[tipoLic].toLocaleString("pt-BR")} empresas com esta licença
            {listaLic.length !== qtdPorTipo[tipoLic] && ` · mostrando ${listaLic.length.toLocaleString("pt-BR")}`}.
            {" "}Quem não precisa dela (“Não se aplica”) fica fora desta lista.{tipoLic === "conselho" && " Aqui entram só as empresas com registro no conselho de classe que tem vencimento controlado (CREMESP)."}
          </div>
          <div className={s.tabelaWrap}>
            <table className={s.tabela}>
              <thead>
                <tr><th>Empresa</th><th>Município</th><th>Situação</th><th>Vencimento</th><th>Texto gravado</th><th className={s.colAcoes}>Ver</th></tr>
              </thead>
              <tbody>
                {carregando && <tr><td className={s.vazio} colSpan={6}>Carregando licenças…</td></tr>}
                {!carregando && listaLic.length === 0 && <tr><td className={s.vazio} colSpan={6}>Nenhuma empresa com esses filtros.</td></tr>}
                {!carregando && visiveisLic.map(({ e, sit }) => (
                  <tr key={e.id}>
                    <td>
                      <div className={s.empresa}>
                        <span className={s.avatar}>{iniciais(e.empresa)}</span>
                        <div>
                          <div className={s.empresaNome}>{e.empresa}{e.a_preencher && <span className={l.seloPreencher}>A preencher</span>}</div>
                          <div className={s.empresaSub}>{cnpjTexto(e.cnpj)} · cód. {e.cod_empresa}{e.filial > 1 && <> · filial {e.filial}</>}</div>
                        </div>
                      </div>
                    </td>
                    <td><div>{e.municipio ?? "—"}</div><div className={s.dataSub}>{e.uf ?? ""}</div></td>
                    <td><span className={s.pill} style={tom(ESTADO_TOM[sit.estado])}><i />{ESTADO_ROTULO[sit.estado]}</span></td>
                    <td>
                      {sit.data
                        ? <><div>{dataBR(sit.data)}</div><div className={s.dataSub}>{prazoTexto(sit.dias)}</div></>
                        : <span className={s.dataSub}>—</span>}
                    </td>
                    <td><span className={s.dataSub}>{sit.raw || "—"}{tipoLic === "municipal" && "viaCli" in sit && sit.viaCli ? " (vale a C.L.I.)" : ""}</span></td>
                    <td className={s.colAcoes}>
                      <button className={s.icone} title="Ver detalhes" onClick={() => setDetalheId(e.id)}>{Ico.olho}</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className={s.rodape}>
            <span>
              {listaLic.length ? `${pagina * POR_PAGINA + 1}–${Math.min((pagina + 1) * POR_PAGINA, listaLic.length)} de ` : ""}
              {listaLic.length.toLocaleString("pt-BR")} empresa(s)
            </span>
            <div className={s.paginas}>
              <button className={s.botao} disabled={pagina === 0} onClick={() => setPagina((p) => p - 1)}>‹ Anterior</button>
              <span>{pagina + 1} / {totalPagLic}</span>
              <button className={s.botao} disabled={pagina >= totalPagLic - 1} onClick={() => setPagina((p) => p + 1)}>Próxima ›</button>
            </div>
          </div>
        </div>
      )}

      {aba === "medicos" && (
        <div className={s.painel}>
          {filtros}
          <div className={l.nota} style={{ paddingTop: 12 }}>
            Estabelecimentos de saúde (clínicas médicas e odontológicas). Nesta aba só há VISA e C.L.I.; “Sem data” e “Não possui” seguem como foram gravados.
          </div>
          {tabelaEmpresas(medicosFiltrados, true)}
          <div className={s.rodape}><span>{medicosFiltrados.length} estabelecimento(s)</span></div>
        </div>
      )}

      {aba === "conselhos" && (
        <div className={s.painel}>
          {filtros}
          <div className={s.tabelaWrap}>
            <table className={s.tabela}>
              <thead><tr><th>CNAE</th><th>Conselho profissional / classificação</th><th>Empresas na carteira</th></tr></thead>
              <tbody>
                {conselhosLinhas.length === 0 && <tr><td className={s.vazio} colSpan={3}>Nada encontrado.</td></tr>}
                {conselhosLinhas.map((c, i) => (
                  <tr key={i}>
                    <td className={s.data}>{c.cnae}</td>
                    <td>{c.conselho}</td>
                    <td className={s.data}>{c.empresas || <span className={s.dataSub}>—</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className={s.rodape}><span>{conselhosLinhas.length} CNAE(s) · referência CNAE × conselho</span></div>
        </div>
      )}

      {detalhe && (
        <>
          <div className={s.fundo} onClick={() => setDetalheId(null)} />
          <aside className={s.lateral} role="dialog" aria-label="Detalhes da empresa">
            <div className={s.lateralTopo}>
              <span className={s.avatar}>{iniciais(detalhe.empresa)}</span>
              <div style={{ flex: 1 }}>
                <h3>{detalhe.empresa}</h3>
                <div className={s.empresaSub}>{cnpjTexto(detalhe.cnpj)} · cód. {detalhe.cod_empresa}{detalhe.filial > 1 && ` · filial ${detalhe.filial}`}</div>
              </div>
              {!editando && !excluindo && <button className={s.botao} onClick={() => setEditando(true)}>Editar</button>}
              {!editando && !excluindo && <button className={`${s.botao} ${s.perigo}`} onClick={() => setExcluindo(true)}>Excluir</button>}
              <button className={s.avisoFechar} onClick={() => setDetalheId(null)} aria-label="Fechar">×</button>
            </div>
            <div className={s.lateralCorpo}>
              {editando ? (
                <PainelLicencasEditor empresa={detalhe} sit={detalhe.sit} conselhosConhecidos={conselhosConhecidos} onSalvo={aoSalvar} onCancelar={() => setEditando(false)} />
              ) : (<>
              {excluindo && (
                <div className={`${s.aviso} ${s.erro}`} style={{ display: "grid", gap: 8 }}>
                  <strong>Excluir esta empresa do Painel de Licenças?</strong>
                  <span>Ela some das listas, dos números e do relatório mensal. Nada é apagado: o histórico fica guardado e o T.I. consegue trazer de volta se precisar.</span>
                  <label className={s.campo}>
                    <span className={s.campoRotulo}>Motivo</span>
                    <input className={l.entrada} value={motivoExclusao} maxLength={300} onChange={(e) => setMotivoExclusao(e.target.value)} />
                  </label>
                  {erroExclusao && <span>{erroExclusao}</span>}
                  <div className={s.acoes}>
                    <button className={`${s.botao} ${s.perigo}`} onClick={confirmarExclusao} disabled={salvandoExclusao || !motivoExclusao.trim()}>
                      {salvandoExclusao ? "Excluindo…" : "Confirmar exclusão"}
                    </button>
                    <button className={s.botao} onClick={() => { setExcluindo(false); setErroExclusao(null); }} disabled={salvandoExclusao}>Cancelar</button>
                  </div>
                </div>
              )}
              {detalhe.a_preencher && (
                <div className={`${s.aviso} ${s.info}`}>Esta empresa entrou do Questor e ainda não foi preenchida. Clique em <strong>Editar</strong> para informar as licenças.</div>
              )}
              <div className={s.campo}>
                <span className={s.campoRotulo}>Situação geral</span>
                <span><span className={s.pill} style={tom(GERAL_TOM[detalhe.sit.geral])}><i />{GERAL_ROTULO[detalhe.sit.geral]}</span></span>
                {detalhe.sit.acao && <span className={l.acaoTxt} style={tom(GERAL_TOM[detalhe.sit.geral])}>{detalhe.sit.acao}</span>}
              </div>
              {([
                ["VISA", detalhe.sit.visa, detalhe.visa, false],
                ["C.L.I.", detalhe.sit.cli, detalhe.cli, false],
                ...(detalhe.aba === "todas" ? [["Licença Municipal", detalhe.sit.municipal, detalhe.municipal, detalhe.sit.municipal.viaCli] as const] : []),
                ...(temCremesp(detalhe.conselho) ? [["Conselho de classe (registro)", detalhe.sit.conselho, detalhe.conselho_venc, false] as const] : []),
              ] as const).map(([nome, sit, raw, via]) => (
                <div className={s.campo} key={nome}>
                  <span className={s.campoRotulo}>{nome}</span>
                  <CelulaLicenca sit={sit} via={via} />
                  <span className={s.dataSub}>Gravado: “{raw?.trim() || "(vazio)"}”</span>
                </div>
              ))}
              <div className={s.grade2}>
                <div className={s.campo}><span className={s.campoRotulo}>Município</span><span className={s.campoValor}>{detalhe.municipio ?? "—"}{detalhe.uf ? ` / ${detalhe.uf}` : ""}</span></div>
                <div className={s.campo}><span className={s.campoRotulo}>CNAE principal</span><span className={s.campoValor}>{detalhe.cnae ?? "—"}</span></div>
                <div className={s.campo}><span className={s.campoRotulo}>Conselho</span><span className={s.campoValor}>{detalhe.conselho?.trim() || "—"}</span></div>
                <div className={s.campo}><span className={s.campoRotulo}>Inscrição</span><span className={s.campoValor}>{detalhe.inscricao?.trim() || "—"}</span></div>
              </div>
              {detalhe.aba === "medicos" && (
                <div className={s.grade2}>
                  <div className={s.campo}><span className={s.campoRotulo}>Atividade</span><span className={s.campoValor}>{detalhe.atividade ?? "—"}</span></div>
                  <div className={s.campo}><span className={s.campoRotulo}>Tipo / estabelecimento</span><span className={s.campoValor}>{detalhe.tipo_atividade ?? "—"} · {detalhe.estabelecimento || "—"}</span></div>
                </div>
              )}
              {detalhe.observacoes?.trim() && (
                <div className={s.campo}><span className={s.campoRotulo}>Observações</span><span className={s.campoValor}>{detalhe.observacoes}</span></div>
              )}
              <div className={s.campo}>
                <span className={s.campoRotulo}>Histórico de alterações</span>
                {historico === null && <span className={s.dataSub}>Carregando…</span>}
                {historico !== null && historico.length === 0 && <span className={s.dataSub}>Nenhuma alteração feita pelo Núcleo ainda.</span>}
                {historico !== null && historico.length > 0 && (
                  <ul className={l.historico}>
                    {historico.map((h) => (
                      <li key={h.id}>
                        <b>{ROTULO_CAMPO[h.campo] ?? h.campo}</b>: {h.campo === "cadastro" || h.campo === "exclusao" ? h.valor_depois : <>“{h.valor_antes || "(vazio)"}” → “{h.valor_depois || "(vazio)"}”</>}
                        <br />{(h.usuario ?? "—").split("@")[0]} · {new Date(h.em).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
              </>)}
            </div>
          </aside>
        </>
      )}
    </div>
  );
}
