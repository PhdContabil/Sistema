"use client";

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { aConferir } from "@/lib/nfse/zen-envio";

// Emissão de NFS-e da PHD (porta do app phd_nfse). Tudo pela tela:
//   1. importar as RPS (CSV do nSQL; API do Questor quando existir);
//   2. marcar e emitir no Portal Nacional (Sefin) — uma por vez, a Sefin não
//      recebe lote; se uma falha, PARA e pergunta;
//   3. o PDF (DANFSe) sai do XML da nota e vai para o Zen logo após a emissão.

interface Nota {
  id: number; rps_serie: string; rps_numero: number; data_prestacao: string; valor: number;
  descricao: string; tomador: { cpf_cnpj: string; razao_social: string; email: string; municipio: string };
  problemas: string[]; status: string; erro: string | null; protocolo: string | null;
  numero_nota: string | null; link_pdf: string | null; pdf_ok: boolean;
  zen_documento_id: string | null; zen_erro: string | null; arquivo: string | null;
  zen_xml_documento_id?: string | null; zen_xml_erro?: string | null; zen_pdf_envio_em?: string | null; zen_xml_envio_em?: string | null;
  origem: string; pdf_origem?: string | null; criado_em: string; emitido_em: string | null; emitido_por: string | null; questor_ok?: boolean;
}

/** Andamento ao vivo de cada nota durante o envio (uma por vez). */
/** Emitida que ainda falta PDF, ou PDF/XML no Zen (consumidor final não vai ao Zen). */
/** Parte enviada ao Zen sem id confirmado: o sistema não reenvia sozinho; alguém confere no Zen. */
const conferirZen = (n: Nota) => n.status === "emitida" && !!n.tomador.cpf_cnpj ? aConferir(n) : { pdf: false, xml: false };
const temConferir = (n: Nota) => { const c = conferirZen(n); return c.pdf || c.xml; };
const semZen = (n: Nota, zen: boolean) => n.status === "emitida" && (!n.pdf_ok || (zen && !!n.tomador.cpf_cnpj && (!n.zen_documento_id || !n.zen_xml_documento_id)));

type Andamento = { estado: "fila" | "enviando" | "aguardando" | "ok" | "erro" | "pulada"; texto?: string };
const ANDAMENTO: Record<Andamento["estado"], [string, string]> = {
  fila: ["Na fila", "badge-soft"], enviando: ["Enviando…", "sit-observar"], aguardando: ["Aguardando Sefin", "sit-observar"],
  ok: ["Enviada ✓", "sit-ok"], erro: ["Falhou", "sit-critico"], pulada: ["Marcada manual", "sit-observar"],
};
const dataHora = (iso: string | null) => (iso ? new Date(iso).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "");

const ROTULO: Record<string, [string, string]> = {
  pendente: ["Pendente", "badge-soft"], emitindo: ["Emitindo…", "sit-observar"], emitida: ["Emitida", "sit-ok"],
  erro: ["Erro", "sit-critico"], manual: ["Manual", "sit-observar"], ignorada: ["Ignorada", "badge-soft"],
};

const brl = (n: number) => Number(n).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
const dataBR = (iso: string) => iso.split("-").reverse().join("/");
const esperar = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** CSV do nSQL vem em Windows-1252; se for UTF-8 válido, usa UTF-8. */
async function lerArquivo(f: File): Promise<string> {
  const buf = await f.arrayBuffer();
  try { return new TextDecoder("utf-8", { fatal: true }).decode(buf); }
  catch { return new TextDecoder("windows-1252").decode(buf); }
}

async function acao(id: number, nome: string, extra: Record<string, unknown> = {}) {
  const r = await fetch(`/api/financeiro/nfse/${id}`, {
    method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: nome, ...extra }),
  });
  return r.json().catch(() => ({ error: `HTTP ${r.status}` }));
}

interface Empresa {
  codigoempresa: number; nome: string; cnpj: string; im: string; c_loc_emi: string; serie: string;
  c_trib_nac: string; c_nbs: string; op_simp_nac: number; p_tot_trib_sn: number | null; ambiente: string;
  cert_validade: string | null; cert_cnpj: string | null; cert_titular: string | null;
  cert_enviado_por: string | null; cert_enviado_em: string | null; falta: string[]; certOk: boolean;
}

/** Nota digitada na tela: tomador com CPF, CNPJ ou sem documento (consumidor final). */
function FormAvulsa({ empresa, onCriada, onErro }: { empresa: number; onCriada: (t: string) => void; onErro: (t: string) => void }) {
  const hoje = new Date().toISOString().slice(0, 10);
  const [tipo, setTipo] = useState<"sem" | "cpf" | "cnpj">("sem");
  const [f, setF] = useState({ documento: "", nome: "", email: "", cep: "", logradouro: "", numero: "", complemento: "", bairro: "", municipio: "", uf: "", valor: "", data: hoje, descricao: "", observacao: "" });
  const [salvando, setSalvando] = useState(false);
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));

  async function buscarCep(cep: string) {
    const d = cep.replace(/\D/g, "");
    if (d.length !== 8) return;
    try {
      const j = await fetch(`https://viacep.com.br/ws/${d}/json/`).then((r) => r.json());
      if (j && !j.erro) setF((x) => ({ ...x, logradouro: x.logradouro || j.logradouro || "", bairro: x.bairro || j.bairro || "", municipio: j.localidade || x.municipio, uf: j.uf || x.uf }));
    } catch { /* preenche à mão */ }
  }

  async function criar(e: React.FormEvent) {
    e.preventDefault();
    setSalvando(true);
    const r = await fetch("/api/financeiro/nfse", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ acao: "avulsa", empresa, avulsa: { ...f, documento: tipo === "sem" ? "" : f.documento, nome: tipo === "sem" ? "" : f.nome } }),
    });
    const j = await r.json().catch(() => ({}));
    setSalvando(false);
    if (!r.ok) onErro(j.error ?? "Falha ao criar a nota."); else onCriada(`Nota avulsa AV-${j.numero} criada. Ela está na lista "A emitir": confira, marque e emita.`);
  }

  return (
    <form className="nfse-avulsa" onSubmit={criar}>
      <div className="linha-add">
        <label className="campo-inline"><span>Tomador</span>
          <select className="search" value={tipo} onChange={(e) => setTipo(e.target.value as "sem" | "cpf" | "cnpj")}>
            <option value="sem">Consumidor final (sem documento)</option>
            <option value="cpf">Pessoa física (CPF)</option>
            <option value="cnpj">Empresa (CNPJ)</option>
          </select>
        </label>
        {tipo !== "sem" && <>
          <label className="campo-inline"><span>{tipo === "cpf" ? "CPF" : "CNPJ"}</span><input className="search" style={{ width: 170 }} value={f.documento} onChange={set("documento")} required /></label>
          <label className="campo-inline" style={{ flex: 1 }}><span>Nome / razão social</span><input className="search" style={{ width: "100%" }} value={f.nome} onChange={set("nome")} required /></label>
          <label className="campo-inline"><span>E-mail (opcional)</span><input className="search" type="email" style={{ width: 220 }} value={f.email} onChange={set("email")} /></label>
        </>}
      </div>
      {tipo !== "sem" && (
        <div className="linha-add">
          <label className="campo-inline"><span>CEP{tipo === "cnpj" ? "" : " (opcional)"}</span><input className="search" style={{ width: 110 }} value={f.cep} onChange={set("cep")} onBlur={(e) => buscarCep(e.target.value)} required={tipo === "cnpj"} /></label>
          <label className="campo-inline" style={{ flex: 1 }}><span>Logradouro</span><input className="search" style={{ width: "100%" }} value={f.logradouro} onChange={set("logradouro")} required={tipo === "cnpj"} /></label>
          <label className="campo-inline"><span>Número</span><input className="search" style={{ width: 80 }} value={f.numero} onChange={set("numero")} /></label>
          <label className="campo-inline"><span>Complemento</span><input className="search" style={{ width: 120 }} value={f.complemento} onChange={set("complemento")} /></label>
          <label className="campo-inline"><span>Bairro</span><input className="search" style={{ width: 160 }} value={f.bairro} onChange={set("bairro")} required={tipo === "cnpj"} /></label>
          <label className="campo-inline"><span>Município / UF</span><input className="search" style={{ width: 190 }} value={f.municipio ? `${f.municipio}${f.uf ? ` / ${f.uf}` : ""}` : ""} readOnly placeholder="pelo CEP" /></label>
        </div>
      )}
      <div className="linha-add">
        <label className="campo-inline"><span>Valor (R$)</span><input className="search" style={{ width: 130 }} inputMode="decimal" placeholder="0,00" value={f.valor} onChange={set("valor")} required /></label>
        <label className="campo-inline"><span>Data de prestação / competência</span><input className="search" type="date" max={hoje} value={f.data} onChange={set("data")} required /></label>
      </div>
      <label className="campo"><span>Descrição do serviço</span><textarea rows={3} value={f.descricao} onChange={set("descricao")} required maxLength={2000} /></label>
      <label className="campo"><span>Observações na nota (opcional)</span><input className="search" style={{ width: "100%" }} value={f.observacao} onChange={set("observacao")} /></label>
      <div className="fp-acoes">
        <button className="btn primary" type="submit" disabled={salvando || !empresa}>{salvando ? "Criando…" : "Criar nota avulsa"}</button>
        <span className="sub-info">A nota não é enviada agora: entra na lista como pendente, com numeração própria (AV), para você conferir e emitir.</span>
      </div>
    </form>
  );
}

