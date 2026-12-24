/* index.html — home per role. admin: numbers + shortcuts; leader: team code + team size; contributor: his team;
   qa: where his work is. Everybody: the latest announcements. The Studio card follows config studioReady. */
QVU.boot(async function () {
  var t = QVU.t, esc = QVU.esc;
  var me = await QV.guard();
  QVU.shell(me, "index.html");
  QVU.page(
    '<div class="page-head"><div><p class="eyebrow">' + esc(t("brand.sub")) + "</p><h1>" + esc(t("home.hello", { name: me.name || me.email })) + "</h1>" +
    '<p class="muted">' + QVU.roleBadge(me.role) + " &nbsp;" + esc(t("home.lead." + me.role)) + "</p></div></div>" +
    '<div id="top"></div><div class="grid-2" style="margin-block-start:var(--s-4)"><section class="card" id="ann"><h2>' + esc(t("home.latest")) + "</h2>" + QVU.loading() + "</section>" +
    '<div id="side"></div></div>'
  );
  var top = QVU.$("#top"), side = QVU.$("#side");
  var HOMES = { admin: "dashboard-head-leader.html", leader: "dashboard-leader.html", qa: "dashboard-qa.html", contributor: "talent-dashboard.html" };
  var studioCard = QV.C.studioReady ? '<a class="card link-card link-card--primary" href="' + esc((QV.C.studioPath || "../studio/") + (HOMES[me.role] || "")) + '"><h3>' + esc(t("nav.studio")) + "</h3><p>" + esc(t("home.studio." + me.role)) + "</p></a>" : "";

  if (me.role === "admin") {
    top.innerHTML = '<div class="grid">' + ["contributor", "leader", "qa"].map(function (r) {
      return '<div class="card stat"><b id="n-' + r + '">…</b><span>' + esc(t("home.count." + r)) + "</span></div>";
    }).join("") + '<div class="card stat"><b id="n-inv">…</b><span>' + esc(t("home.count.invites")) + "</span></div>" +
      '<div class="card stat"><b id="n-free">…</b><span>' + esc(t("home.count.unassigned")) + "</span></div></div>";
    // quick actions under the greeting
    var ar = document.documentElement.lang === "ar", S = QV.C.studioPath || "../studio/";
    QVU.$(".page-head > div").insertAdjacentHTML("beforeend", '<div class="home-actions">' +
      (QV.C.studioReady ? '<a class="btn btn-primary" href="' + esc(S + "publish-task.html") + '">' + (ar ? "إضافة تاسك" : "New task") + "</a>" : "") +
      '<a class="btn btn-ghost" href="invitations.html">' + (ar ? "دعوة أعضاء" : "Invite people") + "</a></div>");
    side.innerHTML = '<div class="grid" style="grid-template-columns:1fr">' + studioCard + "</div>";
    var now = encodeURIComponent(new Date().toISOString());
    var jobs = [
      ["n-contributor", "profiles?role=eq.contributor"], ["n-leader", "profiles?role=eq.leader"], ["n-qa", "profiles?role=eq.qa"],
      ["n-inv", "invitations?accepted_at=is.null&expires_at=gt." + now], ["n-free", "profiles?role=eq.contributor&leader_id=is.null"],
    ];
    jobs.forEach(function (j) { QV.count(j[1]).then(function (n) { var e = document.getElementById(j[0]); if (e) e.textContent = n == null ? "–" : QVI.num(n); }); });
  } else if (me.role === "leader") {
    var share = QV.base() + "/signup.html?team=" + encodeURIComponent(me.team_code || "");
    top.innerHTML = '<div class="grid"><div class="card"><p class="eyebrow">' + esc(t("home.teamCode")) + '</p><p class="code">' + esc(me.team_code || "—") + "</p>" +
      '<p class="faint">' + esc(t("home.teamCodeHint")) + '</p><div class="actions"><button class="btn btn-ghost btn-sm" id="cp-code">' + esc(t("home.copyCode")) + "</button>" +
      '<button class="btn btn-ghost btn-sm" id="cp-link">' + esc(t("home.copyLink")) + '</button></div><div id="cp-m" class="msg" style="margin-block:var(--s-3) 0"></div></div>' +
      '<div class="card stat"><b id="n-team">…</b><span>' + esc(t("home.count.team")) + "</span></div></div>";
    side.innerHTML = '<div class="grid" style="grid-template-columns:1fr">' + studioCard + "</div>";
    QV.count("profiles?role=eq.contributor&leader_id=eq." + me.id).then(function (n) { QVU.$("#n-team").textContent = n == null ? "–" : QVI.num(n); });
    copy("#cp-code", me.team_code || ""); copy("#cp-link", share);
  } else if (me.role === "contributor") {
    var lead = "";
    if (me.leader_id) {
      var r = await QV.rest("profiles?id=eq." + me.leader_id + "&select=name,email");
      var l = r.ok && Array.isArray(r.data) ? r.data[0] : null;
      lead = l ? t("home.yourLeader", { name: l.name || l.email }) : "";
    }
    top.innerHTML = '<div class="card"><h2>' + esc(t("home.team")) + '</h2><p class="muted">' + esc(lead || t("home.noTeam")) + "</p></div>";
    side.innerHTML = '<div class="grid" style="grid-template-columns:1fr">' + studioCard + "</div>";
  } else {
    top.innerHTML = '<div class="card"><h2>' + esc(t("home.qaH")) + '</h2><p class="muted">' + esc(t("home.qaLead")) + "</p></div>";
    side.innerHTML = '<div class="grid" style="grid-template-columns:1fr">' + studioCard + "</div>";
  }

  if (me.role !== "qa") {
    QV.rest("rpc/my_projects", { method: "POST", body: {} }).then(function (r) {
      var open = r.ok && Array.isArray(r.data) ? r.data.filter(function (p) { return p.status !== "closed"; }).slice(0, 6) : [];
      if (open.length) top.insertAdjacentHTML("beforeend", '<div class="grid" style="margin-block-start:var(--s-4)">' + open.map(function (p) {
        return '<a class="card link-card" href="projects.html"><h3>' + esc(p.title) + "</h3><p>" + esc(p.ref) + (p.deadline ? " · " + esc(QVI.date(p.deadline)) : "") + (p.rate ? " · $" + esc(String(p.rate)) : "") + "</p></a>";
      }).join("") + "</div>");
    });
  }

  var a = await QV.rest("announcements?select=id,title,body,audience,created_at&order=created_at.desc&limit=3");
  var box = QVU.$("#ann");
  var list = a.ok && Array.isArray(a.data) ? a.data : null;
  box.innerHTML = "<h2>" + esc(t("home.latest")) + "</h2>" + (list == null ? '<p class="msg bad">' + esc(t("err.generic")) + "</p>" :
    !list.length ? '<p class="faint">' + esc(t("ann.none")) + "</p>" :
    list.map(function (x) {
      return '<article class="ann"><h3>' + esc(x.title) + '</h3><p class="ann-body">' + esc(x.body.length > 280 ? x.body.slice(0, 280) + "…" : x.body) + '</p><div class="ann-meta">' + esc(QVI.date(x.created_at)) + "</div></article>";
    }).join("") + '<p style="margin:var(--s-4) 0 0"><a href="announcements.html">' + esc(t("home.allAnn")) + "</a></p>");

  function link(href, h, p) { return '<a class="card link-card" href="' + href + '"><h3>' + esc(t(h)) + "</h3><p>" + esc(t(p)) + "</p></a>"; }
  function copy(sel, text) {
    var b = QVU.$(sel);
    if (b) b.addEventListener("click", async function () {
      try { await navigator.clipboard.writeText(text); QVU.msg("#cp-m", t("home.copied"), "ok"); }
      catch (e) { QVU.msg("#cp-m", text, "info"); }
    });
  }
});
