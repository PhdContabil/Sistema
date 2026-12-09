// Programação de férias pelo líder / RH e controle de períodos aquisitivos — SERVIDOR.
import { admin, temVisaoDeGestores, formatarPeriodos, type PeriodoFerias } from "./ferias";
import { ehControleFerias, casarNomes, limiteSugerido, EMPRESAS_PHD, CONTROLE_FERIAS, SOCIOS_SEM_FERIAS, feriasLancadasNoQuestor, semDuplicar } from "./ferias-controle";
import { enviarEmail, notificarTeams, layoutEmail } from "./notificar";
import { getFeriasAVencer, getFeriasFuncionario } from "../questor";
import { enviarFeriasAoQuestor, type ResultadoQuestor } from "./ferias-questor";

const BASE = process.env.NEXT_PUBLIC_APP_URL || "https://system-contabilidade.vercel.app";

export interface Papel {
  email: string;
  perfil: { id: number; nome: string; setor: string; encarregado: boolean } | null;
  /** Márcio: cadastra aquisitivos e programa para todos. */
  controle: boolean;
  /** Vê e programa todos os setores (controle ou gestores). */
  todos: boolean;
  /** Pode programar (líder de setor, gestores ou controle). */
  programa: boolean;
}

export async function papelDe(email: string): Promise<Papel> {
  const sb = admin();
  const { data: p } = sb
    ? await sb.from("pessoas_perfil").select("id,nome,setor,encarregado").ilike("email", email).maybeSingle()
    : { data: null };
  const perfil = p ? { id: p.id, nome: p.nome, setor: p.setor, encarregado: !!p.encarregado } : null;
  const controle = ehControleFerias(email);
  const todos = controle || temVisaoDeGestores(email, perfil?.setor);
  return { email, perfil, controle, todos, programa: todos || !!perfil?.encarregado };
}

export interface PessoaControle {
  id: number; nome: string; setor: string; email: string | null;
  aquisitivos: {
    id: number; inicio_aquisitivo: string; fim_aquisitivo: string; limite_gozo: string;
    saldo: number | null; origem: string; observacao: string | null; codigoempresa: number;
  }[];
  programacoes: {
    id: number; status: string; origem: string; aquisitivo_id: number | null;
    programado_por: string | null; lancada_questor: boolean;
    periodos: { inicio: string; fim: string; dias_abono?: number | null; questor_ref?: string | null; questor_prog_id?: number | null; questor_data_pagamento?: string | null; questor_erro?: string | null }[];
  }[];
}

/** Pessoas no alcance de quem pergunta, com aquisitivos e programações. */
export async function listarControle(papel: Papel): Promise<PessoaControle[]> {
  const sb = admin();
  if (!sb || !papel.programa) return [];
  let q = sb.from("pessoas_perfil").select("id,nome,setor,email")
    .eq("ativo", true).neq("modelo", true).order("setor").order("nome");
  if (!papel.todos && papel.perfil) q = q.eq("setor", papel.perfil.setor);
  const { data: todas } = await q;
  const pessoas = (todas ?? []).filter((p) => !SOCIOS_SEM_FERIAS.emails.includes(String(p.email ?? "").toLowerCase()));
  const ids = pessoas.map((p) => p.id);
  if (ids.length === 0) return [];

  const [{ data: aqs }, { data: sols }] = await Promise.all([
    sb.from("ferias_aquisitivos")
      .select("id,pessoa_id,inicio_aquisitivo,fim_aquisitivo,limite_gozo,saldo,origem,observacao,codigoempresa")
      .in("pessoa_id", ids).order("inicio_aquisitivo"),
    sb.from("ferias_solicitacoes")
      .select("id,pessoa_id,status,origem,aquisitivo_id,programado_por,lancada_questor,ferias_periodos(inicio,fim,dias_abono,questor_ref,questor_prog_id,questor_data_pagamento,questor_erro)")
      .in("pessoa_id", ids).in("status", ["pendente", "aprovada"]),
  ]);

  return pessoas.map((p) => ({
    id: p.id, nome: p.nome, setor: p.setor, email: p.email,
    aquisitivos: (aqs ?? []).filter((a) => a.pessoa_id === p.id).map((a) => ({
      id: a.id, inicio_aquisitivo: a.inicio_aquisitivo, fim_aquisitivo: a.fim_aquisitivo,
      limite_gozo: a.limite_gozo, saldo: a.saldo == null ? null : Number(a.saldo),
      origem: a.origem, observacao: a.observacao, codigoempresa: a.codigoempresa,
    })),
    programacoes: (sols ?? []).filter((s) => s.pessoa_id === p.id).map((s) => ({
      id: s.id, status: s.status, origem: s.origem, aquisitivo_id: s.aquisitivo_id,
      programado_por: s.programado_por, lancada_questor: !!s.lancada_questor,
      periodos: [...((s as unknown as { ferias_periodos: { inicio: string; fim: string }[] }).ferias_periodos ?? [])]
        .sort((a, b) => a.inicio.localeCompare(b.inicio)),
    })),
  }));
}

