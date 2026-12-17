import { describe, expect, it } from "vitest";
import { formatRest, formatRir, suggestedDropWeight } from "./prescription";

describe("prescricao em texto", () => {
  it("descanso fixo e em faixa, em segundos ou minutos", () => {
    expect(formatRest(90, null)).toBe("90 s");
    expect(formatRest(60, 90)).toBe("60–90 s");
    expect(formatRest(120, 180)).toBe("2–3 min");
    expect(formatRest(120, 150)).toBe("120–150 s");
  });

  it("repeticoes sobrando", () => {
    expect(formatRir(null, null)).toBeNull();
    expect(formatRir(1, 2)).toBe("1–2 sobrando");
    expect(formatRir(2, 2)).toBe("2 sobrando");
    expect(formatRir(0, 0)).toBe("até a falha");
  });

  it("a queda do drop set fica entre 20 e 25% abaixo; rest-pause repete", () => {
    expect(suggestedDropWeight("DROP_SET", 20)).toBe(15.5);
    expect(suggestedDropWeight("REST_PAUSE", 20)).toBe(20);
    expect(suggestedDropWeight("DROP_SET", null)).toBeNull();
  });
});