/** Dados fiscais e certificado A1 da empresa. O certificado só sobe: nunca é mostrado de volta. */
function ConfigEmpresa({ emp, onSalvo, onErro }: { emp: Empresa; onSalvo: (t: string) => void; onErro: (t: string) => void }) {
  const [f, setF] = useState({
    im: emp.im, c_loc_emi: emp.c_loc_emi, serie: emp.serie, c_trib_nac: emp.c_trib_nac, c_nbs: emp.c_nbs,
    op_simp_nac: String(emp.op_simp_nac), p_tot_trib_sn: emp.p_tot_trib_sn != null ? String(emp.p_tot_trib_sn) : "", ambiente: emp.ambiente,
  });
  const [arquivo, setArquivo] = useState<File | null>(null);
  const [senha, setSenha] = useState("");
  const [salvando, setSalvando] = useState(false);
  const campo = (k: keyof typeof f, rot: string, dica?: string, larg = 150) => (
    <label className="campo-inline"><span>{rot}</span>
      <input className="search" style={{ width: larg }} value={f[k]} placeholder={dica} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </label>
  );

  async function salvar() {
    setSalvando(true);
    const r = await fetch("/api/financeiro/nfse/empresas", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ empresa: emp.codigoempresa, config: { ...f, op_simp_nac: Number(f.op_simp_nac), p_tot_trib_sn: f.p_tot_trib_sn === "" ? null : f.p_tot_trib_sn } }),
    });
    const j = await r.json().catch(() => ({}));
    setSalvando(false);
    if (!r.ok) onErro(j.error ?? "Falha ao salvar."); else onSalvo(`Configuração da ${emp.nome} salva.`);
  }

  async function enviarCert() {
    if (!arquivo || !senha) { onErro("Escolha o arquivo .pfx e digite a senha."); return; }
    setSalvando(true);
    const fd = new FormData();
    fd.set("empresa", String(emp.codigoempresa)); fd.set("arquivo", arquivo); fd.set("senha", senha);
    const r = await fetch("/api/financeiro/nfse/empresas", { method: "POST", body: fd });
    const j = await r.json().catch(() => ({}));
    setSalvando(false);
    if (!r.ok) { onErro(j.error ?? "Falha ao enviar o certificado."); return; }
    setArquivo(null); setSenha("");
    onSalvo(`Certificado de ${j.titular} (CNPJ ${j.cnpj}) salvo. Válido até ${new Date(j.validade).toLocaleDateString("pt-BR")}.`);
  }

  async function removerCert() {
    if (!window.confirm(`Remover o certificado da ${emp.nome}? Ela deixa de emitir até enviar outro.`)) return;
    const r = await fetch("/api/financeiro/nfse/empresas", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ empresa: emp.codigoempresa, removerCertificado: true }) });
    if (r.ok) onSalvo("Certificado removido."); else onErro("Falha ao remover.");
  }

  return (
    <section className="bloco-edit nfse-config">
      <h3>Configuração — {emp.nome}</h3>
      <div className="nfse-config-grid">
        <div>
          <h4>Dados para a nota</h4>
          <div className="linha-add">
            {campo("im", "Inscrição municipal", "", 120)}
            {campo("c_loc_emi", "IBGE do município", "7 dígitos", 110)}
            {campo("serie", "Série da DPS", "1", 70)}
            {campo("c_trib_nac", "Cód. tributação nacional", "ex.: 171901", 130)}
            {campo("c_nbs", "NBS (opcional)", "9 dígitos", 120)}
          </div>
          <div className="linha-add">
            <label className="campo-inline"><span>Regime</span>
              <select className="search" value={f.op_simp_nac} onChange={(e) => setF({ ...f, op_simp_nac: e.target.value })}>
                <option value="3">Simples Nacional (ME/EPP)</option>
                <option value="2">MEI</option>
                <option value="1">Não optante (Presumido/Real)</option>
              </select>
            </label>
            {f.op_simp_nac === "3" && campo("p_tot_trib_sn", "% tributos do Simples", "ex.: 6,00", 110)}
            <label className="campo-inline"><span>Ambiente</span>
              <select className="search" value={f.ambiente} onChange={(e) => setF({ ...f, ambiente: e.target.value })}>
                <option value="homologacao">Teste (produção restrita)</option>
                <option value="producao">Produção (vale de verdade)</option>
              </select>
            </label>
          </div>
          {f.op_simp_nac === "1" && <p className="sub-info" style={{ color: "#dc2626" }}>Atenção: para não optante o Núcleo ainda não calcula retenções federais (IRRF, CSRF, INSS) na nota.</p>}
          <button className="btn primary" disabled={salvando} onClick={salvar}>Salvar dados</button>
        </div>
        <div>
          <h4>Certificado A1 (e-CNPJ)</h4>
          <p className="sub-info">
            {emp.cert_validade
              ? <>Atual: <strong>{emp.cert_titular}</strong> · CNPJ {emp.cert_cnpj} · válido até {new Date(emp.cert_validade).toLocaleDateString("pt-BR")} · enviado por {emp.cert_enviado_por?.split("@")[0]}</>
              : "Nenhum certificado enviado."}
          </p>
          <div className="linha-add">
            <label className="btn">{arquivo ? arquivo.name : "Escolher .pfx"}
              <input type="file" accept=".pfx,.p12" hidden onChange={(e) => setArquivo(e.target.files?.[0] ?? null)} />
            </label>
            <input className="search" type="password" autoComplete="new-password" placeholder="Senha do certificado" value={senha} onChange={(e) => setSenha(e.target.value)} />
            <button className="btn primary" disabled={salvando || !arquivo || !senha} onClick={enviarCert}>Enviar certificado</button>
            {emp.cert_validade && <button className="btn" disabled={salvando} onClick={removerCert}>Remover</button>}
          </div>
          <p className="sub-info">O sistema confere a senha, a validade e se o CNPJ é o da empresa. O arquivo fica guardado cifrado no servidor e não aparece mais na tela.</p>
        </div>
      </div>
    </section>
  );
}

