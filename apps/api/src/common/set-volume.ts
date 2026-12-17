import { Prisma } from "@prisma/client";

/**
 * Volume (reps x carga) de uma linha de "SetLog", somando as quedas do drop set
 * e as retomadas do rest-pause — carga que a pessoa de fato levantou.
 *
 * Um lugar so porque tres telas somam volume (semana, exercicio e conquistas):
 * com a conta repetida, uma delas esqueceria as quedas e os numeros divergiriam.
 *
 * As parciais ficam de fora: meia repeticao nao e carga x amplitude inteira.
 * NULL quando a serie nao tem carga, igual a conta simples — quem chama decide
 * se isso vira zero.
 */
export function setVolumeSql(alias: "l" | "sl"): Prisma.Sql {
  const t = Prisma.raw(alias);
  return Prisma.sql`(${t}.reps * ${t}."weightKg" + COALESCE((
    SELECT SUM((d->>'reps')::int * (d->>'weightKg')::float8)
      FROM jsonb_array_elements(${t}.drops) d
  ), 0))`;
}
