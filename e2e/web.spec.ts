import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { install, runSkill } from "./helpers";

test("graba en el portal, ajusta, repite con otros valores y ejecuta la descarga", async ({ page }) => {
  page.setDefaultTimeout(8000);
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto("/");
  await page.getByRole("button", { name: /Prefiero escribir|Grabar con notas/ }).click();
  const portal = page.frameLocator("iframe");
  // Una pausa como la de una persona: menos de medio segundo se lee como parte del paso anterior.
  const say = async (t: string) => { await page.waitForTimeout(600); await page.getByLabel("Nota").fill(t); await page.getByRole("button", { name: "Agregar" }).click(); };

  await say("Voy a registrar un pedido");
  await portal.getByRole("link", { name: "Nuevo pedido" }).click();
  await say("Elijo el cliente, ese cambia cada vez");
  await portal.getByRole("combobox", { name: "Cliente" }).selectOption("Taller Mendoza");
  await portal.getByRole("combobox", { name: "Producto" }).selectOption("Tóner negro");
  await portal.getByLabel("Cantidad").fill("4");
  await say("La referencia siempre es la misma");
  await portal.getByLabel("Referencia del cliente").fill("AGENTE");
  await portal.getByLabel("Entrega urgente").check();
  await portal.getByRole("button", { name: "Confirmar pedido" }).click();
  await expect(portal.getByRole("heading", { name: "Pedido registrado" })).toBeVisible();
  await page.getByRole("button", { name: "Marcar un dato" }).click();
  await portal.getByText("P-1043").click();
  await page.getByRole("button", { name: "Terminar" }).click();

  const result = page.getByRole("region", { name: "Habilidad generada" });
  await expect(result.getByLabel(/Nombre del parámetro/)).toHaveCount(3);
  await expect(result.getByText("AGENTE", { exact: true })).toBeVisible();
  await expect(result.getByLabel("Narración del paso 3")).toHaveValue("Elijo el cliente, ese cambia cada vez");

  await result.locator(".card").getByLabel("Cliente").selectOption("Ferretería Luna");
  await result.getByRole("button", { name: "Ejecutar" }).click();
  await expect(result.getByText("ese paso necesita tu permiso")).toBeVisible({ timeout: 15000 });
  await result.getByRole("button", { name: "Permitir y ejecutar" }).click();
  await expect(result.getByText("Terminó.")).toContainText("P-1044", { timeout: 15000 });
  await expect(portal.getByText("Ferretería Luna")).toBeVisible();

  const [download] = await Promise.all([page.waitForEvent("download"), result.getByRole("button", { name: "Descargar habilidad" }).click()]);
  const dir = install(await download.path());
  expect(readFileSync(`${dir}/SKILL.md`, "utf8")).toContain("Elijo el cliente, ese cambia cada vez");

  const args = ["--set", "cliente=Café Tres Ríos", "--set", "producto=Libreta profesional", "--set", "cantidad=9"];
  const asked = await runSkill(dir, args);
  expect([asked.code, asked.out.status]).toEqual([3, "needs_confirmation"]);
  const ok = await runSkill(dir, [...args, "--yes"]);
  expect(ok.out).toMatchObject({ status: "ok", outputs: { folio: "P-1043" } });
  expect(ok.code).toBe(0);

  const bad = await runSkill(dir, ["--set", "cliente=Nadie"]);
  expect([bad.code, bad.out.status]).toEqual([1, "error"]);
  expect(errors).toEqual([]);
});

test("el ejemplo se abre y se ejecuta", async ({ page }) => {
  await page.goto("/");
  await page.getByRole("button", { name: "Ver un ejemplo ya grabado" }).click();
  await page.getByRole("button", { name: "Ejecutar" }).click();
  await page.getByRole("button", { name: "Permitir y ejecutar" }).click({ timeout: 15000 });
  await expect(page.getByText("Terminó.")).toContainText("P-1043", { timeout: 15000 });
});

test("explica un archivo que no es una grabación", async ({ page }) => {
  await page.goto("/");
  await page.getByLabel("Abrir una grabación").setInputFiles({ name: "x.json", mimeType: "application/json", buffer: Buffer.from("{}") });
  await expect(page.getByRole("alert")).toContainText("no es una grabación válida");
});

test("cabe en un teléfono", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/");
  await page.getByRole("button", { name: "Ver un ejemplo ya grabado" }).click();
  await expect(page.getByRole("region", { name: "Habilidad generada" })).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(375);
});
