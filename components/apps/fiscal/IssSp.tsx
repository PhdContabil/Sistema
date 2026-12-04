"use client";
// Fiscal › ISS SP: empresas com Senha Web cadastrada e as guias (DAMSP) do mês.
import { useEffect, useMemo, useState } from "react";
import { st, Campo, Tabela, Modal, brl, dt, fmtDoc, ROBO_URL } from "../mei/ui";

interface Empresa {
  codigoempresa: number; nome: string; cnpj: string; usuario: string; ativo: boolean; emitir_auto: boolean;
  ultima_execucao: string | null; ultima_competencia: string | null; ultimo_status: string | null; ultimo_erro: string | null; solicitado_em: string | null; reservado_ate: string | null;
  tem_senha: boolean;
}
interface Agente { maquina: string | null; ativado_por: string | null; ativado_em: string; ultimo_contato: string | null }
interface Guia {
  id: number; codigoempresa: number; ccm: string; razao: string | null; competencia: string; numero_guia: string;
  situacao: "a_emitir" | "emitida"; valor: number | null; vencimento: string | null; emissao: string | null; pdf_path: string | null;
  zen_documento_id: string | null; zen_erro: string | null; tareffa_documento_id: string | null; tareffa_erro: string | null;
}
interface EmpresaLista { codigoempresa: number; nome: string; cnpj: string }
interface Cadastro { codigoempresa: number; nome: string; cnpj: string; usuario: string; senha: string; novo: boolean }

