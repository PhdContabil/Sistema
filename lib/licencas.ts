// Paralegal · Painel de Licenças — leitura do banco. SERVIDOR (service role).
// Somente leitura: a planilha é a fonte e os textos são mantidos como vieram.

import { db } from "./serpro/servidor";

export interface LicencaEmpresa {
  id: number;
  aba: "todas" | "medicos";
  cod_empresa: number;
  filial: number;
  empresa: string;
  cnpj: string | null;
  municipio: string | null;
  uf: string | null;
  cnae: string | null;
  visa: string | null;
  cli: string | null;
  municipal: string | null;
  conselho: string | null;
  inscricao: string | null;
  observacoes: string | null;
  atividade: string | null;
  tipo_atividade: string | null;
  estabelecimento: string | null;
  ordem: number;
  atualizado_em: string;
}

export interface ConselhoCnae { cnae: string; conselho: string }

const COLUNAS = "id, aba, cod_empresa, filial, empresa, cnpj, municipio, uf, cnae, visa, cli, municipal, conselho, inscricao, observacoes, atividade, tipo_atividade, estabelecimento, ordem, atualizado_em";

export async function listarLicencas(): Promise<{ empresas: LicencaEmpresa[]; conselhos: ConselhoCnae[]; atualizadoEm: string | null }> {
  const cli = db();
  const empresas: LicencaEmpresa[] = [];
  // O PostgREST devolve no máximo 1000 linhas por chamada: pagina.
  for (let de = 0; ; de += 1000) {
    const { data, error } = await cli.from("licencas_empresas").select(COLUNAS)
      .order("aba").order("ordem").range(de, de + 999);
    if (error) throw new Error(error.message);
    empresas.push(...(data as unknown as LicencaEmpresa[]));
    if (!data || data.length < 1000) break;
  }
  const { data: cons, error: e2 } = await cli.from("licencas_cnae_conselho").select("cnae, conselho").order("ordem");
  if (e2) throw new Error(e2.message);
  const atualizadoEm = empresas.reduce<string | null>((m, e) => (!m || e.atualizado_em > m ? e.atualizado_em : m), null);
  return { empresas, conselhos: (cons ?? []) as ConselhoCnae[], atualizadoEm };
}
