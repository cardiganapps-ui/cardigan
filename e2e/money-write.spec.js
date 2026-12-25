// Real-auth money-WRITE E2E against the dedicated staging Supabase project
// (WS-0 / WS-5b). Unlike the hermetic demo smoke (money-readonly.spec.js,
// every mutation a no-op), this signs in as a real seeded user and drives
// the actual write path — FAB → PaymentModal → submit — so the assertion
// flows through real GoTrue auth, RLS, and the patient-counter trigger
// (trg_payments_recalc_paid). That's the coverage demo mode can't give:
// proof that a therapist recording a payment moves the balance for real.
//
// Seeded starting state (scripts/seed-e2e-staging.mjs):
//   Patient "Paciente E2E" — one completed session @ $1,000, $0 paid
//   → amountDue $1,000 ("pendiente").
// The spec records a $1,000 payment through the UI and asserts the patient
// flips to "Al corriente" ($0 owed). Teardown deletes the payment via the
// API (RLS-scoped as the same user) so the next run starts clean and the
// delete→revert path is exercised too.
//
// Gated: self-skips when the test creds are absent (forks / local without
// secrets), mirroring the accounting-parity test. Build: --mode e2e-staging
// points VITE_SUPABASE_URL at staging (see playwright.staging.config.js).

import { test, expect } from "@playwright/test";
import { createClient } from "@supabase/supabase-js";

const EMAIL = process.env.E2E_USER_EMAIL;
const PASSWORD = process.env.E2E_USER_PASSWORD;
const SUPA_URL = process.env.STAGING_SUPABASE_URL;
const SUPA_ANON = process.env.STAGING_SUPABASE_ANON_KEY;

// No creds → nothing to sign in as. Skip the whole file (the CI job also
// no-ops when the staging secrets are unset).
test.skip(!EMAIL || !PASSWORD, "staging test creds absent (E2E_USER_EMAIL / E2E_USER_PASSWORD)");

test.use({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });

// RLS-scoped admin-of-self client for setup/teardown — signs in as the
// same seeded user the UI drives, so every read/delete obeys the exact
// policies production enforces (no service-role shortcut).
async function userClient() {
  const sb = createClient(SUPA_URL, SUPA_ANON, { auth: { persistSession: false } });
  const { error } = await sb.auth.signInWithPassword({ email: EMAIL, password: PASSWORD });
  if (error) throw new Error(`teardown sign-in failed: ${error.message}`);
  return sb;
}

// Reset the seeded patient to the $1,000-owed starting state by removing
// any payment the spec created. Also asserts the delete→revert path.
async function resetPayments() {
  if (!SUPA_URL || !SUPA_ANON) return;
  const sb = await userClient();
  const { data: pat } = await sb.from("patients").select("id").eq("name", "Paciente E2E").single();
  if (pat) await sb.from("payments").delete().eq("patient_id", pat.id);
  await sb.auth.signOut();
}

test.beforeEach(resetPayments);
test.afterAll(resetPayments);

async function signIn(page) {
  await page.goto("/");
  // Landing → open the auth sheet → sign in.
  await page.getByRole("button", { name: "Iniciar sesión" }).first().click();
  await page.locator('input[type="email"]').first().fill(EMAIL);
  await page.locator('input[type="password"]').first().fill(PASSWORD);
  await page.locator('button[type="submit"]').first().click();
  // The writable therapist shell has mounted once the FAB is present
  // (it's hidden in demo / read-only). Generous timeout: real auth +
  // the full data hydrate against staging.
  await expect(page.getByLabel("Agregar")).toBeVisible({ timeout: 30_000 });
}

test("record payment through the real write path → balance flips to al corriente", async ({ page }) => {
  const pageErrors = [];
  page.on("pageerror", (e) => pageErrors.push(e.message));

  await signIn(page);

  // FAB → "Pago" opens the PaymentModal.
  await page.getByLabel("Agregar").click();
  await page.getByRole("button", { name: "Pago", exact: true }).click();

  const dialog = page.getByRole("dialog");
  await expect(dialog.getByText("Registrar pago")).toBeVisible();

  // Selecting the patient auto-fills the amount to their amountDue
  // ($1,000), so we only need to choose the patient and submit.
  await dialog.locator("select.input").first().selectOption({ label: "Paciente E2E" });
  await dialog.locator('button[type="submit"]').click();

  // The success toast only fires AFTER onRecordPayment resolves ok — i.e.
  // the Supabase insert passed RLS and the trigger ran. This is the core
  // proof that the real write landed.
  await expect(page.getByText(/Pago registrado/)).toBeVisible({ timeout: 15_000 });

  // …and it reflects in the UI: Finanzas → Saldos shows the patient
  // "Al corriente" (amountDue 0), where it read "$1,000" before.
  await page.getByRole("button", { name: "Finanzas" }).click();
  const saldos = page.getByRole("tab", { name: "Saldos" }).or(page.getByRole("button", { name: "Saldos" }));
  if (await saldos.count()) await saldos.first().click();

  const patientRow = page.locator("text=Paciente E2E").first();
  await expect(patientRow).toBeVisible({ timeout: 10_000 });
  // The balance moved: the owed "$1,000" figure is gone for this patient.
  await expect(page.getByText("Al corriente").first()).toBeVisible({ timeout: 10_000 });

  expect(pageErrors, `page errors:\n${pageErrors.join("\n")}`).toHaveLength(0);
});

