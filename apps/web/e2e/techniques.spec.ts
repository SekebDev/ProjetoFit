import { expect, test, type Page } from "@playwright/test";

const PASSWORD = "senha-de-teste-123";

/** Email descartavel — o global-teardown apaga tudo com este dominio. */
function throwawayEmail(): string {
  return `e2e-${Date.now()}-${Math.random().toString(36).slice(2, 7)}@playwright.local`;
}

async function registrar(page: Page): Promise<void> {
  await page.goto("/login");
  await page.getByRole("button", { name: /cadastre-se/i }).click();
  await page.getByPlaceholder("Nome").fill("Teste E2E");
  await page.getByPlaceholder("E-mail").fill(throwawayEmail());
  await page.getByPlaceholder(/senha/i).fill(PASSWORD);
  await page.getByRole("button", { name: /^criar conta$/i }).click();
  await page.waitForURL("**/profile");
}

async function adicionaExercicio(page: Page, busca: string): Promise<void> {
  await page.getByRole("button", { name: /adicionar exercício/i }).click();
  const sheet = page.getByRole("dialog", { name: /escolher exercício/i });
  await sheet.getByPlaceholder(/buscar exercício/i).fill(busca);
  await sheet
    .getByRole("button")
    .filter({ hasText: new RegExp(busca, "i") })
    .first()
    .click();
  await expect(sheet).toBeHidden();
}

test.describe("Técnicas de treino", () => {
  // O descanso do bi-set e do PAR: registrar o A1 manda pro A2, e so o A2 abre
  // o cronometro.
  test("bi-set montado no editor so descansa depois do par", async ({
    page,
  }) => {
    await registrar(page);
    await page.goto("/plans/new");
    await page.getByPlaceholder("Push / Pull / Legs").fill("Bi-set E2E");
    await adicionaExercicio(page, "supino");
    await adicionaExercicio(page, "rosca");
    await page.getByLabel(/bi-set com o exercício de cima/i).check();
    await page.getByRole("button", { name: /criar plano/i }).click();
    await expect(
      page.getByRole("heading", { name: "Bi-set E2E" }),
    ).toBeVisible();

    await page.getByRole("link", { name: /treinar/i }).first().click();
    const biset = page.getByTestId("superset-A");
    await expect(biset).toBeVisible();

    const registra = async (qual: 0 | 1): Promise<void> => {
      await biset.getByLabel("Carga da série 1 em kg").nth(qual).fill("20");
      await biset.getByLabel("Repetições da série 1").nth(qual).fill("10");
      // O primeiro vira "Atualizar" depois de registrado; a ordem nao muda.
      await biset
        .getByRole("button", { name: /^(Registrar|Atualizar) série 1$/ })
        .nth(qual)
        .click();
    };

    await registra(0);
    await expect(biset.getByText(/sem descanso: agora A2/i)).toBeVisible();
    await expect(page.getByRole("timer")).toBeHidden();

    await registra(1);
    await expect(page.getByRole("timer")).toBeVisible();
  });

  test("drop set abre a queda na ultima serie e guarda o que foi feito", async ({
    page,
  }) => {
    await registrar(page);
    await page.goto("/plans/new");
    await page.getByPlaceholder("Push / Pull / Legs").fill("Drop set E2E");
    await adicionaExercicio(page, "rosca");
    await page.getByText(/técnica e detalhes/i).click();
    await page
      .getByRole("combobox")
      .filter({ has: page.locator('option[value="DROP_SET"]') })
      .selectOption("DROP_SET");
    await page.getByRole("button", { name: /criar plano/i }).click();
    await expect(
      page.getByRole("heading", { name: "Drop set E2E" }),
    ).toBeVisible();

    await page.getByRole("link", { name: /treinar/i }).first().click();
    await expect(page.getByText("Drop set na última série")).toBeVisible();
    await expect(page.getByLabel(/da queda 1 da série 1/i)).toHaveCount(0);

    await page.getByLabel("Carga da série 3 em kg").fill("20");
    await page.getByLabel("Repetições da série 3").fill("12");
    // A carga da queda vem sugerida: 22% a menos, de meio em meio quilo.
    const cargaDaQueda = page.getByLabel("Carga da queda 1 da série 3 em kg");
    await expect(cargaDaQueda).toHaveValue("15.5");
    await page.getByLabel("Repetições da queda 1 da série 3").fill("8");
    await page.getByRole("button", { name: "Registrar série 3" }).click();
    await expect(
      page.getByRole("button", { name: "Atualizar série 3" }),
    ).toBeVisible();

    // Recarregar prova que a queda foi pro banco, e como UMA serie.
    await page.reload();
    await expect(page.getByText("1/3 séries")).toBeVisible();
    await expect(cargaDaQueda).toHaveValue("15.5");
    await expect(
      page.getByLabel("Repetições da queda 1 da série 3"),
    ).toHaveValue("8");
  });
});
