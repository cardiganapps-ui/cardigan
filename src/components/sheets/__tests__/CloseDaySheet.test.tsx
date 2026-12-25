/**
 * @vitest-environment happy-dom
 *
 * Closing the day writes sessions, payments and notes. Pinned here: nobody is
 * marked as paid by default, each answer reaches the right action once, and
 * a retry after a failure never repeats a payment.
 */
import { describe, it, expect, vi, afterEach, beforeEach } from "vitest";
import { cleanup, fireEvent, waitFor } from "@testing-library/react";
import { renderWithCardigan } from "../../../test/renderWithCardigan";
import { CloseDaySheet } from "../CloseDaySheet";

beforeEach(() => { localStorage.setItem("cardigan.lang", "es"); });
afterEach(() => { cleanup(); localStorage.clear(); });

const iso = "2026-06-15";
const created_at = "2026-06-01T15:00:00Z";
const s = (id: string, patient_id: string, patient: string, time: string) =>
  ({ id, patient_id, patient, initials: "X", time, date: "15-Jun", duration: 60, rate: 800, status: "completed", _autoCompleted: true, created_at });
const sessions = [s("s1", "p1", "Ana López", "10:00"), s("s2", "p2", "Luis Pérez", "12:00")];
const patients = [
  { id: "p1", name: "Ana López", initials: "AL", rate: 800, amountDue: 800, status: "active" },
  { id: "p2", name: "Luis Pérez", initials: "LP", rate: 800, amountDue: 800, status: "active" },
];

function setup(over: Record<string, unknown> = {}) {
  const ctx = {
    patients, upcomingSessions: sessions, payments: [], notes: [],
    onMarkCompleted: vi.fn(async () => true), onCancelSession: vi.fn(async () => true),
    createPayment: vi.fn(async () => true), createNote: vi.fn(async () => ({ id: "n1" })), ...over,
  };
  const onClosed = vi.fn();
  const utils = renderWithCardigan(<CloseDaySheet day={{ iso, isToday: true, sessions }} onClosed={onClosed} onCollect={vi.fn()} onClose={vi.fn()} />, ctx);
  const cta = () => utils.getByRole("button", { name: "Cerrar el día" });
  return { ...utils, ctx, onClosed, cta };
}

describe("CloseDaySheet", () => {
  it("records attendance and no payment unless told", async () => {
    const { ctx, cta, onClosed, findByText } = setup();
    fireEvent.click(cta());
    await findByText("Día cerrado");
    expect(ctx.onMarkCompleted).toHaveBeenCalledTimes(2);
    expect(ctx.createPayment).not.toHaveBeenCalled();
    expect(ctx.createNote).not.toHaveBeenCalled();
    expect(onClosed).toHaveBeenCalledTimes(1);
  });

  it("sends each answer to its own action", async () => {
    const { ctx, cta, findByText, getAllByRole, getAllByLabelText } = setup();
    fireEvent.click(getAllByLabelText("Pagó")[0]);                     // Ana paid
    fireEvent.click(getAllByRole("tab", { name: "No vino" })[1] ?? getAllByRole("button", { name: "No vino" })[1]); // Luis didn't come
    fireEvent.click(cta());
    await findByText("Día cerrado");
    expect(ctx.onMarkCompleted).toHaveBeenCalledWith(sessions[0]);
    expect(ctx.onCancelSession).toHaveBeenCalledWith(sessions[1], false, "No asistió");
    expect(ctx.createPayment).toHaveBeenCalledTimes(1);
    expect(ctx.createPayment).toHaveBeenCalledWith(expect.objectContaining({ patientName: "Ana López", amount: 800, date: "15-Jun" }));
  });

  it("never repeats a payment when retrying after a failure", async () => {
    const createNote = vi.fn().mockResolvedValueOnce(null).mockResolvedValue({ id: "n1" });
    const { ctx, cta, findByText, findByRole, getAllByLabelText, getAllByText, getByPlaceholderText, onClosed } = setup({ createNote });
    fireEvent.click(getAllByLabelText("Pagó")[0]);
    fireEvent.click(getAllByText("Agregar nota")[0]);
    fireEvent.change(getByPlaceholderText("¿Algo que quieras recordar?"), { target: { value: "Traer diario" } });
    fireEvent.click(cta());
    expect((await findByRole("alert")).textContent).toContain("no se repite");
    expect(onClosed).not.toHaveBeenCalled();
    fireEvent.click(cta());
    await findByText("Día cerrado");
    expect(ctx.createPayment).toHaveBeenCalledTimes(1);
    expect(ctx.onMarkCompleted).toHaveBeenCalledTimes(2);
    expect(createNote).toHaveBeenCalledTimes(2);
  });

  it("refuses an empty amount", async () => {
    const { ctx, cta, findByRole, getAllByLabelText } = setup();
    fireEvent.click(getAllByLabelText("Pagó")[0]);
    fireEvent.change(getAllByLabelText("Monto")[0], { target: { value: "" } });
    fireEvent.click(cta());
    expect((await findByRole("alert")).textContent).toContain("Escribe cuánto");
    expect(ctx.onMarkCompleted).not.toHaveBeenCalled();
  });

  it("ignores a double tap", async () => {
    const { ctx, cta, findByText, getAllByLabelText } = setup();
    fireEvent.click(getAllByLabelText("Pagó")[0]);
    const b = cta();
    fireEvent.click(b); fireEvent.click(b);
    await findByText("Día cerrado");
    await waitFor(() => expect(ctx.createPayment).toHaveBeenCalledTimes(1));
  });
});
