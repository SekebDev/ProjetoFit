import { z } from "zod";
import { ExerciseSchema } from "./exercise";

export const PLAN_SOURCES = ["MANUAL", "AI"] as const;

/** Limites de sanidade — evitam payloads absurdos e travam a UI num range util. */
export const MAX_DAYS_PER_PLAN = 7;
export const MAX_EXERCISES_PER_DAY = 20;
export const MAX_SETS = 20;
export const MAX_REST_SEC = 600;
/** Repeticoes sobrando (RIR): 0 = falha. Acima de 5 a estimativa nao diz nada. */
export const MAX_RIR = 5;
export const MAX_PHASES = 12;
export const MAX_WEEK = 52;
export const MAX_PLAN_NOTES = 4000;
/** Uma letra por bi-set; com 20 exercicios por dia cabem no maximo 10. */
export const SUPERSET_GROUPS = ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"] as const;

/**
 * Tecnica aplicada na serie. Todas alongam a serie DEPOIS da falha, entao a
 * primeira parte (carga x reps) continua comparavel com uma serie comum: e ela
 * que conta pra recorde e pra "ultima carga".
 */
export const TECHNIQUES = ["DROP_SET", "REST_PAUSE", "PARTIALS"] as const;
export type Technique = (typeof TECHNIQUES)[number];

/** Em quais series a tecnica entra: so na ultima, ou em todas. */
export const TECHNIQUE_SCOPES = ["LAST", "ALL"] as const;
export type TechniqueScope = (typeof TECHNIQUE_SCOPES)[number];

/** "8" ou "8-12". */
const REP_SCHEME_RE = /^\d{1,2}(-\d{1,2})?$/;

// ---------- entrada (POST/PUT /plans) ----------

const RirSchema = z.number().int().min(0).max(MAX_RIR).nullable().default(null);

// Os campos com `.default` podem faltar no body: o app instalado (PWA) e a API
// nao atualizam no mesmo instante, e um cliente antigo nao conhece estes campos.
export const PlanExerciseInputSchema = z
  .object({
    exerciseId: z.string().min(1),
    /** Nome no plano, quando o da biblioteca nao descreve a variacao. */
    label: z.string().min(1).max(80).nullable().default(null),
    sets: z.number().int().min(1).max(MAX_SETS),
    repScheme: z
      .string()
      .regex(REP_SCHEME_RE, 'Use "8" ou um intervalo como "8-12"'),
    /** As reps valem por lado (bulgaro, remada unilateral). */
    perSide: z.boolean().default(false),
    rirMin: RirSchema,
    rirMax: RirSchema,
    restSec: z.number().int().min(0).max(MAX_REST_SEC),
    /** Teto do descanso em faixa ("2 a 3 min"); null = descanso fixo. */
    restMaxSec: z
      .number()
      .int()
      .min(0)
      .max(MAX_REST_SEC)
      .nullable()
      .default(null),
    /** Exercicios vizinhos com a mesma letra formam um bi-set (ou tri-set). */
    supersetGroup: z.enum(SUPERSET_GROUPS).nullable().default(null),
    technique: z.enum(TECHNIQUES).nullable().default(null),
    techniqueScope: z.enum(TECHNIQUE_SCOPES).default("LAST"),
    optional: z.boolean().default(false),
    notes: z.string().max(500).nullable(),
  })
  .refine((e) => e.restMaxSec === null || e.restMaxSec >= e.restSec, {
    path: ["restMaxSec"],
    message: "O descanso máximo não pode ser menor que o mínimo",
  })
  .refine((e) => (e.rirMin === null) === (e.rirMax === null), {
    path: ["rirMin"],
    message: "Preencha as duas pontas das repetições sobrando",
  })
  .refine(
    (e) => e.rirMin === null || e.rirMax === null || e.rirMin <= e.rirMax,
    {
      path: ["rirMin"],
      message: "As repetições sobrando vão do menor para o maior",
    },
  );
// z.input, nao z.infer: quem monta o body pode omitir o que tem default.
export type PlanExerciseInput = z.input<typeof PlanExerciseInputSchema>;

/**
 * Um bi-set so existe com dois ou mais exercicios seguidos. Letra sozinha, ou a
 * mesma letra partida em dois pontos do dia, deixaria a tela de treino esperando
 * um par que nao vem.
 */
export function supersetProblem(
  exercises: readonly { supersetGroup?: string | null }[],
): string | null {
  const vistos = new Set<string>();
  for (const bloco of groupSupersets(exercises)) {
    if (bloco.group === null) continue;
    if (vistos.has(bloco.group)) {
      return `Os exercícios do bi-set ${bloco.group} precisam ficar em sequência`;
    }
    if (bloco.items.length < 2) {
      return `O bi-set ${bloco.group} precisa de pelo menos 2 exercícios`;
    }
    vistos.add(bloco.group);
  }
  return null;
}

