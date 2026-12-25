/* ── /api/email-baja?u=<id>&t=<signature> ─────────────────────────────
   Unsubscribe. GET only shows a button, because mail scanners open every
   link; POST does it. Mail apps' own "unsubscribe" button POSTs here
   directly (List-Unsubscribe-Post). */

import { getServiceClient } from "./_admin.js";
import { withSentry } from "./_sentry.js";
import { optOut, verifyUnsubscribe } from "./_optout.js";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Row = any;

function page(title: string, body: string): string {
  return `<!doctype html><html lang="es-MX"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex"><title>${title} | Cardigan</title><style>body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#F7EFE1;color:#22343A;font:17px/1.55 "Avenir Next","Segoe UI",sans-serif}main{max-width:420px;padding:32px 24px}h1{margin:0 0 10px;font-size:28px;line-height:1.15;color:#1E4B59}p{margin:0 0 22px}button,a.b{display:inline-block;border:0;border-radius:28px;padding:14px 28px;background:#1E4B59;color:#fff;font:inherit;font-weight:700;text-decoration:none;cursor:pointer}</style></head><body><main><h1>${title}</h1>${body}</main></body></html>`;
}

async function handler(req: Row, res: Row) {
  const { u, t } = req.query || {};
  res.setHeader("Content-Type", "text/html; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  if (req.method !== "GET" && req.method !== "POST") return res.status(405).send(page("Método no permitido", ""));
  if (!verifyUnsubscribe(u, t)) {
    return res.status(400).send(page("Este enlace no funciona", "<p>Puede que esté incompleto. Ábrelo de nuevo desde el correo.</p>"));
  }
  if (req.method === "GET") {
    return res.status(200).send(page("¿Dejar de recibir nuestros correos?",
      "<p>Seguirás recibiendo solo los avisos de tu cuenta, como cambios de contraseña.</p><form method=\"post\"><button type=\"submit\">Sí, no me escriban más</button></form>"));
  }
  await optOut(getServiceClient(), u);
  return res.status(200).send(page("Listo", "<p>Ya no te enviaremos correos como ese. Tu cuenta de Cardigan sigue igual.</p><a class=\"b\" href=\"/\">Abrir Cardigan</a>"));
}

export default withSentry(handler, { name: "email-baja" });
