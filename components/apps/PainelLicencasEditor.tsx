"use client";

// Paralegal · Painel de Licenças — formulário de edição (dentro do detalhe da empresa).
// Só manda ao servidor o que a pessoa realmente mudou; o servidor valida de novo e grava o histórico.

import { useMemo, useState } from "react";
import { OPCOES_SITUACAO, isoParaBR, licencaEditavel, parseDataBR, temCremesp, type SituacaoEmpresa, type TipoLicenca } from "@/lib/licencas-calculo";
import type { LicencaEmpresa } from "@/lib/licencas";
import s from "./PainelPadrao.module.css";
import l from "./PainelLicencas.module.css";

type Campo = { tipo: TipoLicenca; rotulo: string; coluna: "visa" | "cli" | "municipal" | "conselho_venc" };
const CAMPOS: Campo[] = [
  { tipo: "visa", rotulo: "VISA — vencimento", coluna: "visa" },
  { tipo: "cli", rotulo: "C.L.I. — vencimento", coluna: "cli" },
  { tipo: "municipal", rotulo: "Licença Municipal — vencimento", coluna: "municipal" },
  { tipo: "conselho", rotulo: "Conselho de classe — vencimento do registro", coluna: "conselho_venc" },
];

const DATA = "__data__";
const OUTRO = "__outro__";

/** Como o valor gravado aparece no formulário: "data" + data ISO, uma situação conhecida, ou texto antigo. */
function inicial(raw: string | null, tipo: TipoLicenca): { modo: string; iso: string } {
  const texto = (raw ?? "").trim();
  if (!texto) return { modo: "", iso: "" };
  const d = parseDataBR(texto);
  if (d) return { modo: DATA, iso: d };
  const op = OPCOES_SITUACAO.find((o) => o.valor.toLowerCase() === texto.toLowerCase() && (!o.so || o.so.includes(tipo)));
  if (op) return { modo: op.valor, iso: "" };
  const norm = (t: string) => t.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
  const op2 = OPCOES_SITUACAO.find((o) => norm(o.valor) === norm(texto) && (!o.so || o.so.includes(tipo)));
  return op2 ? { modo: op2.valor, iso: "" } : { modo: OUTRO, iso: "" };
}

