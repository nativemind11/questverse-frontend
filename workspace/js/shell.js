/* Questverse — the ONE app shell of the Workspace and the Studio: side navigation, top bar (language, theme,
   user menu, sign out). Load in <head> on both sides, BEFORE the language scripts, so theme and language are
   set before the page paints. Workspace pages mount it from js/ui.js; Studio pages mount themselves.
   Everything it draws carries data-no-i18n: the shell has its own six-language labels. */
(function () {
  "use strict";
  var LANGS = ["ar", "en", "de", "fr", "el", "pt-PT"];
  var NAMES = { ar: "العربية", en: "English", de: "Deutsch", fr: "Français", el: "Ελληνικά", "pt-PT": "Português (PT)" };
  var THEME = "studio_theme";   // "dark" (default) | "light", shared by both sides
  var root = document.documentElement;

  // order of every array below: ar, en, de, fr, el, pt-PT
  var T = {
    menu: ["القائمة", "Menu", "Menü", "Menu", "Μενού", "Menu"],
    workspace: ["مساحة العمل", "Workspace", "Workspace", "Workspace", "Workspace", "Workspace"],
    studio: ["الاستوديو", "Studio", "Studio", "Studio", "Studio", "Estúdio"],
    home: ["الرئيسية", "Home", "Start", "Accueil", "Αρχική", "Início"],
    team: ["الفريق", "Team", "Team", "Équipe", "Ομάδα", "Equipa"],
    myTeam: ["فريقي", "My team", "Mein Team", "Mon équipe", "Η ομάδα μου", "A minha equipa"],
    invitations: ["الدعوات", "Invitations", "Einladungen", "Invitations", "Προσκλήσεις", "Convites"],
    announcements: ["الإعلانات", "Announcements", "Mitteilungen", "Annonces", "Ανακοινώσεις", "Anúncios"],
    earnings: ["الأرباح", "Earnings", "Einnahmen", "Revenus", "Έσοδα", "Ganhos"],
    projects: ["المشاريع", "Projects", "Projekte", "Projets", "Έργα", "Projetos"],
    profile: ["الملف الشخصي", "Profile", "Profil", "Profil", "Προφίλ", "Perfil"],
    dashboard: ["لوحة التحكم", "Dashboard", "Übersicht", "Tableau de bord", "Πίνακας ελέγχου", "Painel"],
    newQuest: ["تاسك جديد", "New Task", "Neue Aufgabe", "Nouvelle tâche", "Νέα εργασία", "Nova tarefa"],
    delivery: ["التسليم للشركة", "Client delivery", "Lieferung an den Kunden", "Livraison au client", "Παράδοση στον πελάτη", "Entrega ao cliente"],
    feedback: ["فيدباك الشركة", "Client feedback", "Kundenfeedback", "Retours du client", "Σχόλια πελάτη", "Comentários do cliente"],
    acceptance: ["القبول من الشركة", "Client acceptance", "Kundenabnahme", "Acceptation du client", "Αποδοχή πελάτη", "Aceitação do cliente"],
    reviews: ["المراجعة", "Reviews", "Prüfungen", "Relectures", "Έλεγχοι", "Revisões"],
    myWork: ["شغلي", "My work", "Meine Arbeit", "Mon travail", "Η δουλειά μου", "O meu trabalho"],
    quests: ["التاسكات المتاحة", "Available Tasks", "Verfügbare Aufgaben", "Tâches disponibles", "Διαθέσιμες εργασίες", "Tarefas disponíveis"],
    lang: ["اللغة", "Language", "Sprache", "Langue", "Γλώσσα", "Idioma"],
    light: ["الوضع الفاتح", "Light mode", "Helles Design", "Mode clair", "Φωτεινό θέμα", "Modo claro"],
    dark: ["الوضع الداكن", "Dark mode", "Dunkles Design", "Mode sombre", "Σκοτεινό θέμα", "Modo escuro"],
    account: ["حسابي", "My account", "Mein Konto", "Mon compte", "Ο λογαριασμός μου", "A minha conta"],
    signOut: ["تسجيل الخروج", "Sign out", "Abmelden", "Se déconnecter", "Αποσύνδεση", "Terminar sessão"],
    signIn: ["تسجيل الدخول", "Sign in", "Anmelden", "Se connecter", "Σύνδεση", "Iniciar sessão"],
    admin: ["مدير البرنامج", "Program Manager", "Programmleiter", "Responsable du programme", "Υπεύθυνος προγράμματος", "Gestor do programa"],
    leader: ["قائد فريق", "Team Lead", "Team Lead", "Chef d'équipe", "Επικεφαλής ομάδας", "Líder de equipa"],
    qa: ["مراجع جودة", "Quality Reviewer", "Qualitätsprüfer", "Réviseur qualité", "Ελεγκτής ποιότητας", "Revisor de qualidade"],
    contributor: ["عضو", "Contributor", "Mitwirkende", "Contributeur", "Συνεργάτης", "Colaborador"],
  };

  var SUN = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>';
  var MOON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M20 14.5A8 8 0 0 1 9.5 4 8 8 0 1 0 20 14.5z"/></svg>';
  var LOGO = '<svg viewBox="0 0 64 64" aria-hidden="true" focusable="false"><rect width="64" height="64" rx="14" fill="#0f2a22" stroke="rgba(234,240,255,.16)"/>' +
    '<path d="M40 47.32A20 20 0 1 1 47.32 40" fill="none" stroke="#EAF0FF" stroke-width="6" stroke-linecap="round"/>' +
    '<path d="M23.5 26.5v7" stroke="#3ccf97" stroke-width="4" stroke-linecap="round"/><path d="M30 21v18" stroke="#5fe0ae" stroke-width="4" stroke-linecap="round"/>' +
    '<path d="M36.5 25v10" stroke="#3ccf97" stroke-width="4" stroke-linecap="round"/><path d="M43 43L51 51" stroke="#EAF0FF" stroke-width="6" stroke-linecap="round"/>' +
    '<circle cx="55" cy="55" r="4.6" fill="#5fe0ae"/><circle cx="47" cy="13.5" r="3" fill="#3ccf97"/></svg>';

  function get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  function esc(s) { return String(s == null ? "" : s).replace(/[&<>"']/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]; }); }

  // ---------- language ----------
  function browserLang() {
    var n = String((navigator.languages && navigator.languages[0]) || navigator.language || "en");
    if (/^pt/i.test(n)) return "pt-PT";
    var s = n.slice(0, 2).toLowerCase();
    return LANGS.indexOf(s) > -1 ? s : "en";
  }
  // The Studio reads "studio_lang": keep it equal to the Workspace choice ("qv.lang"). Never write "qv.lang" here:
  // an invitation page uses its absence to open in the invitation's language.
  (function () {
    var chosen = get("qv.lang");
    if (LANGS.indexOf(chosen) > -1) set("studio_lang", chosen);
    else if (LANGS.indexOf(get("studio_lang")) < 0) set("studio_lang", browserLang());
  })();
  function lang() {
    var l = (window.QVI && window.QVI.lang) || (window.StudioI18n && window.StudioI18n.getLang()) || get("studio_lang");
    return LANGS.indexOf(l) > -1 ? l : "en";
  }
  function t(k) { return T[k][LANGS.indexOf(lang())]; }

  // ---------- theme ----------
  function theme() { return get(THEME) === "light" ? "light" : "dark"; }
  function applyTheme(v) {
    root.setAttribute("data-theme", v);
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute("content", v === "dark" ? "#070b18" : "#eaf0ff");
  }
  applyTheme(theme());   // immediately, while <head> is still being parsed
  function themeButton() {
    var dark = root.getAttribute("data-theme") !== "light", label = esc(t(dark ? "light" : "dark"));
    return '<button type="button" class="qvs-icon" data-qvs="theme" title="' + label + '" aria-label="' + label + '">' + (dark ? SUN : MOON) + "</button>";
  }
  function paintThemeButtons() {
    Array.prototype.forEach.call(document.querySelectorAll('[data-qvs="theme"]'), function (b) { b.outerHTML = themeButton(); });
  }
  function toggleTheme() {
    var v = root.getAttribute("data-theme") === "light" ? "dark" : "light";
    set(THEME, v); applyTheme(v); paintThemeButtons();
  }

  // ---------- navigation ----------
  // role: "admin" | "leader" | "qa" | "contributor" | null (not known yet). Both folders are siblings.
  function groups(role) {
    var W = "../workspace/", S = "../studio/";
    var ws = [[W + "index.html", "home"]];
    if (role === "admin") ws.push([W + "team.html", "team"], [W + "invitations.html", "invitations"]);
    if (role === "leader") ws.push([W + "team.html", "myTeam"]);
    ws.push([W + "projects.html", "projects"]);
    if (role === "admin" || role === "leader" || role === "contributor") ws.push([W + "earnings.html", "earnings"]);
    ws.push([W + "announcements.html", "announcements"], [W + "profile.html", "profile"]);
    var out = [["workspace", ws]];
    if (window.QV_CONFIG && window.QV_CONFIG.studioReady === false) return out;
    var st = {
      admin: [["dashboard-head-leader.html", "dashboard"], ["publish-task.html", "newQuest"], ["delivery.html", "delivery"], ["feedback.html", "feedback"], ["acceptance.html", "acceptance"]],
      leader: [["dashboard-leader.html", "dashboard"]],
      qa: [["dashboard-qa.html", "reviews"]],
      contributor: [["talent-dashboard.html", "myWork"], ["tasks.html", "quests"]],
    }[role] || [["index.html", "studio"]];
    out.push(["studio", st.map(function (i) { return [S + i[0], i[1]]; })]);
    /* one account, one menu: everyone sees a single flat list, work first, with no "Workspace / Studio" headings */
    {
      var wsItems = out[0][1], stItems = out[1][1], find = function (k) { return wsItems.filter(function (i) { return i[1] === k; })[0]; };
      var homeI = find("home"), tail = ["announcements", "profile"].map(find).filter(Boolean);
      var mid = wsItems.filter(function (i) { return i !== homeI && tail.indexOf(i) < 0 && (i[1] !== "projects" || role !== "contributor"); });
      var top = (homeI ? [homeI] : []).concat(stItems);
      return [["gWork", top], ["gManage", mid], ["gAccount", tail]].filter(function (g) { return g[1].length; });
    }
    return out;
  }
  // clearer menu names + group titles
  (function (names) {
    for (var k in names) T[k] = LANGS.map(function (l) { return l === "ar" ? names[k][0] : names[k][1]; });
  })({ gWork: ["الشغل", "Work"], gManage: ["الإدارة", "Manage"], gAccount: ["حسابي", "Account"],
       dashboard: ["لوحة المتابعة", "Overview"], newQuest: ["إضافة تاسك", "New task"], delivery: ["التسليمات", "Deliveries"],
       feedback: ["ملاحظات المراجعة", "Feedback"], acceptance: ["اعتماد التسجيلات", "Approvals"], reviews: ["قائمة المراجعة", "Review queue"],
       myWork: ["تاسكاتي", "My tasks"], quests: ["تاسكات متاحة", "Available tasks"] });
  var ICON = { home: "M3 11l9-8 9 8M5 10v10h14V10", dashboard: "M4 4h7v7H4zM13 4h7v4h-7zM13 11h7v9h-7zM4 14h7v6H4z",
    newQuest: "M12 5v14M5 12h14", delivery: "M12 3v12M7 10l5 5 5-5M4 20h16", feedback: "M4 5h16v11H9l-5 4z",
    acceptance: "M4 12l5 5L20 6", reviews: "M4 12l5 5L20 6", myWork: "M12 3a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V6a3 3 0 0 0-3-3zM6 11a6 6 0 0 0 12 0M12 17v4",
    quests: "M8 6h12M8 12h12M8 18h12M4 6h.01M4 12h.01M4 18h.01", team: "M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 20a6 6 0 0 1 12 0M16 5a3 3 0 0 1 0 6M18 14a6 6 0 0 1 3 6",
    projects: "M3 6h6l2 2h10v11H3z", earnings: "M3 6h18v12H3zM12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6z", invitations: "M3 6h18v12H3zM3 7l9 6 9-6",
    announcements: "M3 10v4h4l8 5V5l-8 5zM18 9a4 4 0 0 1 0 6", profile: "M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0" };
  ICON.myTeam = ICON.team;
  function icon(k) { return '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="' + (ICON[k] || ICON.home) + '"/></svg>'; }

  // a sub-page lights up the item it belongs to
  var PARENT = { "edit-task.html": "dashboard-head-leader.html", "qa-review.html": "dashboard-qa.html", "talent-setup.html": "tasks.html", "recording.html": "talent-dashboard.html" };

  // ---------- drawing ----------
  var opts = null;
  function brand() {
    return '<a class="qvs-brand" href="../workspace/index.html">' + LOGO + '<span><b>Questverse</b><small>' + esc(t("workspace")) + "</small></span></a>";
  }
  function langSelect() {
    return '<select class="qvs-lang" data-qvs="lang" aria-label="' + esc(t("lang")) + '">' + LANGS.map(function (l) {
      return '<option value="' + l + '" lang="' + l + '"' + (l === lang() ? " selected" : "") + ">" + NAMES[l] + "</option>";
    }).join("") + "</select>";
  }
  function el(tag, cls) {
    var n = document.createElement(tag);
    n.className = cls; n.setAttribute("data-no-i18n", "");
    return n;
  }
  function draw() {
    Array.prototype.forEach.call(document.querySelectorAll(".qvs-side, .qvs-top, .qvs-scrim"), function (n) { n.parentNode.removeChild(n); });
    var body = document.body, current = opts.current;
    body.classList.add("qvs");
    body.classList.toggle("qvs-nonav", !opts.signedIn);
    body.classList.toggle("qvs-collapsed", !!opts.collapsed);
    body.classList.remove("qvs-open");

    var top = el("header", "qvs-top");
    var who = opts.name || opts.email || t("account");
    var right = langSelect() + themeButton();
    if (opts.signedIn) {
      right += '<div class="qvs-user"><button type="button" class="qvs-who" data-qvs="user" aria-haspopup="true" aria-expanded="false">' +
        '<span class="qvs-avatar" aria-hidden="true">' + esc(String(who).trim().charAt(0).toUpperCase()) + '</span><span class="qvs-name">' + esc(who) + "</span></button>" +
        '<div class="qvs-pop" hidden><p><b>' + esc(who) + "</b>" + (opts.email ? '<span dir="ltr">' + esc(opts.email) + "</span>" : "") +
        (opts.role ? "<em>" + esc(t(opts.role)) + "</em>" : "") + "</p>" +
        '<a href="../workspace/profile.html">' + esc(t("profile")) + "</a>" +
        (opts.onSignOut ? '<button type="button" data-qvs="out">' + esc(t("signOut")) + "</button>" : "") + "</div></div>";
    } else {
      right += '<a class="qvs-signin" href="' + esc(opts.signInHref || "../workspace/signin.html") + '">' + esc(t("signIn")) + "</a>";
    }
    top.innerHTML = (opts.signedIn ? '<button type="button" class="qvs-icon qvs-menu" data-qvs="menu" aria-expanded="false" aria-label="' + esc(t("menu")) + '">☰</button>' : "") +
      brand() + '<div class="qvs-tools">' + right + "</div>";
    body.insertBefore(top, body.firstChild);

    if (!opts.signedIn) return;
    var side = el("aside", "qvs-side");
    side.innerHTML = brand() + '<nav aria-label="' + esc(t("menu")) + '">' + groups(opts.role).map(function (g) {
      return (g[0] ? '<p class="qvs-group">' + esc(t(g[0])) + "</p>" : "") + g[1].map(function (i) {
        var here = i[0] === "../" + opts.side + "/" + current;
        return '<a href="' + i[0] + '"' + (here ? ' aria-current="page"' : "") + ">" + icon(i[1]) + "<span>" + esc(t(i[1])) + "</span></a>";
      }).join("");
    }).join("") + "</nav>";
    body.insertBefore(side, top);
    body.insertBefore(el("div", "qvs-scrim"), top);
  }

  function menu(open) {
    document.body.classList.toggle("qvs-open", open);
    var b = document.querySelector('[data-qvs="menu"]');
    if (b) b.setAttribute("aria-expanded", open ? "true" : "false");
  }
  function userMenu(open) {
    var pop = document.querySelector(".qvs-pop"), b = document.querySelector('[data-qvs="user"]');
    if (!pop) return;
    pop.hidden = !open;
    b.setAttribute("aria-expanded", open ? "true" : "false");
  }
  function pickLang(code) {
    if (LANGS.indexOf(code) < 0) return;
    set("qv.lang", code);
    if (opts && opts.onLang) opts.onLang(code);
    if (window.QVI) { window.QVI.set(code); return; }                     // Workspace: reloads
    if (window.StudioI18n) { window.StudioI18n.setLang(code); return; }   // Studio: switches live (a take is not lost)
    set("studio_lang", code); location.reload();
  }

  document.addEventListener("click", function (e) {
    var hit = e.target.closest ? e.target.closest("[data-qvs]") : null;
    var what = hit && hit.getAttribute("data-qvs");
    if (what === "theme") { toggleTheme(); return; }
    if (what === "menu") { menu(!document.body.classList.contains("qvs-open")); return; }
    if (what === "user") { userMenu(document.querySelector(".qvs-pop").hidden); return; }
    if (what === "out") { opts.onSignOut(); return; }
    if (e.target.classList && e.target.classList.contains("qvs-scrim")) menu(false);
    if (!(e.target.closest && e.target.closest(".qvs-user"))) userMenu(false);
  }, true);
  document.addEventListener("change", function (e) {
    if (e.target.getAttribute && e.target.getAttribute("data-qvs") === "lang") pickLang(e.target.value);
  });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape") { menu(false); userMenu(false); } });
  window.addEventListener("storage", function (e) { if (e.key === THEME) { applyTheme(theme()); paintThemeButtons(); } });

  function mount(o) { opts = o; draw(); }

  // ---------- Studio pages ----------
  function studio() {
    var body = document.body;
    var page = location.pathname.split("/").pop() || "index.html";
    if (!body.classList.contains("studio")) return;
    var S = window.QVStudio;
    var ROLE = { head_leader: "admin", leader: "leader", qa: "qa", talent: "contributor" };
    var recording = page === "recording.html";
    function render() {
      var s = S && S.read(), c = S && S.cached();
      mount({
        side: "studio", current: PARENT[page] || page, collapsed: recording, signedIn: !!s,
        role: c ? ROLE[c.role] : null, name: c ? c.user.name : "", email: s ? s.user.email : "",
        signInHref: "login.html?next=" + encodeURIComponent(page + location.search),
        onLang: s ? function (code) { S.saveLocale(code).catch(function () {}); } : null,
        // no sign-out on the recording page: it would cut the login under a take that is still uploading
        onSignOut: recording ? null : function () { S.signOut(); location.href = "../workspace/signin.html"; },
      });
    }
    render();
    // the old page header keeps only what is not in the shell (back link, the code / name pill)
    var header = document.querySelector(".studio-header");
    if (header) {
      var keep = header.querySelector("#fake-name-pill") || Array.prototype.some.call(header.querySelectorAll("nav a"), function (a) {
        return a.id !== "logout-link" && !a.closest("#header-account");
      });
      if (!keep) header.classList.add("qvs-empty");
    }
    document.addEventListener("studio-lang-change", render);
    document.addEventListener("qv-studio-me", render);
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", studio); else studio();

  window.QVShell = { mount: mount, themeButton: themeButton, logo: LOGO };
})();

/* List helpers: search box on long lists, labelled cards on phones, "needs you now" for contributors. Display only. */
(function () {
  if (typeof MutationObserver === "undefined") return;
  function ar() { return document.documentElement.lang === "ar"; }
  var LISTS = ["tasks-wrap", "team-wrap", "board-wrap", "pending-wrap", "delivered-wrap", "sessions-wrap"];
  function items(box) { return box.querySelectorAll("tbody tr, .tc"); }
  var PILL = ".studio-pill, .badge, .tc-badge";
  function statuses(box) {
    var seen = [];
    Array.prototype.forEach.call(box.querySelectorAll(PILL), function (p) { var v = p.textContent.trim(); if (v && seen.indexOf(v) < 0) seen.push(v); });
    return seen;
  }
  function filter(box, q) {
    var sel = box.qvStatus, want = sel ? sel.value : "";
    Array.prototype.forEach.call(items(box), function (r) {
      var ok = !want || Array.prototype.some.call(r.querySelectorAll(PILL), function (p) { return p.textContent.trim() === want; });
      r.style.display = ok && (!q || r.textContent.toLowerCase().indexOf(q) > -1) ? "" : "none";
    });
  }
  function run() {
    LISTS.forEach(function (id) {
      var box = document.getElementById(id); if (!box) return;
      var s = box.qvSearch;
      if (!s || !s.isConnected) {
        if (items(box).length <= 6) return;
        s = document.createElement("input"); s.type = "search"; s.className = "list-search"; box.qvSearch = s;
        s.placeholder = ar() ? "ابحث في القايمة" : "Search this list"; s.setAttribute("aria-label", s.placeholder);
        s.addEventListener("input", function () { filter(box, s.value.trim().toLowerCase()); });
        box.parentNode.insertBefore(s, box);
        var found = statuses(box);
        if (found.length > 1) {
          var sel = document.createElement("select"); sel.className = "list-status";
          sel.setAttribute("aria-label", ar() ? "الحالة" : "Status");
          sel.add(new Option(ar() ? "كل الحالات" : "All statuses", ""));
          found.forEach(function (v) { sel.add(new Option(v, v)); });
          sel.addEventListener("change", function () { filter(box, s.value.trim().toLowerCase()); });
          box.qvStatus = sel; box.parentNode.insertBefore(sel, box);
        }
      } else filter(box, s.value.trim().toLowerCase());
    });
    Array.prototype.forEach.call(document.querySelectorAll("table"), function (tb) {
      var heads = Array.prototype.map.call(tb.querySelectorAll("thead th"), function (h) { return h.textContent.trim(); });
      if (!heads.length) return;
      tb.classList.add("cards-sm");
      Array.prototype.forEach.call(tb.querySelectorAll("tbody tr"), function (tr) {
        Array.prototype.forEach.call(tr.children, function (td, i) {
          if (td.getAttribute("data-label") !== (heads[i] || "")) td.setAttribute("data-label", heads[i] || "");
        });
      });
    });
    var wrap = document.getElementById("sessions-wrap"), tabs = document.getElementById("dash-tabs");
    if (!wrap || !tabs) return;
    var links = wrap.querySelectorAll('a[href^="recording.html?session="]'), now = document.getElementById("now-card");
    if (!links.length) { if (now) now.remove(); return; }
    if (!now) { now = document.createElement("a"); now.id = "now-card"; tabs.parentNode.insertBefore(now, tabs); }
    var text = ar() ? "المطلوب منك دلوقتي: " + links.length + " تاسك لسه ما خلصش. كمّل التسجيل"
                    : "Needs you now: " + links.length + " unfinished task(s). Continue recording";
    if (now.textContent !== text) now.textContent = text;
    now.href = links[0].getAttribute("href");
  }
  var queued = false;
  function queue() { if (queued) return; queued = true; setTimeout(function () { queued = false; run(); }, 60); }
  function start() {
    new MutationObserver(queue).observe(document.body, { childList: true, subtree: true });
    new MutationObserver(queue).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
    queue();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();

/* Admin overview: task counts by status, built from the rows already on screen. Display only. */
(function () {
  if (typeof MutationObserver === "undefined") return;
  function run() {
    var wrap = document.getElementById("tasks-wrap");
    if (!wrap || !document.getElementById("drive-status")) return;
    var rows = wrap.querySelectorAll("tbody tr"), bar = document.getElementById("admin-summary");
    if (!rows.length) { if (bar) bar.remove(); return; }
    var counts = {};
    Array.prototype.forEach.call(rows, function (r) {
      var cell = r.children[2], k = cell ? cell.textContent.trim() : "";
      if (k) counts[k] = (counts[k] || 0) + 1;
    });
    var data = [[document.documentElement.lang === "ar" ? "كل التاسكات" : "All tasks", rows.length]]
      .concat(Object.keys(counts).map(function (k) { return [k, counts[k]]; }));
    var key = JSON.stringify(data);
    if (!bar) { bar = document.createElement("div"); bar.id = "admin-summary"; wrap.parentNode.insertBefore(bar, wrap); }
    if (bar.getAttribute("data-key") === key) return;
    bar.setAttribute("data-key", key); bar.textContent = "";
    data.forEach(function (d) {
      var tile = document.createElement("div"), b = document.createElement("b"), s = document.createElement("span");
      b.textContent = d[1]; s.textContent = d[0]; tile.appendChild(b); tile.appendChild(s); bar.appendChild(tile);
    });
  }
  function start() { new MutationObserver(run).observe(document.body, { childList: true, subtree: true, characterData: true }); run(); }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