/**
 * Líder (ou Márcio) já lança as datas combinadas: a solicitação nasce aprovada,
 * entra na agenda e a pessoa é avisada. Retorna mensagem de erro ou null.
 */
export async function programarFerias(
  papel: Papel,
  campos: {
    pessoa_id: number; periodos: (PeriodoFerias & { dias_abono?: number | null })[]; observacao?: string | null;
    aquisitivo_id?: number | null;
    /** Já lançada no Questor pelo DP: só registra no Núcleo (sem POST ao Questor). */
    ja_no_questor?: boolean;
  }
): Promise<{ erro?: string; questor?: ResultadoQuestor }> {
  const sb = admin();
  if (!sb) return { erro: "Banco indisponível." };
  if (!papel.programa) return { erro: "Só o líder do setor ou o controle de férias podem programar." };

  const { data: pessoa } = await sb.from("pessoas_perfil")
    .select("id,nome,setor,email").eq("id", campos.pessoa_id).maybeSingle();
  if (!pessoa) return { erro: "Pessoa não encontrada." };
  if (!papel.todos && pessoa.setor !== papel.perfil?.setor) return { erro: "Você só pode programar férias do seu setor." };

  const periodos = (campos.periodos ?? []).filter((p) => p?.inicio && p?.fim);
  if (periodos.length === 0) return { erro: "Informe ao menos um período." };
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (periodos.some((p) => !re.test(p.inicio) || !re.test(p.fim))) return { erro: "Datas inválidas." };
  if (periodos.some((p) => p.fim < p.inicio)) return { erro: "A data final não pode ser anterior à inicial." };
  if (periodos.length > 3) return { erro: "No máximo três períodos (CLT art. 134)." };
  const ordenados = [...periodos].sort((a, b) => a.inicio.localeCompare(b.inicio));
  if (ordenados.some((p, i) => i > 0 && p.inicio <= ordenados[i - 1].fim)) return { erro: "Os períodos se sobrepõem." };
  if (periodos.some((p) => p.dias_abono != null && (p.dias_abono < 0 || p.dias_abono > 10))) return { erro: "Abono pecuniário: de 0 a 10 dias." };
  // Mesmo início já registrado para a pessoa: evita duplicar.
  const { data: jaTem } = await sb.from("ferias_periodos")
    .select("inicio,ferias_solicitacoes!inner(pessoa_id,status)")
    .eq("ferias_solicitacoes.pessoa_id", pessoa.id).in("ferias_solicitacoes.status", ["pendente", "aprovada"])
    .in("inicio", periodos.map((p) => p.inicio));
  if ((jaTem ?? []).length > 0) return { erro: `Já há férias de ${pessoa.nome} começando em ${(jaTem ?? []).map((x) => x.inicio.split("-").reverse().join("/")).join(", ")}.` };

  const origem = papel.controle ? "rh" : "lider";
  const agora = new Date().toISOString();
  const { data: sol, error } = await sb.from("ferias_solicitacoes").insert({
    pessoa_id: pessoa.id,
    solicitante: (pessoa.email ?? papel.email).toLowerCase(),
    setor: pessoa.setor,
    observacao: campos.observacao || null,
    status: "aprovada",
    aprovador: papel.email,
    avaliado_em: agora,
    origem,
    programado_por: papel.email,
    aquisitivo_id: campos.aquisitivo_id ?? null,
    lancada_questor: !!campos.ja_no_questor,
  }).select("id").single();
  if (error || !sol) return { erro: error?.message ?? "Falha ao salvar." };

  const { error: e2 } = await sb.from("ferias_periodos").insert(
    periodos.map((p) => ({ solicitacao_id: sol.id, inicio: p.inicio, fim: p.fim, dias_abono: p.dias_abono || null }))
  );
  if (e2) {
    await sb.from("ferias_solicitacoes").delete().eq("id", sol.id);
    return { erro: e2.message };
  }

  await sb.from("eventos_agenda").insert(periodos.map((p) => ({
    tipo: "ferias", titulo: `Férias: ${pessoa.nome}`, pessoa_id: pessoa.id,
    inicio: p.inicio, fim: p.fim, detalhe: pessoa.setor, origem: `ferias:${sol.id}`,
  })));

  if (pessoa.email) {
    const resumo = formatarPeriodos(periodos);
    const quem = papel.perfil?.nome ?? papel.email;
    const link = `${BASE}/m/pessoas/ferias`;
    await enviarEmail(pessoa.email, "Suas férias foram programadas", layoutEmail(
      "Suas férias foram programadas",
      `<p>Olá, ${pessoa.nome}.</p><p>${quem} programou suas férias: <strong>${resumo}</strong>.</p>
       ${campos.observacao ? `<p><strong>Observação:</strong> ${campos.observacao}</p>` : ""}
       <p>O período já aparece na agenda do escritório. Se algo não bate com o combinado, fale com seu líder.</p>`,
      { texto: "Ver minhas férias", url: link }
    ));
    await notificarTeams(pessoa.email, "Suas férias foram programadas", `${quem} programou suas férias: ${resumo}.`, link);
  }
  if (!papel.email.startsWith("marcio@")) {
    await avisarControle(`${papel.perfil?.nome ?? papel.email} programou as férias de ${pessoa.nome} (${pessoa.setor}): ${formatarPeriodos(periodos)}.`, "Férias programadas");
  }
  // Leva para a programação de férias do Questor (não desfaz se falhar).
  if (campos.ja_no_questor) return {};
  return { questor: await enviarFeriasAoQuestor(sol.id, papel.email) };
}