export interface SupersetBlock<T> {
  /** null = exercicio solto. */
  group: string | null;
  items: T[];
}

/** Junta exercicios vizinhos de mesma letra; os soltos viram blocos de um. */
export function groupSupersets<T extends { supersetGroup?: string | null }>(
  exercises: readonly T[],
): SupersetBlock<T>[] {
  const blocos: SupersetBlock<T>[] = [];
  for (const ex of exercises) {
    const group = ex.supersetGroup ?? null;
    const ultimo = blocos[blocos.length - 1];
    if (group !== null && ultimo?.group === group) {
      ultimo.items.push(ex);
    } else {
      blocos.push({ group, items: [ex] });
    }
  }
  return blocos;
}

export const PlanDayInputSchema = z.object({
  name: z.string().min(1).max(60),
  focus: z.string().max(60).nullable(),
  // Dia da semana agendado (ISO 1=segunda .. 7=domingo), ou null = sem dia fixo.
  weekday: z.number().int().min(1).max(7).nullable(),
  exercises: z
    .array(PlanExerciseInputSchema)
    .min(1)
    .max(MAX_EXERCISES_PER_DAY)
    .superRefine((exercises, ctx) => {
      const message = supersetProblem(exercises);
      if (message) ctx.addIssue({ code: "custom", message });
    }),
});
export type PlanDayInput = z.input<typeof PlanDayInputSchema>;

/**
 * Fase do plano: um trecho de semanas em que a prescricao muda (entrada
 * gradual, semana leve). Guarda o AJUSTE, nao uma segunda copia do treino —
 * assim editar um exercicio vale pra todas as fases de uma vez.
 */
export const PlanPhaseSchema = z
  .object({
    name: z.string().min(1).max(60),
    startWeek: z.number().int().min(1).max(MAX_WEEK),
    endWeek: z.number().int().min(1).max(MAX_WEEK),
    /** Percentual das series do plano (50 = metade, arredondando pra cima). */
    setsPercent: z.number().int().min(10).max(100),
    /** Soma ou tira series de cada exercicio, depois do percentual. */
    setDelta: z.number().int().min(-5).max(5),
    /** Dias (pelo `order`) em que o setDelta vale; vazio = todos. */
    setDeltaDays: z.array(z.number().int().min(0).max(MAX_DAYS_PER_PLAN - 1)),
    /** Repeticoes sobrando em todas as series; null = as de cada exercicio. */
    rir: z.number().int().min(0).max(MAX_RIR).nullable(),
    /** Sem drop set, rest-pause nem parciais nesta fase. */
    skipTechniques: z.boolean(),
    notes: z.string().max(500).nullable(),
  })
  .refine((f) => f.endWeek >= f.startWeek, {
    path: ["endWeek"],
    message: "A fase termina antes de começar",
  });
export type PlanPhase = z.infer<typeof PlanPhaseSchema>;

/** "AAAA-MM-DD": um dia do calendario, sem hora nem fuso. */
const DateOnlySchema = z.iso.date();

// `order` nao entra no input de proposito: e derivado do indice do array no
// servidor. Confiar no cliente aqui abriria espaco pra ordens duplicadas.
export const CreatePlanSchema = z.object({
  name: z.string().min(1).max(80),
  notes: z.string().max(MAX_PLAN_NOTES).nullable(),
  /**
   * Primeiro dia da semana 1. null = comeca quando o plano for ativado.
   * Ausente (cliente antigo) = nao mexe no que ja esta gravado.
   */
  startDate: DateOnlySchema.nullable().optional(),
  phases: z
    .array(PlanPhaseSchema)
    .max(MAX_PHASES)
    .superRefine((phases, ctx) => {
      const ordenadas = [...phases].sort((a, b) => a.startWeek - b.startWeek);
      for (let i = 1; i < ordenadas.length; i++) {
        if (ordenadas[i].startWeek <= ordenadas[i - 1].endWeek) {
          ctx.addIssue({
            code: "custom",
            message: `As fases "${ordenadas[i - 1].name}" e "${ordenadas[i].name}" disputam a mesma semana`,
          });
        }
      }
    })
    .optional(),
  days: z.array(PlanDayInputSchema).min(1).max(MAX_DAYS_PER_PLAN),
});
export type CreatePlanInput = z.input<typeof CreatePlanSchema>;

/** PUT /plans/:id substitui o plano inteiro (dias e exercicios inclusos). */
export const UpdatePlanSchema = CreatePlanSchema;
export type UpdatePlanInput = z.input<typeof UpdatePlanSchema>;

// ---------- saida ----------

