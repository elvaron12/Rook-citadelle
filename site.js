// Rook Citadelle: small helpers. No libraries.
(function () {
  var d = document;

  // 1. Mobile menu
  var btn = d.querySelector(".menu-btn");
  var nav = d.getElementById("site-nav");
  if (btn && nav) {
    btn.addEventListener("click", function () {
      var open = btn.getAttribute("aria-expanded") === "true";
      btn.setAttribute("aria-expanded", String(!open));
      nav.classList.toggle("is-open", !open);
    });
  }

  // 2. Sticky "Become a sponsor" bar on mobile: shown after the hero scrolls away,
  //    hidden again while a form is on screen so it never covers form fields.
  var hero = d.querySelector("[data-hero]");
  var bar = d.querySelector(".sticky-bar");
  if (hero && bar && "IntersectionObserver" in window) {
    var pastHero = false, formsOnScreen = 0;
    var update = function () {
      var on = pastHero && !formsOnScreen;
      d.body.classList.toggle("bar-on", on);
      bar.setAttribute("aria-hidden", String(!on));
      bar.tabIndex = on ? 0 : -1;
    };
    update();
    new IntersectionObserver(function (entries) {
      pastHero = !entries[0].isIntersecting && entries[0].boundingClientRect.top < 0;
      update();
    }).observe(hero);
    var formWatch = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) { formsOnScreen += e.isIntersecting ? 1 : (e.target._seen ? -1 : 0); e.target._seen = e.isIntersecting; });
      update();
    });
    d.querySelectorAll("form[data-form]").forEach(function (f) { formWatch.observe(f); });
  }

  // 3. Analytics (GoatCounter). Does nothing until the GoatCounter code is set in site.json.
  function track(name, title) {
    if (window.goatcounter && window.goatcounter.count) {
      window.goatcounter.count({ path: name, title: title || location.pathname, event: true });
    }
  }
  // Count clicks on the key buttons, wherever they are, with the page they were clicked on.
  d.addEventListener("click", function (e) {
    var a = e.target.closest && e.target.closest("a");
    if (!a) return;
    var h = a.getAttribute("href") || "", name = "";
    if (h.indexOf("#sponsor-form") > -1) name = "click-become-sponsor";
    else if (h.indexOf("#school-form") > -1) name = "click-register-school";
    else if (h.indexOf("wa.me/") > -1) name = "click-whatsapp";
    else if (a.hasAttribute("download")) name = "click-sponsor-pack";
    if (name) track(name, location.pathname + " | " + (a.textContent.trim() || a.getAttribute("aria-label") || "").slice(0, 40));
  });

  // 4. Forms: friendly validation and thank-you messages
  var phoneOk = function (v) { return /^\+?[\d\s()-]{9,16}$/.test(v) && v.replace(/\D/g, "").length >= 9; };
  var emailOk = function (v) { return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v); };

  function message(el) {
    var v = el.value.trim();
    if (el.type === "checkbox") return el.required && !el.checked ? "Please tick this box to continue." : "";
    if (el.required && !v) return "Please fill in this field.";
    if (!v) return "";
    var t = el.getAttribute("data-type");
    if (t === "phone" && !phoneOk(v)) return "Please enter a valid phone number, for example 078 123 4567.";
    if (t === "phone-or-email" && !phoneOk(v) && !emailOk(v)) return "Please enter a valid phone number or email address.";
    if (el.type === "number" && !el.checkValidity()) return "Please enter a number between " + el.min + " and " + el.max + ".";
    return "";
  }

  function show(el, msg) {
    var box = el.closest(".field");
    var err = box.querySelector(".err");
    el.classList.toggle("is-invalid", !!msg);
    el.setAttribute("aria-invalid", msg ? "true" : "false");
    if (msg) {
      if (!err) {
        err = d.createElement("span");
        err.className = "err";
        err.id = el.id + "-err";
        box.appendChild(err);
        el.setAttribute("aria-describedby", err.id);
      }
      err.textContent = msg;
    } else if (err) {
      err.remove();
      el.removeAttribute("aria-describedby");
    }
  }

  d.querySelectorAll("form[data-form]").forEach(function (form) {
    form.noValidate = true;
    var fields = form.querySelectorAll("input:not([name=website]), select, textarea");

    fields.forEach(function (el) {
      el.addEventListener("blur", function () { if (el.classList.contains("is-invalid")) show(el, message(el)); });
      el.addEventListener("change", function () { if (el.classList.contains("is-invalid")) show(el, message(el)); });
    });

    form.addEventListener("submit", function (e) {
      e.preventDefault();
      var first = null;
      fields.forEach(function (el) {
        var m = message(el);
        show(el, m);
        if (m && !first) first = el;
      });
      if (first) { first.focus(); return; }

      var status = form.querySelector(".form-status");
      var type = form.getAttribute("data-form");
      var done = function () {
        status.textContent = form.getAttribute("data-success");
        form.reset();
      };

      // Bots fill the hidden field; pretend it worked and send nothing.
      if (form.website && form.website.value) { done(); return; }

      // No Google Sheet connected yet (formEndpoint empty in site.json): nothing is sent.
      var action = form.getAttribute("action");
      if (!action) { done(); return; }

      var data = new URLSearchParams(new FormData(form));
      data.append("form", type);
      data.append("page", location.pathname);

      var button = form.querySelector("button[type=submit]");
      button.disabled = true;
      status.textContent = "Sending...";
      fetch(action, { method: "POST", body: data })
        .then(function (r) { return r.json(); })
        .then(function (res) {
          if (!res.ok) throw new Error("not saved");
          done();
          track("goal-" + (type === "general" ? "message" : type) + "-form", location.pathname);
        })
        .catch(function () {
          status.textContent = "Sorry, that did not send. Please check your connection and try again, or message us on WhatsApp.";
        })
        .then(function () { button.disabled = false; });
    });
  });

  // 5. Visual effects only. Nothing above depends on this.
  //    Builds a decorative background scene and moves it with transform only (no repaints).
  //    Pointer values go only to the few elements that use them, never to the whole page,
  //    and every loop stops as soon as things come to rest.
  var calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = window.matchMedia && matchMedia("(pointer: fine)").matches;
  var make = function (cls, parent, tag) {
    var el = d.createElement(tag || "div");
    el.className = cls;
    (parent || d.body).appendChild(el);
    return el;
  };

  // The 3D chessboard behind the site: frame, squares, gloss and all 32 pieces.
  var scene = make("fx-scene");
  scene.setAttribute("aria-hidden", "true");
  var stage = make("fx-stage", scene);
  var board = make("fx-board", stage);
  ["s-n", "s-s", "s-w", "s-e"].forEach(function (s) { make("fx-side " + s, board); });
  make("fx-bshadow", board);
  var squares = make("fx-squares", board);
  var gloss = make("", make("fx-gloss", board), "i");
  var pieces = [], at = {};
  var addPiece = function (color, kind, sq) {
    var el = make("fx-pc fx-" + color + " fx-" + kind, squares);
    make("fx-fig", el);
    var p = { el: el, home: sq, sq: sq, x: 0, y: 0, z: 0, anim: null };
    p.x = sq.charCodeAt(0) - 97; p.y = 8 - +sq[1];
    pieces.push(p); at[sq] = p;
  };
  "rnbqkbnr".split("").forEach(function (k, i) {
    var file = String.fromCharCode(97 + i), kind = k === "b" ? "bp" : k;
    addPiece("w", kind, file + "1"); addPiece("w", "p", file + "2");
    addPiece("b", kind, file + "8"); addPiece("b", "p", file + "7");
  });

  // A real opening (Italian Game), played on a loop. Castling moves two pieces at once.
  var game = ["e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5", "c2c3", "g8f6", "d2d3", "d7d6", "e1g1 h1f1", "e8g8 h8f8"];
  var step = 0, nextAt = 2600, sqSize = 60;
  var glide = function (p, to, now, dur, hop) {
    p.anim = { fx: p.x, fy: p.y, tx: to.charCodeAt(0) - 97, ty: 8 - +to[1], t0: now, dur: dur, hop: hop };
    p.sq = to;
  };
  var playNext = function (now) {
    if (step < game.length) {
      game[step].split(" ").forEach(function (mv) {
        var p = at[mv.slice(0, 2)];
        if (!p) return;
        delete at[mv.slice(0, 2)]; at[mv.slice(2)] = p;
        glide(p, mv.slice(2), now, 900, true);
      });
      step++;
      nextAt = now + (step < game.length ? 1700 : 4500);
    } else {
      at = {};
      pieces.forEach(function (p) { at[p.home] = p; if (p.sq !== p.home) glide(p, p.home, now, 1400, false); });
      step = 0; nextAt = now + 3000;
    }
  };
  var ease = function (t) { return t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2; };

  // Reduced motion: draw the board once, still.
  if (calm) {
    board.style.transform = "translate3d(-50%,-50%,0) rotateX(56deg) rotateZ(20deg)";
    pieces.forEach(function (p) {
      p.el.style.transform = "translate3d(" + p.x * 100 + "%," + p.y * 100 + "%,0) rotateZ(-20deg)";
    });
  }

  if (!calm) {
    var root = d.documentElement, raf = window.requestAnimationFrame.bind(window);
    var mx = 0, my = 0, cx = 0, cy = 0, sy = scrollY, px = -999, py = -999, gx = -999, gy = -999, hx = 9, hy = 9, frame = 0;
    var glow = fine ? make("fx-glow") : null;
    if (glow) glow.setAttribute("aria-hidden", "true");
    var measure = function () { sqSize = board.offsetWidth * 0.88 / 8; };
    measure();
    addEventListener("resize", measure, { passive: true });

    // Heroes get --mx / --my only while they are on screen.
    var heroes = [].slice.call(d.querySelectorAll(".hero, .page-head"));
    var heroOn = heroes.length > 0;
    if (heroes.length && "IntersectionObserver" in window) {
      new IntersectionObserver(function (en) { heroOn = en[0].isIntersecting; }).observe(heroes[0]);
    }

    // Runs every frame while the tab is visible: the board turns slowly like a turntable.
    // Only transforms change, so the browser just re-composites layers.
    var render = function (now) {
      frame = 0;
      now = now || performance.now();
      cx += (mx - cx) * 0.06; cy += (my - cy) * 0.06;
      var spin = now * 0.004 + sy * 0.03 + cx * 14;
      var tilt = 56 + cy * 6 + Math.sin(now / 4000) * 2;
      var lift = -sy * 0.06 + Math.sin(now / 3000) * 6;
      board.style.transform = "translate3d(-50%,calc(-50% + " + lift.toFixed(1) + "px),0) rotateX(" + tilt.toFixed(2) + "deg) rotateZ(" + spin.toFixed(2) + "deg)";
      gloss.style.transform = "translate3d(" + (cx * 30 - Math.sin(spin * Math.PI / 180) * 25).toFixed(1) + "%," + (cy * 30 - Math.cos(spin * Math.PI / 180) * 25).toFixed(1) + "%,0)";

      if (now >= nextAt) playNext(now);
      var face = " rotateZ(" + (-spin).toFixed(2) + "deg)";
      pieces.forEach(function (p) {
        var a = p.anim;
        if (a) {
          var t = Math.min(1, (now - a.t0) / a.dur), e = ease(t);
          p.x = a.fx + (a.tx - a.fx) * e; p.y = a.fy + (a.ty - a.fy) * e;
          p.z = a.hop ? Math.sin(t * Math.PI) * sqSize * 0.9 : 0;
          if (t >= 1) { p.anim = null; p.z = 0; }
        }
        p.el.style.transform = "translate3d(" + (p.x * 100).toFixed(2) + "%," + (p.y * 100).toFixed(2) + "%," + p.z.toFixed(1) + "px)" + face;
      });

      // Heroes only update when the pointer actually moved them (saves style work every frame).
      if (heroOn && Math.abs(cx - hx) + Math.abs(cy - hy) > 0.002) {
        hx = cx; hy = cy;
        heroes.forEach(function (h) {
          h.style.setProperty("--mx", cx.toFixed(3));
          h.style.setProperty("--my", cy.toFixed(3));
        });
      }
      if (glow) {
        gx += (px - gx) * 0.2; gy += (py - gy) * 0.2;
        glow.style.transform = "translate3d(" + (gx - 300).toFixed(0) + "px," + (gy - 300).toFixed(0) + "px,0)";
      }
      frame = raf(render);
    };
    var kick = function () { if (!frame) frame = raf(render); };
    kick();

    addEventListener("scroll", function () { sy = scrollY; kick(); }, { passive: true });

    if (fine) {
      d.addEventListener("pointermove", function (e) {
        mx = e.clientX / innerWidth * 2 - 1; my = e.clientY / innerHeight * 2 - 1;
        if (gx < -900) { gx = e.clientX; gy = e.clientY; }
        px = e.clientX; py = e.clientY;
        root.classList.add("fx-on");
        kick();
      }, { passive: true });
      d.addEventListener("mouseout", function (e) {
        if (!e.relatedTarget) { root.classList.remove("fx-on"); mx = 0; my = 0; kick(); }
      });

      // Cards tilt toward the pointer and catch a moving highlight. Forms stay still.
      // One update per frame per card, at most.
      d.querySelectorAll(".card:not(.form), .stat, .timeline li").forEach(function (c) {
        var ev = null, busy = false;
        var paint = function () {
          busy = false;
          if (!ev) { c.style.setProperty("--rx", "0deg"); c.style.setProperty("--ry", "0deg"); return; }
          var r = c.getBoundingClientRect(), x = (ev.clientX - r.left) / r.width, y = (ev.clientY - r.top) / r.height;
          c.style.setProperty("--ry", ((x - 0.5) * 10).toFixed(2) + "deg");
          c.style.setProperty("--rx", ((0.5 - y) * 10).toFixed(2) + "deg");
          c.style.setProperty("--gx", (x * 100).toFixed(1) + "%");
          c.style.setProperty("--gy", (y * 100).toFixed(1) + "%");
        };
        var queue = function () { if (!busy) { busy = true; raf(paint); } };
        c.addEventListener("pointermove", function (e) { ev = e; queue(); }, { passive: true });
        c.addEventListener("pointerleave", function () { ev = null; queue(); });
      });

      // Buttons lean toward the pointer like a magnet.
      d.querySelectorAll(".btn, .wa-btn, .socials a").forEach(function (b) {
        var ev = null, busy = false;
        var paint = function () {
          busy = false;
          if (!ev) { b.style.setProperty("--tx", "0px"); b.style.setProperty("--ty", "0px"); return; }
          var r = b.getBoundingClientRect();
          b.style.setProperty("--tx", ((ev.clientX - r.left - r.width / 2) * 0.22).toFixed(1) + "px");
          b.style.setProperty("--ty", ((ev.clientY - r.top - r.height / 2) * 0.3).toFixed(1) + "px");
        };
        var queue = function () { if (!busy) { busy = true; raf(paint); } };
        b.addEventListener("pointermove", function (e) { ev = e; queue(); }, { passive: true });
        b.addEventListener("pointerleave", function () { ev = null; queue(); });
      });
    } else if ("DeviceOrientationEvent" in window) {
      // Phones: tilting the phone moves the scene a little (where the browser allows it).
      addEventListener("deviceorientation", function (e) {
        if (e.gamma == null) return;
        var nx = Math.max(-1, Math.min(1, e.gamma / 30)), ny = Math.max(-1, Math.min(1, (e.beta - 45) / 30));
        if (Math.abs(nx - mx) + Math.abs(ny - my) < 0.02) return;
        mx = nx; my = ny;
        kick();
      }, { passive: true });
    }
  }
})();
