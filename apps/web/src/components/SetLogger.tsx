"use client";

import { Check, Plus, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  MAX_DROPS,
  MAX_SETS,
  techniqueForSet,
  type LastLoad,
  type PlanExercise,
  type SetDrop,
  type SetLog,
  type Technique,
} from "@workout/shared";
import { useRackie } from "@/components/rackie/RackieProvider";
import { useLogSet } from "@/lib/hooks/useSessions";
import {
  TECHNIQUE_META,
  exerciseName,
  formatReps,
  formatRest,
  formatRir,
  suggestedDropWeight,
  techniqueLabel,
} from "@/lib/prescription";
import { isPersonalRecord } from "@/lib/rackie/pr";
import { cn, numOrNull } from "@/lib/utils";

/** Escala RPE: 5 a 10, de meio em meio (o schema recusa 7.3). */
const RPES = Array.from({ length: 11 }, (_, i) => 5 + i * 0.5);

/** Quanto o pulso de confirmacao da serie dura na tela. */
const PULSO_MS = 400;

/**
 * Vibra de leve ao registrar a serie — PR ganha um padrao mais empolgado.
 * Degrada em silencio como o RestTimer: iOS Safari nao implementa vibrate.
 */
function vibra(isPr: boolean): void {
  try {
    navigator.vibrate?.(isPr ? [40, 40, 80] : 30);
  } catch {
    // Sem vibracao: o pulso visual ja cobre.
  }
}

const COR_MUSCULO: Record<string, string> = {
  CHEST: "var(--m-chest)",
  BACK: "var(--m-back)",
  SHOULDERS: "var(--m-shoulders)",
  ARMS: "var(--m-arms)",
  LEGS: "var(--m-legs)",
  CORE: "var(--m-core)",
};

/** O que a linha da serie entrega ao registrar. */
interface SerieDigitada {
  weightKg: number | null;
  reps: number | null;
  rpe: number | null;
  drops: SetDrop[];
  partialReps: number | null;
}

interface SetLoggerProps {
  /** Ja com o ajuste da fase da semana aplicado. */
  planExercise: PlanExercise;
  /** "A1" dentro de um bi-set; null = exercicio solto. */
  posicao: string | null;
  /** "A2" quando este exercicio emenda no par sem descanso. */
  proximo: string | null;
  sessionId: string;
  planDayId: string;
  /** Ultima carga deste exercicio, de um treino ja encerrado. */
  lastLoad: LastLoad | undefined;
  /** Series ja registradas nesta sessao, deste exercicio. */
  logs: SetLog[];
  disabled: boolean;
  /** A serie `n` entrou, de `total` na tela. Quem decide o descanso e o cartao. */
  onRegistrada: (n: number, total: number) => void;
}

