"use client";

// Cadastro de Empresa — migrado 100% do index.html + cadastro-empresa.js do
// Paralegal System antigo (tela de criação de empresa nova no Questor).
// Diferente das outras abas do Controle (que só leem SharePoint/Questor),
// esta ESCREVE uma empresa nova no Questor — ver lib/questor.ts
// (criarCadastroEmpresa) para o aviso sobre o endpoint de escrita.

import { useEffect, useMemo, useRef, useState } from "react";

interface LookupItem {
  codigo: string;
  descricao: string;
}

interface Socio {
  id: number;
  nomesocio: string;
  inscrfederal: string; // CPF mascarado
  datanasc: string;
  datainicial: string;
  estadocivil: string;
  numerorg: string;
  siglaestadorg: string;
  datarg: string;
  nomemae: string;
  cpfmae: string;
  nomepai: string;
  cpfpai: string;
  declarafisicaescrit: string;
  quantcotas: string;
  percentcotas: string;
  dddfone: string;
  numerofone: string;
  email: string;
}

const ESTADO_CIVIL_OPCOES = [
  { valor: "0", texto: "Em branco" },
  { valor: "1", texto: "Solteiro(a)" },
  { valor: "2", texto: "Casado(a)" },
  { valor: "3", texto: "Divorciado(a) / Separado(a) judicialmente" },
  { valor: "4", texto: "Viúvo(a)" },
  { valor: "5", texto: "Concubinado(a)" },
  { valor: "6", texto: "Outros" },
];

// Órgão de registro (campo "tiporegist" no Questor) — lista fixa, igual à
// tabela TipoRegistro do controle.accdb antigo (só 6 opções, nunca muda).
// Nomes do "Regime Tributário" como o time já conhece do sistema antigo
// (tabela AxRegime do controle.accdb) -- a API do Questor devolve esses
// mesmos 4 códigos em /lookups/enquadramentos, só que com a descrição em
// outro texto (ex.: "EMPRESA DE PEQUENO PORTE" em vez de "Simples Nacional -
// EPP"). O valor enviado ao Questor continua sendo o código (1-4); só o
// texto exibido no <select> muda.
const REGIME_TRIBUTARIO_LABEL: Record<string, string> = {
  "1": "Regime Normal",
  "2": "Simples Nacional - EPP",
  "3": "Simples Nacional - ME",
  "4": "MEI",
};

const TIPO_REGISTRO_OPCOES = [
  { valor: "1", texto: "Junta Comercial" },
  { valor: "2", texto: "Cartório" },
  { valor: "3", texto: "Cartório Pessoas Jurídicas" },
  { valor: "4", texto: "OAB" },
  { valor: "5", texto: "CEI" },
  { valor: "6", texto: "Em Branco" },
];

// Nomes das colunas do banco do Questor (aparecem nos erros) -> como o campo se chama na tela.
const ROTULO_COLUNA: Record<string, string> = {
  siglaestadorg: "UF emissora do RG/CIN do sócio",
  numerorg: "RG ou CIN do sócio",
  datarg: "Data de emissão do RG/CIN do sócio",
  siglaestado: "UF do endereço",
  codigomunic: "Município",
  codigotipolograd: "Tipo de logradouro (Rua, Av.…)",
  codigoativfederal: "Atividade principal (CNAE)",
  codigoativmunic: "Atividade municipal (ISS)",
  codigonatjurid: "Natureza jurídica",
  inscrfederal: "CNPJ/CPF",
  estadocivil: "Estado civil do sócio",
  codigopais: "País",
  cep: "CEP",
  tiporegist: "Órgão de registro",
  numeroregist: "Número do registro",
};
const CAMPO_LABEL: Record<string, string> = {
  codigoempresa: "Código da empresa",
  nomeempresa: "Nome (razão social)",
  nomefantasia: "Nome fantasia",
  inscrfederal: "CNPJ/CPF",
  codigonaturjurid: "Natureza jurídica",
  // Chamado de "Enquadramento" na API do Questor, mas é o mesmo "Regime
  // Tributário" do sistema antigo (confirmado: os 4 códigos da API
  // /lookups/enquadramentos -- 1 NORMAL, 2 EMPRESA DE PEQUENO PORTE,
  // 3 MICROEMPRESA, 4 MICRO EMPREENDEDOR INDIVIDUAL -- batem com a tabela
  // AxRegime do controle.accdb antigo). Rótulo ajustado pro nome que o time
  // já conhece.
  tipoenquad: "Regime Tributário",
  codigotabferiado: "Tabela de feriado",
  datainicioativ: "Data de início da atividade",
  codigoativfederal: "Atividade (CNAE)",
  codigotipolograd: "Tipo de logradouro",
  enderecoestab: "Endereço",
  numenderestab: "Número",
  bairroenderestab: "Bairro",
  siglaestado: "Estado (UF)",
  codigomunic: "Município",
  cependerestab: "CEP",
  dddfone: "DDD",
  numerofone: "Telefone",
  email: "E-mail",
  capitalsocial: "Capital social",
  valornominalcotas: "Valor da cota",
  tiporegist: "Órgão de registro",
  numeroregist: "Número de registro",
  inscrmunic: "Inscrição municipal",
  inscrestad: "Inscrição estadual",
};

function somenteDigitos(v: string): string {
  return (v || "").replace(/\D/g, "");
}

function mascararCnpj(valor: string): string {
  const digitos = somenteDigitos(valor).slice(0, 14);
  let out = digitos;
  if (digitos.length > 2) out = digitos.slice(0, 2) + "." + digitos.slice(2);
  if (digitos.length > 5) out = out.slice(0, 6) + "." + out.slice(6);
  if (digitos.length > 8) out = out.slice(0, 10) + "/" + out.slice(10);
  if (digitos.length > 12) out = out.slice(0, 15) + "-" + out.slice(15);
  return out;
}

function mascararCpf(valor: string): string {
  const digitos = somenteDigitos(valor).slice(0, 11);
  let out = digitos;
  if (digitos.length > 3) out = digitos.slice(0, 3) + "." + digitos.slice(3);
  if (digitos.length > 6) out = out.slice(0, 7) + "." + out.slice(7);
  if (digitos.length > 9) out = out.slice(0, 11) + "-" + out.slice(11);
  return out;
}

function mascararCep(valor: string): string {
  const digitos = somenteDigitos(valor).slice(0, 8);
  let out = digitos;
  if (digitos.length > 5) out = digitos.slice(0, 5) + "-" + digitos.slice(5);
  return out;
}

function mascararRg(valor: string): string {
  let limpo = (valor || "").toUpperCase().replace(/[^0-9X]/g, "").slice(0, 9);
  const semX = limpo.replace(/X/g, "");
  if (semX.length !== limpo.length) limpo = semX.slice(0, 8) + (limpo.includes("X") ? "X" : "");
  let out = limpo;
  if (limpo.length > 2) out = limpo.slice(0, 2) + "." + limpo.slice(2);
  if (limpo.length > 5) out = out.slice(0, 6) + "." + out.slice(6);
  if (limpo.length > 8) out = out.slice(0, 10) + "-" + out.slice(10);
  return out;
}

