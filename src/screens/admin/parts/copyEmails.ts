/* Copy a list of accounts' addresses for pasting into an email client.
   The in-app inbox only reaches people who open Cardigan, so email is
   the way to reach someone who has gone quiet. */
export async function copyEmails(
  accounts: { email?: string }[],
  showToast?: (msg: string, type?: string) => unknown,
) {
  const emails = [...new Set(accounts.map((a) => a.email).filter(Boolean))];
  if (emails.length === 0) {
    showToast?.("No hay correos que copiar", "warning");
    return;
  }
  try {
    await navigator.clipboard.writeText(emails.join(", "));
    showToast?.(`${emails.length} correo${emails.length === 1 ? "" : "s"} copiado${emails.length === 1 ? "" : "s"}. Pégalos en CCO.`, "success");
  } catch {
    showToast?.("No se pudieron copiar los correos", "error");
  }
}
