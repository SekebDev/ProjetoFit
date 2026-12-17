"use client";

import { Plus, Trash2 } from "lucide-react";
import { MAX_PHASES, MAX_WEEK, type PlanPhase } from "@workout/shared";
import { cn } from "@/lib/utils";

/** Fase em edicao: guarda a chave dos dias, porque o `order` muda ao remover um. */
export interface DraftPhase extends Omit<PlanPhase, "setDeltaDays" | "notes"> {
  key: string;
  setDeltaDayKeys: string[];
  notes: string;
}

interface DiaDoPlano {
  key: string;
  name: string;
}

/** Fases do servidor -> rascunho. `days` na ordem do plano. */
export function toDraftPhases(
  phases: readonly PlanPhase[],
  days: readonly DiaDoPlano[],
): DraftPhase[] {
  return phases.map(({ setDeltaDays, notes, ...fase }) => ({
    ...fase,
    key: String(fase.startWeek),
    notes: notes ?? "",
    setDeltaDayKeys: setDeltaDays.flatMap((o) => days[o]?.key ?? []),
  }));
}

/** Rascunho -> o que o servidor espera. */
export function toPhases(
  drafts: readonly DraftPhase[],
  days: readonly DiaDoPlano[],
): PlanPhase[] {
  return drafts.map((f) => {
    const setDeltaDays = f.setDeltaDayKeys
      .map((k) => days.findIndex((d) => d.key === k))
      .filter((i) => i >= 0);
    // Lista vazia quer dizer "todos os dias". Se os dias escolhidos foram
    // removidos do plano, o ajuste some com eles em vez de vazar pros outros.
    const sumiram = f.setDeltaDayKeys.length > 0 && setDeltaDays.length === 0;
    return {
      name: f.name.trim(),
      startWeek: f.startWeek,
      endWeek: f.endWeek,
      setsPercent: f.setsPercent,
      setDelta: sumiram ? 0 : f.setDelta,
      setDeltaDays,
      rir: f.rir,
      skipTechniques: f.skipTechniques,
      notes: f.notes.trim() || null,
    };
  });
}

const CAMPO =
  "min-h-11 w-full rounded-md border bg-[var(--surface-2)] px-3 text-sm focus:border-[var(--muted)]";

interface Props {
  startDate: string;
  onStartDate: (v: string) => void;
  phases: DraftPhase[];
  onPhases: (phases: DraftPhase[]) => void;
  days: DiaDoPlano[];
}

