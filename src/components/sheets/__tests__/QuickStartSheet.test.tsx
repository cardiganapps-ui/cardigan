/**
 * @vitest-environment happy-dom
 *
 * From a pasted list to createPatients: what is asked for, what is skipped,
 * and that a partial failure only offers to retry what is missing.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { cleanup, fireEvent } from "@testing-library/react";
import { renderWithCardigan } from "../../../test/renderWithCardigan";
import { QuickStartSheet } from "../QuickStartSheet";

beforeEach(() => { localStorage.setItem("cardigan.lang", "es"); });
afterEach(() => { cleanup(); localStorage.clear(); });

function setup(list: string, over: Record<string, unknown> = {}) {
  const createPatients = vi.fn(async (l: unknown[], onProgress?: (n: number) => void) => { onProgress?.(l.length); return l.map(() => true); });
  const ctx = { profession: "psychologist", createPatients, setScreen: vi.fn(), ...over };
  const utils = renderWithCardigan(<QuickStartSheet onClose={vi.fn()} />, ctx);
  fireEvent.change(utils.getByLabelText("Lista de pacientes"), { target: { value: list } });
  fireEvent.click(utils.getByRole("button", { name: /^Revisar/ }));
  return { ...utils, ctx, createPatients: ctx.createPatients as typeof createPatients };
}

describe("QuickStartSheet", () => {
  it("creates everyone with their hour and price", async () => {
    const { getByRole, findByText, createPatients } = setup("Ana López, lunes 10:00, $800\nLuis Pérez, 700");
    fireEvent.click(getByRole("button", { name: "Agregar 2 pacientes" }));
    await findByText("2 pacientes en Cardigan");
    const [list] = createPatients.mock.calls[0] as unknown as [Record<string, unknown>[]];
    expect(list[0]).toMatchObject({ name: "Ana López", rate: 800, recurring: true });
    expect(list[1]).toMatchObject({ name: "Luis Pérez", rate: 700, recurring: false });
  });

  it("asks for a price before saving anyone without one", async () => {
    const { getByRole, getByLabelText, findByRole, findByText, createPatients } = setup("Ana López");
    fireEvent.click(getByRole("button", { name: "Agregar 1 paciente" }));
    expect((await findByRole("alert")).textContent).toContain("precio");
    expect(createPatients).not.toHaveBeenCalled();
    fireEvent.change(getByLabelText("Precio por sesión"), { target: { value: "900" } });
    fireEvent.click(getByRole("button", { name: "Agregar 1 paciente" }));
    await findByText("1 paciente en Cardigan");
    expect((createPatients.mock.calls[0][0] as Record<string, unknown>[])[0]).toMatchObject({ rate: 900 });
  });

  it("leaves out people who are already there", async () => {
    const { getByRole, getByText, findByText, createPatients } = setup("Ana Lopez 800\nLuis Pérez 800", { patients: [{ id: "p1", name: "Ana López" }] });
    getByText(/Ya está en tu lista/);
    fireEvent.click(getByRole("button", { name: "Agregar 1 paciente" }));
    await findByText("1 paciente en Cardigan");
    expect(createPatients.mock.calls[0][0]).toHaveLength(1);
  });

  it("offers to retry only what failed", async () => {
    const createPatients = vi.fn(async (l: unknown[]) => l.map((_, i) => i === 0));
    const { getByRole, findByRole, getByText, queryByText } = setup("Ana López 800\nLuis Pérez 800", { createPatients });
    fireEvent.click(getByRole("button", { name: "Agregar 2 pacientes" }));
    fireEvent.click(await findByRole("button", { name: "Reintentar 1" }));
    getByText("Luis Pérez");
    expect(queryByText("Ana López")).toBeNull();
  });
});