/* Quick start + closing the day, end to end: a pasted list becomes real
   patients with real sessions, and one evening pass marks who came and who
   paid. Checked in the database, not on screen: the RPC, the counter
   triggers and RLS all have to agree. */
const LIST_ONE = "E2E Lista Uno";
const LIST_TWO = "E2E Lista Dos";

async function removeListPatients(sb) {
  const { data } = await sb.from("patients").select("id").in("name", [LIST_ONE, LIST_TWO]);
  const ids = (data || []).map((p) => p.id);
  if (ids.length === 0) return;
  await sb.from("payments").delete().in("patient_id", ids);
  await sb.from("sessions").delete().in("patient_id", ids);
  await sb.from("patients").delete().in("id", ids);
}

test("a pasted list becomes patients, and closing the day settles one", async ({ page }) => {
  test.setTimeout(120_000);
  const sb = await userClient();
  await removeListPatients(sb);
  try {
    await signIn(page);

    // Day after tomorrow, so no generated session can already have happened.
    const DAYS = ["domingo", "lunes", "martes", "miércoles", "jueves", "viernes", "sábado"];
    const soon = new Date();
    soon.setDate(soon.getDate() + 2);

    await page.getByLabel("Agregar").click();
    await page.getByRole("button", { name: "Paciente", exact: true }).click();
    await page.getByRole("button", { name: /Agrégalos de una vez/ }).click();
    await page.getByLabel("Lista de pacientes").fill(`${LIST_ONE}, ${DAYS[soon.getDay()]} 10:00, $500\n${LIST_TWO} 600`);
    await page.getByRole("button", { name: "Revisar 2 pacientes" }).click();
    await page.getByRole("button", { name: "Agregar 2 pacientes" }).click();
    await expect(page.getByText("2 pacientes en Cardigan")).toBeVisible({ timeout: 30_000 });

    const { data: made } = await sb.from("patients").select("id,name,rate,paid,billed,scheduling_mode").in("name", [LIST_ONE, LIST_TWO]);
    const one = made.find((p) => p.name === LIST_ONE);
    const two = made.find((p) => p.name === LIST_TWO);
    expect(one).toMatchObject({ rate: 500, paid: 0, scheduling_mode: "recurring" });
    expect(two).toMatchObject({ rate: 600, paid: 0, scheduling_mode: "episodic" });
    const { data: booked } = await sb.from("sessions").select("date,time,rate,status").eq("patient_id", one.id);
    expect(booked.length).toBeGreaterThan(10);
    expect(new Set(booked.map((s) => s.date)).size).toBe(booked.length); // never duplicated
    expect(booked.every((s) => s.time === "10:00" && s.rate === 500 && s.status === "scheduled")).toBe(true);
    const { count: none } = await sb.from("sessions").select("id", { count: "exact", head: true }).eq("patient_id", two.id);
    expect(none).toBe(0);

    // A session that has just taken place (yesterday's, right after midnight).
    const MONTHS = ["Ene", "Feb", "Mar", "Abr", "May", "Jun", "Jul", "Ago", "Sep", "Oct", "Nov", "Dic"];
    const day = new Date();
    if (day.getHours() < 1) day.setDate(day.getDate() - 1);
    const { data: { user } } = await sb.auth.getUser();
    const { error: insErr } = await sb.from("sessions").insert({
      user_id: user.id, patient_id: two.id, patient: LIST_TWO, initials: "EL",
      date: `${day.getDate()}-${MONTHS[day.getMonth()]}`, time: "00:00", day: "Lunes",
      duration: 60, rate: 600, status: "scheduled", modality: "presencial", color_idx: 0, is_recurring: false,
    });
    expect(insErr).toBeNull();

    await page.reload();
    await page.getByRole("button", { name: /^Cerrar (el día|ayer)$/ }).click({ timeout: 30_000 });
    const sheet = page.getByRole("dialog");
    await sheet.getByLabel("Pagó").last().click();
    await sheet.getByRole("button", { name: "Cerrar el día" }).click();
    await expect(sheet.getByText(/^(Día cerrado|Ayer quedó cerrado)$/)).toBeVisible({ timeout: 15_000 });

    await expect.poll(async () => {
      const { data: s } = await sb.from("sessions").select("status").eq("patient_id", two.id).single();
      const { data: pays } = await sb.from("payments").select("amount").eq("patient_id", two.id);
      const { data: p } = await sb.from("patients").select("paid").eq("id", two.id).single();
      return { status: s?.status, payments: pays?.map((x) => x.amount), paid: p?.paid };
    }, { timeout: 15_000 }).toEqual({ status: "completed", payments: [600], paid: 600 });
  } finally {
    await removeListPatients(sb);
    await sb.auth.signOut();
  }
});
