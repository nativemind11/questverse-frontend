/* signin.html — email + password. Also receives the sign-up confirmation link (?auth=confirm&code=...).
   ?next=<page> sends the person back where he came from (same site only). ?why=suspended|reset|invited explains. */
QVU.boot(async function () {
  var t = QVU.t, esc = QVU.esc, q = new URLSearchParams(location.search);
  var next = QV.safeNext(q.get("next"));
  var notice = null;

  // email link coming back (PKCE) or an error in the link
  var hashErr = /^#error=/.test(location.hash) ? new URLSearchParams(location.hash.slice(1)) : null;
  if (q.get("code")) {
    var x = await QV.exchange(q.get("code"));
    history.replaceState(null, "", location.pathname + (next ? "?next=" + encodeURIComponent(q.get("next")) : ""));
    if (x.ok) { QV.go(next || "index.html"); return; }
    notice = [t(x.err === "err.otherDevice" ? "signin.confirmedOtherDevice" : x.err), x.err === "err.otherDevice" ? "info" : "bad"];
  } else if (q.get("error") || hashErr) {
    var code = q.get("error_code") || (hashErr && hashErr.get("error_code")) || "";
    notice = [t(code === "otp_expired" ? "err.linkExpired" : "err.linkBad"), "bad"];
    history.replaceState(null, "", location.pathname);
  } else if (await QV.session()) {
    QV.go(next || "index.html"); return;
  }
  var why = q.get("why");
  if (!notice && why && QVI.has("signin.why." + why)) notice = [t("signin.why." + why), why === "suspended" ? "bad" : "info"];
  if (!notice && !QV.configured()) notice = [t("err.config"), "bad"];

  QVU.authPage(
    '<p class="eyebrow">' + esc(QVU.sub()) + "</p><h1>" + esc(t("signin.h")) + '</h1><p class="muted">' + esc(t("signin.lead")) + "</p>" +
    '<div id="m" class="msg"></div>' +
    '<form id="f" novalidate>' +
    QVU.field("email", t("f.email"), { type: "email", ac: "email", ltr: true, max: 254, required: true, value: q.get("email") || "" }) +
    QVU.field("pw", t("f.password"), { type: "password", ac: "current-password", max: 72, required: true }) +
    '<button class="btn btn-primary btn-block" type="submit">' + esc(t("signin.btn")) + "</button></form>" +
    '<div class="auth-links"><a href="reset-password.html">' + esc(t("signin.forgot")) + "</a>" +
    "<span>" + esc(t("signin.noAccount")) + ' <a href="signup.html">' + esc(t("signin.toSignup")) + "</a></span></div>"
  );
  if (notice) QVU.msg("#m", notice[0], notice[1]);

  QVU.$("#f").addEventListener("submit", async function (e) {
    e.preventDefault();
    var email = QVU.val("email").toLowerCase(), pw = QVU.$("#pw").value, btn = QVU.$("#f button");
    if (!QV.EMAIL_RE.test(email)) return QVU.msg("#m", t("err.email"), "bad");
    if (!pw) return QVU.msg("#m", t("err.passwordEmpty"), "bad");
    QVU.busy(btn, true);
    var r = await QV.signIn(email, pw);
    if (!r.ok) { QVU.busy(btn, false); return QVU.msg("#m", t(r.err), "bad"); }
    QV.forgetMe();
    QV.go(next || "index.html");
  });
});
