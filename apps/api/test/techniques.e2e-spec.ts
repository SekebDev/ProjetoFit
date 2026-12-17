import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import type { CreatePlanInput } from "@workout/shared";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module";
import { PrismaService } from "../src/prisma/prisma.service";

const PASSWORD = "senha-de-teste-123";

async function limpaTudo(prisma: PrismaService): Promise<void> {
  await prisma.setLog.deleteMany();
  await prisma.workoutSession.deleteMany();
  await prisma.planExercise.deleteMany();
  await prisma.planDay.deleteMany();
  await prisma.workoutPlan.deleteMany();
  await prisma.user.deleteMany();
  await prisma.exercise.deleteMany();
}

describe("Tecnicas e fases (e2e)", () => {
  let app: INestApplication;
  let prisma: PrismaService;
  let token = "";
  let ids: string[] = [];
  let input: CreatePlanInput;

  function api(method: "get" | "post" | "put" | "patch", url: string) {
    return request(app.getHttpServer())
      [method](`/api${url}`)
      .set("Authorization", `Bearer ${token}`);
  }

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix("api");
    await app.init();
    prisma = app.get(PrismaService);
    await limpaTudo(prisma);

    const criados = await Promise.all(
      ["lateral", "triceps", "martelo"].map((slug) =>
        prisma.exercise.create({
          data: {
            slug: `e2e-${slug}`,
            name: slug,
            muscleGroup: "ARMS",
            category: "ISOLATION",
            equipment: "CABLE",
          },
        }),
      ),
    );
    ids = criados.map((e) => e.id);
    input = {
      name: "Com tecnicas",
      notes: null,
      phases: [
        {
          name: "Semana leve",
          startWeek: 7,
          endWeek: 7,
          setsPercent: 50,
          setDelta: 0,
          setDeltaDays: [],
          rir: null,
          skipTechniques: false,
          notes: "Mesma carga",
        },
      ],
      days: [
        {
          name: "Superior",
          focus: null,
          weekday: 1,
          exercises: [
            {
              exerciseId: ids[0],
              label: "Elevação lateral, halteres ou polia",
              sets: 3,
              repScheme: "12-20",
              rirMin: 0,
              rirMax: 1,
              restSec: 60,
              restMaxSec: 90,
              technique: "DROP_SET",
              notes: "Sem balançar",
            },
            {
              exerciseId: ids[1],
              sets: 3,
              repScheme: "10-15",
              restSec: 0,
              supersetGroup: "A",
              notes: null,
            },
            {
              exerciseId: ids[2],
              sets: 3,
              repScheme: "8-12",
              restSec: 90,
              supersetGroup: "A",
              perSide: true,
              optional: true,
              notes: null,
            },
          ],
        },
      ],
    };

    const res = await request(app.getHttpServer())
      .post("/api/auth/register")
      .send({ email: `t-${Date.now()}@teste.local`, password: PASSWORD, name: null })
      .expect(201);
    token = res.body.token;
  });

  afterAll(async () => {
    await limpaTudo(prisma);
    await app.close();
  });

  it("guarda a prescricao inteira e devolve igual, no plano e na sessao", async () => {
    const plano = (await api("post", "/plans").send(input).expect(201)).body;
    expect(plano.startDate).toBeNull();
    expect(plano.phases).toEqual(input.phases);
    expect(plano.days[0].exercises).toMatchObject([
      {
        label: "Elevação lateral, halteres ou polia",
        rirMin: 0,
        rirMax: 1,
        restMaxSec: 90,
        technique: "DROP_SET",
        techniqueScope: "LAST",
        notes: "Sem balançar",
      },
      { supersetGroup: "A", restSec: 0 },
      { supersetGroup: "A", perSide: true, optional: true },
    ]);

    const sessao = (
      await api("post", "/sessions")
        .send({ planDayId: plano.days[0].id })
        .expect(200)
    ).body;
    expect(sessao.planDay.exercises[0].technique).toBe("DROP_SET");
    expect(sessao.program).toEqual({ startDate: null, phases: input.phases });
  });

  it("ativar marca o inicio, e reativar nao recomeca", async () => {
    const plano = (await api("post", "/plans").send(input).expect(201)).body;
    const ativo = (await api("put", `/plans/${plano.id}/activate`).expect(200))
      .body;
    expect(ativo.startDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);

    await api("put", `/plans/${plano.id}`)
      .send({ ...input, startDate: "2026-01-05" })
      .expect(200);
    const denovo = (await api("put", `/plans/${plano.id}/activate`).expect(200))
      .body;
    expect(denovo.startDate).toBe("2026-01-05");
  });

  it("um cliente antigo editando o plano nao apaga fases nem inicio", async () => {
    const plano = (
      await api("post", "/plans")
        .send({ ...input, startDate: "2026-01-05" })
        .expect(201)
    ).body;
    const { name, notes, days } = input;
    const editado = (
      await api("put", `/plans/${plano.id}`)
        .send({ name, notes, days })
        .expect(200)
    ).body;
    expect(editado.phases).toEqual(input.phases);
    expect(editado.startDate).toBe("2026-01-05");
  });

  it("recusa bi-set de um exercicio so", async () => {
    const [primeiro] = input.days[0].exercises;
    await api("post", "/plans")
      .send({
        ...input,
        days: [
          {
            ...input.days[0],
            exercises: [{ ...primeiro, supersetGroup: "A" }],
          },
        ],
      })
      .expect(400);
  });

  it("drop set e UMA serie, soma volume e nao vira a ultima carga", async () => {
    const plano = (await api("post", "/plans").send(input).expect(201)).body;
    const planDayId = plano.days[0].id;
    const sessao = (
      await api("post", "/sessions").send({ planDayId }).expect(200)
    ).body;
    const serie = {
      exerciseId: ids[0],
      setNumber: 3,
      weightKg: 10,
      reps: 12,
      rpe: null,
      completed: true,
      partialReps: 4,
      drops: [
        { weightKg: 8, reps: 10 },
        { weightKg: 6, reps: 5 },
      ],
    };
    const log = (
      await api("post", `/sessions/${sessao.id}/logs`).send(serie).expect(200)
    ).body;
    expect(log).toMatchObject({ drops: serie.drops, partialReps: 4 });

    await api("patch", `/sessions/${sessao.id}/finish`)
      .send({ notes: null, tz: "UTC" })
      .expect(200);

    // 10x12 + 8x10 + 6x5 = 230
    const progresso = (
      await api("get", `/progress/exercise/${ids[0]}`).expect(200)
    ).body;
    expect(progresso.points).toMatchObject([
      { volume: 230, setCount: 1, maxWeightKg: 10 },
    ]);
    const resumo = (await api("get", "/progress/summary?tz=UTC").expect(200))
      .body;
    expect(resumo.weeklyVolume[0].volume).toBe(230);
    expect(resumo.records[0].maxVolume).toBe(230);

    const cargas = (
      await api("get", `/sessions/last-loads?planDayId=${planDayId}`).expect(200)
    ).body;
    expect(cargas[0]).toMatchObject({ weightKg: 10, reps: 12 });
  });
});