/** Cadastro manual do Márcio (cria ou atualiza pelo início do aquisitivo). */
export async function salvarAquisitivo(
  papel: Papel,
  c: { pessoa_id: number; inicio_aquisitivo: string; fim_aquisitivo: string; limite_gozo?: string | null; saldo?: number | null; observacao?: string | null }
): Promise<string | null> {
  const sb = admin();
  if (!sb) return "Banco indisponível.";
  if (!papel.controle) return "Só o controle de férias (Márcio) cadastra períodos aquisitivos.";
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (!re.test(c.inicio_aquisitivo ?? "") || !re.test(c.fim_aquisitivo ?? "")) return "Informe o período aquisitivo completo.";
  if (c.fim_aquisitivo < c.inicio_aquisitivo) return "O fim do aquisitivo não pode ser antes do início.";
  const limite = c.limite_gozo && re.test(c.limite_gozo) ? c.limite_gozo : limiteSugerido(c.fim_aquisitivo);
  const { error } = await sb.from("ferias_aquisitivos").upsert({
    pessoa_id: c.pessoa_id, inicio_aquisitivo: c.inicio_aquisitivo, fim_aquisitivo: c.fim_aquisitivo,
    limite_gozo: limite, saldo: c.saldo ?? null, observacao: c.observacao || null,
    origem: "manual", atualizado_por: papel.email, atualizado_em: new Date().toISOString(),
  }, { onConflict: "pessoa_id,codigoempresa,inicio_aquisitivo" });
  return error?.message ?? null;
}

export async function excluirAquisitivo(papel: Papel, id: number): Promise<string | null> {
  const sb = admin();
  if (!sb) return "Banco indisponível.";
  if (!papel.controle) return "Só o controle de férias (Márcio) altera períodos aquisitivos.";
  const { error } = await sb.from("ferias_aquisitivos").delete().eq("id", id);
  return error?.message ?? null;
}

/**
 * Importa do Questor os períodos aquisitivos abertos das três empresas do grupo
 * (PHD Contábil, PHD Digital, PHD Negócios). O código do funcionário só é
 * único dentro da empresa, então a chave é empresa + início do aquisitivo.
 * O vínculo com o cadastro de Pessoas é pelo nome (casarNomes). Períodos com
 * limite vencido há mais de um ano ficam de fora: no Questor costumam ser
 * saldo antigo não baixado (sócios), e encheriam a tela de vermelho.
 */
