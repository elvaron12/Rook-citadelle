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
  //    a) Loads the realistic 3D chessboard (/js/board3d.js) after the page has finished loading.
  //    b) Pointer light, hero parallax, card tilt and magnetic buttons: transform-only,
  //       values go only to the elements that use them, and the loop stops when things settle.
  var calm = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches;
  var fine = window.matchMedia && matchMedia("(pointer: fine)").matches;

  var startBoard = function () {
    import("/js/board3d.js").then(function (m) { m.start({ calm: calm }); }).catch(function () {});
  };
  var whenIdle = function () {
    if ("requestIdleCallback" in window) requestIdleCallback(startBoard, { timeout: 1200 });
    else setTimeout(startBoard, 200);
  };
  if (d.readyState === "complete") whenIdle();
  else addEventListener("load", whenIdle);

  if (!calm) {
    var root = d.documentElement, raf = window.requestAnimationFrame.bind(window);
    var mx = 0, my = 0, cx = 0, cy = 0, px = -999, py = -999, gx = -999, gy = -999, frame = 0;
    var glow = null;
    if (fine) {
      glow = d.createElement("div");
      glow.className = "fx-glow";
      glow.setAttribute("aria-hidden", "true");
      d.body.appendChild(glow);
    }

    // Heroes get --mx / --my only while they are on screen.
    var heroes = [].slice.call(d.querySelectorAll(".hero, .page-head"));
    var heroOn = heroes.length > 0;
    if (heroes.length && "IntersectionObserver" in window) {
      new IntersectionObserver(function (en) { heroOn = en[0].isIntersecting; }).observe(heroes[0]);
    }

    var render = function () {
      frame = 0;
      cx += (mx - cx) * 0.09; cy += (my - cy) * 0.09;
      if (heroOn) heroes.forEach(function (h) {
        h.style.setProperty("--mx", cx.toFixed(3));
        h.style.setProperty("--my", cy.toFixed(3));
      });
      if (glow) {
        gx += (px - gx) * 0.2; gy += (py - gy) * 0.2;
        glow.style.transform = "translate3d(" + (gx - 300).toFixed(0) + "px," + (gy - 300).toFixed(0) + "px,0)";
      }
      var moving = Math.abs(mx - cx) + Math.abs(my - cy) > 0.002 || (glow && Math.abs(px - gx) + Math.abs(py - gy) > 0.5);
      if (moving) frame = raf(render);
    };
    var kick = function () { if (!frame) frame = raf(render); };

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
    }
  }
})();