export function SetLogger({
  planExercise,
  posicao,
  proximo,
  sessionId,
  planDayId,
  lastLoad,
  logs,
  disabled,
  onRegistrada,
}: SetLoggerProps) {
  const logSet = useLogSet(sessionId, planDayId);
  const rackie = useRackie();
  const [extras, setExtras] = useState(0);
  const { exercise } = planExercise;
  const cor = COR_MUSCULO[exercise.muscleGroup] ?? "var(--muted)";

  // Numero da serie que acabou de ser registrada, pra dar o pulso so nela.
  const [recemFeita, setRecemFeita] = useState<number | null>(null);
  const pulsoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    return () => {
      if (pulsoTimer.current) clearTimeout(pulsoTimer.current);
    };
  }, []);

  // A serie extra registrada precisa continuar na tela depois de recarregar, e a
  // fase pode prescrever menos series do que as que ja foram feitas.
  const maiorFeita = Math.max(0, ...logs.map((l) => l.setNumber));
  const total = Math.min(
    MAX_SETS,
    Math.max(planExercise.sets + extras, maiorFeita),
  );
  const numeros = Array.from({ length: total }, (_, i) => i + 1);
  const rir = formatRir(planExercise.rirMin, planExercise.rirMax);
  const tecnica = techniqueLabel(planExercise);

  /**
   * O momento satisfatorio: a serie entrou. Pulso na linha, vibracao, e a
   * Rackie solta uma frase — comemoracao de PR se bateu a ultima carga, zoacao
   * de sempre se foi serie comum.
   */
  function celebra(numero: number, isPr: boolean): void {
    rackie.say(isPr ? "pr" : "set");
    vibra(isPr);
    setRecemFeita(numero);
    if (pulsoTimer.current) clearTimeout(pulsoTimer.current);
    pulsoTimer.current = setTimeout(
      () => setRecemFeita((atual) => (atual === numero ? null : atual)),
      PULSO_MS,
    );
  }

  return (
    <section aria-label={exerciseName(planExercise)}>
      <header className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span
              aria-hidden
              className="size-2 shrink-0 rounded-full"
              style={{ background: cor }}
            />
            <h2 className="font-[family-name:var(--font-display-face)] text-base font-bold leading-tight">
              {posicao ? `${posicao}. ` : ""}
              {exerciseName(planExercise)}
            </h2>
          </div>
          <p className="mt-1 font-[family-name:var(--font-mono-face)] text-xs text-[var(--muted-2)]">
            {planExercise.sets} × {formatReps(planExercise)}
            {rir ? ` · ${rir}` : ""} ·{" "}
            {proximo
              ? `direto para ${proximo}`
              : formatRest(planExercise.restSec, planExercise.restMaxSec)}
          </p>
        </div>
        <span className="shrink-0 font-[family-name:var(--font-mono-face)] text-xs tabular-nums text-[var(--muted-2)]">
          {logs.length}/{planExercise.sets}
        </span>
      </header>

      {tecnica || planExercise.optional ? (
        <p className="mt-2 flex flex-wrap gap-1.5 text-[11px] font-semibold">
          {tecnica ? (
            <span className="rounded bg-[var(--m-chest)]/15 px-2 py-0.5 text-[var(--m-chest)]">
              {tecnica}
            </span>
          ) : null}
          {planExercise.optional ? (
            <span className="rounded bg-[var(--surface-2)] px-2 py-0.5 text-[var(--muted)]">
              Opcional
            </span>
          ) : null}
        </p>
      ) : null}

      {planExercise.notes ? (
        <p className="mt-2 text-xs leading-relaxed text-[var(--muted)]">
          {planExercise.notes}
        </p>
      ) : null}

      {lastLoad ? (
        <p className="mt-2 font-[family-name:var(--font-mono-face)] text-[11px] text-[var(--muted)]">
          Última vez: {lastLoad.weightKg ?? "—"} kg × {lastLoad.reps ?? "—"}
        </p>
      ) : null}

      <ul className="mt-3 space-y-2">
        {numeros.map((n) => (
          <SetRow
            key={n}
            numero={n}
            technique={techniqueForSet(planExercise, n)}
            log={logs.find((l) => l.setNumber === n)}
            lastLoad={lastLoad}
            disabled={disabled || logSet.isPending}
            pulsando={recemFeita === n}
            onRegistrar={(serie) => {
              // Calcula o PR com a carga antes do mutate: o cache muda no sucesso
              // e a "ultima carga" desta sessao passaria a ser a propria serie.
              const isPr = isPersonalRecord(
                serie.weightKg,
                serie.reps,
                lastLoad,
              );
              logSet.mutate(
                {
                  exerciseId: exercise.id,
                  setNumber: n,
                  ...serie,
                  completed: true,
                },
                {
                  onSuccess: () => {
                    onRegistrada(n, total);
                    celebra(n, isPr);
                  },
                },
              );
            }}
          />
        ))}
      </ul>

      {total < MAX_SETS ? (
        <button
          type="button"
          onClick={() => setExtras(total - planExercise.sets + 1)}
          className="mt-1 flex min-h-11 items-center gap-1 text-xs text-[var(--muted-2)] transition-colors hover:text-[var(--text)]"
        >
          <Plus size={12} aria-hidden />
          Série extra
        </button>
      ) : null}

      {logSet.isError ? (
        <p role="alert" className="mt-2 text-xs text-[var(--m-chest)]">
          {logSet.error.message}
        </p>
      ) : null}
    </section>
  );
}

