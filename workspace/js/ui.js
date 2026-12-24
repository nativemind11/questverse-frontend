/* Questverse Workspace — small UI helpers shared by every page (auth layout, messages, badges).
   The app shell (side navigation, top bar, theme, user menu) is js/shell.js, shared with the Studio. */
(function () {
  "use strict";
  var t = window.QVI.t;
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  function esc(s) {
    return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; });
  }
  var LOGO = window.QVShell.logo;
  // Studio and Workspace share one sign-in. When the person came from the Studio (?next=…/studio/…), the pages say "Studio", not "Workspace".
  function sub() {
    var n = ""; try { n = new URLSearchParams(location.search).get("next") || ""; } catch (e) {}
    return /\/studio\//.test(n) ? "Studio" : t("brand.sub");
  }
  function brand(href) {
    return '<a class="brand" href="' + (href || "index.html") + '">' + LOGO + '<span><b>Questverse</b><small>' + esc(sub()) + "</small></span></a>";
  }
  function langSelect(id) {
    return '<select id="' + (id || "qv-lang") + '" class="select-sm" aria-label="' + esc(t("lang.label")) + '">' +
      window.QVI.LANGS.map(function (l) { return '<option value="' + l.code + '" lang="' + l.code + '"' + (l.code === window.QVI.lang ? " selected" : "") + ">" + esc(l.label) + "</option>"; }).join("") +
      "</select>";
  }
  function wireLang(id, onPick) {
    var s = document.getElementById(id || "qv-lang");
    if (s) s.addEventListener("change", function () { if (onPick) onPick(s.value); window.QVI.set(s.value); });
  }

  // Signed-in pages: the shared app shell.
  function shell(me, current) {
    window.QVShell.mount({
      side: "workspace", current: current, signedIn: true, role: me.role, name: me.name, email: me.email,
      onLang: function (code) {
        // keep the profile language in step (best effort, the page reloads right after)
        window.QV.rest("profiles?id=eq." + me.id, { method: "PATCH", body: { locale: code }, prefer: "return=minimal" });
        window.QV.forgetMe();
      },
      onSignOut: async function () { await window.QV.signOut(); location.replace("signin.html"); },
    });
  }
  // Centered card layout for sign-in, sign-up, reset, invitation, complete profile.
  function authPage(html) {
    var app = $("#app");
    app.className = "auth";
    app.innerHTML = '<div class="auth-top">' + brand("signin.html") + '<span class="actions">' + langSelect() + window.QVShell.themeButton() + "</span></div>" +
      '<aside class="auth-art" aria-hidden="true"><b>' + (document.documentElement.lang === "ar" ? "\u0627\u0644\u0637\u0644\u0627\u0642\u0629 \u0627\u0644\u0628\u0634\u0631\u064a\u0629\u060c<br>\u0645\u062f\u0645\u062c\u0629 \u0641\u064a \u0628\u064a\u0627\u0646\u0627\u062a \u0627\u0644\u0630\u0643\u0627\u0621 \u0627\u0644\u0627\u0635\u0637\u0646\u0627\u0639\u064a." : "Human fluency,<br>engineered into AI data.") + "</b></aside>" +
      '<div class="card">' + html + "</div>" +
      '<p class="auth-foot">' + esc(t("foot.line", { year: new Date().getFullYear() })) + "</p>";
    wireLang();
  }
  function page(html) { var app = $("#app"); app.className = "page"; app.innerHTML = html; }

  function msg(el, text, kind) {
    var e = typeof el === "string" ? $(el) : el;
    if (!e) return;
    e.className = "msg" + (kind ? " " + kind : "");
    e.textContent = text || "";
    if (text) e.setAttribute("role", kind === "bad" ? "alert" : "status");
  }
  function busy(btn, on) {
    if (!btn) return;
    if (on) { btn.dataset.label = btn.textContent; btn.disabled = true; btn.textContent = t("common.wait"); }
    else { btn.disabled = false; if (btn.dataset.label) btn.textContent = btn.dataset.label; }
  }
  function loading() { return '<div class="loading"><div class="spin"></div>' + esc(t("common.loading")) + "</div>"; }
  function roleLabel(r) { return t("role." + r); }
  function roleBadge(r) { return '<span class="badge ' + esc(r) + '">' + esc(roleLabel(r)) + "</span>"; }
  // Workspace API answer -> a sentence in the page language (the API sends a machine code).
  function apiErr(r) {
    var code = (r && r.data && r.data.code) || (r && r.status === 0 ? "offline" : "");
    return code && window.QVI.has("api." + code) ? t("api." + code) : t("err.generic");
  }
  function field(id, label, o) {
    o = o || {};
    var input;
    if (o.options) {
      input = '<select id="' + id + '"' + (o.required ? " required" : "") + ">" + o.options.map(function (op) {
        return '<option value="' + esc(op[0]) + '"' + (String(op[0]) === String(o.value == null ? "" : o.value) ? " selected" : "") + ">" + esc(op[1]) + "</option>";
      }).join("") + "</select>";
    } else if (o.textarea) {
      input = '<textarea id="' + id + '" maxlength="' + (o.max || 4000) + '"' + (o.required ? " required" : "") + ">" + esc(o.value || "") + "</textarea>";
    } else {
      input = '<input id="' + id + '" type="' + (o.type || "text") + '" autocomplete="' + (o.ac || "off") + '"' +
        (o.max ? ' maxlength="' + o.max + '"' : "") + (o.min != null ? ' min="' + o.min + '"' : "") + (o.maxv != null ? ' max="' + o.maxv + '"' : "") +
        (o.ltr ? ' dir="ltr"' : "") + (o.required ? " required" : "") + (o.ph ? ' placeholder="' + esc(o.ph) + '"' : "") +
        (o.value != null ? ' value="' + esc(o.value) + '"' : "") + (o.readonly ? " readonly" : "") + ">";
    }
    return '<label class="field"><span>' + esc(label) + (o.optional ? ' <span class="faint">(' + esc(t("common.optional")) + ")</span>" : "") + "</span>" + input +
      (o.hint ? '<span class="hint">' + esc(o.hint) + "</span>" : "") + "</label>";
  }
  function val(id) { var e = document.getElementById(id); return e ? String(e.value || "").trim() : ""; }
  function boot(fn) {
    var run = async function () {
      var tk = document.body && document.body.getAttribute("data-title");
      if (tk) document.title = t(tk) + " · Questverse";
      try { await fn(); }
      catch (e) {
        console.error(e);
        var app = $("#app");
        if (app) { app.className = "page"; app.innerHTML = '<div class="card"><p class="msg bad">' + esc(t(e && e.offline ? "err.offline" : "err.generic")) + '</p><button class="btn btn-ghost" onclick="location.reload()">' + esc(t("common.retry")) + "</button></div>"; }
      }
    };
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", run); else run();
  }
  window.QVU = { sub: sub, $: $, $$: $$, esc: esc, t: t, brand: brand, shell: shell, authPage: authPage, page: page, msg: msg, busy: busy, loading: loading,
    roleLabel: roleLabel, roleBadge: roleBadge, apiErr: apiErr, field: field, val: val, boot: boot, langSelect: langSelect, wireLang: wireLang };
})();