export default function PainelLicencasEditor({
  empresa, sit, conselhosConhecidos, onSalvo, onCancelar,
}: {
  empresa: LicencaEmpresa;
  sit: SituacaoEmpresa;
  conselhosConhecidos: string[];
  onSalvo: (e: LicencaEmpresa) => void;
  onCancelar: () => void;
}) {
  const medico = empresa.aba === "medicos";
  const [lic, setLic] = useState(() => Object.fromEntries(CAMPOS.map((c) => [c.tipo, inicial(empresa[c.coluna], c.tipo)])) as Record<TipoLicenca, { modo: string; iso: string }>);
  const [txt, setTxt] = useState({
    municipio: empresa.municipio ?? "", uf: empresa.uf ?? "", cnae: empresa.cnae ?? "",
    conselho: empresa.conselho ?? "", inscricao: empresa.inscricao ?? "", observacoes: empresa.observacoes ?? "",
  });
  const [salvando, setSalvando] = useState(false);
  const [erro, setErro] = useState<string | null>(null);

  const mostraConselho = temCremesp(txt.conselho);
  const campos = CAMPOS.filter((c) => (c.tipo === "municipal" ? !medico : c.tipo === "conselho" ? mostraConselho : true));
  // Em dia = travada. (O conselho só existe na tela se houver CREMESP no formulário; antes de salvar o conselho,
  // a situação dele ainda é "não se aplica", que é editável.)
  const travada = (t: TipoLicenca) => !licencaEditavel(sit[t].estado);

  const valorDe = (tipo: TipoLicenca): string => {
    const { modo, iso } = lic[tipo];
    if (modo === DATA) return iso ? isoParaBR(iso) ?? "" : "";
    if (modo === OUTRO) return "__manter__";
    return modo; // "" (vazio) ou o texto da situação
  };

  const mudancas = useMemo(() => {
    const licencas: Partial<Record<TipoLicenca, string>> = {};
    for (const c of campos) {
      if (travada(c.tipo)) continue;
      const novo = valorDe(c.tipo);
      if (novo === "__manter__") continue;
      if (novo !== (empresa[c.coluna] ?? "").trim()) licencas[c.tipo] = novo;
    }
    const texto: Record<string, string> = {};
    for (const k of Object.keys(txt) as (keyof typeof txt)[]) {
      if (txt[k].trim() !== (empresa[k] ?? "").trim()) texto[k] = txt[k];
    }
    return { licencas, texto, qtd: Object.keys(licencas).length + Object.keys(texto).length };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lic, txt, empresa, mostraConselho]);

  const dataIncompleta = campos.some((c) => !travada(c.tipo) && lic[c.tipo].modo === DATA && !lic[c.tipo].iso);

  async function salvar() {
    setSalvando(true);
    setErro(null);
    try {
      const r = await fetch(`/api/paralegal/licencas/${empresa.id}`, {
        method: "PATCH", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ licencas: mudancas.licencas, texto: mudancas.texto }),
      });
      const j = await r.json();
      if (!r.ok) throw new Error(j.error ?? "Não consegui salvar.");
      onSalvo(j.empresa as LicencaEmpresa);
    } catch (e) {
      setErro(e instanceof Error ? e.message : "Não consegui salvar.");
    } finally {
      setSalvando(false);
    }
  }

  return (
    <>
      {erro && <div className={`${s.aviso} ${s.erro}`}>{erro}</div>}
      {campos.map((c) => {
        const v = lic[c.tipo];
        if (travada(c.tipo)) {
          return (
            <div className={s.campo} key={c.tipo}>
              <span className={s.campoRotulo}>{c.rotulo}</span>
              <span className={s.campoValor}>{(empresa[c.coluna] ?? "").trim() || "—"} <span className={s.pill} style={{ "--tom": "#16a34a" } as React.CSSProperties}><i />Em dia</span></span>
              <span className={s.dataSub}>Travada: só pode ser editada quando entrar no prazo de alerta, vencer ou estiver sem informação.</span>
            </div>
          );
        }
        return (
          <div className={s.campo} key={c.tipo}>
            <span className={s.campoRotulo}>{c.rotulo}</span>
            <div className={l.linhaEdicao}>
              <select className={l.entrada} value={v.modo}
                      onChange={(e) => setLic((a) => ({ ...a, [c.tipo]: { ...a[c.tipo], modo: e.target.value } }))}>
                <option value="">— não preenchido —</option>
                <option value={DATA}>Com data de vencimento</option>
                {OPCOES_SITUACAO.filter((o) => !o.so || o.so.includes(c.tipo)).map((o) => <option key={o.valor} value={o.valor}>{o.rotulo}</option>)}
                {v.modo === OUTRO && <option value={OUTRO}>Texto antigo: “{(empresa[c.coluna] ?? "").trim()}”</option>}
              </select>
              {v.modo === DATA && (
                <input className={l.entrada} type="date" value={v.iso} min="2000-01-01" max="2100-12-31"
                       onChange={(e) => setLic((a) => ({ ...a, [c.tipo]: { ...a[c.tipo], iso: e.target.value } }))} />
              )}
            </div>
          </div>
        );
      })}

      <div className={s.grade2}>
        <label className={s.campo}><span className={s.campoRotulo}>Município</span>
          <input className={l.entrada} value={txt.municipio} onChange={(e) => setTxt((t) => ({ ...t, municipio: e.target.value }))} /></label>
        <label className={s.campo}><span className={s.campoRotulo}>UF</span>
          <input className={l.entrada} value={txt.uf} maxLength={2} onChange={(e) => setTxt((t) => ({ ...t, uf: e.target.value.toUpperCase() }))} /></label>
        <label className={s.campo}><span className={s.campoRotulo}>CNAE principal</span>
          <input className={l.entrada} value={txt.cnae} placeholder="0000-0/00" onChange={(e) => setTxt((t) => ({ ...t, cnae: e.target.value }))} /></label>
        <label className={s.campo}><span className={s.campoRotulo}>Conselho de classe</span>
          <input className={l.entrada} value={txt.conselho} list="conselhos-conhecidos" placeholder="ex.: CRM-SP"
                 onChange={(e) => setTxt((t) => ({ ...t, conselho: e.target.value }))} />
          <datalist id="conselhos-conhecidos">{conselhosConhecidos.map((c) => <option key={c} value={c} />)}</datalist></label>
      </div>
      <label className={s.campo}><span className={s.campoRotulo}>N.º de inscrição no conselho</span>
        <input className={l.entrada} value={txt.inscricao} onChange={(e) => setTxt((t) => ({ ...t, inscricao: e.target.value }))} /></label>
      <label className={s.campo}><span className={s.campoRotulo}>Observações</span>
        <textarea className={l.entrada} value={txt.observacoes} onChange={(e) => setTxt((t) => ({ ...t, observacoes: e.target.value }))} /></label>
      {txt.conselho.trim() && !mostraConselho && (
        <div className={l.nota} style={{ padding: 0 }}>O vencimento do conselho só é controlado para empresas com registro no CREMESP (CRM-SP).</div>
      )}

      <div className={s.lateralPe} style={{ padding: 0, border: 0 }}>
        <button className={s.botao} onClick={onCancelar} disabled={salvando}>Cancelar</button>
        <button className={`${s.botao} ${s.primario}`} onClick={salvar} disabled={salvando || mudancas.qtd === 0 || dataIncompleta}>
          {salvando ? "Salvando…" : mudancas.qtd ? `Salvar ${mudancas.qtd} alteração(ões)` : "Nada alterado"}
        </button>
      </div>
    </>
  );
}
