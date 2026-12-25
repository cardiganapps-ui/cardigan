/* ── Christmas 2026 email ─────────────────────────────────────────────
   A knitted card. The bands are images (scripts/navidad-art.py); the
   recipient's name is an HTML table on the same 61-stitch grid, so it
   shows even where images are blocked and nobody's name goes in a URL.

   Three versions of the letter:
     active  used Cardigan in the last 30 days → thanks + their year
     paused  has patients but stopped          → everything is still here
     fresh   never added a patient             → how to start
   Pure: no network, no database. */


export type NavidadSegment = "active" | "paused" | "fresh";

export interface NavidadData {
  firstName: string;
  segment: NavidadSegment;
  profession?: string | null;
  /** Sessions given, patients and notes up to the last day of use. */
  sessions: number;
  patients: number;
  notes: number;
  createdAt?: string | null;
  /** We once told this person that a trial was ending. */
  toldAboutTrial?: boolean;
  /** Where the artwork is served from. */
  assetBase?: string;
  unsubscribeUrl: string;
}

const APP = "https://cardigan.mx";
const COLS = 61;
const TEAL = "#1E4B59";
const CREAM = "#F7EFE1";
const RED = "#B93434";
const INK = "#22343A";
const SANS = "Nunito,'Avenir Next',Avenir,'Segoe UI',Roboto,Helvetica,Arial,sans-serif";

const WORDS: Record<string, { session: [string, string]; client: [string, string]; given: [string, string]; work: string; plan: string }> = {
  psychologist:  { session: ["sesión", "sesiones"], client: ["paciente", "pacientes"], given: ["dada", "dadas"], work: "tu consulta", plan: "de la sesión" },
  nutritionist:  { session: ["consulta", "consultas"], client: ["paciente", "pacientes"], given: ["dada", "dadas"], work: "tu consulta", plan: "de la consulta" },
  tutor:         { session: ["clase", "clases"], client: ["alumno", "alumnos"], given: ["dada", "dadas"], work: "tus clases", plan: "de la clase" },
  music_teacher: { session: ["clase", "clases"], client: ["alumno", "alumnos"], given: ["dada", "dadas"], work: "tus clases", plan: "de la clase" },
  trainer:       { session: ["entrenamiento", "entrenamientos"], client: ["cliente", "clientes"], given: ["dado", "dados"], work: "tus entrenamientos", plan: "del entrenamiento" },
};

