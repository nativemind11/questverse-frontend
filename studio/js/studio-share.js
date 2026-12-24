// Studio — "links for talents" card shown on the leader / head leader / QA dashboards.
// Gives them ready-to-send links (copy + WhatsApp) for the talent sign-up page and
// the available-tasks page. For a leader, the links carry the leader code, so the
// talent skips the "pick a leader code" step.
(function () {
  "use strict";

  function abs(path) { return new URL(path, location.href).href; }

  function el(tag, props, style) {
    var n = document.createElement(tag);
    if (props) Object.keys(props).forEach(function (k) { n[k] = props[k]; });
    if (style) n.style.cssText = style;
    return n;
  }

  function copyText(input, btn) {
    function flash(text) {
      btn.textContent = text;
      setTimeout(function () { btn.textContent = "نسخ"; }, 1600);
    }
    function fallback() {
      try {
        input.focus(); input.select(); input.setSelectionRange(0, 9999);
        flash(document.execCommand("copy") ? "اتنسخ ✓" : "انسخه يدويًا");
      } catch (e) { flash("انسخه يدويًا"); }
    }
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(input.value).then(function () { flash("اتنسخ ✓"); }, fallback);
    } else { fallback(); }
  }

  function row(item) {
    var wrap = el("div", null, "margin-top:14px;");
    wrap.appendChild(el("div", { textContent: item.label }, "font-size:0.85rem; color:var(--studio-text-muted); margin-bottom:6px;"));

    var line = el("div", null, "display:flex; gap:8px; flex-wrap:wrap; align-items:stretch;");
    var input = el("input", { type: "text", readOnly: true, value: item.url },
      "flex:1; min-width:180px; background:var(--studio-surface-2); border:1px solid var(--studio-border); color:var(--studio-text); " +
      "border-radius:10px; padding:10px 12px; font-family:var(--studio-mono); font-size:0.8rem; direction:ltr; text-align:left;");
    input.setAttribute("data-no-i18n", "");
    input.addEventListener("focus", function () { input.select(); });

    var copyBtn = el("button", { type: "button", className: "studio-btn studio-btn-secondary", textContent: "نسخ" }, "padding:10px 18px;");
    copyBtn.addEventListener("click", function () { copyText(input, copyBtn); });

    var waBtn = el("button", { type: "button", className: "studio-btn studio-btn-secondary", textContent: "واتساب" }, "padding:10px 18px;");
    waBtn.addEventListener("click", function () {
      window.open("https://wa.me/?text=" + encodeURIComponent(item.msg + "\n" + item.url), "_blank", "noopener");
    });

    line.appendChild(input); line.appendChild(copyBtn); line.appendChild(waBtn);
    wrap.appendChild(line);
    return wrap;
  }

  // mount("element-id", { leaderCode: "L001" })   (leaderCode is optional)
  function mount(target, opts) {
    var host = typeof target === "string" ? document.getElementById(target) : target;
    if (!host) return;
    var code = opts && opts.leaderCode ? String(opts.leaderCode).trim() : "";

    var tasksPath = "tasks.html" + (code ? "?leader=" + encodeURIComponent(code) : "");
    // Accounts are made in the Workspace. A leader's link carries his TEAM code (added below once it is read).
    var signup = { label: "رابط إنشاء حساب للأعضاء", url: abs("../workspace/signup.html"), msg: "اعمل حساب على Studio عشان تبدأ تسجّل:" };

    var card = el("div", { className: "studio-card" }, "margin-bottom:18px;");
    card.appendChild(el("h3", { textContent: " روابط للأعضاء" }, "margin-top:0;"));
    card.appendChild(el("p", {
      className: "studio-subtitle",
      textContent: code
        ? "ابعت الروابط دي للأعضاء. فيها كود قائد الفريق بتاعك تلقائيًا، فالعضو بيبدأ بيه من غير ما يختار."
        : "ابعت الروابط دي للأعضاء عشان يعملوا حساب، وبعدها يختاروا تاسك وكود قائد الفريق."
    }, "margin-bottom:0;"));

    var signupRow = row(signup);
    card.appendChild(signupRow);
    if (window.QVStudio) window.QVStudio.myProfile("team_code").then(function (p) {
      if (!p || !p.team_code) return;
      signup.url = abs("../workspace/signup.html?team=" + encodeURIComponent(p.team_code));
      signupRow.querySelector("input").value = signup.url;
    }).catch(function () {});
    card.appendChild(row({ label: "رابط التاسكات المتاحة", url: abs(tasksPath), msg: "التاسكات المتاحة على Studio:" }));

    host.innerHTML = "";
    host.appendChild(card);
  }

  window.StudioShare = { mount: mount };
})();