const semAcento = (s: string) => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
const mesAnterior = () => { const d = new Date(); d.setDate(1); d.setMonth(d.getMonth() - 1); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`; };
const quando = (s: string | null) => (s ? new Date(s).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" }) : "—");
const post = (corpo: unknown) => fetch("/api/fiscal/iss-sp", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(corpo) })
  .then(async (r) => ({ ok: r.ok, j: await r.json().catch(() => ({})) }));

export default function IssSp() {
  const [comp, setComp] = useState(mesAnterior());
  const [empresas, setEmpresas] = useState<Empresa[]>([]);
  const [guias, setGuias] = useState<Guia[]>([]);
  const [erro, setErro] = useState("");
  const [msg, setMsg] = useState("");
  const [ocupado, setOcupado] = useState("");
  const [busca, setBusca] = useState("");
  const [filtro, setFiltro] = useState("");
  const [cad, setCad] = useState<Cadastro | null>(null);
  const [lista, setLista] = useState<EmpresaLista[]>([]);
  const [buscaCad, setBuscaCad] = useState("");
  const [agente, setAgente] = useState<Agente | null>(null);
  const [sel, setSel] = useState<Set<number>>(new Set());
  const [imp, setImp] = useState<{ emitir: boolean; lendo: string; resumo: null | { novas: number; atualizadas: number; semSenha: number; inativasQuestor: { cnpj: string; nome: string }[]; invalidas: number }; foraSp: number } | null>(null);

  // Planilha de clientes (exportação do Jettax): lida aqui no navegador; o servidor
  // cruza com as empresas ATIVAS do Questor e cifra a senha.
  const importar = async (arq: File) => {
    if (!imp) return;
    setImp({ ...imp, lendo: "Lendo a planilha…", resumo: null });
    try {
      const { default: lerXlsx } = await import("read-excel-file");
      const linhas = (await lerXlsx(arq)) as unknown[][];
      const norm = (v: unknown) => String(v ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[*]/g, "").trim();
      const cab = (linhas[0] ?? []).map(norm);
      const col = (...n: string[]) => cab.findIndex((c) => n.some((x) => c === x)) ;
      const iCnpj = col("cnpj"), iNome = col("razao social", "nome", "empresa"), iLogin = col("login prefeitura", "login", "usuario"), iSenha = col("senha prefeitura", "senha web", "senha"), iMun = col("codigo do municipio");
      if (iCnpj < 0 || iSenha < 0) throw new Error("Não achei as colunas CNPJ e Senha Prefeitura na primeira aba.");
      let foraSp = 0;
      const dados = linhas.slice(1).filter((l) => l[iCnpj]).filter((l) => { if (iMun >= 0 && l[iMun] && String(l[iMun]) !== "3550308") { foraSp++; return false; } return true; })
        .map((l) => ({ cnpj: String(l[iCnpj]), nome: iNome >= 0 ? String(l[iNome] ?? "") : "", login: iLogin >= 0 ? String(l[iLogin] ?? "") : "", senha: String(l[iSenha] ?? "") }));
      setImp({ ...imp, lendo: `Importando ${dados.length} empresa(s)…`, resumo: null, foraSp });
      const res = await post({ acao: "importar", linhas: dados, emitir_auto: imp.emitir });
      if (!res.ok) throw new Error(res.j.error ?? "Falha na importação.");
      setImp({ ...imp, lendo: "", resumo: res.j.resumo, foraSp });
      carregar();
    } catch (e) {
      setImp({ ...imp, lendo: "", resumo: null }); setErro(e instanceof Error ? e.message : "Falha ao ler a planilha.");
    }
  };

  const carregar = () => fetch(`/api/fiscal/iss-sp?competencia=${comp}`).then((r) => r.json()).then((j) => {
    if (j.error) setErro(j.error); else { setErro(""); setEmpresas(j.empresas ?? []); setGuias(j.guias ?? []); setAgente(j.agente ?? null); }
  }).catch(() => setErro("Falha ao carregar."));
  useEffect(() => { carregar(); }, [comp]); // eslint-disable-line react-hooks/exhaustive-deps
  // Com algo na fila, atualiza sozinho até o robô local terminar.
  const naFila = empresas.some((e) => e.solicitado_em);
  useEffect(() => { if (!naFila) return; const t = setInterval(carregar, 8000); return () => clearInterval(t); }, [naFila, comp]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (cad?.novo && !lista.length) fetch("/api/fiscal/nfse/empresas").then((r) => r.json()).then((j) => setLista(j.empresas ?? [])).catch(() => {});
  }, [cad, lista.length]);

  const guiasDe = (cod: number) => guias.filter((g) => g.codigoempresa === cod);
  const linhas = useMemo(() => empresas.filter((e) => {
    const t = semAcento(busca.trim()), d = busca.replace(/\D/g, "");
    if (t && !(semAcento(e.nome).includes(t) || String(e.codigoempresa) === d || (d.length >= 4 && e.cnpj.includes(d)))) return false;
    const gs = guias.filter((g) => g.codigoempresa === e.codigoempresa);
    if (filtro === "guia" && !gs.length) return false;
    if (filtro === "pendente" && !gs.some((g) => g.situacao === "a_emitir")) return false;
    if (filtro === "erro" && e.ultimo_status !== "erro" && !gs.some((g) => g.zen_erro || g.tareffa_erro)) return false;
    if (filtro === "semsenha" && e.tem_senha) return false;
    if (filtro === "auto" && !e.emitir_auto) return false;
    if (filtro === "consulta" && e.emitir_auto) return false;
    if (filtro === "pausada" && e.ativo) return false;
    if (filtro === "semzen" && !gs.some((g) => g.situacao === "emitida" && !g.zen_documento_id)) return false;
    return true;
  }), [empresas, guias, busca, filtro]);

  const emitidas = guias.filter((g) => g.situacao === "emitida");
  const aEmitir = guias.filter((g) => g.situacao === "a_emitir");
  const soma = (L: Guia[]) => L.reduce((a, g) => a + Number(g.valor ?? 0), 0);
  const comErro = empresas.filter((e) => e.ultimo_status === "erro").length;
  const hoje = new Date().toDateString();
  const rodadasHoje = empresas.filter((e) => e.ultima_execucao && new Date(e.ultima_execucao).toDateString() === hoje).length;

  async function processar(e: Empresa, emitir: boolean) {
    if (emitir && !confirm(`Emitir na Prefeitura as guias pendentes de ${e.nome} (${comp.split("-").reverse().join("/")})?`)) return;
    setOcupado(`p-${e.codigoempresa}`); setErro("");
    const r = await post({ acao: "processar", codigoempresa: e.codigoempresa, competencia: comp, emitir });
    setMsg(`${e.nome}: ${r.j.mensagem ?? r.j.error ?? "?"}`);
    setOcupado(""); carregar();
  }
  async function reenviar(g: Guia, destino: "zen" | "tareffa") {
    const nome = destino === "zen" ? "Zen" : "Tareffa";
    setOcupado(`${destino}-${g.id}`);
    const r = await post({ acao: destino, id: g.id });
    setMsg(r.j.ok ? `Guia ${g.numero_guia} enviada ao ${nome}.` : `${nome}: ${r.j.mensagem ?? r.j.error}`);
    setOcupado(""); carregar();
  }
  async function ativarRobo() {
    setErro(""); setMsg("Procurando o robô do Núcleo neste PC…");
    const st0 = await fetch(`${ROBO_URL}/iss-sp`).then((r) => r.json()).catch(() => null);
    if (!st0) { setMsg(""); setErro("O robô do Núcleo não está rodando neste PC. Instale/abra o robô (o mesmo da emissão de NFS-e) e tente de novo."); return; }
    if (!confirm("Este PC passa a ser o robô do ISS SP: precisa estar ligado no dia 6 de cada mês (a partir de 00h) com o robô do Núcleo aberto. Se outro PC era o robô, ele deixa de ser. Continuar?")) { setMsg(""); return; }
    const r = await post({ acao: "ativar_agente", maquina: navigator.platform + " · " + new Date().toLocaleDateString("pt-BR") });
    if (!r.ok || !r.j.token) { setMsg(""); setErro(r.j.error ?? "Falha ao gerar o token."); return; }
    const a = await fetch(`${ROBO_URL}/iss-sp/ativar`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token: r.j.token }) }).then(async (x) => ({ ok: x.ok, j: await x.json().catch(() => ({})) })).catch(() => ({ ok: false, j: { erro: "sem resposta" } }));
    if (!a.ok) { setMsg(""); setErro(`O robô deste PC não aceitou: ${a.j.erro ?? "?"} (se pedir, clique em Atualizar robô na emissão de NFS-e).`); return; }
    setMsg("Robô ativado neste PC."); carregar();
  }
  async function salvar() {
    if (!cad) return;
    const r = await post({ acao: "salvar", ...cad });
    if (!r.ok) { setErro(r.j.error ?? "Falha ao salvar."); return; }
    setCad(null); setBuscaCad(""); setMsg("Empresa salva."); carregar();
  }
  async function alternar(e: Empresa, campo: "ativo" | "emitir_auto") {
    await post({ acao: "alterar", codigoempresa: e.codigoempresa, [campo]: !e[campo] });
    carregar();
  }
  const marcadas = linhas.filter((e) => sel.has(e.codigoempresa));
  const todasMarcadas = linhas.length > 0 && marcadas.length === linhas.length;
  const marcar = (cod: number) => setSel((s0) => { const s1 = new Set(s0); if (s1.has(cod)) s1.delete(cod); else s1.add(cod); return s1; });
  async function lote(operacao: "emitir_auto" | "so_consultar" | "pausar" | "ativar" | "rodar", rotulo: string) {
    if (!marcadas.length) return;
    if (!confirm(`${rotulo}: ${marcadas.length} empresa(s) marcada(s). Continuar?`)) return;
    setOcupado("lote"); setErro("");
    const r = await post({ acao: "lote", operacao, cods: marcadas.map((e) => e.codigoempresa), competencia: comp });
    if (r.ok) { setMsg(r.j.mensagem ?? "Feito."); setSel(new Set()); } else setErro(r.j.error ?? "Falha.");
    setOcupado(""); carregar();
  }
  async function remover(e: Empresa) {
    if (!confirm(`Remover ${e.nome} do robô? Apaga a Senha Web guardada e as guias registradas aqui (não mexe na Prefeitura).`)) return;
    await post({ acao: "remover", codigoempresa: e.codigoempresa });
    carregar();
  }

  const card = (titulo: string, valor: string, sub: string, cor: string) => (
    <div style={{ ...st.card, marginBottom: 0, borderLeft: `4px solid ${cor}` }}>
      <div style={{ ...st.mut, fontSize: 12, textTransform: "uppercase" }}>{titulo}</div>
      <div style={{ fontSize: 22, fontWeight: 700, color: cor }}>{valor}</div>
      <div style={st.mut}>{sub}</div>
    </div>
  );
  const selo = (ok: boolean, erroTxt: string | null, rot: string) => ok
    ? <span style={{ color: "var(--ok)", fontSize: 12 }}>✓ {rot}</span>
    : erroTxt ? <span title={erroTxt} style={{ color: "var(--div)", fontSize: 12, cursor: "help" }}>✗ {rot}</span>
    : <span style={{ ...st.mut, fontSize: 12 }}>— {rot}</span>;
  const btnP = { ...st.btn, padding: "3px 8px" };
  const btnMini = { ...st.btn, padding: "1px 6px", fontSize: 12 };

  const tt = semAcento(buscaCad.trim()), dd = buscaCad.replace(/\D/g, "");
  const opcoes = lista.filter((e) => !empresas.some((x) => x.codigoempresa === e.codigoempresa))
    .filter((e) => !tt || String(e.codigoempresa) === dd || semAcento(e.nome).includes(tt) || (dd.length >= 4 && e.cnpj.includes(dd))).slice(0, 30);

  return (
    <div>
      <div style={{ ...st.bar, marginBottom: 12 }}>
        <Campo label="Competência (incidência)"><input type="month" style={st.input} value={comp} onChange={(e) => setComp(e.target.value)} /></Campo>
        <Campo label="Busca" largura={240}><input style={st.input} placeholder="Nome, código ou CNPJ" value={busca} onChange={(e) => setBusca(e.target.value)} /></Campo>
        <Campo label="Mostrar"><select style={st.input} value={filtro} onChange={(e) => setFiltro(e.target.value)}>
          <option value="">Todas as empresas</option>
          <option value="guia">Com guia</option>
          <option value="pendente">Guia a emitir</option>
          <option value="semzen">Guia fora do Zen</option>
          <option value="erro">Com erro</option>
          <option value="semsenha">Sem senha</option>
          <option value="auto">Emitir automático</option>
          <option value="consulta">Só consultar</option>
          <option value="pausada">Pausadas</option>
        </select></Campo>
        <button style={st.btnP} onClick={() => { setBuscaCad(""); setCad({ codigoempresa: 0, nome: "", cnpj: "", usuario: "", senha: "", novo: true }); }}>+ Cadastrar empresa</button>
        <button style={st.btn} onClick={() => setImp({ emitir: false, lendo: "", resumo: null, foraSp: 0 })}>Importar planilha</button>
      </div>

      <div style={{ ...st.grid, gridTemplateColumns: "repeat(auto-fill, minmax(210px, 1fr))", marginBottom: 12 }}>
        {card("Guias emitidas", brl(soma(emitidas)), `${emitidas.length} guia(s)`, "var(--ok)")}
        {card("A emitir", brl(soma(aEmitir)), `${aEmitir.length} guia(s) não emitida(s)`, "#b7791f")}
        {card("No Zen", `${emitidas.filter((g) => g.zen_documento_id).length} de ${emitidas.length}`, "Tributário › Retenções Municipais", "var(--accent)")}
        {(() => { const n = empresas.filter((e) => !e.tem_senha).length; return n ? <div style={{ cursor: "pointer" }} onClick={() => setFiltro("semsenha")}>{card("Sem senha", String(n), "clique para ver", "var(--div)")}</div> : null; })()}
        {card("Robô hoje", `${rodadasHoje} de ${empresas.filter((e) => e.ativo).length}`, `${comErro} empresa(s) com erro`, comErro ? "var(--div)" : "var(--accent)")}
        {(() => {
          const min = agente?.ultimo_contato ? (Date.now() - new Date(agente.ultimo_contato).getTime()) / 60000 : null;
          const on = min !== null && min < 3;
          return <div style={{ ...st.card, marginBottom: 0, borderLeft: `4px solid ${on ? "var(--ok)" : "var(--div)"}` }}>
            <div style={{ ...st.mut, fontSize: 12, textTransform: "uppercase" }}>Robô local (PC)</div>
            <div style={{ fontSize: 18, fontWeight: 700, color: on ? "var(--ok)" : "var(--div)" }}>{!agente ? "Não ativado" : on ? "Ligado" : "Sem contato"}</div>
            <div style={st.mut}>{agente ? `último contato: ${quando(agente.ultimo_contato)}` : "a Prefeitura só aceita acesso de um PC"}</div>
            <button style={{ ...st.btn, padding: "2px 8px", fontSize: 12, marginTop: 4 }} onClick={ativarRobo}>Ativar robô neste PC</button>
          </div>;
        })()}
      </div>
      {erro && <p style={{ color: "var(--div)" }}>{erro}</p>}
      {msg && <p style={st.mut}>{msg}</p>}

      <div style={st.card}>
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 10, minHeight: 30 }}>
          <span style={{ ...st.mut, fontSize: 13 }}>{marcadas.length ? <b>{marcadas.length} marcada(s)</b> : `${linhas.length} empresa(s) · marque para agir em lote`}</span>
          {marcadas.length > 0 && <>
            <button style={btnP} disabled={!!ocupado} onClick={() => lote("emitir_auto", "Emitir automático")}>Emitir automático</button>
            <button style={btnP} disabled={!!ocupado} onClick={() => lote("so_consultar", "Só consultar")}>Só consultar</button>
            <button style={btnP} disabled={!!ocupado} onClick={() => lote("rodar", "Rodar agora")}>Rodar agora</button>
            <button style={btnP} disabled={!!ocupado} onClick={() => lote("pausar", "Pausar")}>Pausar</button>
            <button style={btnP} disabled={!!ocupado} onClick={() => lote("ativar", "Ativar")}>Ativar</button>
            <button style={{ ...btnP, border: "none", background: "none" }} onClick={() => setSel(new Set())}>Limpar</button>
          </>}
        </div>
        <Tabela cab={[<input key="t" type="checkbox" title="Marcar todas as da lista" checked={todasMarcadas} onChange={() => setSel(todasMarcadas ? new Set() : new Set(linhas.map((e) => e.codigoempresa)))} />, "Cód.", "Empresa", "Robô", "Guias do mês", ""]} linhas={linhas.map((e) => {
          const gs = guiasDe(e.codigoempresa);
          return [
            <input key="c" type="checkbox" checked={sel.has(e.codigoempresa)} onChange={() => marcar(e.codigoempresa)} />,
            e.codigoempresa,
            <span key="n">{e.nome}{!e.tem_senha && <span style={{ marginLeft: 6, padding: "1px 6px", borderRadius: 4, fontSize: 11, fontWeight: 700, color: "#fff", background: "var(--div)" }}>SEM SENHA</span>}<br /><span style={st.mut}>{fmtDoc(e.cnpj)} · login {fmtDoc(e.usuario)}{!e.ativo && " · PAUSADA"}{e.emitir_auto ? " · emitir automático" : " · só consulta"}</span></span>,
            <span key="r" style={{ fontSize: 13 }}>{quando(e.ultima_execucao)}<br />
              {e.ultimo_status === "erro" ? <span style={{ color: "var(--div)" }}>{e.ultimo_erro}</span>
                : e.solicitado_em ? <span style={{ color: "var(--accent)" }}>{e.reservado_ate && new Date(e.reservado_ate) > new Date() ? "robô trabalhando…" : "na fila do robô…"}</span>
                : e.ultimo_status === "sem_guia" ? <span style={st.mut}>sem guia</span>
                : e.ultimo_erro ? <span style={{ color: "#b7791f" }}>{e.ultimo_erro}</span>
                : e.ultimo_status ? <span style={{ color: "var(--ok)" }}>ok</span>
                : <span style={st.mut}>ainda não rodou</span>}</span>,
            <span key="g">{gs.length ? gs.map((g) => (
              <div key={g.id} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: "2px 0" }}>
                <strong>{brl(Number(g.valor ?? 0))}</strong>
                <span style={st.mut}>venc. {dt(g.vencimento)}</span>
                {g.situacao === "a_emitir" ? <span style={{ color: "#b7791f", fontSize: 12 }}>A EMITIR</span> : <>
                  <span style={{ fontSize: 12 }}>nº {g.numero_guia}</span>
                  {g.pdf_path && <a style={{ fontSize: 12 }} href={`/api/fiscal/iss-sp/pdf?id=${g.id}`} target="_blank" rel="noreferrer">PDF</a>}
                  {selo(!!g.zen_documento_id, g.zen_erro, "Zen")}
                  {!g.zen_documento_id && <button style={btnMini} disabled={!!ocupado} onClick={() => reenviar(g, "zen")}>{ocupado === `zen-${g.id}` ? "…" : "Enviar"}</button>}
                  {selo(!!g.tareffa_documento_id, g.tareffa_erro, "Tareffa")}
                  {!g.tareffa_documento_id && <button style={btnMini} disabled={!!ocupado} onClick={() => reenviar(g, "tareffa")}>{ocupado === `tareffa-${g.id}` ? "…" : "Enviar"}</button>}
                </>}
                {gs.length > 1 && <span style={{ ...st.mut, fontSize: 11 }}>CCM {g.ccm}</span>}
              </div>)) : <span style={st.mut}>—</span>}</span>,
            <span key="a" style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <button style={btnP} disabled={!!ocupado} onClick={() => processar(e, false)} title="Consulta as guias, baixa os PDFs e envia; emite só se a emissão automática estiver ligada">{ocupado === `p-${e.codigoempresa}` ? "…" : "Rodar agora"}</button>
              {gs.some((g) => g.situacao === "a_emitir") && <button style={{ ...st.btnP, padding: "3px 8px" }} disabled={!!ocupado} onClick={() => processar(e, true)}>Emitir guia</button>}
              <button style={btnP} onClick={() => alternar(e, "emitir_auto")}>{e.emitir_auto ? "Só consultar" : "Emitir automático"}</button>
              <button style={btnP} onClick={() => alternar(e, "ativo")}>{e.ativo ? "Pausar" : "Ativar"}</button>
              <button style={btnP} onClick={() => setCad({ codigoempresa: e.codigoempresa, nome: e.nome, cnpj: e.cnpj, usuario: e.usuario, senha: "", novo: false })}>Senha</button>
              <button style={btnP} onClick={() => remover(e)}>Remover</button>
            </span>,
          ];
        })} />
        {!empresas.length && <p style={st.mut}>Nenhuma empresa cadastrada. Clique em “+ Cadastrar empresa” e informe a Senha Web da Prefeitura.</p>}
        <p style={{ ...st.mut, fontSize: 12, marginBottom: 0 }}>
          O robô local (PC da PHD, com o robô do Núcleo aberto) roda todo dia 6, a partir de 00h, para a competência anterior: emite as guias pendentes ainda no prazo (emitidas + retidas, que a Prefeitura junta numa guia só), guarda o PDF e envia ao Zen e ao Tareffa.
        </p>
      </div>

      {cad && (
        <Modal titulo={cad.novo ? "Cadastrar empresa no robô do ISS SP" : `Senha Web · ${cad.nome}`} fechar={() => setCad(null)}>
          {cad.novo && <>
            <Campo label="Empresa" largura={400}><input style={st.input} placeholder="Código, nome ou CNPJ" value={buscaCad}
              onChange={(e) => { setBuscaCad(e.target.value); setCad({ ...cad, codigoempresa: 0 }); }} /></Campo>
            {buscaCad && !cad.codigoempresa && <div style={{ maxHeight: 200, overflow: "auto", margin: "6px 0" }}>{opcoes.map((o) => (
              <div key={o.codigoempresa} style={{ padding: "4px 6px", cursor: "pointer", borderBottom: "1px solid var(--border)" }}
                onClick={() => { setCad({ ...cad, codigoempresa: o.codigoempresa, nome: o.nome, cnpj: o.cnpj, usuario: cad.usuario || o.cnpj }); setBuscaCad(`${o.codigoempresa} - ${o.nome}`); }}>
                {o.codigoempresa} - {o.nome} <span style={st.mut}>{fmtDoc(o.cnpj)}</span>
              </div>))}</div>}
          </>}
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginTop: 8 }}>
            <Campo label="Login (CPF/CNPJ da Senha Web)"><input style={st.input} value={cad.usuario} onChange={(e) => setCad({ ...cad, usuario: e.target.value })} /></Campo>
            <Campo label={cad.novo ? "Senha Web" : "Nova Senha Web (vazio = manter)"}><input type="password" autoComplete="new-password" style={st.input} value={cad.senha} onChange={(e) => setCad({ ...cad, senha: e.target.value })} /></Campo>
          </div>
          <p style={{ ...st.mut, fontSize: 12 }}>A senha é guardada cifrada no servidor e nunca volta para a tela.</p>
          <div style={{ display: "flex", gap: 8, justifyContent: "flex-end" }}>
            <button style={st.btn} onClick={() => setCad(null)}>Cancelar</button>
            <button style={st.btnP} disabled={!cad.codigoempresa || !cad.usuario || (cad.novo && !cad.senha)} onClick={salvar}>Salvar</button>
          </div>
        </Modal>
      )}
      {imp && (
        <Modal titulo="Importar empresas e senhas (planilha)" fechar={() => setImp(null)}>
          <p style={st.mut}>Planilha de clientes (ex.: exportação do Jettax) com as colunas <b>CNPJ</b>, <b>Login Prefeitura</b> e <b>Senha Prefeitura</b>. Entram só as empresas de São Paulo que estão <b>ativas no Questor</b>; a senha é guardada cifrada. Empresas já cadastradas têm a senha atualizada e são reativadas.</p>
          <label style={{ display: "flex", gap: 8, alignItems: "center", margin: "10px 0" }}>
            <input type="checkbox" checked={imp.emitir} onChange={(e) => setImp({ ...imp, emitir: e.target.checked })} />
            Empresas novas em <b>Emitir automático</b> (desmarcado = só consultar)
          </label>
          <input type="file" accept=".xlsx" disabled={!!imp.lendo} onChange={(e) => { const f = e.target.files?.[0]; if (f) importar(f); e.target.value = ""; }} />
          {imp.lendo && <p style={st.mut}>{imp.lendo}</p>}
          {imp.resumo && (
            <div style={{ marginTop: 12, fontSize: 14, lineHeight: 1.6 }}>
              <div>✓ <b>{imp.resumo.novas}</b> empresa(s) nova(s) e <b>{imp.resumo.atualizadas}</b> atualizada(s)</div>
              {imp.resumo.inativasQuestor.length > 0 && <div>✗ {imp.resumo.inativasQuestor.length} fora (não estão ativas no Questor)</div>}
              {imp.resumo.semSenha > 0 && <div>✗ {imp.resumo.semSenha} sem senha na planilha</div>}
              {imp.foraSp > 0 && <div>✗ {imp.foraSp} de outro município</div>}
              {imp.resumo.invalidas > 0 && <div>✗ {imp.resumo.invalidas} com CNPJ inválido</div>}
              {imp.resumo.inativasQuestor.length > 0 && (
                <details style={{ marginTop: 6 }}><summary style={{ cursor: "pointer" }}>Ver as que não estão ativas no Questor</summary>
                  <div style={{ maxHeight: 200, overflowY: "auto", fontSize: 12 }}>{imp.resumo.inativasQuestor.map((x) => <div key={x.cnpj}>{fmtDoc(x.cnpj)} · {x.nome}</div>)}</div>
                </details>
              )}
            </div>
          )}
        </Modal>
      )}
    </div>
  );
}