interface SetRowProps {
  numero: number;
  /** Tecnica desta serie (drop set na ultima, por exemplo), ou null. */
  technique: Technique | null;
  log: SetLog | undefined;
  lastLoad: LastLoad | undefined;
  disabled: boolean;
  /** True no instante em que a serie foi registrada, pra disparar o pulso. */
  pulsando: boolean;
  onRegistrar: (serie: SerieDigitada) => void;
}

/** Uma queda em edicao. `peso` null = segue a carga sugerida. */
interface QuedaDigitada {
  peso: string | null;
  reps: string;
}

const CAMPO =
  "min-h-11 w-full rounded-md border bg-[var(--surface-2)] px-2 text-center text-sm tabular-nums focus:border-[var(--chalk)] focus:outline-none";

function SetRow({
  numero,
  technique,
  log,
  lastLoad,
  disabled,
  pulsando,
  onRegistrar,
}: SetRowProps) {
  // Pre-preenche com o que ja foi registrado nesta sessao; senao, com a carga
  // da ultima vez. E o que faz "bater o registro anterior" virar so apertar ok.
  const [peso, setPeso] = useState(() =>
    String(log?.weightKg ?? lastLoad?.weightKg ?? ""),
  );
  const [reps, setReps] = useState(() =>
    String(log?.reps ?? lastLoad?.reps ?? ""),
  );
  const [rpe, setRpe] = useState(() => String(log?.rpe ?? ""));
  const [quedas, setQuedas] = useState<QuedaDigitada[]>(() =>
    log && log.drops.length > 0
      ? log.drops.map((d) => ({
          peso: String(d.weightKg ?? ""),
          reps: String(d.reps),
        }))
      : [{ peso: null, reps: "" }],
  );
  const [parciais, setParciais] = useState(() =>
    String(log?.partialReps ?? ""),
  );

  const registrado = Boolean(log);
  const temQuedas = technique === "DROP_SET" || technique === "REST_PAUSE";
  const nomeQueda = technique === "REST_PAUSE" ? "retomada" : "queda";

  // Cada queda sugere a carga a partir da anterior, entao mudar a carga da serie
  // corrige todas as que a pessoa ainda nao mexeu.
  const pesos: string[] = [];
  if (temQuedas) {
    for (const q of quedas) {
      const anterior = numOrNull(pesos[pesos.length - 1] ?? peso);
      pesos.push(
        q.peso ?? String(suggestedDropWeight(technique, anterior) ?? ""),
      );
    }
  }

  function registrar(): void {
    const drops: SetDrop[] = [];
    quedas.forEach((q, i) => {
      // Queda sem reps e queda nao feita.
      const repsDaQueda = numOrNull(q.reps);
      if (temQuedas && repsDaQueda !== null) {
        drops.push({ weightKg: numOrNull(pesos[i]), reps: repsDaQueda });
      }
    });
    onRegistrar({
      weightKg: numOrNull(peso),
      reps: numOrNull(reps),
      rpe: numOrNull(rpe),
      // Sem a tecnica na tela (o plano foi editado no meio do treino), corrigir
      // a carga nao pode apagar as quedas que ja estavam gravadas.
      drops: temQuedas ? drops : (log?.drops ?? []),
      partialReps:
        technique === "PARTIALS"
          ? numOrNull(parciais)
          : (log?.partialReps ?? null),
    });
  }

  function mudaQueda(i: number, patch: Partial<QuedaDigitada>): void {
    setQuedas((prev) => prev.map((q, j) => (j === i ? { ...q, ...patch } : q)));
  }

  return (
    <li
      className={cn(
        "rounded-md",
        registrado && "bg-[var(--m-legs)]/10",
        pulsando && "set-pop",
      )}
    >
      <div className="grid grid-cols-[1.25rem_1fr_1fr_3.75rem_2.75rem] items-center gap-1.5">
        <span className="font-[family-name:var(--font-mono-face)] text-xs tabular-nums text-[var(--muted-2)]">
          {numero}
        </span>

        <input
          type="text"
          inputMode="decimal"
          placeholder="kg"
          aria-label={`Carga da série ${numero} em kg`}
          value={peso}
          onChange={(e) => setPeso(e.target.value)}
          className={CAMPO}
        />
        <input
          type="text"
          inputMode="numeric"
          placeholder="reps"
          aria-label={`Repetições da série ${numero}`}
          value={reps}
          onChange={(e) => setReps(e.target.value)}
          className={CAMPO}
        />
        <select
          aria-label={`RPE da série ${numero}`}
          value={rpe}
          onChange={(e) => setRpe(e.target.value)}
          className={cn(CAMPO, "px-1")}
        >
          <option value="">RPE</option>
          {RPES.map((v) => (
            <option key={v} value={v}>
              {v}
            </option>
          ))}
        </select>

        <button
          type="button"
          disabled={disabled}
          aria-label={
            registrado
              ? `Atualizar série ${numero}`
              : `Registrar série ${numero}`
          }
          onClick={registrar}
          className={cn(
            "flex size-11 items-center justify-center rounded-md border transition-colors disabled:opacity-40",
            registrado
              ? "border-[var(--m-legs)] bg-[var(--m-legs)]/20 text-[var(--m-legs)]"
              : "text-[var(--muted-2)] hover:border-[var(--muted-2)] hover:text-[var(--text)]",
          )}
        >
          <Check size={16} strokeWidth={registrado ? 3 : 2} aria-hidden />
        </button>
      </div>

      {technique ? (
        <div className="ml-[1.625rem] mt-1.5 space-y-1.5 border-l-2 border-[var(--m-chest)]/50 pb-1 pl-2.5">
          <p className="text-[11px] leading-relaxed text-[var(--muted)]">
            <strong className="text-[var(--m-chest)]">
              {TECHNIQUE_META[technique].label}.
            </strong>{" "}
            {TECHNIQUE_META[technique].comoFazer}
          </p>

          {temQuedas
            ? quedas.map((q, i) => (
                <div
                  key={i}
                  className="grid grid-cols-[1fr_1fr_2.75rem] items-center gap-1.5"
                >
                  <input
                    type="text"
                    inputMode="decimal"
                    placeholder="kg"
                    aria-label={`Carga da ${nomeQueda} ${i + 1} da série ${numero} em kg`}
                    value={pesos[i]}
                    onChange={(e) => mudaQueda(i, { peso: e.target.value })}
                    className={CAMPO}
                  />
                  <input
                    type="text"
                    inputMode="numeric"
                    placeholder="reps"
                    aria-label={`Repetições da ${nomeQueda} ${i + 1} da série ${numero}`}
                    value={q.reps}
                    onChange={(e) => mudaQueda(i, { reps: e.target.value })}
                    className={CAMPO}
                  />
                  {i > 0 ? (
                    <button
                      type="button"
                      aria-label={`Remover ${nomeQueda} ${i + 1} da série ${numero}`}
                      onClick={() =>
                        setQuedas((prev) => prev.filter((_, j) => j !== i))
                      }
                      className="flex size-11 items-center justify-center text-[var(--muted-2)] hover:text-[var(--m-chest)]"
                    >
                      <X size={14} aria-hidden />
                    </button>
                  ) : null}
                </div>
              ))
            : null}

          {temQuedas && quedas.length < MAX_DROPS ? (
            <button
              type="button"
              onClick={() =>
                setQuedas((prev) => [...prev, { peso: null, reps: "" }])
              }
              className="flex min-h-11 items-center gap-1 text-xs text-[var(--muted-2)] hover:text-[var(--text)]"
            >
              <Plus size={12} aria-hidden />
              Outra {nomeQueda}
            </button>
          ) : null}

          {technique === "PARTIALS" ? (
            <input
              type="text"
              inputMode="numeric"
              placeholder="parciais"
              aria-label={`Parciais da série ${numero}`}
              value={parciais}
              onChange={(e) => setParciais(e.target.value)}
              className={CAMPO}
            />
          ) : null}
        </div>
      ) : null}
    </li>
  );
}