function novoSocio(id: number, iniciais?: Partial<Socio>): Socio {
  return {
    id,
    nomesocio: iniciais?.nomesocio ?? "",
    inscrfederal: iniciais?.inscrfederal ? mascararCpf(iniciais.inscrfederal) : "",
    datanasc: iniciais?.datanasc ?? "",
    datainicial: iniciais?.datainicial ?? "",
    estadocivil: iniciais?.estadocivil ?? "",
    numerorg: iniciais?.numerorg ?? "",
    siglaestadorg: iniciais?.siglaestadorg ?? "",
    datarg: iniciais?.datarg ?? "",
    nomemae: iniciais?.nomemae ?? "",
    cpfmae: iniciais?.cpfmae ? mascararCpf(iniciais.cpfmae) : "",
    nomepai: iniciais?.nomepai ?? "",
    cpfpai: iniciais?.cpfpai ? mascararCpf(iniciais.cpfpai) : "",
    declarafisicaescrit: iniciais?.declarafisicaescrit ?? "",
    quantcotas: iniciais?.quantcotas ?? "",
    percentcotas: iniciais?.percentcotas ?? "",
    dddfone: iniciais?.dddfone ?? "",
    numerofone: iniciais?.numerofone ?? "",
    email: iniciais?.email ?? "",
  };
}

const DADOS_VAZIO = {
  codigoempresa: "",
  nomeempresa: "",
  nomefantasia: "",
  inscrfederal: "",
  codigonaturjurid: "",
  tipoenquad: "",
  codigotabferiado: "",
  datainicioativ: "",
  codigotipolograd: "",
  enderecoestab: "",
  numenderestab: "",
  complenderestab: "",
  bairroenderestab: "",
  siglaestado: "",
  codigomunic: "",
  cependerestab: "",
  dddfone: "",
  numerofone: "",
  email: "",
  capitalsocial: "",
  valornominalcotas: "",
  tiporegist: "",
  numeroregist: "",
  inscrmunic: "",
  inscrestad: "",
};

interface CadastroEmpresaTabProps {
  // Vem do botão "Recadastrar" da aba Empresas.
  prefill?: { nome: string; empresa: string; cnpj: string } | null;
  onPrefillConsumido?: () => void;
  // "mei" = tela "Cliente Mensal" do Sistema MEI: faixa 2001–6000 (2001–3999 esgotou em 30/12/2026), natureza 2135, enquadramento 4 (MEI),
  // salão (apelidoestab) e senha do Emissor Nacional, com a trava de gravação do Sistema MEI.
  modo?: "mei";
}

