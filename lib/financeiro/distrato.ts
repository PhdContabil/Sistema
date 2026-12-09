// Distrato de Prestação de Serviços Profissionais — modelo 9 do Paralegal System (Access),
// gerado a partir do Financeiro. SERVIDOR.
// O texto do Access tinha endereços fixos (de um cliente antigo) e "vencido em * e *";
// aqui eles viram dados do Questor: endereço da empresa, endereço do sócio, serviços vigentes
// e os boletos em aberto do cliente.
import { MODELOS_CONTRATO } from "@/lib/paralegal/modelos-contrato";
import { aplicarVariaveis, dataExtenso, formatarCep, montarVariaveis } from "@/lib/paralegal/merge-contrato";
import type { EmpresaCadastroDetalhado, TituloAberto } from "@/lib/questor";

const MODELO_DISTRATO = 9;
const MESES = ["janeiro", "fevereiro", "março", "abril", "maio", "junho", "julho", "agosto", "setembro", "outubro", "novembro", "dezembro"];
const mesExtenso = (aaaamm: string) => { const [a, m] = aaaamm.split("-").map(Number); return a && m ? `${MESES[m - 1]}/${a}` : aaaamm; };
const dataBR = (iso: string) => iso ? iso.slice(0, 10).split("-").reverse().join("/") : "";
const brl = (n: number) => n.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export interface OpcoesDistrato { dataIso: string; mesVigencia: string; titulos: TituloAberto[] }

export function gerarDistrato(empresa: EmpresaCadastroDetalhado, o: OpcoesDistrato): string {
  const modelo = MODELOS_CONTRATO.find((m) => m.codigo === MODELO_DISTRATO);
  if (!modelo?.conteudo) throw new Error("Modelo de distrato não encontrado.");
  // Texto do Access em HTML simples: vira texto corrido (quebras de linha preservadas).
  let t = modelo.conteudo.replace(/<\/?(blockquote|div|font|strong|span|p)[^>]*>/gi, "").replace(/&nbsp;/g, " ").replace(/<br\s*\/?>/gi, "\n").trim();

  // Endereços que estavam fixos no modelo do Access.
  t = t.replace("Rua Calixto Da Mota 54 SALA 2", "@tipologradouro @endereco, @numendereco @complemento");
  t = t.replace("brasileira, Administradora, residente e domiciliada à Rua Almeida Torres 119 Apto. 142– @bairrorespsocio - @cidade – @estado - @ceprespsocio",
    "residente e domiciliado(a) à @enderecosocio – @bairrorespsocio - @cidadesocio – @estadosocio - @ceprespsocio");

  // Cláusula sexta: boletos em aberto do Questor.
  const abertos = [...o.titulos].sort((a, b) => a.vencimento.localeCompare(b.vencimento));
  const listaBoletos = abertos.length
    ? "Constando em aberto os boletos: " + abertos.map((x) => `${x.descricao || x.documento} (competência ${mesExtenso(x.competencia.slice(0, 7))}, vencido em ${dataBR(x.vencimento)}, ${brl(x.valor_atualizado ?? x.valor_original)})`).join("; ") + "."
    : "Não constam boletos em aberto até a presente data.";
  t = t.replace(/Constando em aberto os boletos de mensalidade @mesanterior e @mesvigencia – vencido em \* e \* \./, listaBoletos);

  const socio = ((empresa.socios ?? []) as Record<string, unknown>[])[0] ?? {};
  const s = (k: string) => String(socio[k] ?? "").trim();
  const servicos = ((empresa as { servicos?: { descricao?: string; competfinalvalid?: string | null }[] }).servicos ?? [])
    .filter((x) => !x.competfinalvalid && x.descricao).map((x) => `• ${x.descricao}`);
  const [a, m] = o.mesVigencia.split("-").map(Number);
  const anterior = new Date(a, m - 2, 1);
  const vars = {
    ...montarVariaveis(empresa, {}),
    datacontrato: dataExtenso(o.dataIso),
    enderecosocio: [s("tipologradouro"), s("enderecosocio")].filter(Boolean).join(" ") + (s("numendersocio") ? `, ${s("numendersocio")}` : "") + (s("complendersocio") ? ` ${s("complendersocio")}` : ""),
    bairrorespsocio: s("bairroendersocio"),
    cidadesocio: s("nomemunic"),
    estadosocio: s("siglaestado"),
    ceprespsocio: formatarCep(s("cependersocio")),
    listaservicosvigentes: servicos.length ? servicos.join("\n") : "• (sem serviços vigentes no Questor)",
    mesvigencia: mesExtenso(o.mesVigencia),
    mesanterior: `${MESES[anterior.getMonth()]}/${anterior.getFullYear()}`,
  };
  return aplicarVariaveis(t, vars);
}
