import { describe, expect, it } from "vitest";
import {
  CreatePlanSchema,
  applyPhase,
  phaseForWeek,
  planWeek,
  techniqueForSet,
  type PlanDay,
  type PlanPhase,
} from "@workout/shared";

const exercicio = {
  exerciseId: "e1",
  sets: 3,
  repScheme: "8-12",
  restSec: 90,
  notes: null,
};

function plano(exercises: object[], extra: object = {}) {
  return CreatePlanSchema.safeParse({
    name: "P",
    notes: null,
    days: [{ name: "D", focus: null, weekday: null, exercises }],
    ...extra,
  });
}

const fase: PlanPhase = {
  name: "Entrada gradual",
  startWeek: 1,
  endWeek: 2,
  setsPercent: 100,
  setDelta: -1,
  setDeltaDays: [1],
  rir: 3,
  skipTechniques: true,
  notes: null,
};

function dia(order: number, sets: number): PlanDay {
  return {
    id: "d",
    name: "Inferior",
    focus: null,
    order,
    weekday: null,
    exercises: [
      {
        id: "pe",
        order: 0,
        label: null,
        sets,
        repScheme: "8-12",
        perSide: false,
        rirMin: 0,
        rirMax: 1,
        restSec: 90,
        restMaxSec: null,
        supersetGroup: null,
        technique: "DROP_SET",
        techniqueScope: "LAST",
        optional: false,
        notes: null,
        exercise: {} as PlanDay["exercises"][number]["exercise"],
      },
    ],
  };
}

describe("bi-set", () => {
  const com = (g: string | null) => ({ ...exercicio, supersetGroup: g });

  it("aceita exercicios vizinhos com a mesma letra", () => {
    expect(plano([com("A"), com("A"), com(null), com("B"), com("B")]).success)
      .toBe(true);
  });

  it("recusa letra sozinha e bi-set partido em dois", () => {
    expect(plano([com("A"), com(null)]).success).toBe(false);
    expect(
      plano([com("A"), com("A"), com(null), com("A"), com("A")]).success,
    ).toBe(false);
  });
});

describe("prescricao", () => {
  it("cliente antigo, sem os campos novos, continua valendo", () => {
    const res = plano([exercicio]);
    expect(res.data?.days[0].exercises[0]).toMatchObject({
      technique: null,
      techniqueScope: "LAST",
      perSide: false,
    });
    // Ausente, e nao []: o update nao pode apagar as fases de quem ja tem.
    expect(res.data?.phases).toBeUndefined();
  });

  it("recusa faixas invertidas", () => {
    expect(plano([{ ...exercicio, restMaxSec: 60 }]).success).toBe(false);
    expect(plano([{ ...exercicio, rirMin: 2, rirMax: 1 }]).success).toBe(false);
    expect(plano([{ ...exercicio, rirMin: 2 }]).success).toBe(false);
  });

  it("recusa duas fases na mesma semana", () => {
    const outra = { ...fase, startWeek: 2, endWeek: 4 };
    expect(plano([exercicio], { phases: [fase, outra] }).success).toBe(false);
  });
});

describe("fases", () => {
  it("conta as semanas a partir do inicio, e nunca antes da 1", () => {
    expect(planWeek(null, "2026-12-17")).toBeNull();
    expect(planWeek("2026-12-21", "2026-12-17")).toBe(1);
    expect(planWeek("2026-12-21", "2026-12-27")).toBe(1);
    expect(planWeek("2026-12-21", "2026-12-28")).toBe(2);
    expect(planWeek("2026-12-21", "2027-02-01")).toBe(7);
  });

  it("acha a fase da semana", () => {
    expect(phaseForWeek([fase], 2)).toBe(fase);
    expect(phaseForWeek([fase], 3)).toBeNull();
    expect(phaseForWeek([fase], null)).toBeNull();
  });

  it("tira serie so nos dias da fase, mas ajusta o esforco em todos", () => {
    const perna = applyPhase(dia(1, 3), fase).exercises[0];
    const superior = applyPhase(dia(0, 3), fase).exercises[0];
    expect(perna).toMatchObject({ sets: 2, rirMin: 3, rirMax: 3 });
    expect(superior).toMatchObject({ sets: 3, rirMin: 3, technique: null });
  });

  it("metade arredonda pra cima e nunca zera o exercicio", () => {
    const leve = { ...fase, setsPercent: 50, setDelta: 0 };
    expect(applyPhase(dia(0, 3), leve).exercises[0].sets).toBe(2);
    expect(applyPhase(dia(0, 1), leve).exercises[0].sets).toBe(1);
    expect(applyPhase(dia(1, 1), fase).exercises[0].sets).toBe(1);
  });

  it("a tecnica cai na ultima serie JA ajustada pela fase", () => {
    const semPular = { ...fase, skipTechniques: false };
    const pe = applyPhase(dia(1, 3), semPular).exercises[0];
    expect([1, 2, 3].map((n) => techniqueForSet(pe, n))).toEqual([
      null,
      "DROP_SET",
      null,
    ]);
  });
});