/** Inicio do plano e fases por semana (entrada gradual, semana leve...). */
export function PhasesEditor({
  startDate,
  onStartDate,
  phases,
  onPhases,
  days,
}: Props) {
  function patch(key: string, mudanca: Partial<DraftPhase>): void {
    onPhases(phases.map((f) => (f.key === key ? { ...f, ...mudanca } : f)));
  }

  function adiciona(): void {
    const semana = Math.min(
      MAX_WEEK,
      Math.max(0, ...phases.map((f) => f.endWeek)) + 1,
    );
    onPhases([
      ...phases,
      {
        key: Math.random().toString(36).slice(2, 10),
        name: "Semana leve",
        startWeek: semana,
        endWeek: semana,
        setsPercent: 50,
        setDelta: 0,
        setDeltaDayKeys: [],
        rir: null,
        skipTechniques: false,
        notes: "",
      },
    ]);
  }

  return (
    <section className="space-y-2.5" aria-label="Fases">
      <span className="block font-[family-name:var(--font-mono-face)] text-[11px] uppercase tracking-[0.2em] text-[var(--muted)]">
        Fases (opcional)
      </span>

      {phases.length > 0 ? (
        <Campo label="Primeiro dia da semana 1 (vazio = quando ativar)">
          <input
            type="date"
            value={startDate}
            onChange={(e) => onStartDate(e.target.value)}
            className={CAMPO}
          />
        </Campo>
      ) : null}

      {phases.map((f) => (
        <div
          key={f.key}
          className="space-y-3 rounded-lg border bg-[var(--surface)] p-4"
        >
          <div className="flex items-end gap-2">
            <div className="flex-1">
              <Campo label="Nome da fase">
                <input
                  value={f.name}
                  onChange={(e) => patch(f.key, { name: e.target.value })}
                  className={CAMPO}
                />
              </Campo>
            </div>
            <button
              type="button"
              aria-label={`Remover fase ${f.name}`}
              onClick={() => onPhases(phases.filter((x) => x.key !== f.key))}
              className="flex size-11 shrink-0 items-center justify-center text-[var(--muted-2)] hover:text-[var(--m-chest)]"
            >
              <Trash2 size={15} aria-hidden />
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Campo label="Da semana">
              <Numero
                value={f.startWeek}
                onChange={(startWeek) => patch(f.key, { startWeek })}
              />
            </Campo>
            <Campo label="Até a semana">
              <Numero
                value={f.endWeek}
                onChange={(endWeek) => patch(f.key, { endWeek })}
              />
            </Campo>
            <Campo label="% das séries">
              <Numero
                value={f.setsPercent}
                onChange={(setsPercent) => patch(f.key, { setsPercent })}
              />
            </Campo>
            <Campo label="Sobrando">
              <select
                value={f.rir ?? ""}
                onChange={(e) =>
                  patch(f.key, {
                    rir: e.target.value === "" ? null : Number(e.target.value),
                  })
                }
                className={CAMPO}
              >
                <option value="">como no plano</option>
                {[0, 1, 2, 3, 4, 5].map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            </Campo>
          </div>

          <Campo label="A mais ou a menos por exercício">
            <select
              value={f.setDelta}
              onChange={(e) =>
                patch(f.key, { setDelta: Number(e.target.value) })
              }
              className={CAMPO}
            >
              {[-5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5].map((n) => (
                <option key={n} value={n}>
                  {n === 0 ? "não muda" : n > 0 ? `+${n}` : `−${-n}`}
                </option>
              ))}
            </select>
          </Campo>

          {f.setDelta !== 0 ? (
            <div
              role="group"
              aria-label="Dias em que o ajuste vale"
              className="flex flex-wrap gap-1.5"
            >
              {days.map((d) => {
                const ativo = f.setDeltaDayKeys.includes(d.key);
                return (
                  <button
                    key={d.key}
                    type="button"
                    aria-pressed={ativo}
                    onClick={() =>
                      patch(f.key, {
                        setDeltaDayKeys: ativo
                          ? f.setDeltaDayKeys.filter((k) => k !== d.key)
                          : [...f.setDeltaDayKeys, d.key],
                      })
                    }
                    className={cn(
                      "min-h-10 rounded border px-3 text-xs font-medium transition-colors",
                      ativo
                        ? "border-[var(--chalk)] bg-[var(--chalk)] text-black"
                        : "bg-[var(--surface-2)] text-[var(--muted)]",
                    )}
                  >
                    {d.name || "Sem nome"}
                  </button>
                );
              })}
              {f.setDeltaDayKeys.length === 0 ? (
                <span className="self-center text-xs text-[var(--muted-2)]">
                  vale em todos os dias
                </span>
              ) : null}
            </div>
          ) : null}

          <label className="flex min-h-11 items-center gap-2 text-sm text-[var(--muted)]">
            <input
              type="checkbox"
              checked={f.skipTechniques}
              onChange={(e) =>
                patch(f.key, { skipTechniques: e.target.checked })
              }
              className="size-4 accent-[var(--chalk)]"
            />
            Sem drop set, rest-pause ou parciais
          </label>

          <Campo label="Orientação">
            <textarea
              rows={2}
              maxLength={500}
              value={f.notes}
              onChange={(e) => patch(f.key, { notes: e.target.value })}
              className={cn(CAMPO, "py-2")}
            />
          </Campo>
        </div>
      ))}

      {phases.length < MAX_PHASES ? (
        <button
          type="button"
          onClick={adiciona}
          className="flex min-h-11 w-full items-center justify-center gap-1.5 rounded-lg border border-dashed text-sm text-[var(--muted)] transition-colors hover:border-[var(--muted-2)] hover:text-[var(--text)]"
        >
          <Plus size={15} aria-hidden />
          Adicionar fase
        </button>
      ) : null}
    </section>
  );
}

function Numero({
  value,
  onChange,
}: {
  value: number;
  onChange: (n: number) => void;
}) {
  return (
    <input
      inputMode="numeric"
      value={value}
      onChange={(e) => onChange(Number(e.target.value) || 0)}
      className={cn(CAMPO, "text-center tabular-nums")}
    />
  );
}

function Campo({
  label,
  children,
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <label className="block">
      <span className="mb-1 block font-[family-name:var(--font-mono-face)] text-[10px] uppercase tracking-wider text-[var(--muted-2)]">
        {label}
      </span>
      {children}
    </label>
  );
}
