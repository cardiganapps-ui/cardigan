/* Draws the month recap as a picture to share. Totals only: it never
   receives a name, so it can't print one. */

export interface RecapImage {
  month: string;
  stats: { value: string; label: string }[];
  headline: { value: string; label: string };
  bars: { label: string; value: number }[];
  barsTitle: string;
}

const W = 1080, H = 1350, PAD = 96;

export async function drawRecap(d: RecapImage): Promise<Blob | null> {
  const display = "Nunito, 'Nunito Sans', system-ui, sans-serif";
  try { await Promise.all([document.fonts.load(`800 120px Nunito`), document.fonts.load(`600 36px Nunito`)]); } catch { /* system font */ }
  const canvas = document.createElement("canvas");
  canvas.width = W; canvas.height = H;
  const c = canvas.getContext("2d");
  if (!c) return null;

  const bg = c.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, "#5B9BAF");
  bg.addColorStop(1, "#234E5B");
  c.fillStyle = bg;
  c.fillRect(0, 0, W, H);
  const glow = c.createRadialGradient(W * 0.9, 60, 0, W * 0.9, 60, 760);
  glow.addColorStop(0, "rgba(255,255,255,0.22)");
  glow.addColorStop(1, "rgba(255,255,255,0)");
  c.fillStyle = glow;
  c.fillRect(0, 0, W, H);

  const text = (s: string, x: number, y: number, size: number, weight = 800, alpha = 1, align: CanvasTextAlign = "left", max = W - PAD * 2) => {
    c.textAlign = align;
    c.fillStyle = `rgba(255,255,255,${alpha})`;
    c.font = `${weight} ${size}px ${display}`;
    while (size > 18 && c.measureText(s).width > max) { size -= 2; c.font = `${weight} ${size}px ${display}`; }
    c.fillText(s, x, y);
  };

  text(d.month, PAD, 164, 46, 700, 0.85);
  text(d.headline.value, PAD - 6, 392, 236);
  text(d.headline.label, PAD, 456, 44, 700, 0.9);

  const cols = Math.max(1, d.stats.length);
  const gap = 24, boxW = (W - PAD * 2 - gap * (cols - 1)) / cols;
  d.stats.forEach((s, i) => {
    const x = PAD + i * (boxW + gap);
    c.fillStyle = "rgba(255,255,255,0.13)";
    c.beginPath();
    c.roundRect(x, 536, boxW, 196, 32);
    c.fill();
    text(s.value, x + 32, 640, 68, 800, 1, "left", boxW - 64);
    text(s.label, x + 32, 692, 30, 600, 0.82, "left", boxW - 64);
  });

  text(d.barsTitle, PAD, 836, 34, 700, 0.85);
  const base = 1130, tall = 232, peak = Math.max(1, ...d.bars.map(b => b.value));
  const slot = (W - PAD * 2) / d.bars.length;
  d.bars.forEach((b, i) => {
    const h = b.value > 0 ? Math.max(18, (b.value / peak) * tall) : 8;
    const x = PAD + i * slot + slot * 0.18, w = slot * 0.64;
    c.fillStyle = b.value === peak && b.value > 0 ? "#FFFFFF" : "rgba(255,255,255,0.34)";
    c.beginPath();
    c.roundRect(x, base - h, w, h, Math.min(14, h / 2));
    c.fill();
    text(b.label, x + w / 2, base + 46, 26, 700, 0.8, "center", slot);
  });

  text("cardigan", PAD, H - 72, 40, 800, 0.95);
  text("cardigan.mx", W - PAD, H - 72, 30, 600, 0.7, "right");
  return new Promise(res => canvas.toBlob(res, "image/png"));
}

/** "shared", "saved" (downloaded), "cancelled" or "failed". */
export async function shareImage(blob: Blob, name: string): Promise<"shared" | "saved" | "cancelled" | "failed"> {
  const file = new File([blob], name, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return "shared"; }
    catch (e) { if ((e as Error)?.name === "AbortError") return "cancelled"; }
  }
  try {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = name;
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 10_000);
    return "saved";
  } catch { return "failed"; }
}

/** Android's web view has neither file sharing nor downloads. */
export function canShareImage(native: boolean): boolean {
  if (!native) return true;
  try { return !!navigator.canShare?.({ files: [new File([""], "x.png", { type: "image/png" })] }); } catch { return false; }
}
