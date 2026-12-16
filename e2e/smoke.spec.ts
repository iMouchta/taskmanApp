import { expect, test, type Page } from "@playwright/test";

/**
 * Smoke móvil del PLAN (fase 11): bienvenida → registrar hábito → caída
 * cubierta → tarea por captura rápida → vaciar el mazo → movimiento →
 * offline → volver online.
 *
 * Es un recorrido, no una suite de aserciones finas: comprueba que el camino
 * completo funciona en un navegador real con la app compilada.
 */

/** La app siembra la base local al abrirse; esperamos a que la cabecera exista. */
async function waitForApp(page: Page) {
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible({ timeout: 20_000 });
}

test.describe.configure({ mode: "serial" });

test("recorrido completo en un teléfono", async ({ page, context }) => {
  // --- Bienvenida -----------------------------------------------------------
  await page.goto("/");
  await expect(page).toHaveURL(/\/bienvenida/, { timeout: 20_000 });

  await page.getByLabel("Tu nombre").fill("Jonathan");
  await page.getByRole("button", { name: "Seguir" }).click(); // Tu día
  await page.getByRole("button", { name: "Seguir" }).click(); // Hábitos

  await expect(page.getByRole("switch", { name: "Leer" })).toBeVisible();
  await page.getByRole("button", { name: "Saltar" }).click();

  await expect(page).toHaveURL(/\/$/);
  await waitForApp(page);

  // --- Registrar un hábito --------------------------------------------------
  const check = page.getByRole("button", { name: "Marcar Pasear a mis perros" });
  await check.click();
  await expect(page.getByRole("button", { name: "Desmarcar Pasear a mis perros" })).toBeVisible();

  // --- Caída (sin reserva todavía: queda sin cubrir) ------------------------
  await page.getByRole("button", { name: "Registrar caída" }).click();
  const fallSheet = page.getByRole("dialog");
  await expect(fallSheet).toBeVisible();
  await fallSheet.getByRole("button", { name: "Guardar" }).click();
  await expect(fallSheet).toBeHidden();
  // La fila del hábito malo pasa a contar la caída de hoy.
  await expect(page.getByRole("link", { name: /Fumar 1 hoy/ })).toBeVisible();

  // --- Tarea por captura rápida --------------------------------------------
  await page.getByRole("link", { name: "Tareas", exact: true }).click();
  const quickAdd = page.getByRole("textbox").first();
  await quickAdd.fill("Comprar pan hoy !alta");
  await quickAdd.press("Enter");
  await expect(page.getByText("Comprar pan").first()).toBeVisible();

  // --- Vaciar el mazo -------------------------------------------------------
  await page.goto("/revision");
  await waitForApp(page);
  // El botón de la derecha resuelve la tarjeta de arriba, sea hábito o tarea.
  for (let i = 0; i < 15; i += 1) {
    const remaining = page.getByText(/^Quedan \d+$/);
    if (!(await remaining.isVisible().catch(() => false))) break;
    await page.getByRole("button", { name: /^(Hecho|Completar)$/ }).click();
    await page.waitForTimeout(200);
  }
  await expect(page.getByText("Listo")).toBeVisible({ timeout: 15_000 });

  // --- Movimiento -----------------------------------------------------------
  await page.goto("/finanzas?nuevo=1");
  await waitForApp(page);

  // El atajo abre la hoja, pero sin cuentas no hay dónde anotar: se crea una.
  const shortcutSheet = page.getByRole("dialog");
  await expect(shortcutSheet).toBeVisible();
  await shortcutSheet.getByRole("button", { name: "Cancelar" }).click();
  await expect(shortcutSheet).toBeHidden();

  await page.getByRole("button", { name: "Nueva cuenta" }).click();
  const accountSheet = page.getByRole("dialog");
  await accountSheet.getByLabel("Nombre de la cuenta").fill("Efectivo");
  await accountSheet.getByRole("button", { name: "Guardar" }).click();
  await expect(accountSheet).toBeHidden();

  await page.getByRole("button", { name: "Nuevo movimiento" }).click();
  const entry = page.getByRole("dialog");
  await expect(entry).toBeVisible();
  for (const key of ["1", "2", "5", "0"]) {
    await entry.getByRole("button", { name: key, exact: true }).click();
  }
  await expect(entry.getByLabel("Importe")).toHaveText(/12,50/);
  await entry.getByRole("button", { name: "Guardar" }).click();
  await expect(entry).toBeHidden();
  await expect(page.getByText(/12,50/).first()).toBeVisible();

  // --- Offline --------------------------------------------------------------
  await context.setOffline(true);
  await page.goto("/");
  await waitForApp(page);

  // Sin conexión se alterna un hábito: la escritura es local y debe verse ya.
  const marcar = page.getByRole("button", { name: "Marcar Leer" });
  const desmarcar = page.getByRole("button", { name: "Desmarcar Leer" });
  if (await marcar.isVisible().catch(() => false)) {
    await marcar.click();
    await expect(desmarcar).toBeVisible();
  } else {
    await desmarcar.click();
    await expect(marcar).toBeVisible();
    await marcar.click();
    await expect(desmarcar).toBeVisible();
  }

  // Y una tarea nueva, también sin red.
  await page.goto("/tareas");
  await waitForApp(page);
  const offlineAdd = page.getByRole("textbox").first();
  // "hoy" la coloca en la vista abierta; sin fecha iría a la bandeja.
  await offlineAdd.fill("Tarea sin conexión hoy");
  await offlineAdd.press("Enter");
  await expect(page.getByText("Tarea sin conexión").first()).toBeVisible();

  // --- Volver online --------------------------------------------------------
  await context.setOffline(false);
  await page.reload();
  await waitForApp(page);
  // Lo registrado sin conexión sigue ahí tras recargar.
  await expect(page.getByText("Tarea sin conexión").first()).toBeVisible();
  await page.goto("/");
  await waitForApp(page);
  await expect(page.getByRole("button", { name: "Desmarcar Leer" })).toBeVisible();
});