export default function CadastroEmpresaTab({ prefill, onPrefillConsumido, modo }: CadastroEmpresaTabProps = {}) {
  const ehMei = modo === "mei";
  // Faixas de código: MEI 2001–6000 (a 2001–3999 esgotou; decisão de 30/12/2026), demais 1–1999.
  const FAIXA_COD = ehMei ? { ini: 2001, fim: 6000 } : { ini: 1, fim: 1999 };
  const [avisoCodigo, setAvisoCodigo] = useState("");
  const [dados, setDados] = useState(ehMei ? { ...DADOS_VAZIO, codigonaturjurid: "2135", tipoenquad: "4" } : { ...DADOS_VAZIO });
  const [meiExtra, setMeiExtra] = useState({ salao: "", usuarioNacional: "", senhaNacional: "", ativmunic: "" });
  const [ativOpcoes, setAtivOpcoes] = useState<{ codigo: string; descricao: string }[] | null>(null);
  useEffect(() => {
    if (!ehMei || !dados.siglaestado || !dados.codigomunic) { setAtivOpcoes(null); return; }
    let vivo = true;
    buscarLookup("ativ-municipais", { uf: dados.siglaestado, codigomunic: dados.codigomunic })
      .then((l) => { if (!vivo) return; const ops = l as unknown as { codigo: string; descricao: string }[]; setAtivOpcoes(ops); setMeiExtra((x) => (ops.some((o) => o.codigo === x.ativmunic) ? x : { ...x, ativmunic: ops.length === 1 ? ops[0].codigo : "" })); })
      .catch(() => { if (vivo) setAtivOpcoes([]); });
    return () => { vivo = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ehMei, dados.siglaestado, dados.codigomunic]);
  const [socios, setSocios] = useState<Socio[]>(() => [novoSocio(1)]);
  const socioIdRef = useRef(1);

  const [naturezas, setNaturezas] = useState<LookupItem[]>([]);
  const [enquadramentos, setEnquadramentos] = useState<LookupItem[]>([]);
  const [feriados, setFeriados] = useState<LookupItem[]>([]);
  const [logradouros, setLogradouros] = useState<LookupItem[]>([]);
  const [estados, setEstados] = useState<LookupItem[]>([]);
  const [municipios, setMunicipios] = useState<LookupItem[]>([]);
  const [carregandoListas, setCarregandoListas] = useState(true);

  const [cnaeBusca, setCnaeBusca] = useState("");
  const [cnaeResultados, setCnaeResultados] = useState<LookupItem[]>([]);
  const [cnaeMostrarResultados, setCnaeMostrarResultados] = useState(false);
  const [cnaeSelecionado, setCnaeSelecionado] = useState<LookupItem | null>(null);

  const [cnpjStatus, setCnpjStatus] = useState<{ texto: string; tipo: "" | "ok" | "erro" }>({ texto: "", tipo: "" });
  const cnpjBuscadoRef = useRef<string | null>(null);
  // Empresa com CNPJ (padrão) ou pessoa física com CPF.
  const [tipoDoc, setTipoDoc] = useState<"cnpj" | "cpf">("cnpj");

  const [camposErro, setCamposErro] = useState<Set<string>>(new Set());
  const [avisos, setAvisos] = useState<string[] | null>(null);
  const [preview, setPreview] = useState<{ codigoempresa: unknown; codigocliente: unknown; tabelas: string[] } | null>(null);
  const [regimeNormal, setRegimeNormal] = useState<"LP" | "LR">("LP");
  const [resultado, setResultado] = useState<{ tipo: "sucesso" | "falha"; titulo: string; linhas: string[] } | null>(null);
  const [enviando, setEnviando] = useState<"preview" | "confirmar" | null>(null);
  const dadosUltimoEnvioRef = useRef<typeof DADOS_VAZIO | null>(null);
  const idempotencyKeyRef = useRef<string | null>(null);

  function campo<K extends keyof typeof DADOS_VAZIO>(chave: K, valor: string) {
    setDados((d) => ({ ...d, [chave]: valor }));
  }

  async function buscarLookup(tipo: string, params?: Record<string, string>): Promise<LookupItem[]> {
    const qs = new URLSearchParams({ tipo, ...(params ?? {}) });
    const r = await fetch(`/api/paralegal/cadastro-empresa/lookups?${qs.toString()}`, { cache: "no-store" });
    const j = await r.json();
    if (!r.ok) throw new Error(j.error ?? "Erro ao consultar o Questor.");
    return Array.isArray(j.dados) ? j.dados : [];
  }

  async function sugerirProximoCodigo() {
    setAvisoCodigo("");
    try {
      const r = await fetch(`/api/paralegal/cadastro-empresa/proximo-codigo?inicio=${FAIXA_COD.ini}&fim=${FAIXA_COD.fim}`, { cache: "no-store" });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { setAvisoCodigo(`Não consegui buscar o próximo código no Questor: ${j?.error ?? `erro ${r.status}`}. Digite um código livre.`); return; }
      const codigo = j?.dados?.[0]?.codigo;
      if (codigo) setDados((d) => (d.codigoempresa ? d : { ...d, codigoempresa: String(codigo) }));
      else setAvisoCodigo(`Não há código livre na faixa ${FAIXA_COD.ini}–${FAIXA_COD.fim} no Questor. Avise a T.I. para ampliar a faixa.`);
    } catch {
      setAvisoCodigo("Não consegui buscar o próximo código no Questor. Digite um código livre.");
    }
  }

  // Carrega as listas fixas uma vez, e sugere o próximo código.
  useEffect(() => {
    let cancelado = false;
    (async () => {
      setCarregandoListas(true);
      try {
        const [n, e, f, l, uf] = await Promise.all([
          buscarLookup("naturezas-juridicas"),
          buscarLookup("enquadramentos"),
          buscarLookup("tabelas-feriado"),
          buscarLookup("tipos-logradouro"),
          buscarLookup("estados"),
        ]);
        if (cancelado) return;
        setNaturezas(n);
        setEnquadramentos(e);
        setFeriados(f);
        setLogradouros(l);
        setEstados(uf.filter((x) => x.codigo && x.codigo.length === 2));
      } catch (err) {
        if (!cancelado) setResultado({ tipo: "falha", titulo: "Não foi possível carregar as listas do Questor.", linhas: [err instanceof Error ? err.message : "Erro desconhecido."] });
      } finally {
        if (!cancelado) setCarregandoListas(false);
      }
    })();
    sugerirProximoCodigo();
    return () => { cancelado = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Prefill vindo do "Recadastrar" da aba Empresas.
  useEffect(() => {
    if (!prefill) return;
    setDados((d) => ({ ...d, nomeempresa: prefill.empresa || d.nomeempresa, nomefantasia: prefill.nome || d.nomefantasia, inscrfederal: somenteDigitos(prefill.cnpj || "").length === 11 ? mascararCpf(prefill.cnpj) : mascararCnpj(prefill.cnpj || "") }));
    setTipoDoc(somenteDigitos(prefill.cnpj || "").length === 11 ? "cpf" : "cnpj");
    cnpjBuscadoRef.current = null;
    onPrefillConsumido?.();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefill]);

  // Município depende do estado escolhido.
  async function aoTrocarEstado(uf: string) {
    campo("siglaestado", uf);
    campo("codigomunic", "");
    if (!uf) { setMunicipios([]); return; }
    try {
      const lista = await buscarLookup("municipios", { uf });
      setMunicipios(lista);
    } catch {
      setMunicipios([]);
    }
  }

  // Busca de CNAE com debounce (350ms, mínimo 3 caracteres) — igual ao antigo.
  useEffect(() => {
    const termo = cnaeBusca.trim();
    if (termo.length < 3) { setCnaeMostrarResultados(false); return; }
    const t = setTimeout(async () => {
      try {
        const lista = await buscarLookup("cnaes", { q: termo });
        if (!lista.length) { setCnaeMostrarResultados(false); return; }
        setCnaeResultados(lista.slice(0, 15));
        setCnaeMostrarResultados(true);
      } catch {
        setCnaeMostrarResultados(false);
      }
    }, 350);
    return () => clearTimeout(t);
  }, [cnaeBusca]);

  function selecionarCnae(c: LookupItem) {
    setCnaeSelecionado(c);
    setCnaeBusca(`${c.codigo} - ${c.descricao}`);
    setCnaeMostrarResultados(false);
  }

  // Busca pública de CNPJ (BrasilAPI) — igual ao antigo, direto do navegador
  // (não passa pela nossa API, não usa nenhuma chave).
  async function preencherComDadosCnpjPublico(digitos: string) {
    setCnpjStatus({ texto: "Buscando dados do CNPJ...", tipo: "" });
    try {
      const resp = await fetch(`/api/cnpj/${digitos}`);
      if (!resp.ok) throw new Error(((await resp.json().catch(() => ({}))) as { error?: string }).error || "Erro ao consultar CNPJ.");
      const d = await resp.json();

      setDados((prev) => {
        const novo = { ...prev };
        if (d.razao_social && !prev.nomeempresa.trim()) novo.nomeempresa = d.razao_social;
        if (d.nome_fantasia && !prev.nomefantasia.trim()) novo.nomefantasia = d.nome_fantasia;
        if (d.logradouro) novo.enderecoestab = d.logradouro;
        if (d.numero) novo.numenderestab = String(d.numero);
        if (d.complemento) novo.complenderestab = d.complemento;
        if (d.bairro) novo.bairroenderestab = d.bairro;
        if (d.cep) novo.cependerestab = mascararCep(String(d.cep));
        if (d.data_inicio_atividade && !prev.datainicioativ) novo.datainicioativ = d.data_inicio_atividade;
        if (d.email && !prev.email.trim()) novo.email = d.email;
        if (d.ddd_telefone_1) {
          const foneDigitos = String(d.ddd_telefone_1).replace(/\D/g, "");
          if (foneDigitos.length >= 10) { novo.dddfone = foneDigitos.slice(0, 2); novo.numerofone = foneDigitos.slice(2); }
        }
        return novo;
      });

      if (d.descricao_tipo_de_logradouro) {
        const alvo = d.descricao_tipo_de_logradouro.trim().toLowerCase();
        const opcao = logradouros.find((o) => o.descricao.trim().toLowerCase() === alvo);
        if (opcao) campo("codigotipolograd", opcao.codigo);
      }

      if (d.uf) {
        campo("siglaestado", d.uf);
        const listaMunicipios = await buscarLookup("municipios", { uf: d.uf });
        setMunicipios(listaMunicipios);
        if (d.municipio) {
          const alvo = String(d.municipio).trim().toLowerCase();
          const opcao = listaMunicipios.find((o) => o.descricao.trim().toLowerCase() === alvo);
          if (opcao) campo("codigomunic", opcao.codigo);
        }
      }

      if (d.cnae_fiscal_descricao && !cnaeSelecionado) {
        try {
          const lista = await buscarLookup("cnaes", { q: d.cnae_fiscal_descricao });
          if (lista.length) selecionarCnae(lista[0]);
        } catch { /* ignora */ }
      }

      setCnpjStatus({ texto: `Dados de "${d.razao_social || ""}" preenchidos automaticamente. Confira tudo antes de continuar.`, tipo: "ok" });
    } catch (e) {
      setCnpjStatus({ texto: e instanceof Error ? e.message : "Não foi possível buscar os dados desse CNPJ automaticamente.", tipo: "erro" });
    }
  }

  // Dispara a busca de CNPJ quando o campo tem 14 dígitos novos.
  useEffect(() => {
    const digitos = somenteDigitos(dados.inscrfederal);
    if (digitos.length !== 14) { if (!digitos) setCnpjStatus({ texto: "", tipo: "" }); return; }
    if (cnpjBuscadoRef.current === digitos) return;
    const t = setTimeout(() => {
      cnpjBuscadoRef.current = digitos;
      preencherComDadosCnpjPublico(digitos);
    }, 300);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dados.inscrfederal]);

  function adicionarSocio() {
    socioIdRef.current += 1;
    setSocios((s) => [...s, novoSocio(socioIdRef.current)]);
  }

  function removerSocio(id: number) {
    setSocios((s) => s.filter((x) => x.id !== id));
  }

  function editarSocio(id: number, patch: Partial<Socio>) {
    setSocios((s) => s.map((x) => (x.id === id ? { ...x, ...patch } : x)));
  }

  function destacar(chaves: string[]) {
    setCamposErro(new Set(chaves));
  }

  // Traduz o erro técnico do banco do Questor para uma frase que qualquer pessoa entenda,
  // apontando o campo do formulário quando dá para saber qual é.
  function traduzirErro(msg: string): { linha: string; chave?: string } {
    const m = String(msg ?? "");
    const nome = (c: string) => CAMPO_LABEL[c] || ROTULO_COLUNA[c] || c;
    const fk = m.match(/Key \((\w+)\)=\(([^)]*)\) is not present in table "(\w+)"/i);
    if (fk) {
      const [, col, val] = fk;
      return val.trim()
        ? { linha: `O valor "${val}" em "${nome(col)}" não existe no Questor. Confira se foi digitado certo.`, chave: col }
        : { linha: `"${nome(col)}" está em branco, mas o Questor precisa dessa informação. Preencha ou escolha uma opção válida.`, chave: col };
    }
    const dup = m.match(/duplicate key.*Key \(([^)]+)\)=\(([^)]*)\)/i);
    if (dup) return { linha: `Já existe um cadastro no Questor com ${nome(dup[1].split(",")[0].trim())} = ${dup[2]}. Confira se a empresa já não foi cadastrada.` };
    const nn = m.match(/null value in column "(\w+)"/i);
    if (nn) return { linha: `Falta preencher: ${nome(nn[1])}.`, chave: nn[1] };
    const longo = m.match(/value too long for type character varying\((\d+)\)/i);
    if (longo) return { linha: `Algum texto passou do tamanho que o Questor aceita (máximo de ${longo[1]} caracteres). Encurte nomes, endereço ou complemento.` };
    if (/invalid input syntax for type date|date\/time field value out of range/i.test(m)) return { linha: "Alguma data está inválida. Confira as datas da empresa e dos sócios (dia/mês/ano)." };
    if (/invalid input syntax for type (integer|numeric)/i.test(m)) return { linha: "Algum campo numérico recebeu texto. Confira capital social, cotas, telefone e CEP." };
    if (/timeout|timed out|ECONN|fetch failed|502|503|504/i.test(m)) return { linha: "O Questor não respondeu a tempo. Espere um minuto e tente de novo; se continuar, avise a T.I." };
    if (/field required/i.test(m)) return { linha: "Falta preencher um campo obrigatório." };
    if (/not a valid (integer|number)/i.test(m)) return { linha: "Um campo que deveria ter só números está com letras ou símbolos." };
    if (/restri[çc][ãa]o|constraint|violates/i.test(m)) return { linha: "O Questor recusou um dos dados informados. Confira os campos destacados ou chame a T.I. com o print desta mensagem." };
    return { linha: m };
  }
  function extrairProblemas(corpo: { erro?: unknown; detail?: unknown }): { linhas: string[]; chaves: string[] } {
    const erro = corpo?.erro !== undefined && corpo?.erro !== null ? corpo.erro : corpo?.detail;
    if (!erro) return { linhas: ["Não foi possível concluir. Tente novamente."], chaves: [] };

    if (typeof erro === "string") {
      const prefixo = "Campos obrigatórios faltando:";
      if (erro.startsWith(prefixo)) {
        const chaves = erro.slice(prefixo.length).split(",").map((s) => s.trim()).filter(Boolean);
        return { linhas: chaves.map((c) => "Falta preencher: " + (CAMPO_LABEL[c] || c)), chaves };
      }
      const tr = traduzirErro(erro);
      return { linhas: [tr.linha], chaves: tr.chave ? [tr.chave] : [] };
    }

    const listaDetail = Array.isArray(erro) ? erro : (erro && typeof erro === "object" && Array.isArray((erro as { detail?: unknown[] }).detail) ? (erro as { detail: unknown[] }).detail : null);
    if (listaDetail) {
      const chaves: string[] = [];
      const linhas = (listaDetail as Array<{ loc?: string[]; msg?: string }>).map((d) => {
        const campo2 = Array.isArray(d.loc) ? d.loc[d.loc.length - 1] : "";
        if (campo2) chaves.push(campo2);
        return (CAMPO_LABEL[campo2 as string] || ROTULO_COLUNA[campo2 as string] || campo2 || "Campo") + ": " + traduzirErro(d.msg || "valor inválido").linha;
      });
      return { linhas: linhas.length ? linhas : ["Dados inválidos. Confira o formulário."], chaves };
    }

    if (typeof erro === "object" && erro) {
      const objErro = erro as { message?: unknown; erro?: unknown };
      if (objErro.message) { const tr = traduzirErro(String(objErro.message)); return { linhas: [tr.linha], chaves: tr.chave ? [tr.chave] : [] }; }
      if (objErro.erro) { const tr = traduzirErro(String(objErro.erro)); return { linhas: [tr.linha], chaves: tr.chave ? [tr.chave] : [] }; }
    }

    return { linhas: ["A API do Questor recusou o cadastro. Confira os dados e tente novamente."], chaves: [] };
  }

  function montarDados() {
    // CEP mandado só com dígitos (sem ponto/traço) pro Questor: com máscara,
    // o CEP do sócio já chegou cortado em "05." (o da empresa, mesmo formato,
    // gravou certo) -- então tiramos a pontuação dos dois pra não arriscar de
    // novo.
    const cepEmpresaDigitos = somenteDigitos(dados.cependerestab);
    return {
      ...dados,
      cependerestab: cepEmpresaDigitos,
      tipoinscr: tipoDoc === "cpf" ? 1 : 2,
      dddfone: dados.dddfone.trim() ? Number(dados.dddfone) : undefined,
      numerofone: dados.numerofone.trim() ? Number(dados.numerofone) : undefined,
      codigoativfederal: cnaeSelecionado?.codigo ?? "",
      capitalsocial: dados.capitalsocial.trim(),
      valornominalcotas: dados.valornominalcotas.trim(),
      tiporegist: dados.tiporegist ? Number(dados.tiporegist) : undefined,
      numeroregist: dados.numeroregist.trim(),
      inscrmunic: dados.inscrmunic.trim(),
      inscrestad: dados.inscrestad.trim(),
      socios: socios.map((s) => ({
        nomesocio: s.nomesocio.trim(),
        inscrfederal: s.inscrfederal.trim(),
        datanasc: s.datanasc,
        datainicial: s.datainicial,
        estadocivil: s.estadocivil,
        // RG/CIN é opcional (ticket #1486): vazio vai como ausente, nunca "" (o Questor recusa UF vazia).
        siglaestadorg: s.siglaestadorg.trim().toUpperCase() || undefined,
        datarg: s.datarg || undefined,
        nomemae: s.nomemae.trim(),
        cpfmae: somenteDigitos(s.cpfmae) || undefined,
        nomepai: s.nomepai.trim(),
        cpfpai: somenteDigitos(s.cpfpai) || undefined,
        declarafisicaescrit: s.declarafisicaescrit,
        quantcotas: s.quantcotas.trim(),
        percentcotas: s.percentcotas.trim(),
        dddfone: s.dddfone.trim() ? Number(s.dddfone) : undefined,
        numerofone: s.numerofone.trim() ? Number(s.numerofone) : undefined,
        email: s.email.trim(),
        // Endereco do socio: a API exige um endereco proprio por socio (mesmos
        // nomes de campo de lookup do endereco da empresa -- codigotipolograd/
        // siglaestado/codigomunic sao reaproveitados -- mas colunas de texto
        // proprias, sufixadas "socio"). Por padrao usa o endereco da empresa,
        // como o proprio formulario avisa ao usuario.
        codigotipolograd: dados.codigotipolograd,
        siglaestado: dados.siglaestado,
        codigomunic: dados.codigomunic,
        enderecosocio: dados.enderecoestab,
        numendersocio: dados.numenderestab,
        bairroendersocio: dados.bairroenderestab,
        cependersocio: cepEmpresaDigitos,
        datainiciosocio: s.datainicial,
      })),
    };
  }

  function validarAntesDeEnviar(): string | null {
    // Access (formCadastroQuestor): atividade municipal obrigatória no MEI — define CFOP e ISS das notas.
    if (ehMei && !meiExtra.ativmunic.trim()) return "Escolha a atividade municipal (lista do município no Questor).";
    if (!cnaeSelecionado) return "Selecione um CNAE na busca antes de continuar.";
    // A API do Questor recusa (422) CEP que não tenha exatamente 8 dígitos.
    if (somenteDigitos(dados.cependerestab).length !== 8) return "Informe o CEP da empresa completo (8 dígitos).";
    if (!socios.length) return "Adicione pelo menos um sócio no Quadro Societário.";
    for (const s of socios) {
      const cpfDigitos = somenteDigitos(s.inscrfederal);
      if (!s.nomesocio.trim() || cpfDigitos.length !== 11) return "Confira o Quadro Societário: todo sócio precisa de nome e CPF válido (11 dígitos).";
      if (s.nomesocio.trim().length > 50) return "Confira o Quadro Societário: o nome do sócio pode ter no máximo 50 caracteres.";
      if (!s.datainicial) return "Confira o Quadro Societário: informe a data de entrada de cada sócio na sociedade.";
      if (!s.nomemae.trim() || !s.nomepai.trim()) return "Confira o Quadro Societário: informe o nome da mãe e do pai de cada sócio.";
      if (!ehMei && (somenteDigitos(s.cpfmae).length !== 11 || somenteDigitos(s.cpfpai).length !== 11)) return "Confira o Quadro Societário: informe o CPF da mãe e do pai de cada sócio (11 dígitos).";
      if (ehMei && [s.cpfmae, s.cpfpai].some((c) => { const d = somenteDigitos(c); return d.length > 0 && d.length !== 11; })) return "Confira o Quadro Societário: o CPF da mãe/pai é opcional, mas se preenchido precisa ter 11 dígitos.";
    }
    return null;
  }

  async function enviarCadastro(dryRun: boolean, confirmar: boolean) {
    const dadosMontados = montarDados();
    dadosUltimoEnvioRef.current = dados;
    const r = await fetch("/api/paralegal/cadastro-empresa", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ dados: ehMei ? { ...dadosMontados, apelidoestab: meiExtra.salao || "53278", codigoativmunic: meiExtra.ativmunic.trim() } : dadosMontados, dry_run: dryRun, confirmar, idempotency_key: dryRun ? undefined : idempotencyKeyRef.current, mei: ehMei, regime_normal: !ehMei && String(dados.tipoenquad) === "1" ? regimeNormal : undefined }),
    });
    const corpo = await r.json();
    return { ok: r.ok, corpo };
  }

  async function aoPreVisualizar(e: React.FormEvent) {
    e.preventDefault();
    destacar([]);
    const problema = validarAntesDeEnviar();
    if (problema) {
      setResultado({ tipo: "falha", titulo: "Não foi possível continuar.", linhas: [problema] });
      return;
    }

    setAvisos(null);
    setPreview(null);
    setResultado(null);
    setEnviando("preview");
    try {
      const { ok, corpo } = await enviarCadastro(true, false);
      if (!ok) {
        const { linhas, chaves } = extrairProblemas(corpo);
        destacar(chaves);
        setResultado({ tipo: "falha", titulo: "Não foi possível criar a empresa.", linhas });
        return;
      }
      idempotencyKeyRef.current = (typeof crypto !== "undefined" && crypto.randomUUID) ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
      setPreview({ codigoempresa: corpo.codigoempresa, codigocliente: corpo.codigocliente, tabelas: corpo.tabelas ?? [] });
      const avisosFiltrados = (corpo.avisos ?? []).filter((a: string) => !a.toLowerCase().includes("dry_run"));
      setAvisos(avisosFiltrados.length ? avisosFiltrados : null);
    } catch (err) {
      setResultado({ tipo: "falha", titulo: "Não foi possível criar a empresa.", linhas: [err instanceof Error ? traduzirErro(err.message).linha : "Sem conexão com o servidor. Confira a internet e tente de novo."] });
    } finally {
      setEnviando(null);
    }
  }

  async function aoConfirmar() {
    if (!preview) return;
    if (!confirm("Confirma a gravação real desta empresa no Questor? Essa ação não pode ser desfeita por aqui.")) return;

    setEnviando("confirmar");
    try {
      const { ok, corpo } = await enviarCadastro(false, true);
      if (ok && corpo.ok && corpo.simulacao_mei) {
        setResultado({ tipo: "sucesso", titulo: "Validado em SIMULAÇÃO: a trava de gravação do Sistema MEI está ligada, nada foi gravado no Questor.", linhas: [`Código previsto: ${corpo.codigoempresa ?? "?"}`] });
        return;
      }
      if (ok && corpo.ok && ehMei && meiExtra.usuarioNacional) {
        // Access: grava emi_nacional (senha do Portal Nacional) junto com o cadastro.
        await fetch("/api/mei/proxy", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ metodo: "POST", caminho: "/mei/credenciais", corpo: { tipo: "EMISSOR_NACIONAL", codigoempresa: Number(corpo.codigoempresa), usuario: meiExtra.usuarioNacional, senha: meiExtra.senhaNacional || undefined } }) }).catch(() => null);
      }
      if (ok && corpo.ok) {
        setResultado({
          tipo: "sucesso",
          titulo: `Empresa "${dadosUltimoEnvioRef.current?.nomeempresa ?? ""}" (código ${corpo.codigoempresa}) criada com sucesso.`,
          linhas: [
            ...(corpo.codigocliente ? [`Código do cliente (financeiro): ${corpo.codigocliente}`] : []),
            ...(corpo.configuracao_modulos ? [corpo.configuracao_modulos.ok
              ? `Módulos configurados (${corpo.configuracao_modulos.regime === "LP" ? "Lucro Presumido" : "Simples Nacional"}): Contábil, Patrimonial e Fiscal, plano de contas e contabilização automática todo dia 5.`
              : `Atenção: os módulos NÃO foram configurados automaticamente${corpo.configuracao_modulos.motivo ? ` (${corpo.configuracao_modulos.motivo})` : ""}. Avise a T.I.`] : []),
          ],
        });
        setPreview(null);
        idempotencyKeyRef.current = null;
        setAvisos(null);
        setDados({ ...DADOS_VAZIO });
        setSocios([novoSocio(++socioIdRef.current)]);
        setCnaeSelecionado(null);
        setCnaeBusca("");
        cnpjBuscadoRef.current = null;
        setCnpjStatus({ texto: "", tipo: "" });
        setTipoDoc("cnpj");
        sugerirProximoCodigo();
        // Igual ao Access (formCadastroQuestor): oferece sincronizar a empresa nova com o Questor Zen.
        const codNovo = Number(corpo.codigoempresa);
        if (codNovo && confirm("Deseja sincronizar a empresa para o Questor Zen?")) {
          try {
            const rz = await fetch("/api/zen/cliente", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ codigoempresa: codNovo, codigoestab: 1 }) });
            const jz = await rz.json().catch(() => ({}));
            const linhaZen = !rz.ok ? `Questor Zen: não foi possível sincronizar — ${jz.error ?? `erro ${rz.status}`}.`
              : jz.jaExistia ? "Questor Zen: a empresa já estava cadastrada no Zen." : "Questor Zen: empresa sincronizada com sucesso.";
            setResultado((atual) => (atual ? { ...atual, linhas: [...atual.linhas, linhaZen] } : atual));
          } catch {
            setResultado((atual) => (atual ? { ...atual, linhas: [...atual.linhas, "Questor Zen: falha de rede ao sincronizar."] } : atual));
          }
        }
      } else {
        const { linhas, chaves } = extrairProblemas(corpo);
        destacar(chaves);
        setResultado({ tipo: "falha", titulo: "Não foi possível criar a empresa.", linhas });
      }
    } catch (err) {
      setResultado({ tipo: "falha", titulo: "Não foi possível criar a empresa.", linhas: [err instanceof Error ? traduzirErro(err.message).linha : "Sem conexão com o servidor. Confira a internet e tente de novo."] });
    } finally {
      setEnviando(null);
    }
  }

  const erro = (chave: string) => (camposErro.has(chave) ? " pl-campo-erro" : "");

  const opcoesEstadoCivil = useMemo(
    () => ESTADO_CIVIL_OPCOES.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>),
    []
  );

  return (
    <div className="pl-cadastro-empresa">
      <form onSubmit={aoPreVisualizar}>
        <div className="pl-card">
          <h2>Dados da Empresa</h2>
          <div className="pl-form-grid">
            <label>Código da empresa
              <input type="number" min={FAIXA_COD.ini} max={FAIXA_COD.fim} required value={dados.codigoempresa} onChange={(e) => campo("codigoempresa", e.target.value)} className={erro("codigoempresa")} />
              {avisoCodigo && !dados.codigoempresa && <small style={{ color: "#d97706", display: "block", marginTop: 4 }}>{avisoCodigo}</small>}
            </label>
            <label className="full">Nome (razão social)
              <input type="text" required value={dados.nomeempresa} onChange={(e) => campo("nomeempresa", e.target.value)} className={erro("nomeempresa")} />
            </label>
            <label>Nome fantasia
              <input type="text" value={dados.nomefantasia} onChange={(e) => campo("nomefantasia", e.target.value)} />
            </label>
            {ehMei && (
              <>
                <label>Salão (vazio = avulso 53278)
                  <SalaoMeiSelect valor={meiExtra.salao} onChange={(v) => setMeiExtra({ ...meiExtra, salao: v })} />
                </label>
                <label>Atividade municipal (obrigatória)
                  {!dados.codigomunic ? <input type="text" disabled placeholder="Escolha primeiro o município (endereço)" /> : ativOpcoes === null ? <input type="text" disabled placeholder="Carregando…" /> : ativOpcoes.length === 0 ? <input type="text" disabled placeholder="Município sem atividade cadastrada no Questor" /> : (
                    <select value={meiExtra.ativmunic} onChange={(e) => setMeiExtra({ ...meiExtra, ativmunic: e.target.value })}>
                      <option value="">Selecione…</option>
                      {ativOpcoes.map((o) => <option key={o.codigo} value={o.codigo}>{o.codigo} — {o.descricao}</option>)}
                    </select>
                  )}
                  {ativOpcoes && ativOpcoes.length === 0 && dados.codigomunic && <small style={{ color: "var(--div, #dc2626)" }}>Este município não tem atividade municipal no Questor. Cadastre no Questor (Atividades municipais) antes de criar o MEI.</small>}
                </label>
                <label>Portal Nacional — usuário
                  <input type="text" value={meiExtra.usuarioNacional} onChange={(e) => setMeiExtra({ ...meiExtra, usuarioNacional: e.target.value })} />
                </label>
                <label>Portal Nacional — senha
                  <input type="password" autoComplete="new-password" value={meiExtra.senhaNacional} onChange={(e) => setMeiExtra({ ...meiExtra, senhaNacional: e.target.value })} />
                </label>
              </>
            )}
            <div className="full" style={{ display: "flex", gap: 16, alignItems: "center", fontSize: 13 }}>
              <span>Documento:</span>
              <label style={{ display: "flex", gap: 6, alignItems: "center", margin: 0 }}><input type="radio" name="tipoDocEmpresa" checked={tipoDoc === "cnpj"} onChange={() => { setTipoDoc("cnpj"); campo("inscrfederal", ""); setCnpjStatus({ texto: "", tipo: "" }); }} style={{ width: "auto" }} /> CNPJ</label>
              <label style={{ display: "flex", gap: 6, alignItems: "center", margin: 0 }}><input type="radio" name="tipoDocEmpresa" checked={tipoDoc === "cpf"} onChange={() => { setTipoDoc("cpf"); campo("inscrfederal", ""); setCnpjStatus({ texto: "", tipo: "" }); }} style={{ width: "auto" }} /> CPF</label>
            </div>
            <label className="full">{tipoDoc === "cpf" ? "CPF" : "CNPJ"}
              <input type="text" placeholder={tipoDoc === "cpf" ? "000.000.000-00" : "00.000.000/0000-00"} maxLength={tipoDoc === "cpf" ? 14 : 18} required value={dados.inscrfederal} onChange={(e) => campo("inscrfederal", tipoDoc === "cpf" ? mascararCpf(e.target.value) : mascararCnpj(e.target.value))} className={erro("inscrfederal")} />
              {cnpjStatus.texto && <span className={`pl-cnpj-status${cnpjStatus.tipo ? " " + cnpjStatus.tipo : ""}`}>{cnpjStatus.texto}</span>}
            </label>
            <label>Natureza jurídica
              <select required value={dados.codigonaturjurid} onChange={(e) => campo("codigonaturjurid", e.target.value)} className={erro("codigonaturjurid")}>
                <option value="">{carregandoListas ? "carregando..." : "selecione"}</option>
                {naturezas.map((n) => <option key={n.codigo} value={n.codigo}>{n.descricao}</option>)}
              </select>
            </label>
            <label>Regime Tributário
              <select required value={dados.tipoenquad} onChange={(e) => campo("tipoenquad", e.target.value)} className={erro("tipoenquad")}>
                <option value="">{carregandoListas ? "carregando..." : "selecione"}</option>
                {enquadramentos.map((n) => <option key={n.codigo} value={n.codigo}>{REGIME_TRIBUTARIO_LABEL[String(n.codigo)] ?? n.descricao}</option>)}
              </select>
            </label>
            {!ehMei && String(dados.tipoenquad) === "1" && (
              <label>Lucro (para configurar os módulos)
                <select value={regimeNormal} onChange={(e) => setRegimeNormal(e.target.value as "LP" | "LR")}>
                  <option value="LP">Lucro Presumido</option>
                  <option value="LR">Lucro Real (configurar à mão)</option>
                </select>
              </label>
            )}
            <label>Tabela de feriado
              <select required value={dados.codigotabferiado} onChange={(e) => campo("codigotabferiado", e.target.value)} className={erro("codigotabferiado")}>
                <option value="">{carregandoListas ? "carregando..." : "selecione"}</option>
                {feriados.map((n) => <option key={n.codigo} value={n.codigo}>{n.descricao}</option>)}
              </select>
            </label>
            <label>Data de início da atividade
              <input type="date" required value={dados.datainicioativ} onChange={(e) => campo("datainicioativ", e.target.value)} className={erro("datainicioativ")} />
            </label>
            <label>Capital social
              <input type="text" inputMode="decimal" placeholder="ex.: 10000,00" value={dados.capitalsocial} onChange={(e) => campo("capitalsocial", e.target.value)} className={erro("capitalsocial")} />
            </label>
            <label>Valor da cota
              <input type="text" inputMode="decimal" placeholder="ex.: 1,00" value={dados.valornominalcotas} onChange={(e) => campo("valornominalcotas", e.target.value)} className={erro("valornominalcotas")} />
            </label>
          </div>
        </div>

        <div className="pl-card" style={{ marginTop: 16 }}>
          <h2>Registro e Inscrições</h2>
          <div className="pl-form-grid">
            <label>Órgão de registro
              <select value={dados.tiporegist} onChange={(e) => campo("tiporegist", e.target.value)} className={erro("tiporegist")}>
                <option value="">selecione</option>
                {TIPO_REGISTRO_OPCOES.map((o) => <option key={o.valor} value={o.valor}>{o.texto}</option>)}
              </select>
            </label>
            <label>Número de registro
              <input type="text" placeholder="NIRE / número na Junta" value={dados.numeroregist} onChange={(e) => campo("numeroregist", e.target.value)} className={erro("numeroregist")} />
            </label>
            <label>Inscrição municipal
              <input type="text" placeholder="ou ISENTO" value={dados.inscrmunic} onChange={(e) => campo("inscrmunic", e.target.value)} className={erro("inscrmunic")} />
            </label>
            <label>Inscrição estadual
              <input type="text" placeholder="ou ISENTO" value={dados.inscrestad} onChange={(e) => campo("inscrestad", e.target.value)} className={erro("inscrestad")} />
            </label>
          </div>
        </div>

        <div className="pl-card" style={{ marginTop: 16 }}>
          <h2>Atividade (CNAE)</h2>
          <div className="pl-form-grid">
            <label className="full">Buscar CNAE (por texto ou código)
              <input type="text" placeholder="ex.: cabeleireiro, ou 4781-4/00" value={cnaeBusca} onChange={(e) => { setCnaeBusca(e.target.value); setCnaeSelecionado(null); }} className={erro("codigoativfederal")} />
            </label>
          </div>
          {cnaeMostrarResultados && (
            <div className="pl-cnae-resultados">
              {cnaeResultados.map((c) => (
                <div key={c.codigo} onClick={() => selecionarCnae(c)}>{c.codigo} - {c.descricao}</div>
              ))}
            </div>
          )}
          <p className="pl-cnae-selecionado">{cnaeSelecionado ? `Selecionado: ${cnaeSelecionado.codigo} - ${cnaeSelecionado.descricao}` : "Nenhum CNAE selecionado."}</p>
        </div>

        <div className="pl-card" style={{ marginTop: 16 }}>
          <h2>Endereço</h2>
          <div className="pl-form-grid">
            <label>Tipo de logradouro
              <select required value={dados.codigotipolograd} onChange={(e) => campo("codigotipolograd", e.target.value)} className={erro("codigotipolograd")}>
                <option value="">{carregandoListas ? "carregando..." : "selecione"}</option>
                {logradouros.map((n) => <option key={n.codigo} value={n.codigo}>{n.descricao}</option>)}
              </select>
            </label>
            <label className="full">Endereço
              <input type="text" required value={dados.enderecoestab} onChange={(e) => campo("enderecoestab", e.target.value)} className={erro("enderecoestab")} />
            </label>
            <label>Número
              <input type="text" required value={dados.numenderestab} onChange={(e) => campo("numenderestab", e.target.value)} className={erro("numenderestab")} />
            </label>
            <label>Complemento
              <input type="text" value={dados.complenderestab} onChange={(e) => campo("complenderestab", e.target.value)} />
            </label>
            <label>Bairro
              <input type="text" value={dados.bairroenderestab} onChange={(e) => campo("bairroenderestab", e.target.value)} />
            </label>
            <label>Estado (UF)
              <select required value={dados.siglaestado} onChange={(e) => aoTrocarEstado(e.target.value)} className={erro("siglaestado")}>
                <option value="">selecione</option>
                {estados.map((n) => <option key={n.codigo} value={n.codigo}>{n.codigo}</option>)}
              </select>
            </label>
            <label>Município
              <select required value={dados.codigomunic} onChange={(e) => campo("codigomunic", e.target.value)} className={erro("codigomunic")} disabled={!dados.siglaestado}>
                <option value="">{dados.siglaestado ? "selecione" : "selecione a UF primeiro"}</option>
                {municipios.map((n) => <option key={n.codigo} value={n.codigo}>{n.descricao}</option>)}
              </select>
            </label>
            <label>CEP
              <input type="text" placeholder="00000-000" maxLength={9} value={dados.cependerestab} onChange={(e) => campo("cependerestab", mascararCep(e.target.value))} className={erro("cependerestab")} />
            </label>
          </div>
        </div>

        <div className="pl-card" style={{ marginTop: 16 }}>
          <h2>Contato</h2>
          <div className="pl-form-grid">
            <label>DDD
              <input type="text" maxLength={2} inputMode="numeric" value={dados.dddfone} onChange={(e) => campo("dddfone", somenteDigitos(e.target.value).slice(0, 2))} />
            </label>
            <label>Telefone
              <input type="text" maxLength={9} inputMode="numeric" placeholder="00000000" value={dados.numerofone} onChange={(e) => campo("numerofone", somenteDigitos(e.target.value).slice(0, 9))} />
            </label>
            <label className="full">E-mail
              <input type="email" value={dados.email} onChange={(e) => campo("email", e.target.value)} />
            </label>
          </div>
        </div>

        <div className="pl-card" style={{ marginTop: 16 }}>
          <h2>Quadro Societário</h2>
          <p className="pl-cnae-selecionado" style={{ marginTop: 0 }}>
            Adicione pelo menos um sócio. Dados essenciais: nome, CPF, nascimento, entrada na sociedade e contato. O endereço do sócio usa por padrão o endereço da empresa.
          </p>
          {socios.map((s, i) => (
            <div key={s.id} className="pl-socio-card">
              {socios.length > 1 && (
                <button type="button" className="pl-btn-remover-socio" onClick={() => removerSocio(s.id)}>remover</button>
              )}
              <div className="pl-socio-titulo">Sócio {i + 1}</div>
              <div className="pl-form-grid">
                <label className="full">Nome completo
                  <input type="text" required maxLength={50} value={s.nomesocio} onChange={(e) => editarSocio(s.id, { nomesocio: e.target.value.slice(0, 50) })} />
                </label>
                <label>CPF
                  <input type="text" placeholder="000.000.000-00" maxLength={14} required value={s.inscrfederal} onChange={(e) => editarSocio(s.id, { inscrfederal: mascararCpf(e.target.value) })} />
                </label>
                <label>Data de nascimento
                  <input type="date" value={s.datanasc} onChange={(e) => editarSocio(s.id, { datanasc: e.target.value })} />
                </label>
                <label>Data de entrada na sociedade
                  <input type="date" required value={s.datainicial} onChange={(e) => editarSocio(s.id, { datainicial: e.target.value })} />
                </label>
                <label>Estado civil
                  <select value={s.estadocivil} onChange={(e) => editarSocio(s.id, { estadocivil: e.target.value })}>
                    <option value="">selecione</option>
                    {opcoesEstadoCivil}
                  </select>
                </label>
                <label>RG ou CIN (opcional)
                  <input type="text" placeholder="00.000.000-0" maxLength={12} value={s.numerorg} onChange={(e) => editarSocio(s.id, { numerorg: mascararRg(e.target.value) })} />
                </label>
                <label>UF emissora (opcional)
                  <input type="text" placeholder="ex: SP" maxLength={2} style={{ textTransform: "uppercase" }} value={s.siglaestadorg} onChange={(e) => editarSocio(s.id, { siglaestadorg: e.target.value.replace(/[^a-zA-Z]/g, "").slice(0, 2).toUpperCase() })} />
                </label>
                <label>Data de emissão do RG/CIN (opcional)
                  <input type="date" value={s.datarg} onChange={(e) => editarSocio(s.id, { datarg: e.target.value })} />
                </label>
                <label>Faz declaração de pessoa física com a PHD?
                  <select value={s.declarafisicaescrit} onChange={(e) => editarSocio(s.id, { declarafisicaescrit: e.target.value })}>
                    <option value="">selecione</option>
                    <option value="1">Sim</option>
                    <option value="0">Não</option>
                  </select>
                </label>
                <label>Nome da mãe
                  <input type="text" required value={s.nomemae} onChange={(e) => editarSocio(s.id, { nomemae: e.target.value })} />
                </label>
                <label>CPF da mãe{ehMei ? " (opcional)" : ""}
                  <input type="text" required={!ehMei} placeholder="000.000.000-00" maxLength={14} value={s.cpfmae} onChange={(e) => editarSocio(s.id, { cpfmae: mascararCpf(e.target.value) })} />
                </label>
                <label>Nome do pai
                  <input type="text" required value={s.nomepai} onChange={(e) => editarSocio(s.id, { nomepai: e.target.value })} />
                </label>
                <label>CPF do pai{ehMei ? " (opcional)" : ""}
                  <input type="text" required={!ehMei} placeholder="000.000.000-00" maxLength={14} value={s.cpfpai} onChange={(e) => editarSocio(s.id, { cpfpai: mascararCpf(e.target.value) })} />
                </label>
                <label>Quantidade de cotas
                  <input type="number" min={0} step={1} value={s.quantcotas} onChange={(e) => editarSocio(s.id, { quantcotas: e.target.value })} />
                </label>
                <label>Percentual de cotas (%)
                  <input type="number" min={0} max={100} step={0.01} value={s.percentcotas} onChange={(e) => editarSocio(s.id, { percentcotas: e.target.value })} />
                </label>
                <label>DDD
                  <input type="text" maxLength={2} inputMode="numeric" value={s.dddfone} onChange={(e) => editarSocio(s.id, { dddfone: somenteDigitos(e.target.value).slice(0, 2) })} />
                </label>
                <label>Telefone
                  <input type="text" maxLength={9} inputMode="numeric" placeholder="00000000" value={s.numerofone} onChange={(e) => editarSocio(s.id, { numerofone: somenteDigitos(e.target.value).slice(0, 9) })} />
                </label>
                <label className="full">E-mail
                  <input type="email" value={s.email} onChange={(e) => editarSocio(s.id, { email: e.target.value })} />
                </label>
              </div>
            </div>
          ))}
          <button type="button" className="pl-btn" style={{ width: "100%", marginTop: 4 }} onClick={adicionarSocio}>+ Adicionar sócio</button>
        </div>

        <button type="submit" className="pl-btn primary" style={{ width: "100%", marginTop: 16, padding: "12px 16px" }} disabled={enviando !== null}>
          {enviando === "preview" ? "Pré-visualizando..." : "Pré-visualizar"}
        </button>
        {preview && (
          <button type="button" className="pl-btn" style={{ width: "100%", marginTop: 10 }} onClick={aoConfirmar} disabled={enviando !== null}>
            {enviando === "confirmar" ? "Gravando..." : "Confirmar"}
          </button>
        )}
      </form>

      {avisos && avisos.length > 0 && (
        <div className="pl-avisos-box">
          <strong>Avisos (não impedem o cadastro, mas confira):</strong>
          <ul>{avisos.map((a, i) => <li key={i}>{a}</li>)}</ul>
        </div>
      )}

      {preview && (
        <div className="pl-preview-box">
          <strong>Pré-visualização (nada foi gravado ainda)</strong><br />
          Código da empresa: {String(preview.codigoempresa ?? "-")}<br />
          Código do cliente (financeiro): {String(preview.codigocliente ?? "-")}<br />
          Tabelas que serão afetadas: {preview.tabelas.join(", ") || "-"}
        </div>
      )}

      {resultado && (
        <div className={`pl-resultado-box ${resultado.tipo}`}>
          <strong>{resultado.titulo}</strong>
          {resultado.linhas.length > 0 && <ul>{resultado.linhas.map((l, i) => <li key={i}>{l}</li>)}</ul>}
        </div>
      )}
    </div>
  );
}