type Filtro = "abertas" | "erro" | "sem-pdf" | "conferir-zen" | "emitidas" | "ignorada" | "todas";
const POR_PAGINA = 50;

type ResumoZen = { zenOficial: number; zenReplica: number; xmlEnviado: number; pendentes: number; semPdfNoZen: number; soFaltaXml: number; aConferir?: number;
  consumidorFinal: number; emEspera: number; ultimaTentativa: string | null; proximaRodada: string; motivos: { motivo: string; qtd: number }[] };

/** Menu "⋯" de uma linha: fecha ao clicar fora. */
function MenuLinha({ itens, disabled }: { itens: { rot: string; fn: () => void; perigo?: boolean }[]; disabled?: boolean }) {
  const [aberto, setAberto] = useState(false);
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!aberto) return;
    const fora = (e: MouseEvent) => { if (!ref.current?.contains(e.target as Node)) setAberto(false); };
    document.addEventListener("mousedown", fora);
    return () => document.removeEventListener("mousedown", fora);
  }, [aberto]);
  if (itens.length === 0) return null;
  return (
    <div className="nfse-menu" ref={ref}>
      <button className="btn nfse-btn-sm" disabled={disabled} onClick={() => setAberto((v) => !v)} aria-label="Mais ações" title="Mais ações">⋯</button>
      {aberto && (
        <div className="nfse-menu-lista" role="menu">
          {itens.map((i) => (
            <button key={i.rot} role="menuitem" className={i.perigo ? "perigo" : ""} onClick={() => { setAberto(false); i.fn(); }}>{i.rot}</button>
          ))}
        </div>
      )}
    </div>
  );
}

/** "UsuÃ¡rio" → "Usuário" (erros antigos do Zen gravados com acento quebrado). */
function consertarAcento(s: string): string {
  if (!/[ÃÂ][\u0080-ÿ]/.test(s)) return s;
  try { return decodeURIComponent(escape(s)); } catch { return s; }
}

/** Erro do Zen em linguagem direta. */
function zenAmigavel(s: string): string {
  const t = consertarAcento(String(s ?? ""));
  if (/permiss/i.test(t)) return "o cliente não tem usuário com permissão para Notas de Serviço no Zen. Libere no cadastro do cliente no Zen e clique em PDF/Zen.";
  return t;
}

