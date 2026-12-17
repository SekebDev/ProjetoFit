"use client";

import { ArrowLeft, Check, Pencil, Play } from "lucide-react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { useState } from "react";
import {
  groupSupersets,
  phaseForWeek,
  planWeek,
  type Plan,
  type PlanExercise,
} from "@workout/shared";
import { PlanEditor } from "@/components/PlanEditor";
import { useActivatePlan, usePlan, useUpdatePlan } from "@/lib/hooks/usePlans";
import { MUSCLE_META } from "@/lib/meta";
import {
  describePhase,
  exerciseName,
  formatReps,
  formatRest,
  formatRir,
  formatWeeks,
  techniqueLabel,
} from "@/lib/prescription";
import { diaLocal } from "@/lib/timezone";
import { cn } from "@/lib/utils";

export default function PlanDetailPage() {
  const params = useParams<{ id: string }>();
  const { data: plan, isLoading, isError } = usePlan(params.id);
  const update = useUpdatePlan(params.id);
  const [editing, setEditing] = useState(false);

  if (isLoading) {
    return (
      <main className="mx-auto max-w-2xl px-5 py-8">
        <div className="h-72 animate-pulse rounded-xl border bg-[var(--surface)]" />
      </main>
    );
  }

  // 404 tambem cobre o plano de outro dono: a API nao revela que ele existe.
  if (isError || !plan) {
    return (
      <main className="mx-auto max-w-2xl px-5 py-16 text-center">
        <p className="text-[var(--muted)]">Plano não encontrado.</p>
        <Link
          href="/plans"
          className="mt-4 inline-flex min-h-11 items-center rounded-md border px-5 text-sm"
        >
          Voltar aos planos
        </Link>
      </main>
    );
  }

  return (
    <main className="mx-auto max-w-2xl px-5 py-8">
      <Link
        href="/plans"
        className="mb-5 inline-flex items-center gap-1.5 font-[family-name:var(--font-mono-face)] text-xs text-[var(--muted)] transition-colors hover:text-[var(--text)]"
      >
        <ArrowLeft size={13} aria-hidden />
        Planos
      </Link>

      {editing ? (
        <>
          <h1 className="mb-6 font-[family-name:var(--font-display-face)] text-2xl font-bold tracking-tight">
            Editando plano
          </h1>
          <PlanEditor
            initial={plan}
            submitLabel="Salvar alterações"
            saving={update.isPending}
            error={update.error ? update.error.message : null}
            onSubmit={(input) =>
              update.mutate(input, { onSuccess: () => setEditing(false) })
            }
          />
          <button
            type="button"
            onClick={() => setEditing(false)}
            className="mt-3 min-h-11 w-full rounded-md border text-sm text-[var(--muted)] sm:w-auto sm:px-5"
          >
            Cancelar
          </button>
        </>
      ) : (
        <PlanView plan={plan} onEdit={() => setEditing(true)} />
      )}
    </main>
  );
}

function PlanView({ plan, onEdit }: { plan: Plan; onEdit: () => void }) {
  const activate = useActivatePlan();

  return (
    <>
      <header className="mb-6">
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-[family-name:var(--font-display-face)] text-3xl font-bold tracking-tight">
              {plan.name}
            </h1>
            <p className="mt-1 font-[family-name:var(--font-mono-face)] text-xs text-[var(--muted-2)]">
              {plan.days.length} {plan.days.length === 1 ? "dia" : "dias"} ·{" "}
              {plan.source === "AI" ? "gerado por IA" : "manual"}
            </p>
          </div>
          <button
            type="button"
            onClick={onEdit}
            className="flex min-h-11 shrink-0 items-center gap-1.5 rounded-md border px-4 text-sm font-medium transition-colors hover:bg-[var(--surface-2)]"
          >
            <Pencil size={14} aria-hidden />
            Editar
          </button>
        </div>

        {plan.notes ? (
          <p className="mt-3 whitespace-pre-line text-sm leading-relaxed text-[var(--muted)]">
            {plan.notes}
          </p>
        ) : null}

        {plan.isActive ? (
          <p className="mt-4 flex items-center gap-1.5 rounded-md bg-[var(--m-legs)]/12 px-3 py-2 font-[family-name:var(--font-mono-face)] text-xs text-[var(--m-legs)]">
            <Check size={13} strokeWidth={3} aria-hidden />
            Este é o seu plano ativo.
          </p>
        ) : (
          <button
            type="button"
            disabled={activate.isPending}
            onClick={() => activate.mutate(plan.id)}
            className="mt-4 min-h-11 w-full rounded-md border text-sm font-medium text-[var(--muted)] transition-colors hover:border-[var(--muted-2)] hover:text-[var(--text)] disabled:opacity-50"
          >
            {activate.isPending ? "Ativando..." : "Tornar plano ativo"}
          </button>
        )}
      </header>

      <Fases plan={plan} />

      <div className="space-y-3">
        {plan.days.map((day, index) => (
          <section
            key={day.id}
            className="overflow-hidden rounded-xl border bg-[var(--surface)]"
          >
            <div className="flex items-center gap-3 border-b px-4 py-3">
              <span className="font-[family-name:var(--font-mono-face)] text-xs text-[var(--muted-2)]">
                {String(index + 1).padStart(2, "0")}
              </span>
              <h2 className="font-[family-name:var(--font-display-face)] text-base font-bold">
                {day.name}
              </h2>
              {day.focus ? (
                <span className="truncate text-xs text-[var(--muted-2)]">
                  {day.focus}
                </span>
              ) : null}
              <Link
                href={`/workout/${day.id}`}
                className="ml-auto flex min-h-9 shrink-0 items-center gap-1.5 rounded-md bg-[var(--chalk)] px-3 text-xs font-semibold text-black transition-opacity hover:opacity-90"
              >
                <Play size={12} strokeWidth={2.5} aria-hidden />
                Treinar
              </Link>
            </div>

            <ul className="divide-y">
              {groupSupersets(day.exercises).flatMap(({ group, items }) =>
                items.map((pe, i) => (
                  <ExercicioDoPlano
                    key={pe.id}
                    pe={pe}
                    posicao={group ? `${group}${i + 1}` : null}
                    proximo={
                      group && i < items.length - 1 ? `${group}${i + 2}` : null
                    }
                  />
                )),
              )}
            </ul>
          </section>
        ))}
      </div>
    </>
  );
}