export async function importarDoQuestor(papel: Papel) {
  const sb = admin();
  if (!sb) throw new Error("Banco indisponível.");
  if (!papel.controle) throw new Error("Só o controle de férias (Márcio) importa do Questor.");

  const respostas = await Promise.all(EMPRESAS_PHD.map((e) => getFeriasAVencer({ cnpj: e.raiz })));
  const dados = respostas.flatMap((r) => r.dados ?? [])
    .filter((d) => !SOCIOS_SEM_FERIAS.nomesQuestor.includes(d.nomefunc));
  const { data: todas } = await sb.from("pessoas_perfil")
    .select("id,nome,email").eq("ativo", true).neq("modelo", true);
  const pessoas = (todas ?? []).filter((p) => !SOCIOS_SEM_FERIAS.emails.includes(String(p.email ?? "").toLowerCase()));
  const vinculo = casarNomes(pessoas ?? [], dados.map((d) => d.nomefunc));
  const pessoaDoNome = new Map([...vinculo.entries()].map(([id, nome]) => [nome, id]));
  const umAnoAtras = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);

  let importados = 0;
  const semVinculo = new Set<string>();
  const antigos = new Set<string>();
  for (const l of dados) {
    const pessoaId = pessoaDoNome.get(l.nomefunc);
    if (!pessoaId) { semVinculo.add(l.nomefunc); continue; }
    if (l.limite_sem_dobra < umAnoAtras) { antigos.add(l.nomefunc); continue; }
    const { error } = await sb.from("ferias_aquisitivos").upsert({
      pessoa_id: pessoaId, codigoempresa: l.codigoempresa, codigofunc: l.codigofunccontr,
      inicio_aquisitivo: l.inicio_aquisitivo, fim_aquisitivo: l.fim_aquisitivo,
      limite_gozo: l.limite_sem_dobra, saldo: l.saldo, origem: "questor",
      atualizado_por: `questor (${papel.email})`, atualizado_em: new Date().toISOString(),
    }, { onConflict: "pessoa_id,codigoempresa,inicio_aquisitivo" });
    if (!error) importados++;
  }
  const semPeriodo = (pessoas ?? []).filter((p) => !vinculo.has(p.id)).map((p) => p.nome);
  return {
    dataBase: respostas[0]?.data_base ?? new Date().toISOString().slice(0, 10),
    lidos: dados.length, importados,
    semVinculo: [...semVinculo], antigos: [...antigos], semPeriodo,
  };
}

/**
 * Lê no Questor (só GET /rh/ferias/funcionario) as férias já lançadas — recibos
 * de gozo e programações — de cada funcionário vinculado e registra no Núcleo
 * como programadas (origem 'questor', lancada_questor), sem duplicar o que o
 * Núcleo já tem. Atualiza também o saldo dos períodos aquisitivos (saldo 0 =
 * quitado). Não envia nada ao Questor nem avisa ninguém.
 */