/** Escolha do salão do MEI pela lista de salões (nome + cód. financeiro), como era no Access. */
function SalaoMeiSelect({ valor, onChange }: { valor: string; onChange: (v: string) => void }) {
  const [saloes, setSaloes] = useState<{ cod: string; nome: string }[] | null>(null);
  useEffect(() => {
    fetch("/api/mei/empresas", { cache: "no-store" }).then((r) => r.json()).then((j) => {
      const lista = (Array.isArray(j) ? j : (j.dados ?? j.mei ?? [])) as { salaoCod?: number | string | null; salao?: string }[];
      const m = new Map<string, string>();
      for (const x of lista) if (x.salaoCod && x.salao) m.set(String(x.salaoCod), x.salao);
      setSaloes([...m].map(([cod, nome]) => ({ cod, nome })).sort((a, b) => a.nome.localeCompare(b.nome, "pt-BR")));
    }).catch(() => setSaloes([]));
  }, []);
  if (saloes === null) return <input type="text" disabled placeholder="Carregando salões…" />;
  if (!saloes.length) return <input type="text" value={valor} placeholder="Cód. financeiro do salão" onChange={(e) => onChange(e.target.value.replace(/\D/g, ""))} />;
  return (
    <select value={valor} onChange={(e) => onChange(e.target.value)}>
      <option value="">AVULSO (53278)</option>
      {valor && !saloes.some((s) => s.cod === valor) && <option value={valor}>Cód. {valor}</option>}
      {saloes.filter((s) => s.cod !== "53278").map((s) => <option key={s.cod} value={s.cod}>{s.nome} ({s.cod})</option>)}
    </select>
  );
}