/** O calendario do plano, com a fase desta semana em destaque. */
function Fases({ plan }: { plan: Plan }) {
  const phases = plan.phases ?? [];
  if (phases.length === 0) return null;
  const semana = plan.isActive ? planWeek(plan.startDate, diaLocal()) : null;
  const atual = phaseForWeek(phases, semana);

  return (
    <section className="mb-3 overflow-hidden rounded-xl border bg-[var(--surface)]">
      <div className="flex items-center justify-between gap-3 border-b px-4 py-3">
        <h2 className="font-[family-name:var(--font-display-face)] text-base font-bold">
          Fases
        </h2>
        {semana !== null ? (
          <span className="font-[family-name:var(--font-mono-face)] text-xs text-[var(--muted-2)]">
            você está na semana {semana}
          </span>
        ) : null}
      </div>
      <ul className="divide-y">
        {phases.map((f) => {
          const ajustes = describePhase(f, (o) => plan.days[o]?.name);
          return (
            <li
              key={f.startWeek}
              aria-current={f === atual ? "step" : undefined}
              className={cn(
                "px-4 py-3 text-sm",
                f === atual && "bg-[var(--m-shoulders)]/10",
              )}
            >
              <p className="font-medium">
                {formatWeeks(f)} · {f.name}
              </p>
              {ajustes.length > 0 ? (
                <p className="mt-0.5 font-[family-name:var(--font-mono-face)] text-xs text-[var(--muted-2)]">
                  {ajustes.join(" · ")}
                </p>
              ) : null}
              {f.notes ? (
                <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
                  {f.notes}
                </p>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function ExercicioDoPlano({
  pe,
  posicao,
  proximo,
}: {
  pe: PlanExercise;
  posicao: string | null;
  proximo: string | null;
}) {
  const detalhes = [
    formatRir(pe.rirMin, pe.rirMax),
    proximo
      ? `direto para ${proximo}`
      : `descanso ${formatRest(pe.restSec, pe.restMaxSec)}`,
    techniqueLabel(pe),
    pe.optional ? "opcional" : null,
  ].filter(Boolean);

  return (
    <li
      className={cn(
        "flex gap-3 px-4 py-3",
        posicao && "bg-[var(--m-shoulders)]/5",
      )}
    >
      <span
        aria-hidden
        className="w-1 shrink-0 rounded-full"
        style={{ background: MUSCLE_META[pe.exercise.muscleGroup].color }}
      />
      <div className="min-w-0 flex-1">
        <div className="flex items-baseline justify-between gap-3">
          <Link
            href={`/exercises/${pe.exercise.slug}`}
            className="min-w-0 text-sm font-medium hover:underline"
          >
            {posicao ? `${posicao}. ` : ""}
            {exerciseName(pe)}
          </Link>
          <span className="shrink-0 font-[family-name:var(--font-mono-face)] text-xs tabular-nums text-[var(--muted)]">
            {pe.sets}×{formatReps(pe)}
          </span>
        </div>
        <p className="mt-0.5 font-[family-name:var(--font-mono-face)] text-[11px] text-[var(--muted-2)]">
          {detalhes.join(" · ")}
        </p>
        {pe.notes ? (
          <p className="mt-1 text-xs leading-relaxed text-[var(--muted)]">
            {pe.notes}
          </p>
        ) : null}
      </div>
    </li>
  );
}