function esc(s: string): string {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

/** "DRA. maría josé" → "María". Empty when there is nothing usable. */
export function firstNameFrom(fullName: string | null | undefined): string {
  const words = (fullName || "").trim().split(/\s+/)
    .filter((w) => w && !/^(dra?|lic|licda|psic|psicóloga?|psicologa|psicologo|mtr[oa]|mtra|ing|nut|prof|profa|lnc?a?)\.?$/i.test(w));
  const w = words.map((x) => x.replace(/[^\p{L}'-]/gu, "")).find((x) => x.length > 1);
  if (!w) return "";
  // Keep names people wrote with care ("DeAnna"); fix shouting and lowercase.
  if (w === w.toUpperCase() || w === w.toLowerCase()) {
    return w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  }
  return w;
}

/* ── The knitted name ── */

const GLYPHS: Record<string, string> = {
  A: "01110 10001 10001 11111 10001 10001 10001", B: "11110 10001 10001 11110 10001 10001 11110",
  C: "01111 10000 10000 10000 10000 10000 01111", D: "11110 10001 10001 10001 10001 10001 11110",
  E: "11111 10000 10000 11110 10000 10000 11111", F: "11111 10000 10000 11110 10000 10000 10000",
  G: "01111 10000 10000 10011 10001 10001 01111", H: "10001 10001 10001 11111 10001 10001 10001",
  I: "111 010 010 010 010 010 111", J: "00111 00010 00010 00010 00010 10010 01100",
  K: "10001 10010 10100 11000 10100 10010 10001", L: "10000 10000 10000 10000 10000 10000 11111",
  M: "10001 11011 10101 10101 10001 10001 10001", N: "10001 11001 10101 10101 10011 10001 10001",
  O: "01110 10001 10001 10001 10001 10001 01110", P: "11110 10001 10001 11110 10000 10000 10000",
  Q: "01110 10001 10001 10001 10101 10010 01101", R: "11110 10001 10001 11110 10100 10010 10001",
  S: "01111 10000 10000 01110 00001 00001 11110", T: "11111 00100 00100 00100 00100 00100 00100",
  U: "10001 10001 10001 10001 10001 10001 01110", V: "10001 10001 10001 10001 10001 01010 00100",
  W: "10001 10001 10001 10101 10101 11011 10001", X: "10001 10001 01010 00100 01010 10001 10001",
  Y: "10001 10001 01010 00100 00100 00100 00100", Z: "11111 00001 00010 00100 01000 10000 11111",
  "-": "000 000 000 111 000 000 000", " ": "00 00 00 00 00 00 00",
};
const MARKS: Record<string, string> = { "\u0301": "00010 00100", "\u0303": "01101 10110", "\u0308": "01010 00000", "\u0300": "01000 00100" };

/** Nine rows of 0/1 (two for accents), or null if it can't be knitted. */
export function knitWord(word: string): string[] | null {
  const letters = [...word.toUpperCase().normalize("NFD")];
  const rows: string[] = Array(9).fill("");
  let any = false;
  for (let i = 0; i < letters.length; i += 1) {
    const g = GLYPHS[letters[i]];
    if (!g) return null;
    const body = g.split(" ");
    const w = body[0].length;
    let mark = ["0".repeat(w), "0".repeat(w)];
    if (MARKS[letters[i + 1]]) {
      const m = MARKS[letters[i + 1]].split(" ");
      mark = w === 5 ? m : m.map((r) => r.slice(1, 4));
      i += 1;
    }
    [...mark, ...body].forEach((r, k) => { rows[k] += (any ? "0" : "") + r; });
    any = true;
  }
  return any && rows[0].length <= COLS - 2 ? rows : null;
}

function nameTable(name: string, base: string): string {
  const rows = knitWord(name);
  if (!rows) {
    return `<tr><td bgcolor="${TEAL}" align="center" style="background:${TEAL};padding:14px 24px 18px;font-family:${SANS};font-size:40px;line-height:46px;font-weight:800;color:${CREAM};">${esc(name)}</td></tr>`;
  }
  const left = Math.floor((COLS - rows[0].length) / 2);
  const grid = [...rows, "", ""].map((r) => "0".repeat(left) + r + "0".repeat(COLS - left - r.length));
  // One cell per run of equal stitches: a tenth of the size of one per
  // stitch, and no hairline gaps inside a stroke.
  const body = grid.map((r) => `<tr>${(r.match(/0+|1+/g) || []).map((run) => {
    const span = run.length > 1 ? ` colspan="${run.length}"` : "";
    return run[0] === "1"
      ? `<td${span} class="k s${run.length}" height="6" bgcolor="#F2BE5C"></td>`
      : `<td${span} class="k" height="6"></td>`;
  }).join("")}</tr>`).join("\n");
  return `<tr><td bgcolor="${TEAL}" style="background:${TEAL};padding:0;"><table role="img" aria-label="${esc(name)}" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;table-layout:fixed;border-collapse:collapse;font-size:0;line-height:0;background:${TEAL} url(${base}/liso.jpg) 0 0/100% 100% no-repeat;">${body}</table></td></tr>`;
}

/* ── Copy ── */

const MONTHS = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "septiembre", "octubre", "noviembre", "diciembre"];
const plural = (n: number, [one, many]: [string, string]) => (n === 1 ? one : many);

interface Copy {
  subject: string; preheader: string; title: string; intro: string[];
  figures: { n: number; label: string }[]; after: string[]; cta: string; ctaUrl: string; steps?: string[];
}

function copyFor(d: NavidadData): Copy {
  const w = WORDS[d.profession || ""] || WORDS.psychologist;
  const name = d.firstName;
  const hey = (s: string) => (name ? `${name}, ${s}` : s.charAt(0).toUpperCase() + s.slice(1));
  // Small numbers read as a reproach, not as thanks.
  const figures = [
    { n: d.sessions, min: 5, label: `${plural(d.sessions, w.session)} ${plural(d.sessions, w.given)}` },
    { n: d.patients, min: 3, label: plural(d.patients, w.client) },
    { n: d.notes, min: 5, label: plural(d.notes, ["nota", "notas"]) },
  ].filter((f) => f.n >= f.min);
  const month = d.createdAt ? MONTHS[new Date(d.createdAt).getUTCMonth()] : null;

  if (d.segment === "active") {
    return {
      subject: hey("gracias por este año"),
      preheader: "Tejimos algo para ti. Y sí, Cardigan es gratis.",
      title: name ? `Gracias por este año, ${name}.` : "Gracias por este año.",
      intro: [figures.length
        ? `Confiaste en Cardigan para llevar ${w.work}, y eso significa mucho para nosotros. Así se ve lo que hiciste${month ? ` desde ${month}` : ""}:`
        : `Confiaste en Cardigan para llevar ${w.work}, y eso significa mucho para nosotros.`],
      figures,
      after: ["Detrás de cada número hay alguien a quien le diste tu tiempo. Ojalá hoy el tiempo sea para ti."],
      cta: "Abrir Cardigan", ctaUrl: `${APP}/`,
    };
  }
  if (d.segment === "paused") {
    return {
      subject: hey("tu lugar en Cardigan sigue aquí"),
      preheader: "Todo quedó como lo dejaste, y ahora es completamente gratis.",
      title: name ? `Tu lugar sigue aquí, ${name}.` : "Tu lugar sigue aquí.",
      intro: [figures.length
        ? "Gracias por darle una oportunidad a Cardigan este año. Guardamos todo tal como lo dejaste:"
        : "Gracias por darle una oportunidad a Cardigan este año. Guardamos todo tal como lo dejaste."],
      figures,
      after: ["Si la agenda se te fue quedando a un lado, enero es buen momento para retomarla. No tienes que empezar de cero."],
      cta: "Retomar donde me quedé", ctaUrl: `${APP}/`,
    };
  }
  return {
    subject: hey("Cardigan es gratis: estrénalo en 2027"),
    preheader: `Empieza el año con ${w.work} en orden. Te toma un par de minutos.`,
    title: name ? `Te guardamos un lugar, ${name}.` : "Te guardamos un lugar.",
    intro: ["Gracias por abrir tu cuenta este año. Aún no la estrenas, y el inicio de año es un gran momento. Son tres pasos:"],
    figures: [],
    steps: [`Agrega a tu primer ${w.client[0]}.`, `Elige el día y la hora ${w.plan}.`, "Cardigan arma tu agenda y lleva la cuenta de los pagos."],
    after: [],
    cta: `Agregar a mi primer ${w.client[0]}`, ctaUrl: `${APP}/?fab=patient`,
  };
}

/* ── Markup ── */

export function composeNavidad(d: NavidadData): { subject: string; html: string; text: string } {
  const base = `${d.assetBase || APP}/navidad`;
  const c = copyFor(d);
  const p = (s: string, extra = "") => `<p style="margin:0 0 18px;font-family:${SANS};font-size:17px;line-height:27px;color:${INK};${extra}">${esc(s)}</p>`;
  const band = (file: string, w: number, h: number, alt: string) =>
    `<tr><td bgcolor="${TEAL}" style="background:${TEAL};font-size:0;line-height:0;padding:0;"><img src="${base}/${file}" width="${w}" height="${h}" alt="${esc(alt)}" class="band" style="display:block;width:100%;height:auto;border:0;font-family:${SANS};font-size:22px;line-height:30px;color:${CREAM};text-align:center;"></td></tr>`;

  const figures = c.figures.length ? `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:4px 0 24px;border-top:3px dotted ${RED};border-bottom:3px dotted ${RED};"><tr>
${c.figures.map((f) => `<td align="center" valign="top" width="${Math.floor(100 / c.figures.length)}%" style="padding:20px 6px 18px;font-family:${SANS};"><div class="num" style="font-size:${c.figures.some((x) => x.n > 999) ? 32 : 42}px;line-height:46px;font-weight:800;letter-spacing:-1.5px;color:${TEAL};">${f.n.toLocaleString("es-MX")}</div><div style="font-size:15px;line-height:20px;color:${INK};">${esc(f.label)}</div></td>`).join("\n")}
</tr></table>` : "";

  const steps = c.steps ? `
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;">
${c.steps.map((s, i) => `<tr><td width="52" valign="top" style="padding:0 0 14px;"><table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td width="38" height="38" align="center" valign="middle" bgcolor="${RED}" style="background:${RED};border-radius:19px;font-family:${SANS};font-size:18px;font-weight:800;color:#ffffff;">${i + 1}</td></tr></table></td><td valign="middle" style="padding:0 0 14px;font-family:${SANS};font-size:17px;line-height:25px;color:${INK};">${esc(s)}</td></tr>`).join("\n")}
</table>` : "";

  const trial = d.toldAboutTrial
    ? "Si antes te escribimos que tu prueba terminaba, ya no aplica: tu cuenta tiene todo abierto."
    : "Tu cuenta ya tiene todo abierto.";

  const html = `<!doctype html>
<html lang="es" xmlns="http://www.w3.org/1999/xhtml">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="color-scheme" content="light only">
<meta name="supported-color-schemes" content="light only">
<title>${esc(c.subject)}</title>
<style>
:root{color-scheme:light only;}
body{margin:0;padding:0;-webkit-text-size-adjust:100%;}
.k{height:1.48vw;padding:0;}
.cta:hover{background:#8F2526 !important;}
@media (min-width:641px){
.page{padding:28px 12px !important;}
.k{height:9px !important;}
.pad{padding-left:48px !important;padding-right:48px !important;}
.h1{font-size:36px !important;line-height:41px !important;}
.num{font-size:50px !important;line-height:52px !important;}
}
</style>
<!-- Apart, because Gmail can drop a whole style block over a url(). -->
<style>
@font-face{font-family:Nunito;font-weight:400 800;src:url(${d.assetBase || APP}/fonts/nunito-400-latin.woff2) format("woff2");}
${[1, 2, 3, 4, 5].map((n) => `.s${n}{background-image:url(${base}/punto.png);background-size:${+(100 / n).toFixed(3)}% 100%;}`).join("\n")}
</style>
</head>
<body style="margin:0;padding:0;background:#E4ECEE;">
<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;">${esc(c.preheader)}${"&#847;&zwnj;&nbsp;".repeat(60)}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="#E4ECEE" style="background:#E4ECEE;"><tr><td align="center" class="page" style="padding:0;">
<table role="presentation" class="card" width="100%" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:610px;background:#ffffff;">
${band("luces.gif", 610, 99, "")}
${band("feliz.jpg", 610, 180, "Feliz Navidad")}
${d.firstName ? nameTable(d.firstName, base) : ""}
${band("renos.jpg", 610, 252, "Renos, árboles y un copo de nieve tejidos")}
<tr><td class="pad" style="padding:34px 24px 12px;">
<h1 class="h1" style="margin:0 0 16px;font-family:${SANS};font-size:30px;line-height:35px;font-weight:800;letter-spacing:-.6px;color:${TEAL};">${esc(c.title)}</h1>
${c.intro.map((s) => p(s)).join("\n")}${figures}${steps}${c.after.map((s) => p(s)).join("\n")}
</td></tr>
<tr><td class="pad" bgcolor="${CREAM}" style="background:${CREAM};padding:32px 24px 34px;">
<h2 style="margin:0 0 10px;font-family:${SANS};font-size:27px;line-height:32px;font-weight:800;letter-spacing:-.3px;color:${RED};">Cardigan es completamente gratis</h2>
${p(`Todas las funciones, sin tarjeta y sin periodo de prueba. ${trial}`, "margin-bottom:24px;")}
<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr><td bgcolor="${RED}" class="cta" style="background:${RED};border-radius:28px;"><a href="${esc(c.ctaUrl)}" class="cta" style="display:inline-block;padding:16px 30px;border-radius:28px;font-family:${SANS};font-size:17px;line-height:22px;font-weight:800;color:#ffffff;text-decoration:none;">${esc(c.cta)}</a></td></tr></table>
</td></tr>
<tr><td class="pad" style="padding:34px 24px 20px;">
<h2 style="margin:0 0 8px;font-family:${SANS};font-size:27px;line-height:32px;font-weight:800;letter-spacing:-.3px;color:${TEAL};">Desabotona tu regalo</h2>
${p("Este cárdigan tiene cuatro botones, y cada uno esconde algo que ya puedes usar. Toca uno.", "margin-bottom:0;")}
</td></tr>
<tr><td style="padding:0;background:${TEAL};" bgcolor="${TEAL}"><table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="table-layout:fixed;"><tr>
${[1, 2, 3, 4].map((n) => `<td width="25%" style="font-size:0;line-height:0;padding:0;"><a href="${APP}/navidad/#${n}" style="text-decoration:none;"><img src="${base}/broche-${n}.jpg" width="152" alt="Botón ${n}" style="display:block;width:100%;height:auto;border:0;font-family:${SANS};font-size:15px;line-height:60px;color:${CREAM};text-align:center;"></a></td>`).join("")}
</tr></table></td></tr>
<tr><td class="pad" style="padding:32px 24px 28px;">
${p("Que estas fiestas te encuentren con calma y en buena compañía.", "margin-bottom:14px;")}
<p style="margin:0;font-family:${SANS};font-size:17px;line-height:25px;color:${INK};">Un abrazo,<br><strong style="color:${TEAL};">El Equipo de Cardigan</strong></p>
</td></tr>
${band("resorte.jpg", 610, 36, "")}
</table>
<p style="margin:18px auto 0;max-width:560px;padding:0 20px 24px;font-family:${SANS};font-size:13px;line-height:20px;color:#55686E;">Recibes este correo porque tienes una cuenta en Cardigan (cardigan.mx). <a href="${esc(d.unsubscribeUrl)}" style="color:#55686E;">No quiero recibir correos como este</a></p>
</td></tr></table>
</body></html>`;

  const text = [
    d.firstName ? `Feliz Navidad, ${d.firstName}` : "Feliz Navidad", "",
    c.title, "", ...c.intro, "",
    ...c.figures.map((f) => `- ${f.n.toLocaleString("es-MX")} ${f.label}`),
    ...(c.steps || []).map((s, i) => `${i + 1}. ${s}`),
    "", ...c.after, "",
    "CARDIGAN ES COMPLETAMENTE GRATIS", `Todas las funciones, sin tarjeta y sin periodo de prueba. ${trial}`, "",
    `${c.cta}: ${c.ctaUrl}`, "",
    `Desabotona tu regalo: ${APP}/navidad/`, "",
    "Que estas fiestas te encuentren con calma y en buena compañía.", "",
    "Un abrazo,", "El Equipo de Cardigan", "",
    `Para no recibir correos como este: ${d.unsubscribeUrl}`,
  ].join("\n").replace(/\n{3,}/g, "\n\n");

  return { subject: c.subject, html, text };
}

