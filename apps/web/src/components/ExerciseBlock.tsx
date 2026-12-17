"use client";

import { useAutoAnimate } from "@formkit/auto-animate/react";
import { ArrowDown } from "lucide-react";
import { useState } from "react";
import type {
  LastLoad,
  PlanExercise,
  SetLog,
  SupersetBlock,
} from "@workout/shared";
import { RestTimer } from "@/components/RestTimer";
import { SetLogger } from "@/components/SetLogger";
import { exerciseName } from "@/lib/prescription";

interface ExerciseBlockProps {
  block: SupersetBlock<PlanExercise>;
  sessionId: string;
  planDayId: string;
  lastLoads: LastLoad[];
  setLogs: SetLog[];
  disabled: boolean;
}

/** O que fazer depois da serie: descansar, ou ir direto pro par do bi-set. */
type Depois =
  | { tipo: "descanso"; segundos: number }
  | { tipo: "par"; nome: string };

/**
 * Um cartao da tela de treino: um exercicio solto ou um bi-set inteiro.
 *
 * O descanso mora aqui, e nao no SetLogger, porque no bi-set ele e do PAR: so
 * comeca quando todos os exercicios fecharam a mesma volta.
 */
export function ExerciseBlock({
  block,
  sessionId,
  planDayId,
  lastLoads,
  setLogs,
  disabled,
}: ExerciseBlockProps) {
  const [cardRef] = useAutoAnimate<HTMLLIElement>();
  const [depois, setDepois] = useState<Depois | null>(null);
  const { group, items } = block;

  function aoRegistrar(pe: PlanExercise, n: number, total: number): void {
    // Conta a serie que acabou de entrar: o `setLogs` daqui ainda e o de antes.
    const feita = (outro: PlanExercise, numero: number): boolean =>
      (outro.id === pe.id && numero === n) ||
      setLogs.some(
        (l) => l.exerciseId === outro.exercise.id && l.setNumber === numero,
      );

    // Procura o par a partir do proximo, dando a volta: depois do A2 vem o A1.
    const i = items.findIndex((outro) => outro.id === pe.id);
    const emOrdem = [...items.slice(i + 1), ...items.slice(0, i)];
    const par = emOrdem.find((outro) => n <= outro.sets && !feita(outro, n));
    if (par) {
      setDepois({ tipo: "par", nome: rotulo(par) });
      return;
    }

    // Depois da ultima serie do cartao nao ha entre o que descansar. No bi-set,
    // "ultima" e a do par inteiro: fechar a 3 do A2 com a 2 do A1 pendente
    // ainda pede descanso.
    const falta =
      n < total ||
      (items.length > 1 &&
        items.some((outro) =>
          Array.from({ length: outro.sets }, (_, s) => s + 1).some(
            (s) => !feita(outro, s),
          ),
        ));
    // No bi-set o descanso e o do ultimo exercicio: o dos outros e "direto".
    const segundos = items[items.length - 1].restSec;
    setDepois(falta && segundos > 0 ? { tipo: "descanso", segundos } : null);
  }

  function rotulo(pe: PlanExercise): string {
    const posicao = group ? `${group}${items.indexOf(pe) + 1}. ` : "";
    return posicao + exerciseName(pe);
  }

  return (
    <li
      ref={cardRef}
      data-testid={group ? `superset-${group}` : undefined}
      className="rounded-xl border bg-[var(--surface)] p-4"
    >
      {group ? (
        <p className="mb-3 font-[family-name:var(--font-mono-face)] text-[11px] text-[var(--m-shoulders)]">
          <span className="font-bold uppercase tracking-[0.15em]">
            {items.length > 2 ? "Série conjugada" : "Bi-set"} {group}
          </span>{" "}
          · faça um, depois o outro, e só então descanse
        </p>
      ) : null}

      <div className={group ? "divide-y [&>*+*]:mt-4 [&>*+*]:pt-4" : undefined}>
        {items.map((pe, i) => (
          <SetLogger
            key={pe.id}
            planExercise={pe}
            posicao={group ? `${group}${i + 1}` : null}
            // "Direto para A2": so o ultimo do bi-set tem descanso.
            proximo={group && i < items.length - 1 ? `${group}${i + 2}` : null}
            sessionId={sessionId}
            planDayId={planDayId}
            lastLoad={lastLoads.find((l) => l.exercise.id === pe.exercise.id)}
            logs={setLogs.filter((l) => l.exerciseId === pe.exercise.id)}
            disabled={disabled}
            onRegistrada={(n, total) => aoRegistrar(pe, n, total)}
          />
        ))}
      </div>

      {depois?.tipo === "descanso" ? (
        <div className="mt-3">
          <RestTimer
            seconds={depois.segundos}
            onDone={() => setDepois(null)}
          />
        </div>
      ) : null}

      {depois?.tipo === "par" ? (
        <p
          role="status"
          className="mt-3 flex items-center gap-2 rounded-md border border-[var(--m-shoulders)]/40 bg-[var(--m-shoulders)]/10 px-3 py-2.5 text-sm font-semibold text-[var(--m-shoulders)]"
        >
          <ArrowDown size={14} aria-hidden className="shrink-0" />
          Sem descanso: agora {depois.nome}
        </p>
      ) : null}
    </li>
  );
}