export async function sincronizarFeriasDoQuestor(papel: Papel) {
  const sb = admin();
  if (!sb) throw new Error("Banco indisponível.");
  if (!papel.programa) throw new Error("Sem acesso.");

  const { data: aqs } = await sb.from("ferias_aquisitivos")
    .select("id,pessoa_id,codigoempresa,codigofunc,inicio_aquisitivo,saldo")
    .not("codigofunc", "is", null).not("codigoempresa", "is", null);
  const funcs = new Map<string, { pessoa_id: number; codigoempresa: number; codigofunc: number; aqs: { id: number; inicio: string }[] }>();
  for (const a of aqs ?? []) {
    const k = `${a.pessoa_id}-${a.codigoempresa}-${a.codigofunc}`;
    const f = funcs.get(k) ?? { pessoa_id: a.pessoa_id, codigoempresa: a.codigoempresa, codigofunc: a.codigofunc, aqs: [] as { id: number; inicio: string }[] };
    f.aqs.push({ id: a.id, inicio: a.inicio_aquisitivo });
    funcs.set(k, f);
  }
  const { data: pessoas } = await sb.from("pessoas_perfil").select("id,nome,setor,email").in("id", [...new Set([...funcs.values()].map((f) => f.pessoa_id))]);
  const pessoaDe = new Map((pessoas ?? []).map((p) => [p.id, p]));
  const hoje = new Date().toISOString().slice(0, 10);
  const agora = new Date().toISOString();

  let importadas = 0, saldos = 0;
  const falhas: string[] = [];
  const nomes = new Set<string>();
  const lista = [...funcs.values()];
  // Poucos por vez para não sobrecarregar a API do Questor.
  for (let i = 0; i < lista.length; i += 5) {
    await Promise.all(lista.slice(i, i + 5).map(async (f) => {
      const pessoa = pessoaDe.get(f.pessoa_id);
      if (!pessoa) return;
      let r;
      try { r = await getFeriasFuncionario(f.codigoempresa, f.codigofunc); }
      catch (e) { falhas.push(`${pessoa.nome}: ${e instanceof Error ? e.message : "erro"}`); return; }

      // Saldo dos períodos que o Núcleo acompanha.
      for (const a of f.aqs) {
        const per = (r.periodos ?? []).find((x) => x.datainicial === a.inicio);
        if (!per) continue;
        const { error } = await sb.from("ferias_aquisitivos")
          .update({ saldo: Number(per.saldo), questor_sincronizado_em: agora }).eq("id", a.id);
        if (!error) saldos++;
      }

      const itens = feriasLancadasNoQuestor(f.codigoempresa, f.codigofunc, r, f.aqs.map((a) => a.inicio), hoje);
      if (itens.length === 0) return;
      const { data: existentes } = await sb.from("ferias_periodos")
        .select("inicio,questor_ref,ferias_solicitacoes!inner(pessoa_id,status)")
        .eq("ferias_solicitacoes.pessoa_id", f.pessoa_id).in("ferias_solicitacoes.status", ["pendente", "aprovada"]);
      for (const it of semDuplicar(itens, existentes ?? [])) {
        const aq = f.aqs.find((a) => a.inicio === it.aquisitivoInicio);
        const { data: sol, error } = await sb.from("ferias_solicitacoes").insert({
          pessoa_id: f.pessoa_id, solicitante: String(pessoa.email ?? papel.email).toLowerCase(), setor: pessoa.setor,
          observacao: it.tipo === "recibo" ? "Lançada no Questor (recibo calculado pelo DP)" : "Lançada no Questor (programação)",
          status: "aprovada", aprovador: "questor", avaliado_em: agora, origem: "questor",
          programado_por: `questor (${papel.email})`, aquisitivo_id: aq?.id ?? null, lancada_questor: true,
        }).select("id").single();
        if (error || !sol) { falhas.push(`${pessoa.nome}: ${error?.message ?? "falha ao gravar"}`); continue; }
        const { error: e2 } = await sb.from("ferias_periodos").insert({
          solicitacao_id: sol.id, inicio: it.inicio, fim: it.fim, dias_abono: it.dias_abono || null,
          questor_ref: it.ref, questor_codigoempresa: f.codigoempresa, questor_data_pagamento: it.data_pagamento,
        });
        if (e2) { await sb.from("ferias_solicitacoes").delete().eq("id", sol.id); falhas.push(`${pessoa.nome}: ${e2.message}`); continue; }
        if (it.fim >= hoje) {
          await sb.from("eventos_agenda").insert({
            tipo: "ferias", titulo: `Férias: ${pessoa.nome}`, pessoa_id: f.pessoa_id,
            inicio: it.inicio, fim: it.fim, detalhe: pessoa.setor, origem: `ferias:${sol.id}`,
          });
        }
        importadas++; nomes.add(pessoa.nome);
      }
    }));
  }
  return { funcionarios: lista.length, importadas, saldos, pessoas: [...nomes].sort(), falhas };
}

/** Avisa o controle de férias (Márcio) no Teams quando férias são aprovadas ou programadas. */
export async function avisarControle(texto: string, titulo = "Férias aprovadas") {
  const link = `${BASE}/m/pessoas/ferias`;
  for (const email of CONTROLE_FERIAS.filter((e) => e.startsWith("marcio@"))) {
    await notificarTeams(email, titulo, texto, link);
  }
}