export const PlanExerciseSchema = z.object({
  id: z.string(),
  order: z.number().int(),
  label: z.string().nullable(),
  sets: z.number().int(),
  repScheme: z.string(),
  perSide: z.boolean(),
  rirMin: z.number().int().nullable(),
  rirMax: z.number().int().nullable(),
  restSec: z.number().int(),
  restMaxSec: z.number().int().nullable(),
  supersetGroup: z.enum(SUPERSET_GROUPS).nullable(),
  technique: z.enum(TECHNIQUES).nullable(),
  techniqueScope: z.enum(TECHNIQUE_SCOPES),
  optional: z.boolean(),
  notes: z.string().nullable(),
  exercise: ExerciseSchema,
});
export type PlanExercise = z.infer<typeof PlanExerciseSchema>;

export const PlanDaySchema = z.object({
  id: z.string(),
  name: z.string(),
  focus: z.string().nullable(),
  order: z.number().int(),
  // ISO 1=segunda .. 7=domingo, ou null = sem dia agendado.
  weekday: z.number().int().nullable(),
  exercises: z.array(PlanExerciseSchema),
});
export type PlanDay = z.infer<typeof PlanDaySchema>;

/** O calendario do plano: o que a tela precisa pra saber em que fase esta. */
export const PlanProgramSchema = z.object({
  startDate: z.string().nullable(),
  phases: z.array(PlanPhaseSchema),
});
export type PlanProgram = z.infer<typeof PlanProgramSchema>;

export const PlanSchema = PlanProgramSchema.extend({
  id: z.string(),
  name: z.string(),
  source: z.enum(PLAN_SOURCES),
  notes: z.string().nullable(),
  isActive: z.boolean(),
  createdAt: z.string(),
  days: z.array(PlanDaySchema),
});
export type Plan = z.infer<typeof PlanSchema>;

/**
 * GET /plans/next-workout — o proximo treino sugerido no painel.
 *
 * Compacto de proposito: o painel so precisa saber para onde mandar o usuario
 * (planDayId) e como rotular o card. A tela de treino busca a prescricao inteira
 * sozinha ao abrir /workout/[planDayId].
 */
export const NextWorkoutSchema = z.object({
  planId: z.string(),
  planName: z.string(),
  planDayId: z.string(),
  name: z.string(),
  focus: z.string().nullable(),
  weekday: z.number().int().nullable(),
  /** true = o dia agendado e o de hoje; false = e um treino futuro. */
  isToday: z.boolean(),
});
export type NextWorkout = z.infer<typeof NextWorkoutSchema>;

/** Item da lista GET /plans — sem os dias, so o resumo. */
export const PlanSummarySchema = z.object({
  id: z.string(),
  name: z.string(),
  source: z.enum(PLAN_SOURCES),
  isActive: z.boolean(),
  createdAt: z.string(),
  dayCount: z.number().int(),
});
export type PlanSummary = z.infer<typeof PlanSummarySchema>;

// ---------- semana e fase ----------

const DIA_MS = 86_400_000;

/**
 * A semana do plano (1, 2, 3...) em que `today` cai, ou null sem data de inicio.
 *
 * As duas datas sao "AAAA-MM-DD" no calendario de quem treina. Antes do inicio
 * devolve 1: quem adianta o primeiro treino ja esta treinando a semana 1.
 */
export function planWeek(
  startDate: string | null | undefined,
  today: string,
): number | null {
  if (!startDate) return null;
  const dias = Math.round((Date.parse(today) - Date.parse(startDate)) / DIA_MS);
  return Math.max(1, Math.floor(dias / 7) + 1);
}

export function phaseForWeek(
  phases: readonly PlanPhase[] | null | undefined,
  week: number | null,
): PlanPhase | null {
  if (week === null) return null;
  return (
    phases?.find((f) => week >= f.startWeek && week <= f.endWeek) ?? null
  );
}

/** A prescricao do dia com o ajuste da fase. Nunca zera um exercicio. */
export function applyPhase(day: PlanDay, phase: PlanPhase | null): PlanDay {
  if (!phase) return day;
  const valeDelta =
    phase.setDeltaDays.length === 0 || phase.setDeltaDays.includes(day.order);
  const delta = valeDelta ? phase.setDelta : 0;
  return {
    ...day,
    exercises: day.exercises.map((pe) => ({
      ...pe,
      sets: Math.min(
        MAX_SETS,
        Math.max(1, Math.ceil((pe.sets * phase.setsPercent) / 100) + delta),
      ),
      rirMin: phase.rir ?? pe.rirMin,
      rirMax: phase.rir ?? pe.rirMax,
      technique: phase.skipTechniques ? null : pe.technique,
    })),
  };
}

/** A tecnica desta serie, ou null se ela e uma serie comum. */
export function techniqueForSet(
  pe: Pick<PlanExercise, "technique" | "techniqueScope" | "sets">,
  setNumber: number,
): Technique | null {
  if (!pe.technique) return null;
  return pe.techniqueScope === "ALL" || setNumber === pe.sets
    ? pe.technique
    : null;
}
