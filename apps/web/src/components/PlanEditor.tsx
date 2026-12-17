"use client";

import { ChevronDown, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import {
  CreatePlanSchema,
  MAX_DAYS_PER_PLAN,
  MAX_RIR,
  PlanExerciseInputSchema,
  SUPERSET_GROUPS,
  TECHNIQUES,
  type CreatePlanInput,
  type Exercise,
  type Plan,
  type PlanExercise,
  type PlanExerciseInput,
  type Technique,
  type TechniqueScope,
} from "@workout/shared";
import { ExercisePicker } from "@/components/ExercisePicker";
import {
  PhasesEditor,
  toDraftPhases,
  toPhases,
  type DraftPhase,
} from "@/components/PhasesEditor";
import { MUSCLE_META } from "@/lib/meta";
import { TECHNIQUE_META } from "@/lib/prescription";
import { cn } from "@/lib/utils";

const DEFAULT_SETS = 3;
const DEFAULT_REP_SCHEME = "8-12";

interface DraftExercise {
  key: string;
  exercise: Exercise;
  sets: number;
  repScheme: string;
  restSec: number;
  label: string;
  perSide: boolean;
  rirMin: number | null;
  rirMax: number | null;
  restMaxSec: number | null;
  technique: Technique | null;
  techniqueScope: TechniqueScope;
  optional: boolean;
  notes: string;
  /**
   * Faz bi-set com o exercicio de cima. A letra (A, B...) so nasce ao salvar:
   * pedir a letra aqui deixaria montar um bi-set de um exercicio so.
   */
  comAnterior: boolean;
}

/** Campos que um exercicio recem-adicionado traz vazios. */
const SEM_DETALHES = {
  label: "",
  perSide: false,
  rirMin: null,
  rirMax: null,
  restMaxSec: null,
  technique: null,
  techniqueScope: "LAST",
  optional: false,
  notes: "",
  comAnterior: false,
} satisfies Partial<DraftExercise>;

interface DraftDay {
  key: string;
  name: string;
  focus: string;
  weekday: number | null;
  exercises: DraftExercise[];
}

/** ISO 1=segunda .. 7=domingo, na ordem em que aparecem no seletor. */
const WEEKDAYS: { value: number; label: string }[] = [
  { value: 1, label: "Seg" },
  { value: 2, label: "Ter" },
  { value: 3, label: "Qua" },
  { value: 4, label: "Qui" },
  { value: 5, label: "Sex" },
  { value: 6, label: "Sáb" },
  { value: 7, label: "Dom" },
];

interface Props {
  initial?: Plan | null;
  onSubmit: (input: CreatePlanInput) => void;
  saving: boolean;
  error?: string | null;
  submitLabel: string;
}

/** Chave estavel de lista — indice quebraria o estado ao remover no meio. */
function uid(): string {
  return Math.random().toString(36).slice(2, 10);
}

const CAMPO_LABEL: Record<string, string> = {
  sets: "séries",
  repScheme: "reps",
  restSec: "descanso",
  restMaxSec: "o descanso máximo",
  rirMin: "as repetições sobrando",
  rirMax: "as repetições sobrando",
  label: "o nome no plano",
  notes: "as orientações",
};

/** Exercicios do rascunho -> o que o servidor espera, com as letras dos bi-sets. */
function toExercisesInput(exercises: DraftExercise[]): PlanExerciseInput[] {
  let letra = -1;
  return exercises.map((ex, i) => {
    const junta = i > 0 && ex.comAnterior;
    const puxaOProximo = exercises[i + 1]?.comAnterior ?? false;
    if (!junta && puxaOProximo) letra += 1;
    return {
      exerciseId: ex.exercise.id,
      label: ex.label.trim() || null,
      sets: ex.sets,
      repScheme: ex.repScheme,
      perSide: ex.perSide,
      rirMin: ex.rirMin,
      rirMax: ex.rirMax,
      restSec: ex.restSec,
      restMaxSec: ex.restMaxSec,
      supersetGroup: junta || puxaOProximo ? SUPERSET_GROUPS[letra] : null,
      technique: ex.technique,
      techniqueScope: ex.techniqueScope,
      optional: ex.optional,
      notes: ex.notes.trim() || null,
    };
  });
}

/**
 * Primeiro problema do rascunho, em portugues, ou null se esta tudo certo.
 *
 * Valida com o MESMO schema que o servidor usa: reescrever as regras aqui
 * garantiria que uma hora as duas versoes divergem. Sem isto o submit ia com
 * sets=0 e voltava um "Dados invalidos" que nao dizia qual campo.
 */
function primeiroProblema(
  days: DraftDay[],
  phases: DraftPhase[],
): string | null {
  if (days.some((d) => d.exercises.length === 0)) {
    return "Todo dia precisa de pelo menos um exercício.";
  }
  for (const day of days) {
    const inputs = toExercisesInput(day.exercises);
    for (const [i, ex] of day.exercises.entries()) {
      const res = PlanExerciseInputSchema.safeParse(inputs[i]);
      if (!res.success) {
        const issue = res.error.issues[0];
        const campo = CAMPO_LABEL[String(issue.path[0])] ?? String(issue.path[0]);
        return `${day.name || "Dia"} · ${ex.exercise.name}: confira ${campo}.`;
      }
    }
  }
  const fases = CreatePlanSchema.shape.phases.safeParse(toPhases(phases, days));
  if (!fases.success) {
    const issue = fases.error.issues[0];
    const fase = phases[Number(issue.path[0])];
    return fase
      ? `Fase ${fase.name || "sem nome"}: confira nome, semanas e séries.`
      : issue.message;
  }
  return null;
}

function emptyDay(index: number): DraftDay {
  return {
    key: uid(),
    name: `Dia ${index + 1}`,
    focus: "",
    weekday: null,
    exercises: [],
  };
}

/** Plan (servidor) -> rascunho local. */
function toDraft(plan: Plan): DraftDay[] {
  return plan.days.map((day) => ({
    key: day.id,
    name: day.name,
    focus: day.focus ?? "",
    weekday: day.weekday,
    exercises: day.exercises.map((pe, i) =>
      toDraftExercise(pe, day.exercises[i - 1]),
    ),
  }));
}

function toDraftExercise(
  pe: PlanExercise,
  anterior: PlanExercise | undefined,
): DraftExercise {
  return {
    key: pe.id,
    exercise: pe.exercise,
    sets: pe.sets,
    repScheme: pe.repScheme,
    restSec: pe.restSec,
    label: pe.label ?? "",
    perSide: pe.perSide,
    rirMin: pe.rirMin,
    rirMax: pe.rirMax,
    restMaxSec: pe.restMaxSec,
    technique: pe.technique,
    techniqueScope: pe.techniqueScope,
    optional: pe.optional,
    notes: pe.notes ?? "",
    comAnterior:
      Boolean(pe.supersetGroup) && pe.supersetGroup === anterior?.supersetGroup,
  };
}

/**
 * Tira um exercicio sem colar os vizinhos: se ele abria um bi-set, o seguinte
 * passa a abrir — senao emendaria no exercicio que estava acima do bi-set.
 */
function removeExercise(
  exercises: DraftExercise[],
  key: string,
): DraftExercise[] {
  const i = exercises.findIndex((e) => e.key === key);
  if (i < 0) return exercises;
  const abria = !exercises[i].comAnterior;
  return exercises
    .map((e, j) => (j === i + 1 && abria ? { ...e, comAnterior: false } : e))
    .filter((e) => e.key !== key);
}

export function PlanEditor({
  initial,
  onSubmit,
  saving,
  error,
  submitLabel,
}: Props) {
  const [name, setName] = useState(initial?.name ?? "");
  const [notes, setNotes] = useState(initial?.notes ?? "");
  const [firstDays] = useState<DraftDay[]>(() =>
    initial ? toDraft(initial) : [emptyDay(0)],
  );
  const [days, setDays] = useState<DraftDay[]>(firstDays);
  const [startDate, setStartDate] = useState(initial?.startDate ?? "");
  const [phases, setPhases] = useState<DraftPhase[]>(() =>
    toDraftPhases(initial?.phases ?? [], firstDays),
  );
  // Plano novo abre ja no primeiro dia; edicao comeca tudo fechado pra dar visao geral.
  const [openKey, setOpenKey] = useState<string | null>(
    initial ? null : (firstDays[0]?.key ?? null),
  );
  const [pickerFor, setPickerFor] = useState<string | null>(null);

  const problema = primeiroProblema(days, phases);
  const canSubmit = name.trim().length > 0 && days.length > 0 && !problema;

  function patchDay(key: string, patch: Partial<DraftDay>): void {
    setDays((prev) => prev.map((d) => (d.key === key ? { ...d, ...patch } : d)));
  }

  function addExercise(dayKey: string, exercise: Exercise): void {
    setDays((prev) =>
      prev.map((d) =>
        d.key === dayKey
          ? {
              ...d,
              exercises: [
                ...d.exercises,
                {
                  key: uid(),
                  exercise,
                  sets: DEFAULT_SETS,
                  repScheme: DEFAULT_REP_SCHEME,
                  // O descanso ja vem calibrado por exercicio, vindo do seed.
                  restSec: exercise.defaultRestSec,
                  ...SEM_DETALHES,
                },
              ],
            }
          : d,
      ),
    );
  }

  function patchExercise(
    dayKey: string,
    exKey: string,
    patch: Partial<DraftExercise>,
  ): void {
    setDays((prev) =>
      prev.map((d) =>
        d.key === dayKey
          ? {
              ...d,
              exercises: d.exercises.map((e) =>
                e.key === exKey ? { ...e, ...patch } : e,
              ),
            }
          : d,
      ),
    );
  }

  function handleSubmit(e: React.FormEvent): void {
    e.preventDefault();
    onSubmit({
      name: name.trim(),
      notes: notes.trim() || null,
      startDate: startDate || null,
      phases: toPhases(phases, days),
      days: days.map((d) => ({
        name: d.name.trim(),
        focus: d.focus.trim() || null,
        weekday: d.weekday,
        exercises: toExercisesInput(d.exercises),
      })),
    });
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="space-y-4">
        <Field label="Nome do plano">
          <input
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Push / Pull / Legs"
            className="min-h-11 w-full rounded-md border bg-[var(--surface)] px-3 text-sm text-[var(--text)] placeholder:text-[var(--muted-2)] focus:border-[var(--muted)]"
          />
        </Field>
        <Field label="Observações">
          <textarea
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            rows={2}
            placeholder="Ex.: 4x por semana, deload a cada 6 semanas"
            className="w-full rounded-md border bg-[var(--surface)] px-3 py-2 text-sm text-[var(--text)] placeholder:text-[var(--muted-2)] focus:border-[var(--muted)]"
          />
        </Field>
      </div>

      <div className="space-y-2.5">
        <div className="flex items-baseline justify-between">
          <span className="font-[family-name:var(--font-mono-face)] text-[11px] uppercase tracking-[0.2em] text-[var(--muted)]">
            Dias
          </span>
          <span className="font-[family-name:var(--font-mono-face)] text-xs text-[var(--muted-2)]">
            {days.length}/{MAX_DAYS_PER_PLAN}
          </span>
        </div>

        {days.map((day, index) => (
          <DayCard
            key={day.key}
            day={day}
            index={index}
            open={openKey === day.key}
            onToggle={() => setOpenKey(openKey === day.key ? null : day.key)}
            onPatch={(patch) => patchDay(day.key, patch)}
            onRemove={() =>
              setDays((prev) => prev.filter((d) => d.key !== day.key))
            }
            onAddExercise={() => setPickerFor(day.key)}
            onPatchExercise={(exKey, patch) =>
              patchExercise(day.key, exKey, patch)
            }
            onRemoveExercise={(exKey) =>
              patchDay(day.key, {
                exercises: removeExercise(day.exercises, exKey),
              })
            }
          />
        ))}

        {days.length < MAX_DAYS_PER_PLAN ? (
          <button
            type="button"
            onClick={() =>
              setDays((prev) => {
                const next = emptyDay(prev.length);
                setOpenKey(next.key);
                return [...prev, next];
              })
            }
            className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed text-sm text-[var(--muted)] transition-colors hover:border-[var(--muted-2)] hover:text-[var(--text)]"
          >
            <Plus size={15} aria-hidden />
            Adicionar dia
          </button>
        ) : null}
      </div>

      <PhasesEditor
        startDate={startDate}
        onStartDate={setStartDate}
        phases={phases}
        onPhases={setPhases}
        days={days}
      />

      {error ? (
        <p className="rounded-md border border-[var(--m-chest)]/40 bg-[var(--m-chest)]/10 px-3 py-2 text-sm text-[var(--m-chest)]">
          {error}
        </p>
      ) : null}

      {problema ? (
        <p className="font-[family-name:var(--font-mono-face)] text-xs text-[var(--muted-2)]">
          {problema}
        </p>
      ) : null}

      {/* No mobile o botao gruda logo acima da bottom-tab. */}
      <div className="sticky bottom-[var(--bottom-nav-space)] z-10 -mx-5 border-t bg-[var(--bg)]/95 px-5 py-3 backdrop-blur sm:static sm:mx-0 sm:border-0 sm:bg-transparent sm:px-0 sm:backdrop-blur-none">
        <button
          type="submit"
          disabled={saving || !canSubmit}
          className="min-h-12 w-full rounded-md bg-[var(--chalk)] text-sm font-semibold text-black transition-opacity hover:opacity-90 disabled:opacity-40 sm:w-auto sm:px-6"
        >
          {saving ? "Salvando..." : submitLabel}
        </button>
      </div>

      {/* key por dia: remonta o sheet a cada abertura, entao a busca comeca
          limpa em vez de herdar o filtro da vez anterior. */}
      <ExercisePicker
        key={pickerFor ?? "fechado"}
        open={pickerFor !== null}
        onClose={() => setPickerFor(null)}
        onPick={(exercise) => {
          if (pickerFor) addExercise(pickerFor, exercise);
        }}
      />
    </form>
  );
}

function DayCard({
  day,
  index,
  open,
  onToggle,
  onPatch,
  onRemove,
  onAddExercise,
  onPatchExercise,
  onRemoveExercise,
}: {
  day: DraftDay;
  index: number;
  open: boolean;
  onToggle: () => void;
  onPatch: (patch: Partial<DraftDay>) => void;
  onRemove: () => void;
  onAddExercise: () => void;
  onPatchExercise: (exKey: string, patch: Partial<DraftExercise>) => void;
  onRemoveExercise: (exKey: string) => void;
}) {
  const count = day.exercises.length;
  return (
    <div className="overflow-hidden rounded-lg border bg-[var(--surface)]">
      <div className="flex items-center">
        <button
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          className="flex min-h-14 flex-1 items-center gap-3 px-4 text-left"
        >
          <span className="font-[family-name:var(--font-mono-face)] text-xs text-[var(--muted-2)]">
            {String(index + 1).padStart(2, "0")}
          </span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-semibold">
              {day.name || "Sem nome"}
            </span>
            <span className="block font-[family-name:var(--font-mono-face)] text-[11px] text-[var(--muted-2)]">
              {count === 0
                ? "vazio"
                : `${count} exercício${count > 1 ? "s" : ""}`}
            </span>
          </span>
          <ChevronDown
            size={16}
            aria-hidden
            className={cn(
              "shrink-0 text-[var(--muted-2)] transition-transform",
              open && "rotate-180",
            )}
          />
        </button>
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remover ${day.name}`}
          className="flex size-11 shrink-0 items-center justify-center text-[var(--muted-2)] transition-colors hover:text-[var(--m-chest)]"
        >
          <Trash2 size={15} aria-hidden />
        </button>
      </div>

      {open ? (
        <div className="space-y-3 border-t px-4 py-3">
          <div className="grid grid-cols-2 gap-2">
            <input
              value={day.name}
              onChange={(e) => onPatch({ name: e.target.value })}
              placeholder="Push"
              aria-label="Nome do dia"
              className="min-h-11 rounded-md border bg-[var(--surface-2)] px-3 text-sm focus:border-[var(--muted)]"
            />
            <input
              value={day.focus}
              onChange={(e) => onPatch({ focus: e.target.value })}
              placeholder="Foco (opcional)"
              aria-label="Foco do dia"
              className="min-h-11 rounded-md border bg-[var(--surface-2)] px-3 text-sm focus:border-[var(--muted)]"
            />
          </div>

          <WeekdayPicker
            value={day.weekday}
            onChange={(weekday) => onPatch({ weekday })}
          />

          {day.exercises.map((ex, i) => (
            <ExerciseRow
              key={ex.key}
              draft={ex}
              temAnterior={i > 0}
              onPatch={(patch) => onPatchExercise(ex.key, patch)}
              onRemove={() => onRemoveExercise(ex.key)}
            />
          ))}

          <button
            type="button"
            onClick={onAddExercise}
            className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-md border border-dashed text-xs text-[var(--muted)] transition-colors hover:border-[var(--muted-2)] hover:text-[var(--text)]"
          >
            <Plus size={14} aria-hidden />
            Adicionar exercício
          </button>
        </div>
      ) : null}
    </div>
  );
}

const CAMPO_DETALHE =
  "min-h-10 w-full rounded border bg-[var(--surface)] px-2 text-sm focus:border-[var(--muted)]";

function ExerciseRow({
  draft,
  temAnterior,
  onPatch,
  onRemove,
}: {
  draft: DraftExercise;
  /** O primeiro do dia nao tem com quem fazer bi-set. */
  temAnterior: boolean;
  onPatch: (patch: Partial<DraftExercise>) => void;
  onRemove: () => void;
}) {
  return (
    <div
      className={cn(
        "rounded-md border bg-[var(--surface-2)] p-3",
        draft.comAnterior && "ml-4 border-l-2 border-l-[var(--m-shoulders)]",
      )}
    >
      <div className="flex items-center gap-2">
        <span
          aria-hidden
          className="h-6 w-1 shrink-0 rounded-full"
          style={{ background: MUSCLE_META[draft.exercise.muscleGroup].color }}
        />
        <span className="min-w-0 flex-1 truncate text-sm font-medium">
          {draft.label || draft.exercise.name}
        </span>
        <button
          type="button"
          onClick={onRemove}
          aria-label={`Remover ${draft.exercise.name}`}
          className="flex size-9 shrink-0 items-center justify-center rounded text-[var(--muted-2)] hover:text-[var(--m-chest)]"
        >
          <Trash2 size={14} aria-hidden />
        </button>
      </div>

      <div className="mt-2.5 grid grid-cols-3 gap-2">
        <MiniField label="Séries">
          <input
            inputMode="numeric"
            value={draft.sets}
            onChange={(e) => onPatch({ sets: Number(e.target.value) || 0 })}
            className="min-h-10 w-full rounded border bg-[var(--surface)] px-2 text-center font-[family-name:var(--font-mono-face)] text-sm tabular-nums focus:border-[var(--muted)]"
          />
        </MiniField>
        <MiniField label="Reps">
          <input
            value={draft.repScheme}
            onChange={(e) => onPatch({ repScheme: e.target.value })}
            placeholder="8-12"
            className="min-h-10 w-full rounded border bg-[var(--surface)] px-2 text-center font-[family-name:var(--font-mono-face)] text-sm focus:border-[var(--muted)]"
          />
        </MiniField>
        <MiniField label="Descanso">
          <input
            inputMode="numeric"
            value={draft.restSec}
            onChange={(e) => onPatch({ restSec: Number(e.target.value) || 0 })}
            className="min-h-10 w-full rounded border bg-[var(--surface)] px-2 text-center font-[family-name:var(--font-mono-face)] text-sm tabular-nums focus:border-[var(--muted)]"
          />
        </MiniField>
      </div>

      {temAnterior ? (
        <Marcador
          label="Bi-set com o exercício de cima"
          checked={draft.comAnterior}
          onChange={(comAnterior) => onPatch({ comAnterior })}
        />
      ) : null}

      <details className="mt-1">
        <summary className="flex min-h-10 cursor-pointer items-center text-xs text-[var(--muted)]">
          Técnica e detalhes
        </summary>
        <DetalhesDoExercicio draft={draft} onPatch={onPatch} />
      </details>
    </div>
  );
}

/** Tudo que um exercicio simples nao precisa preencher. */
function DetalhesDoExercicio({
  draft,
  onPatch,
}: {
  draft: DraftExercise;
  onPatch: (patch: Partial<DraftExercise>) => void;
}) {
  return (
    <div className="space-y-2.5 pt-1">
      <div className="grid grid-cols-2 gap-2">
        <MiniField label="Técnica">
          <select
            value={draft.technique ?? ""}
            onChange={(e) =>
              onPatch({
                technique:
                  TECHNIQUES.find((t) => t === e.target.value) ?? null,
              })
            }
            className={CAMPO_DETALHE}
          >
            <option value="">Nenhuma</option>
            {TECHNIQUES.map((t) => (
              <option key={t} value={t}>
                {TECHNIQUE_META[t].label}
              </option>
            ))}
          </select>
        </MiniField>
        <MiniField label="Onde aplicar">
          <select
            value={draft.techniqueScope}
            disabled={!draft.technique}
            onChange={(e) =>
              onPatch({
                techniqueScope: e.target.value === "ALL" ? "ALL" : "LAST",
              })
            }
            className={cn(CAMPO_DETALHE, "disabled:opacity-40")}
          >
            <option value="LAST">Só na última</option>
            <option value="ALL">Em todas</option>
          </select>
        </MiniField>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <MiniField label="Sobrando de">
          <RirSelect
            value={draft.rirMin}
            // Preencher uma ponta preenche a outra: meia faixa nao existe.
            onChange={(rirMin) =>
              onPatch({
                rirMin,
                rirMax:
                  rirMin === null ? null : Math.max(rirMin, draft.rirMax ?? 0),
              })
            }
          />
        </MiniField>
        <MiniField label="Sobrando até">
          <RirSelect
            value={draft.rirMax}
            onChange={(rirMax) =>
              onPatch({
                rirMax,
                rirMin:
                  rirMax === null
                    ? null
                    : Math.min(rirMax, draft.rirMin ?? rirMax),
              })
            }
          />
        </MiniField>
        <MiniField label="Até (s)">
          <input
            inputMode="numeric"
            placeholder="—"
            aria-label="Descanso máximo em segundos"
            value={draft.restMaxSec ?? ""}
            onChange={(e) =>
              onPatch({ restMaxSec: Number(e.target.value) || null })
            }
            className={cn(CAMPO_DETALHE, "text-center tabular-nums")}
          />
        </MiniField>
      </div>

      <MiniField label="Nome no plano">
        <input
          value={draft.label}
          maxLength={80}
          placeholder={draft.exercise.name}
          onChange={(e) => onPatch({ label: e.target.value })}
          className={CAMPO_DETALHE}
        />
      </MiniField>
      <MiniField label="Como fazer">
        <textarea
          rows={2}
          maxLength={500}
          value={draft.notes}
          onChange={(e) => onPatch({ notes: e.target.value })}
          className={cn(CAMPO_DETALHE, "py-2")}
        />
      </MiniField>

      <div className="flex flex-wrap gap-x-5">
        <Marcador
          label="Por lado (perna ou braço)"
          checked={draft.perSide}
          onChange={(perSide) => onPatch({ perSide })}
        />
        <Marcador
          label="Opcional"
          checked={draft.optional}
          onChange={(optional) => onPatch({ optional })}
        />
      </div>
    </div>
  );
}

function RirSelect({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (rir: number | null) => void;
}) {
  return (
    <select
      value={value ?? ""}
      onChange={(e) =>
        onChange(e.target.value === "" ? null : Number(e.target.value))
      }
      className={CAMPO_DETALHE}
    >
      <option value="">—</option>
      {Array.from({ length: MAX_RIR + 1 }, (_, n) => (
        <option key={n} value={n}>
          {n}
        </option>
      ))}
    </select>
  );
}

function Marcador({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
}) {
  return (
    <label className="mt-1 flex min-h-10 items-center gap-2 text-xs text-[var(--muted)]">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="size-4 accent-[var(--chalk)]"
      />
      {label}
    </label>
  );
}

/**
 * Seletor de dia da semana do treino. Clicar no dia ja marcado desmarca (volta
 * pra "sem dia fixo") — assim nao precisa de um botao "limpar" separado.
 */
function WeekdayPicker({
  value,
  onChange,
}: {
  value: number | null;
  onChange: (weekday: number | null) => void;
}) {
  return (
    <div>
      <span className="mb-1.5 block font-[family-name:var(--font-mono-face)] text-[10px] uppercase tracking-wider text-[var(--muted-2)]">
        Dia da semana
      </span>
      <div className="grid grid-cols-7 gap-1" role="group" aria-label="Dia da semana">
        {WEEKDAYS.map((d) => {
          const active = value === d.value;
          return (
            <button
              key={d.value}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(active ? null : d.value)}
              className={cn(
                "min-h-10 rounded border text-xs font-medium transition-colors",
                active
                  ? "border-[var(--chalk)] bg-[var(--chalk)] text-black"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--muted)] hover:text-[var(--text)]",
              )}
            >
              {d.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Field({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div>
      <label className="mb-1.5 block font-[family-name:var(--font-mono-face)] text-[11px] uppercase tracking-[0.2em] text-[var(--muted)]">
        {label}
      </label>
      {children}
    </div>
  );
}

function MiniField({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block text-center font-[family-name:var(--font-mono-face)] text-[10px] uppercase tracking-wider text-[var(--muted-2)]">
        {label}
      </span>
      {children}
    </label>
  );
}