export default function EmissaoNfse() {
  const [notas, setNotas] = useState<Nota[]>([]);
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [empresa, setEmpresa] = useState<number>(() => {
    try { return Number(window.localStorage.getItem("nfse-empresa")) || 0; } catch { return 0; }
  });
  const [zen, setZen] = useState(true);
  const [pdfZen, setPdfZen] = useState<ResumoZen | null>(null);
  const [abrirCfg, setAbrirCfg] = useState(false);
  const [abrirAvulsa, setAbrirAvulsa] = useState(false);
  const [abrirAjuda, setAbrirAjuda] = useState(false);
  const emp = empresas.find((e) => e.codigoempresa === empresa) ?? null;
  const cfg = { credenciais: !!emp?.certOk, pTotTribSN: !!emp && emp.falta.length === 0, ambiente: emp?.ambiente === "producao" ? 1 : 2, zen };
  const [filtro, setFiltro] = useState<Filtro>("abertas");
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [expandida, setExpandida] = useState<Set<number>>(new Set());
  const [limite, setLimite] = useState(POR_PAGINA);
  const [msg, setMsg] = useState<{ ok: boolean; texto: string } | null>(null);
  const [ocupado, setOcupado] = useState(false);
  const [progresso, setProgresso] = useState<string | null>(null);
  const [pausa, setPausa] = useState<{ nota: Nota; erro: string } | null>(null);
  const [andamento, setAndamento] = useState<Record<number, Andamento>>({});
  const marcar = (id: number, a: Andamento) => { andamentoRef.current = { ...andamentoRef.current, [id]: a }; setAndamento((m) => ({ ...m, [id]: a })); };
  const [faixa, setFaixa] = useState({ rps_inicio: "", rps_fim: "", data_inicio: "", data_fim: "" });
  const [dataManual, setDataManual] = useState("");
  /** Faixa de RPS da última busca: a lista mostra só ela, até o usuário pedir todas. */
  const [faixaLista, setFaixaLista] = useState<{ de: number; ate: number } | null>(null);
  const decisao = useRef<((d: "repetir" | "pular" | "manual" | "parar") => void) | null>(null);
  const pularErros = useRef(false);
  const [pularAuto, setPularAuto] = useState(false);
  const [paralelo, setParalelo] = useState(5);
  const [barra, setBarra] = useState<{ feitas: number; total: number; ok: number; erro: number; puladas: number; manual: number; etapa: string } | null>(null);
  const andamentoRef = useRef<Record<number, Andamento>>({});
  const parar = useRef(false);

  const carregar = useCallback(async () => {
    const r = await fetch(`/api/financeiro/nfse${empresa ? `?empresa=${empresa}` : ""}`, { cache: "no-store" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setMsg({ ok: false, texto: j.error ?? "Falha ao carregar." }); return; }
    setNotas(j.notas ?? []); setEmpresas(j.empresas ?? []); setZen(!!j.zen); setPdfZen(j.pdfZen ?? null);
    if (!empresa && j.empresa) setEmpresa(j.empresa);
  }, [empresa]);
  useEffect(() => { carregar(); }, [carregar]);

  const FILTROS: Record<Filtro, (n: Nota) => boolean> = useMemo(() => ({
    abertas: (n) => ["pendente", "emitindo"].includes(n.status),
    erro: (n) => n.status === "erro",
    "sem-pdf": (n) => semZen(n, zen),
    "conferir-zen": (n) => temConferir(n),
    emitidas: (n) => ["emitida", "manual"].includes(n.status),
    ignorada: (n) => n.status === "ignorada",
    todas: () => true,
  }), [zen]);

  const naFaixa = useMemo(() => notas.filter((n) => !faixaLista || (n.rps_numero >= faixaLista.de && n.rps_numero <= faixaLista.ate)), [notas, faixaLista]);
  const visiveis = useMemo(() => naFaixa.filter(FILTROS[filtro]), [naFaixa, filtro, FILTROS]);
  const pagina = visiveis.slice(0, limite);
  const emitiveis = visiveis.filter((n) => ["pendente", "erro"].includes(n.status) && n.problemas.length === 0);
  const conta = (f: Filtro) => naFaixa.filter(FILTROS[f]).length;
  const trocarFiltro = (f: Filtro) => { setFiltro(f); setLimite(POR_PAGINA); setSel(new Set()); };

  async function importarCsv(f: File) {
    setOcupado(true); setMsg(null);
    const texto = await lerArquivo(f);
    const r = await fetch("/api/financeiro/nfse", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ acao: "csv", empresa, texto, arquivo: f.name, data_manual: dataManual || undefined }),
    });
    const j = await r.json().catch(() => ({}));
    setOcupado(false);
    if (!r.ok) { setMsg({ ok: false, texto: j.error ?? "Falha ao importar." }); return; }
    setMsg({ ok: true, texto: `${f.name}: ${j.gravadas} nova(s)${j.atualizadas ? `, ${j.atualizadas} atualizada(s)` : ""}${j.comProblema ? `, ${j.comProblema} com problema` : ""}${j.jaEmitidas ? `, ${j.jaEmitidas} já emitida(s)/ignorada(s) (mantidas)` : ""}.` });
    trocarFiltro("abertas"); carregar();
  }

  async function buscarQuestor() {
    setOcupado(true); setMsg(null);
    const r = await fetch("/api/financeiro/nfse", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ acao: "questor", empresa, ...faixa, rps_inicio: Number(faixa.rps_inicio) || undefined, rps_fim: Number(faixa.rps_fim) || undefined, data_manual: dataManual || undefined }),
    });
    const j = await r.json().catch(() => ({}));
    setOcupado(false);
    if (!r.ok) { setMsg({ ok: false, texto: j.error ?? "Falha ao buscar no Questor." }); return; }
    const de = Number(faixa.rps_inicio) || 0, ate = Number(faixa.rps_fim) || de;
    if (de) { setFaixaLista({ de, ate: Math.max(de, ate) }); setFiltro("todas"); setLimite(POR_PAGINA); }
    setSel(new Set());
    setMsg({ ok: true, texto: `Questor: ${j.gravadas} nova(s)${j.atualizadas ? `, ${j.atualizadas} atualizada(s) com os dados atuais` : ""}${j.comProblema ? `, ${j.comProblema} com problema` : ""}${j.jaEmitidas ? `; ${j.jaEmitidas} já emitida(s)/ignorada(s), mantida(s)` : ""}.` });
    carregar();
  }

  async function ignorarSelecionadas() {
    if (sel.size === 0 || !window.confirm(`Tirar ${sel.size} RPS da lista de emissão? Elas vão para "Ignoradas" e dá para voltar depois.`)) return;
    setOcupado(true);
    for (const id of sel) await acao(id, "ignorar");
    setOcupado(false); setSel(new Set()); carregar();
  }

  /** Para o lote e pergunta o que fazer (como o app Python). */
  function perguntar(nota: Nota, erro: string) {
    return new Promise<"repetir" | "pular" | "manual" | "parar">((resolve) => {
      setPausa({ nota, erro });
      decisao.current = (d) => { setPausa(null); decisao.current = null; resolve(d); };
    });
  }

  /**
   * Envia as marcadas ao Portal Nacional. A Sefin recebe uma DPS por chamada
   * (não existe lote na API), então o "lote" aqui são várias chamadas ao mesmo
   * tempo — `paralelo` de cada vez. No Padrão Nacional não há sequência a
   * respeitar (o nDPS só precisa ser único), então pular uma nota com erro não
   * atrapalha as outras: ela fica "com erro" para arrumar e emitir depois.
   */
  async function emitirSelecionadas() {
    const fila = notas.filter((n) => sel.has(n.id)).sort((a, b) => a.rps_numero - b.rps_numero);
    if (fila.length === 0) return;
    if (!window.confirm(`Emitir ${fila.length} nota(s) da ${emp?.nome ?? "empresa"} no Portal Nacional${cfg.ambiente === 1 ? " (PRODUÇÃO)" : " (TESTE - produção restrita)"}, ${paralelo} de cada vez?\n\nIsso gera NFS-e de verdade.`)) return;
    setOcupado(true); setMsg(null); parar.current = false;
    setAndamento(Object.fromEntries(fila.map((n) => [n.id, { estado: "fila" } as Andamento])));
    const cont = { ok: 0, erro: 0, puladas: 0, manual: 0 };
    const total = fila.length;
    let proximo = 0, feitasTotal = 0;
    let portao: Promise<void> | null = null; // fecha enquanto o usuário decide um erro
    const atualizar = () => setBarra({ feitas: feitasTotal, total, ...cont, etapa: "Enviando ao Portal Nacional" });
    atualizar();

    const trabalhador = async () => {
      for (;;) {
        if (portao) await portao;
        if (parar.current || proximo >= total) return;
        const n = fila[proximo++];
        for (;;) {
          marcar(n.id, { estado: "enviando" });
          const r = await acao(n.id, "emitir");
          if (r.ok) { cont.ok++; marcar(n.id, { estado: "ok", texto: r.numero ? `NFS-e ${r.numero}` : undefined }); break; }
          const erro = r.erro ?? r.error ?? "Falha.";
          marcar(n.id, { estado: "erro", texto: erro });
          if (pularErros.current) { cont.puladas++; break; }
          let abrir!: () => void;
          const meu = new Promise<void>((res) => { abrir = res; });
          portao = meu;
          const d = await perguntar(n, erro);
          portao = null; abrir();
          if (d === "repetir") continue;
          if (d === "pular") { cont.puladas++; break; }
          if (d === "manual") { await acao(n.id, "manual"); cont.manual++; marcar(n.id, { estado: "pulada" }); break; }
          parar.current = true; break;
        }
        feitasTotal++; atualizar();
      }
    };
    await Promise.all(Array.from({ length: Math.min(paralelo, total) }, trabalhador));
    await carregar();

    // Em seguida, PDF oficial + Zen + Questor das que acabaram de sair (o que não fechar, o agendador retoma).
    const emitidas = fila.filter((n) => andamentoRef.current[n.id]?.estado === "ok");
    let pdfOk = 0, pdfPend = 0, k = 0;
    const tPdf = async () => {
      while (k < emitidas.length) {
        const n = emitidas[k++];
        const r = await acao(n.id, "pdf");
        if (r.status === "ok") pdfOk++; else pdfPend++;
        setBarra({ feitas: pdfOk + pdfPend, total: emitidas.length, ok: pdfOk, erro: 0, puladas: pdfPend, manual: 0, etapa: "PDF + XML no Zen" });
      }
    };
    if (emitidas.length) await Promise.all(Array.from({ length: Math.min(3, emitidas.length) }, tPdf));

    setBarra(null); setOcupado(false); setSel(new Set());
    setAndamento((m) => Object.fromEntries(Object.entries(m).filter(([, a]) => a.estado !== "fila")));
    setMsg({
      ok: cont.erro === 0 && cont.puladas === 0,
      texto: `${cont.ok} nota(s) emitida(s)${cont.puladas ? `, ${cont.puladas} com erro (ficaram na lista para arrumar)` : ""}${cont.manual ? `, ${cont.manual} marcada(s) manual` : ""}${parar.current ? " — lote interrompido" : ""}. `
        + (emitidas.length ? `PDF/Zen: ${pdfOk} ok${pdfPend ? `, ${pdfPend} pendente(s) (o sistema tenta sozinho a cada hora)` : ""}.` : ""),
    });
    carregar();
  }

  async function baixarPdfs() {
    const fila = notas.filter((n) => semZen(n, cfg.zen)).sort((a, b) => a.rps_numero - b.rps_numero);
    if (fila.length === 0) { setMsg({ ok: true, texto: "Nenhuma nota esperando PDF ou Zen." }); return; }
    setOcupado(true); setMsg(null);
    const cont = { ok: 0, pendente: 0, erro: 0 };
    for (let i = 0; i < fila.length; i++) {
      setProgresso(`PDF da RPS ${fila[i].rps_numero} (${i + 1} de ${fila.length})…`);
      const r = await acao(fila[i].id, "pdf");
      if (r.status === "ok") cont.ok++; else if (r.status === "pendente" || r.status === "manutencao") cont.pendente++; else cont.erro++;
      if (r.status === "manutencao") break;
    }
    setProgresso(null); setOcupado(false);
    setMsg({ ok: cont.erro === 0, texto: `${cont.ok} PDF(s) ok${cont.pendente ? `, ${cont.pendente} ainda sem XML na Sefin (tente em alguns minutos)` : ""}${cont.erro ? `, ${cont.erro} com erro (veja na lista)` : ""}.` });
    carregar();
  }

  async function conferir(n: Nota, p: "pdf" | "xml", nome: "zen_chegou" | "zen_reenviar") {
    const txt = nome === "zen_chegou" ? `Confirmar que o ${p.toUpperCase()} da NFS-e ${n.numero_nota ?? n.rps_numero} JÁ ESTÁ no Zen? (nada será enviado)`
      : `Você conferiu no Zen e o ${p.toUpperCase()} da NFS-e ${n.numero_nota ?? n.rps_numero} NÃO chegou? Ele será enviado de novo.`;
    if (!window.confirm(txt)) return;
    const r = await acao(n.id, nome, { parte: p });
    setMsg({ ok: !r.error && r.status === "ok", texto: r.error ?? r.mensagem ?? "ok" });
    carregar();
  }

  async function porNota(n: Nota, nome: string) {
    if (nome === "manual" && !window.confirm(`Marcar a RPS ${n.rps_numero} como emitida manualmente no portal?`)) return;
    setOcupado(true);
    const r = await acao(n.id, nome);
    setOcupado(false);
    if (r.error || r.erro) setMsg({ ok: false, texto: zenAmigavel(r.error ?? r.erro) });
    else if (r.mensagem) setMsg({ ok: r.status === "ok", texto: r.status === "ok" ? r.mensagem : `NFS-e ${n.numero_nota ?? n.rps_numero}: ${zenAmigavel(r.mensagem)}` });
    carregar();
  }

  async function mudarData(n: Nota, data: string) {
    const r = await fetch(`/api/financeiro/nfse/${n.id}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ acao: "data", data }) });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.error) setMsg({ ok: false, texto: j.error ?? "Falha ao mudar a data." });
    carregar();
  }

  const alternar = (set: React.Dispatch<React.SetStateAction<Set<number>>>, id: number) =>
    set((s) => { const x = new Set(s); if (x.has(id)) x.delete(id); else x.add(id); return x; });
  const todasMarcadas = emitiveis.length > 0 && emitiveis.every((n) => sel.has(n.id));
  const podeEmitir = cfg.credenciais && cfg.pTotTribSN;

  /** Ação principal (botão visível) e o resto no menu "⋯". */
  function acoesDa(n: Nota) {
    const principal: { rot: string; fn: () => void; dica?: string } | null =
      n.status === "erro" && n.origem === "questor" ? { rot: "Atualizar do Questor", fn: () => porNota(n, "atualizar_questor"), dica: "Relê tomador, valor e descrição no Questor" }
      : ["pendente", "erro"].includes(n.status) && n.problemas.length === 0 && cfg.credenciais ? { rot: "Conferir", fn: () => porNota(n, "verificar"), dica: "Confere dados, IBGE e certificado sem emitir" }
      : n.status === "emitida" && semZen(n, cfg.zen) ? { rot: "PDF/Zen", fn: () => porNota(n, "pdf") }
      : n.status === "ignorada" ? { rot: "Voltar", fn: () => porNota(n, "voltar") }
      : null;
    const menu: { rot: string; fn: () => void; perigo?: boolean }[] = [];
    if (["pendente", "erro"].includes(n.status)) {
      if (n.problemas.length === 0 && cfg.credenciais) menu.push({ rot: "Conferir (sem emitir)", fn: () => porNota(n, "verificar") });
      if (n.origem === "questor") menu.push({ rot: "Atualizar do Questor", fn: () => porNota(n, "atualizar_questor") });
      menu.push({ rot: "Marcar como emitida manualmente", fn: () => porNota(n, "manual") });
      menu.push({ rot: "Ignorar", fn: () => porNota(n, "ignorar"), perigo: true });
    }
    if (n.status === "emitida") {
      menu.push({ rot: "Abrir PDF", fn: () => window.open(`/api/financeiro/nfse/${n.id}`, "_blank", "noopener") });
      if (semZen(n, cfg.zen)) menu.push({ rot: "Refazer PDF/Zen", fn: () => porNota(n, "pdf") });
      for (const p of ["pdf", "xml"] as const) if (conferirZen(n)[p]) {
        menu.push({ rot: `${p.toUpperCase()} conferido: chegou no Zen`, fn: () => conferir(n, p, "zen_chegou") });
        menu.push({ rot: `${p.toUpperCase()} conferido: não chegou, reenviar`, fn: () => conferir(n, p, "zen_reenviar") });
      }
    }
    if (n.status === "ignorada") menu.push({ rot: "Voltar para a fila", fn: () => porNota(n, "voltar") });
    if (n.status === "manual") menu.push({ rot: "Não foi emitida: voltar para a fila", fn: () => {
      if (window.confirm(`A RPS ${n.rps_numero} NÃO foi emitida no Portal? Ela volta para "A emitir" e poderá ser enviada pelo Núcleo.`)) porNota(n, "voltar");
    } });
    return { principal, menu: menu.filter((m) => m.rot !== principal?.rot && !(principal?.rot === "Conferir" && m.rot.startsWith("Conferir"))) };
  }

  const KPIS: [Filtro, string, string][] = [
    ["abertas", "A emitir", ""], ["erro", "Com erro", "critico"], ["sem-pdf", "Sem PDF/Zen", "aviso"],
    ["conferir-zen", "A conferir no Zen", "aviso"], ["emitidas", "Emitidas", "ok"],
  ];

  return (
    <div className="nfse">
      {/* 1. Barra superior */}
      <section className="nfse-topo">
        <select className="search nfse-topo-empresa" value={empresa} disabled={ocupado} aria-label="Empresa emissora"
                onChange={(e) => { const v = Number(e.target.value); setEmpresa(v); setSel(new Set()); setAndamento({}); try { window.localStorage.setItem("nfse-empresa", String(v)); } catch { /* sem storage */ } }}>
          {empresas.map((e) => <option key={e.codigoempresa} value={e.codigoempresa}>{e.nome} — {e.cnpj.replace(/^(\d{2})(\d{3})(\d{3})(\d{4})(\d{2})$/, "$1.$2.$3/$4-$5")}</option>)}
        </select>
        {emp && (
          <div className="nfse-chips">
            <span className={`badge ${cfg.ambiente === 1 ? "sit-ok" : "sit-observar"}`}>{cfg.ambiente === 1 ? "Produção" : "Teste"}</span>
            <span className={`badge ${emp.certOk ? "sit-ok" : "sit-critico"}`}>
              {emp.certOk ? `Certificado até ${new Date(emp.cert_validade!).toLocaleDateString("pt-BR")}` : emp.cert_validade ? "Certificado vencido" : "Sem certificado"}
            </span>
            {emp.falta.length > 0 && <span className="badge sit-critico" title={emp.falta.join(", ")}>Configuração incompleta</span>}
            {!cfg.zen && <span className="badge sit-observar" title="Os PDFs não serão publicados no Edoc">Zen não configurado</span>}
          </div>
        )}
        <div className="nfse-topo-dir">
          <button className="btn nfse-btn-sm" onClick={() => setAbrirCfg((v) => !v)}>{abrirCfg ? "Fechar configuração" : "Configuração"}</button>
          <button className="btn nfse-btn-sm nfse-ajuda-btn" onClick={() => setAbrirAjuda((v) => !v)} aria-label="Ajuda" title="Ajuda">?</button>
        </div>
      </section>
      {abrirAjuda && (
        <div className="nfse-ajuda">
          Busque as RPS no Questor (ou envie o CSV), marque e emita: cada nota vai ao Portal Nacional (o nº da DPS é o da RPS) e já volta com a NFS-e.
          Antes de emitir, o tomador é relido no Questor. PDF + XML seguem para o Zen logo depois; o que não fechar, a rotina automática retoma.
          Reimportar é seguro: notas emitidas e ignoradas não mudam. Para cancelar uma NFS-e, use o Emissor Nacional (nfse.gov.br).
        </div>
      )}
      {abrirCfg && emp && <ConfigEmpresa key={emp.codigoempresa} emp={emp} onSalvo={(t) => { setMsg({ ok: true, texto: t }); carregar(); }} onErro={(t) => setMsg({ ok: false, texto: t })} />}
      {emp && (!emp.certOk || emp.falta.length > 0) && !abrirCfg && (
        <div className="banner error">A {emp.nome} ainda não pode emitir: abra <strong>Configuração</strong> para enviar o certificado A1 e completar os dados{emp.falta.length ? ` (${emp.falta.join(", ")})` : ""}.</div>
      )}
      {msg && <div className={`banner ${msg.ok ? "" : "error"} nfse-msg`}><span>{msg.texto}</span><button className="btn icon" onClick={() => setMsg(null)} aria-label="Fechar">×</button></div>}
      {progresso && <div className="banner">{progresso}</div>}
      {barra && (
        <div className="nfse-progresso">
          <div className="nfse-progresso-topo">
            <strong>{barra.etapa}: {barra.feitas} de {barra.total} ({Math.round((barra.feitas / Math.max(1, barra.total)) * 100)}%)</strong>
            <span className="sub-info">
              {barra.ok} ok{barra.puladas ? ` · ${barra.puladas} ${barra.etapa.startsWith("PDF") ? "aguardando" : "com erro"}` : ""}{barra.manual ? ` · ${barra.manual} manual` : ""}
            </span>
            {barra.etapa.startsWith("Enviando") && <button className="btn" onClick={() => { parar.current = true; }}>Parar</button>}
          </div>
          <div className="nfse-progresso-trilho"><div className="nfse-progresso-barra" style={{ width: `${(barra.feitas / Math.max(1, barra.total)) * 100}%` }} /></div>
        </div>
      )}
      {pausa && (
        <div className="banner error nfse-pausa">
          <strong>Erro na RPS {pausa.nota.rps_numero} ({pausa.nota.tomador.razao_social}). O envio das próximas está esperando você decidir.</strong>
          <div style={{ margin: "6px 0" }}>{pausa.erro}</div>
          <div className="fp-acoes">
            <button className="btn primary" onClick={() => decisao.current?.("pular")}>Pular esta e seguir (arrumo depois)</button>
            <button className="btn" onClick={() => decisao.current?.("repetir")}>Corrigi, tentar de novo</button>
            <button className="btn" onClick={() => decisao.current?.("manual")}>Emiti no portal: marcar manual e seguir</button>
            <button className="btn" onClick={() => decisao.current?.("parar")}>Parar o lote</button>
          </div>
        </div>
      )}

      {/* 2. Importar */}
      <section className="nfse-card nfse-importar">
        <div className="nfse-importar-linha">
          <span className="nfse-rotulo">Importar</span>
          <input className="search nfse-in-rps" inputMode="numeric" placeholder="RPS de" value={faixa.rps_inicio} onChange={(e) => setFaixa({ ...faixa, rps_inicio: e.target.value })} />
          <input className="search nfse-in-rps" inputMode="numeric" placeholder="até" value={faixa.rps_fim} onChange={(e) => setFaixa({ ...faixa, rps_fim: e.target.value })} />
          <input className="search nfse-in-data" type="date" value={faixa.data_inicio} onChange={(e) => setFaixa({ ...faixa, data_inicio: e.target.value })} title="Prestação de (opcional)" />
          <input className="search nfse-in-data" type="date" value={faixa.data_fim} onChange={(e) => setFaixa({ ...faixa, data_fim: e.target.value })} title="Prestação até (opcional)" />
          <button className="btn primary" disabled={ocupado || !faixa.rps_inicio} onClick={buscarQuestor}>Buscar no Questor</button>
          <span className="nfse-sep" />
          <label className={`btn${ocupado ? " desab" : ""}`}>
            Enviar CSV
            <input type="file" accept=".csv,text/csv" hidden disabled={ocupado}
                   onChange={(e) => { const f = e.target.files?.[0]; if (f) importarCsv(f); e.target.value = ""; }} />
          </label>
          <button className="btn" disabled={!empresa} onClick={() => setAbrirAvulsa(true)}>Nota avulsa</button>
        </div>
        <label className="nfse-data-manual">
          Data de prestação manual (opcional)
          <input className="search nfse-in-data" type="date" value={dataManual} max={new Date().toISOString().slice(0, 10)}
                 onChange={(e) => setDataManual(e.target.value)} title="Substitui a data do Questor em todas as RPS desta importação" />
          {dataManual && <button className="link-btn" onClick={() => setDataManual("")}>usar a do Questor</button>}
        </label>
      </section>

      {/* 3. Indicadores (são o filtro) */}
      <section className="nfse-kpis">
        {KPIS.filter(([id]) => id !== "conferir-zen" || conta(id) > 0).map(([id, rot, tom]) => (
          <button key={id} className={`nfse-kpi${filtro === id ? " ativo" : ""}${tom && conta(id) ? ` ${tom}` : ""}`} onClick={() => trocarFiltro(id)}>
            <strong>{conta(id)}</strong><span>{rot}</span>
          </button>
        ))}
        <div className="nfse-kpi-extra">
          <button className={`link-btn${filtro === "ignorada" ? " ativo" : ""}`} onClick={() => trocarFiltro("ignorada")}>Ignoradas ({conta("ignorada")})</button>
          <button className={`link-btn${filtro === "todas" ? " ativo" : ""}`} onClick={() => trocarFiltro("todas")}>Todas</button>
        </div>
      </section>
      {pdfZen && (
        <details className="nfse-agenda">
          <summary>
            Rotina PDF/Zen · última {pdfZen.ultimaTentativa ? dataHora(pdfZen.ultimaTentativa) : "—"} · próxima {dataHora(pdfZen.proximaRodada)}
            {pdfZen.pendentes > 0 && <> · <b>{pdfZen.pendentes}</b> pendente(s)</>}
          </summary>
          <div className="nfse-agenda-corpo">
            <div>No Zen: <b>{pdfZen.zenOficial}</b> com DANFSe oficial · <b>{pdfZen.zenReplica}</b> com réplica · XML: <b>{pdfZen.xmlEnviado}</b>{pdfZen.consumidorFinal > 0 && <> · consumidor final (não vai ao Zen): {pdfZen.consumidorFinal}</>}</div>
            {pdfZen.pendentes > 0 && <div>Pendentes: {pdfZen.semPdfNoZen} sem PDF · {pdfZen.soFaltaXml} só falta o XML{pdfZen.emEspera > 0 && <> · {pdfZen.emEspera} em espera (tentam de novo em até 6 h)</>}</div>}
            {pdfZen.motivos.length > 0 && <ul>{pdfZen.motivos.map((m) => <li key={m.motivo}>{m.motivo}: <b>{m.qtd}</b></li>)}</ul>}
            <button className="btn nfse-btn-sm" disabled={ocupado} onClick={baixarPdfs}>Refazer PDF/Zen pendentes agora</button>
          </div>
        </details>
      )}

      {/* 4. Tabela */}
      <section className="nfse-card nfse-lista">
        {(sel.size > 0 || faixaLista) && (
          <div className="nfse-acoes-barra">
            {sel.size > 0 ? (
              <>
                <span className="nfse-sel-qtd">{sel.size} selecionada(s)</span>
                <div className="nfse-emitir-grupo">
                  <button className="btn primary" disabled={ocupado || !podeEmitir} onClick={emitirSelecionadas}>Emitir selecionadas ({sel.size})</button>
                  <details className="nfse-opcoes">
                    <summary className="btn" title="Opções do envio">⚙</summary>
                    <div className="nfse-opcoes-lista">
                      <label className="nfse-opcao" title="Quantas notas vão ao Portal ao mesmo tempo">
                        Simultâneas
                        <select className="search" value={paralelo} disabled={ocupado} onChange={(e) => setParalelo(Number(e.target.value))}>
                          {[1, 3, 5, 10].map((v) => <option key={v} value={v}>{v}</option>)}
                        </select>
                      </label>
                      <label className="nfse-opcao" title="Nota com erro fica na lista para arrumar; o envio segue com as outras">
                        <input type="checkbox" checked={pularAuto} disabled={ocupado} onChange={(e) => { setPularAuto(e.target.checked); pularErros.current = e.target.checked; }} />
                        Pular as com erro
                      </label>
                    </div>
                  </details>
                </div>
                <button className="btn" disabled={ocupado} onClick={ignorarSelecionadas}>Ignorar</button>
                <button className="link-btn" disabled={ocupado} onClick={() => setSel(new Set())}>Limpar seleção</button>
              </>
            ) : <span />}
            {faixaLista && (
              <span className="nfse-faixa">
                RPS {faixaLista.de}{faixaLista.ate !== faixaLista.de ? `–${faixaLista.ate}` : ""} da última busca ·{" "}
                <button className="link-btn" onClick={() => { setFaixaLista(null); trocarFiltro("abertas"); }}>ver todas</button>
              </span>
            )}
          </div>
        )}
        <div className="nfse-tabela-wrap">
          <table className="nfse-tabela">
            <colgroup>
              <col style={{ width: 36 }} /><col style={{ width: 92 }} /><col style={{ width: 128 }} /><col />
              <col style={{ width: 112 }} /><col style={{ width: 128 }} /><col style={{ width: 150 }} /><col style={{ width: 168 }} />
            </colgroup>
            <thead>
              <tr>
                <th className="c">
                  <input type="checkbox" checked={todasMarcadas} disabled={emitiveis.length === 0 || ocupado} aria-label="Selecionar todas"
                         onChange={() => setSel(todasMarcadas ? new Set() : new Set(emitiveis.map((n) => n.id)))} />
                </th>
                <th>RPS</th>
                <th>Prestação</th>
                <th>Tomador</th>
                <th className="num">Valor</th>
                <th>Status</th>
                <th>NFS-e / Zen</th>
                <th className="dir">Ações</th>
              </tr>
            </thead>
            <tbody>
              {visiveis.length === 0 && <tr><td colSpan={8} className="vazio">Nada aqui. Busque as RPS no Questor para começar.</td></tr>}
              {pagina.map((n) => {
                const [rot, cls] = ROTULO[n.status] ?? [n.status, "badge-soft"];
                const marcavel = ["pendente", "erro"].includes(n.status) && n.problemas.length === 0;
                const aberta = expandida.has(n.id);
                const conf = conferirZen(n);
                const temAlerta = !!(n.erro && n.status !== "emitida") || n.problemas.length > 0;
                const { principal, menu } = acoesDa(n);
                const and = andamento[n.id];
                return (
                  <React.Fragment key={n.id}>
                    <tr className={aberta ? "aberta" : ""}>
                      <td className="c">
                        <input type="checkbox" disabled={!marcavel || ocupado} checked={sel.has(n.id)} aria-label={`Selecionar RPS ${n.rps_numero}`}
                               onChange={() => alternar(setSel, n.id)} />
                      </td>
                      <td>
                        <button className="nfse-expandir" onClick={() => alternar(setExpandida, n.id)} aria-expanded={aberta} title="Detalhes">
                          <span className="seta">{aberta ? "▾" : "▸"}</span><span className="mono">{n.rps_serie}-{n.rps_numero}</span>
                        </button>
                      </td>
                      <td>
                        {["pendente", "erro", "ignorada"].includes(n.status) ? (
                          <input className="search nfse-data" type="date" value={n.data_prestacao} disabled={ocupado}
                                 max={new Date().toISOString().slice(0, 10)} onChange={(e) => mudarData(n, e.target.value)} />
                        ) : dataBR(n.data_prestacao)}
                      </td>
                      <td>
                        <div className="nfse-tom-nome" title={n.tomador.razao_social}>{n.tomador.razao_social}</div>
                        <div className="nfse-sub">{n.tomador.cpf_cnpj || "sem documento"}{n.tomador.municipio ? ` · ${n.tomador.municipio}` : ""}</div>
                      </td>
                      <td className="num">{brl(n.valor)}</td>
                      <td>
                        {and ? (
                          <span className={`badge ${ANDAMENTO[and.estado][1]}`} title={and.texto}>{ANDAMENTO[and.estado][0]}</span>
                        ) : (
                          <span className="nfse-status">
                            <span className={`badge ${cls}`}>{n.problemas.length && n.status === "pendente" ? "Com problema" : rot}</span>
                            {temAlerta && (
                              <button className="nfse-info" title={[...n.problemas, n.erro ?? ""].filter(Boolean).join(" · ")}
                                      onClick={() => alternar(setExpandida, n.id)} aria-label="Ver erro">!</button>
                            )}
                          </span>
                        )}
                      </td>
                      <td>
                        {n.numero_nota ? <div><strong>{n.numero_nota}</strong></div> : <span className="dash">–</span>}
                        {n.status === "emitida" && n.tomador.cpf_cnpj && cfg.zen && (
                          <div className="nfse-sub">
                            {conf.pdf || conf.xml ? <span className="nfse-tx-aviso">a conferir no Zen</span>
                              : n.zen_documento_id && n.zen_xml_documento_id ? <span className="nfse-tx-ok">Zen ✓</span>
                              : n.zen_erro || n.zen_xml_erro ? <span className="nfse-tx-erro" title={consertarAcento(n.zen_erro ?? n.zen_xml_erro ?? "")}>{/permiss/i.test(n.zen_erro ?? n.zen_xml_erro ?? "") ? "Cliente sem permissão no Zen" : "Zen com erro"}</span>
                              : <span>Zen pendente</span>}
                          </div>
                        )}
                        {n.status === "manual" && <div className="nfse-sub">emitida no portal</div>}
                      </td>
                      <td className="dir">
                        <div className="nfse-acoes">
                          {principal && <button className="btn nfse-btn-sm" disabled={ocupado} onClick={principal.fn} title={principal.dica}>{principal.rot}</button>}
                          {n.status === "emitida" && !principal && <a className="btn nfse-btn-sm" href={`/api/financeiro/nfse/${n.id}`} target="_blank" rel="noopener noreferrer">PDF</a>}
                          <MenuLinha itens={menu} disabled={ocupado} />
                        </div>
                      </td>
                    </tr>
                    {aberta && (
                      <tr className="nfse-detalhe">
                        <td />
                        <td colSpan={7}>
                          {n.problemas.length > 0 && <div className="nfse-tx-erro">Corrigir antes de emitir: {n.problemas.join(" · ")}</div>}
                          {n.erro && n.status !== "emitida" && <div className="nfse-tx-erro">{n.erro}</div>}
                          {and?.texto && <div>{and.texto}</div>}
                          <div className="nfse-det-grade">
                            <span>Tomador: {n.tomador.razao_social} · {n.tomador.cpf_cnpj || "sem documento"}{n.tomador.municipio ? ` · ${n.tomador.municipio}` : ""}{n.tomador.email ? ` · ${n.tomador.email}` : ""}</span>
                            <span>Sincronizada {dataHora(n.criado_em)} ({n.origem === "questor" ? "Questor" : n.origem === "avulsa" ? "avulsa" : "CSV"})</span>
                            {n.emitido_em && <span>{n.status === "manual" ? "Marcada manual" : "Enviada ao Portal Nacional"} {dataHora(n.emitido_em)}{n.emitido_por ? ` por ${n.emitido_por.split("@")[0]}` : ""}</span>}
                            {n.pdf_ok && <span>{n.pdf_origem === "oficial" ? "DANFSe oficial do Portal" : n.pdf_origem === "replica" ? "Réplica do DANFSe (gerada do XML oficial)" : "PDF gerado"}</span>}
                            {n.zen_documento_id && <span className="nfse-tx-ok">No Zen com {n.pdf_origem === "oficial" ? "DANFSe oficial" : "réplica do DANFSe"}{n.zen_xml_documento_id ? " + XML" : ""}</span>}
                            {n.zen_documento_id && !n.zen_xml_documento_id && n.tomador.cpf_cnpj && <span className="nfse-tx-erro">XML ainda não enviado ao Zen{n.zen_xml_erro ? `: ${n.zen_xml_erro}` : ""}</span>}
                            {n.zen_erro && !n.zen_documento_id && <span className="nfse-tx-erro">Zen: {n.zen_erro}</span>}
                            {n.questor_ok && <span className="nfse-tx-ok">Número gravado no Questor</span>}
                            {n.protocolo && !n.numero_nota && <span>Protocolo {n.protocolo}</span>}
                          </div>
                          {(["pdf", "xml"] as const).filter((p) => conf[p]).map((p) => (
                            <div key={p} className="nfse-conferir">
                              <span className="nfse-tx-aviso">{p.toUpperCase()} a conferir no Zen (o envio não confirmou; o sistema não reenvia sozinho).</span>
                              <button className="btn nfse-btn-sm" disabled={ocupado} onClick={() => conferir(n, p, "zen_chegou")}>Conferi: chegou</button>
                              <button className="btn nfse-btn-sm" disabled={ocupado} onClick={() => conferir(n, p, "zen_reenviar")}>Não chegou: reenviar</button>
                            </div>
                          ))}
                        </td>
                      </tr>
                    )}
                  </React.Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
        {visiveis.length > limite && (
          <div className="nfse-mais">
            <span className="sub-info">Mostrando {limite} de {visiveis.length}</span>
            <button className="btn nfse-btn-sm" onClick={() => setLimite((l) => l + POR_PAGINA)}>Carregar mais</button>
          </div>
        )}
      </section>

      {abrirAvulsa && (
        <div className="modal-bg" onMouseDown={(e) => { if (e.target === e.currentTarget) setAbrirAvulsa(false); }}>
          <div className="modal larga" role="dialog" aria-modal="true" aria-label="Nota avulsa">
            <div className="modal-head"><h2>Nota avulsa / consumidor final</h2><button className="btn icon" onClick={() => setAbrirAvulsa(false)} aria-label="Fechar">×</button></div>
            <div className="modal-body">
              <FormAvulsa empresa={empresa} onCriada={(t) => { setMsg({ ok: true, texto: t }); setAbrirAvulsa(false); setFaixaLista(null); trocarFiltro("abertas"); carregar(); }} onErro={(t) => setMsg({ ok: false, texto: t })} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
