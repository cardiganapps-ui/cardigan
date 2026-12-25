/* A cardigan you unbutton. Each side of the cloth is drawn once and then
   painted in thin horizontal slices, each pushed outwards by however far
   the front is open at that height, so the knit bends as buttons come undone. */
(function () {
  "use strict";
  var GIFTS = {
    1: { title: "Te avisa antes de cada cita", text: "Activa las notificaciones en Ajustes y Cardigan te recuerda tu próxima cita, con el tiempo que tú elijas.", link: "Activar recordatorios", href: "/?screen=settings" },
    2: { title: "Tu agenda en tu calendario", text: "Conéctala con Google Calendar, iPhone u Outlook y ve tus citas junto a todo lo demás.", link: "Conectar mi calendario", href: "/?screen=settings" },
    3: { title: "Quién te debe, sin hacer cuentas", text: "Registra un pago y el saldo de esa persona se actualiza solo.", link: "Ver mis finanzas", href: "/?screen=finances" },
    4: { title: "Notas bajo llave", text: "Ponles una contraseña y tus notas se guardan cifradas.", link: "Cifrar mis notas", href: "/?screen=settings" },
  };
  var stage = document.getElementById("stage");
  var canvas = document.getElementById("cloth");
  var ctx = canvas.getContext("2d");
  var buttons = [].slice.call(document.querySelectorAll(".btn"));
  var titleEl = document.getElementById("title");
  var textEl = document.getElementById("text");
  var linkEl = document.getElementById("link");
  var calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  var W = 0, H = 0, dpr = 1, left = null, right = null, art = null, raf = 0, last = 0;
  // Openings, as a share of half the width: neck, four buttons, hem.
  var AT = [0, 0.17, 0.39, 0.61, 0.83, 1];
  var gap = [0.3, 0, 0, 0, 0, 0], speed = [0, 0, 0, 0, 0, 0];
  var undone = {};

  function target(i) {
    var n = buttons.filter(function (b) { return undone[b.dataset.n]; }).length;
    if (n === 4) {
      // All the way open, but the buttons stay on screen.
      var most = (W / 2 - left.band / 2 - buttons[0].offsetWidth / 2 - 4) / (W / 2);
      return Math.min(most + (i === 0 || i === 5 ? 0.1 : 0), [0.94, 0.84, 0.78, 0.78, 0.82, 0.9][i]);
    }
    // A share of the width, but a wide screen doesn't need a wide hole.
    var k = Math.max(0.42, Math.min(1, 680 / W));
    if (i === 0) return (undone[1] ? 0.46 : 0.3) * k;
    if (i === 5) return (undone[4] ? 0.4 : 0.05) * k;
    if (!undone[i]) return 0;
    // Wider when a neighbour is open too: nothing left holding it.
    return k * (0.26 + (undone[i - 1] || i === 1 ? 0.07 : 0) + (undone[i + 1] || i === 4 ? 0.07 : 0));
  }

  // Smooth curve through the six openings.
  function openingAt(y) {
    var i = 0;
    while (i < 4 && y > AT[i + 1]) i++;
    var t = Math.min(1, Math.max(0, (y - AT[i]) / (AT[i + 1] - AT[i])));
    var s = t * t * (3 - 2 * t);
    return Math.max(0, gap[i] + (gap[i + 1] - gap[i]) * s);
  }

  function load(src) {
    return new Promise(function (ok, no) { var im = new Image(); im.onload = function () { ok(im); }; im.onerror = no; im.src = src; });
  }

  function side(isLeft) {
    var bandW = Math.max(46, Math.min(74, W * 0.13));
    var w = Math.ceil(W / 2 + bandW / 2);
    var c = document.createElement("canvas");
    c.width = Math.round(w * dpr); c.height = Math.round(H * dpr);
    var g = c.getContext("2d");
    g.scale(dpr, dpr);
    var k = Math.max(0.5, Math.min(0.8, W / 1500)); // artwork is 2x
    var tw = art.cloth.width * k, th = art.cloth.height * k;
    // Lay the pattern from the centre out, so both fronts mirror each other.
    for (var y = 0; y < H; y += th) {
      for (var n = 0; n * tw < w + tw; n++) {
        if (isLeft) g.drawImage(art.cloth, w - bandW / 2 - (n + 1) * tw, y, tw + 0.5, th + 0.5);
        else { g.save(); g.translate(bandW / 2 + (n + 1) * tw, y); g.scale(-1, 1); g.drawImage(art.cloth, 0, 0, tw + 0.5, th + 0.5); g.restore(); }
      }
    }
    var x0 = isLeft ? w - bandW : 0;
    var vw = art.band.width * 0.5, vh = art.band.height * 0.5;
    g.save(); g.beginPath(); g.rect(x0, 0, bandW, H); g.clip();
    for (var by = 0; by < H; by += vh) for (var bx = x0; bx < x0 + bandW; bx += vw) g.drawImage(art.band, bx, by, vw + 0.5, vh + 0.5);
    g.restore();
    // Seam and rounding of the band.
    var seam = isLeft ? x0 : bandW;
    var s = g.createLinearGradient(seam - 14, 0, seam + 14, 0);
    s.addColorStop(0, "rgba(6,24,32,0)"); s.addColorStop(0.5, "rgba(6,24,32,.5)"); s.addColorStop(1, "rgba(6,24,32,0)");
    g.fillStyle = s; g.fillRect(seam - 14, 0, 28, H);
    var e = g.createLinearGradient(isLeft ? w : 0, 0, isLeft ? w - 16 : 16, 0);
    e.addColorStop(0, "rgba(6,24,32,.45)"); e.addColorStop(1, "rgba(6,24,32,0)");
    g.fillStyle = e; g.fillRect(isLeft ? w - 16 : 0, 0, 16, H);
    return { c: c, w: w, band: bandW };
  }

  function draw() {
    var step = 2;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, W, H);
    // Shade the lining where the cloth lifts off it.
    for (var y = 0; y < H; y += step) {
      var o = openingAt(y / H) * W / 2;
      if (o < 1) continue;
      var sh = Math.min(46, o);
      var g1 = ctx.createLinearGradient(W / 2 - o, 0, W / 2 - o + sh, 0);
      g1.addColorStop(0, "rgba(60,38,16,.42)"); g1.addColorStop(1, "rgba(60,38,16,0)");
      ctx.fillStyle = g1; ctx.fillRect(W / 2 - o, y, sh, step);
      var g2 = ctx.createLinearGradient(W / 2 + o, 0, W / 2 + o - sh, 0);
      g2.addColorStop(0, "rgba(60,38,16,.42)"); g2.addColorStop(1, "rgba(60,38,16,0)");
      ctx.fillStyle = g2; ctx.fillRect(W / 2 + o - sh, y, sh, step);
    }
    var half = left.band / 2;
    [right, left].forEach(function (s) { // left front laps over the right
      for (var yy = 0; yy < H; yy += step) {
        var p = openingAt(yy / H);
        // The band clears the centre line as soon as that height opens.
        var push = p * W / 2 + half * Math.min(1, p / 0.12);
        var h = Math.min(step, H - yy);
        var sy = yy * dpr, sh = h * dpr, dh = h + 0.6;
        // Knit gives before it slides: the cloth bunches up against its
        // outer edge, down to 70%, and only then moves. The band stays whole.
        var body = s.w - s.band;
        var fit = Math.max(body * 0.7, body - push);
        var slide = push - (body - fit);
        var bw = s.band * dpr, sb = body * dpr;
        if (s === left) {
          ctx.drawImage(s.c, 0, sy, sb, sh, -slide, yy, fit + 0.6, dh);
          ctx.drawImage(s.c, sb, sy, bw, sh, fit - slide, yy, s.band, dh);
        } else {
          ctx.drawImage(s.c, bw, sy, sb, sh, W - fit + slide - 0.6, yy, fit + 0.6, dh);
          ctx.drawImage(s.c, 0, sy, bw, sh, W - fit + slide - s.band, yy, s.band, dh);
        }
      }
    });
    buttons.forEach(function (b, i) {
      var p = openingAt(AT[i + 1]);
      var x = W / 2 + p * W / 2 + half * Math.min(1, p / 0.12);
      b.style.transform = "translate(" + x.toFixed(1) + "px," + (AT[i + 1] * H).toFixed(1) + "px) rotate(" + (p * 150).toFixed(1) + "deg)";
    });
  }

  function tick(now) {
    var dt = Math.min(0.032, (now - last) / 1000 || 0.016);
    last = now;
    var busy = false;
    for (var i = 0; i < 6; i++) {
      var d = target(i) - gap[i];
      speed[i] += (d * 95 - speed[i] * 13) * dt;
      gap[i] += speed[i] * dt;
      if (Math.abs(d) > 0.0008 || Math.abs(speed[i]) > 0.004) busy = true; else { gap[i] = target(i); speed[i] = 0; }
    }
    draw();
    raf = busy ? requestAnimationFrame(tick) : 0;
  }
  function animate() {
    if (!art) return;
    if (calm) { for (var i = 0; i < 6; i++) gap[i] = target(i); draw(); return; }
    if (!raf) { last = performance.now(); raf = requestAnimationFrame(tick); }
  }

  function size() {
    if (!art) return;
    W = stage.clientWidth; H = stage.clientHeight; dpr = Math.min(2, window.devicePixelRatio || 1);
    canvas.width = Math.round(W * dpr); canvas.height = Math.round(H * dpr);
    left = side(true); right = side(false);
    if (!raf) for (var i = 0; i < 6; i++) gap[i] = target(i);
    draw();
  }

  function show(gift) {
    titleEl.textContent = gift.title; textEl.textContent = gift.text;
    linkEl.textContent = gift.link; linkEl.href = gift.href; linkEl.hidden = false;
  }
  var finale = 0;
  function press(n) {
    undone[n] = true;
    show(GIFTS[n]);
    var b = buttons[n - 1];
    b.setAttribute("aria-label", b.getAttribute("aria-label").replace(", abierto", "") + ", abierto");
    animate();
    var all = buttons.every(function (x) { return undone[x.dataset.n]; });
    clearTimeout(finale);
    if (all) {
      var inside = document.getElementById("inside");
      inside.removeAttribute("aria-hidden");
      inside.classList.add("on");
      // Time to read the last one before closing the card.
      finale = setTimeout(function () {
        show({ title: "Feliz Navidad", text: "Todo lo que encontraste ya está en tu cuenta. Sin tarjeta y sin periodo de prueba. Toca un botón para verlo otra vez.", link: "Abrir Cardigan", href: "/" });
      }, 5200);
    }
  }

  buttons.forEach(function (b) { b.addEventListener("click", function () { press(Number(b.dataset.n)); }); });
  Promise.all([load("tela.jpg"), load("vista.jpg")]).then(function (r) {
    art = { cloth: r[0], band: r[1] };
    size();
    if (window.ResizeObserver) new ResizeObserver(size).observe(stage); else window.addEventListener("resize", size);
    var n = Number((location.hash.match(/^#([1-4])$/) || [])[1]);
    if (n) setTimeout(function () { press(n); }, calm ? 0 : 700);
  });
})();
