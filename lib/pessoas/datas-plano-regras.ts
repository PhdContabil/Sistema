// Pessoas › Datas e campanhas (Etapa 2): regras puras do plano, do convite e dos lembretes.
// Sem banco e sem rede: tudo aqui se testa com datas "AAAA-MM-DD".
//
//   node --experimental-strip-types --test lib/pessoas/datas-plano.test.ts

export type StatusTarefa = "a_fazer" | "em_andamento" | "feita";
export type Confirmacao = "aceito" | "ajuda";

export const STATUS_TAREFA: Record<StatusTarefa, string> = { a_fazer: "a fazer", em_andamento: "em andamento", feita: "feita" };
export const CONFIRMACAO: Record<Confirmacao, string> = { aceito: "Aceitou", ajuda: "Precisa de ajuda" };

const MS_DIA = 86_400_000;
/** Dias de `de` até `ate` (negativo se `ate` já passou). */
export const diasEntre = (de: string, ate: string): number =>
  Math.round((Date.parse(`${ate}T12:00:00Z`) - Date.parse(`${de}T12:00:00Z`)) / MS_DIA);

// ---------------------------------------------------------------- cores do folder

export interface TemaData { c1: string; c2: string; emoji: string; texto: string }

const BRANCO = "#ffffff";
/** Palavra no título (sem acento, minúscula) → cores e emoji do folder. A primeira que combinar vale. */
const TEMAS: { chaves: string[]; tema: TemaData }[] = [
  { chaves: ["outubro rosa"], tema: { c1: "#ec4899", c2: "#be185d", emoji: "🎀", texto: BRANCO } },
  { chaves: ["novembro azul"], tema: { c1: "#1d4ed8", c2: "#0ea5e9", emoji: "💙", texto: BRANCO } },
  { chaves: ["setembro amarelo"], tema: { c1: "#facc15", c2: "#f59e0b", emoji: "💛", texto: "#3a2600" } },
  { chaves: ["mulher"], tema: { c1: "#be185d", c2: "#7e22ce", emoji: "💜", texto: BRANCO } },
  { chaves: ["pascoa"], tema: { c1: "#78350f", c2: "#d97706", emoji: "🐰", texto: BRANCO } },
  { chaves: ["contabilista"], tema: { c1: "#0f766e", c2: "#1d4ed8", emoji: "📊", texto: BRANCO } },
  { chaves: ["trabalhador"], tema: { c1: "#b91c1c", c2: "#ea580c", emoji: "🛠️", texto: BRANCO } },
  { chaves: ["maes"], tema: { c1: "#db2777", c2: "#f472b6", emoji: "🌷", texto: BRANCO } },
  { chaves: ["pais"], tema: { c1: "#1d4ed8", c2: "#0f172a", emoji: "👔", texto: BRANCO } },
  { chaves: ["contador"], tema: { c1: "#4338ca", c2: "#1d4ed8", emoji: "🧮", texto: BRANCO } },
  { chaves: ["crianca"], tema: { c1: "#f97316", c2: "#eab308", emoji: "🎈", texto: BRANCO } },
  { chaves: ["consciencia negra"], tema: { c1: "#1f2937", c2: "#b45309", emoji: "✊", texto: BRANCO } },
  { chaves: ["junina", "sao joao"], tema: { c1: "#ea580c", c2: "#b91c1c", emoji: "🎪", texto: BRANCO } },
  { chaves: ["aniversario phd", "aniversario da phd"], tema: { c1: "#b45309", c2: "#eab308", emoji: "🎂", texto: BRANCO } },
  { chaves: ["1o semestre", "1º semestre", "semestre"], tema: { c1: "#0891b2", c2: "#2563eb", emoji: "🥂", texto: BRANCO } },
  { chaves: ["fim de ano", "natal", "confraternizacao"], tema: { c1: "#b91c1c", c2: "#15803d", emoji: "🎄", texto: BRANCO } },
];
const PADRAO: TemaData = { c1: "#16a34a", c2: "#0f766e", emoji: "📅", texto: BRANCO };

const semAcento = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();

/** Escurece um "#rrggbb" misturando com preto (0 a 1). */
function escurecer(hex: string, quanto: number): string {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return hex;
  const n = parseInt(m[1], 16);
  const f = (v: number) => Math.max(0, Math.round(v * (1 - quanto))).toString(16).padStart(2, "0");
  return `#${f((n >> 16) & 255)}${f((n >> 8) & 255)}${f(n & 255)}`;
}

/** Cores do folder do convite: pelo nome da data; se não houver, pela cor cadastrada; senão o verde padrão. */
export function temaDaData(titulo: string, cor: string | null): TemaData {
  const t = semAcento(titulo);
  for (const x of TEMAS) if (x.chaves.some((c) => t.includes(semAcento(c)))) return x.tema;
  if (cor && /^#[0-9a-f]{6}$/i.test(cor)) return { c1: cor, c2: escurecer(cor, 0.35), emoji: "📅", texto: BRANCO };
  return PADRAO;
}

// ---------------------------------------------------------------- convite

/**
 * O convite automático sai quando falta `dias` dias (ou menos) para a data, uma vez só,
 * e somente se a gestão ligou o automático nesta data. Depois que a data passou, não sai mais.
 */
export function conviteDevido(p: { auto: boolean; dias: number; dataEvento: string | null; enviadoEm: string | null; hoje: string }): boolean {
  if (!p.auto || p.enviadoEm || !p.dataEvento) return false;
  const falta = diasEntre(p.hoje, p.dataEvento);
  return falta >= 0 && falta <= p.dias;
}

/**
 * Lembrete do convite: 7 dias antes do fim do prazo de ideias (ou, sem prazo, da própria data), uma vez só,
 * se o convite já saiu. Fora da janela de 7 dias antes até o último dia, não sai.
 */
export function lembreteConviteDevido(p: { prazoIdeias: string | null; dataEvento: string | null; conviteEnviado: boolean; lembreteEm: string | null; hoje: string }): boolean {
  if (!p.conviteEnviado || p.lembreteEm) return false;
  const referencia = p.prazoIdeias ?? p.dataEvento;
  if (!referencia) return false;
  const falta = diasEntre(p.hoje, referencia);
  return falta >= 0 && falta <= 7;
}

// ---------------------------------------------------------------- tarefas

/** Confirmação pendente: avisa o responsável 3 dias antes do prazo (e só se o aviso à comissão já saiu). */
export function tarefaPrecisaLembrete(p: { prazo: string | null; confirmacao: Confirmacao | null; status: StatusTarefa; lembreteEm: string | null; avisoEnviado: boolean; hoje: string }): boolean {
  if (!p.avisoEnviado || p.confirmacao || p.lembreteEm || p.status === "feita" || !p.prazo) return false;
  const falta = diasEntre(p.hoje, p.prazo);
  return falta >= 0 && falta <= 3;
}

/** "R$ 1.234,50". */
export const reais = (v: number): string => `R$ ${v.toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

/** Lê "1.234,50", "1234,5" ou "1234.5". Devolve null se não for um valor válido (>= 0). */
export function lerValor(texto: unknown): number | null {
  const s = String(texto ?? "").trim().replace(/^R\$\s*/i, "");
  if (!s) return null;
  const limpo = s.includes(",") ? s.replace(/\./g, "").replace(",", ".") : s;
  const v = Number(limpo);
  return Number.isFinite(v) && v >= 0 && v <= 100_000_000 ? Math.round(v * 100) / 100 : null;
}
