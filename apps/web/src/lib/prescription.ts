import type { PlanExercise, PlanPhase, Technique } from "@workout/shared";

/** A prescricao em texto curto, igual na tela do plano e na do treino. */

export const TECHNIQUE_META: Record<
  Technique,
  { label: string; comoFazer: string }
> = {
  DROP_SET: {
    label: "Drop set",
    comoFazer: "Chegue à falha, tire 20 a 25% da carga e vá à falha de novo.",
  },
  REST_PAUSE: {
    label: "Rest-pause",
    comoFazer: "Chegue à falha, respire de 15 a 20 s e retome com a mesma carga.",
  },
  PARTIALS: {
    label: "Parciais",
    comoFazer:
      "Depois da última repetição completa, siga com parciais na parte alongada.",
  },
};

/** "90 s", "2 min", "2–3 min", "60–90 s". */
export function formatRest(minSec: number, maxSec: number | null): string {
  const pontas = maxSec !== null && maxSec > minSec ? [minSec, maxSec] : [minSec];
  const emMinutos = pontas.every((s) => s >= 120 && s % 60 === 0);
  const valores = pontas.map((s) => (emMinutos ? s / 60 : s)).join("–");
  return `${valores} ${emMinutos ? "min" : "s"}`;
}

/** "1–2 sobrando", "até a falha"; null quando o plano nao diz. */
export function formatRir(
  min: number | null,
  max: number | null,
): string | null {
  if (min === null || max === null) return null;
  if (max === 0) return "até a falha";
  return `${min === max ? max : `${min}–${max}`} sobrando`;
}

export function formatReps(
  pe: Pick<PlanExercise, "repScheme" | "perSide">,
): string {
  return `${pe.repScheme.replace("-", "–")}${pe.perSide ? " por lado" : ""}`;
}

/** Nome no plano, ou o da biblioteca. */
export function exerciseName(
  pe: Pick<PlanExercise, "label" | "exercise">,
): string {
  return pe.label ?? pe.exercise.name;
}

/** "Drop set na última série" / "Drop set em todas as séries". */
export function techniqueLabel(
  pe: Pick<PlanExercise, "technique" | "techniqueScope">,
): string | null {
  if (!pe.technique) return null;
  const onde =
    pe.techniqueScope === "ALL" ? "em todas as séries" : "na última série";
  return `${TECHNIQUE_META[pe.technique].label} ${onde}`;
}

/**
 * Carga sugerida pra proxima queda: ~22% a menos no drop set (o meio da faixa de
 * 20 a 25%), a mesma carga no rest-pause. Arredonda de meio em meio quilo.
 */
export function suggestedDropWeight(
  technique: Technique,
  previousKg: number | null,
): number | null {
  if (previousKg === null) return null;
  if (technique !== "DROP_SET") return previousKg;
  return Math.round(previousKg * 0.78 * 2) / 2;
}

export function formatWeeks(
  phase: Pick<PlanPhase, "startWeek" | "endWeek">,
): string {
  return phase.startWeek === phase.endWeek
    ? `Semana ${phase.startWeek}`
    : `Semanas ${phase.startWeek} a ${phase.endWeek}`;
}

/** O ajuste da fase em palavras; vazio = treino completo. */
export function describePhase(
  phase: PlanPhase,
  dayName: (order: number) => string | undefined,
): string[] {
  const partes: string[] = [];
  if (phase.setsPercent < 100) partes.push(`${phase.setsPercent}% das séries`);
  if (phase.setDelta !== 0) {
    const n = Math.abs(phase.setDelta);
    const dias = phase.setDeltaDays.map(dayName).filter(Boolean).join(", ");
    partes.push(
      `${n} série${n > 1 ? "s" : ""} a ${phase.setDelta > 0 ? "mais" : "menos"} por exercício${dias ? ` (${dias})` : ""}`,
    );
  }
  const rir = formatRir(phase.rir, phase.rir);
  if (rir) partes.push(rir);
  if (phase.skipTechniques) partes.push("sem técnicas avançadas");
  return partes;
}
