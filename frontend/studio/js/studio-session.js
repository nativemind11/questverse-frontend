// Studio — the ONE sign-in. The person signs in to the Workspace (same origin); the Studio only reads that session
// (localStorage "qv.session", written by workspace/js/core.js), renews it the same way, and asks the Studio API who
// this person is. Load after ../workspace/js/config.js and js/config.js, before studio-shared.js / studio-talent.js.
(function () {
  "use strict";
  var C = window.QV_CONFIG || {};
  var API = window.STUDIO_CONFIG.apiBase;
  var SK = "qv.session", MK = "qv.studio.me";
  var NET = "تعذر الاتصال بالخادم. يُرجى التحقق من الإنترنت والمحاولة مجددًا.";
  var HOME = { head_leader: "dashboard-head-leader.html", leader: "dashboard-leader.html", qa: "dashboard-qa.html", talent: "talent-dashboard.html" };
  var NEEDS = {
    "dashboard-head-leader.html": "head_leader", "publish-task.html": "head_leader", "edit-task.html": "head_leader",
    "delivery.html": "head_leader", "feedback.html": "head_leader", "acceptance.html": "head_leader",
    "dashboard-leader.html": "leader", "dashboard-qa.html": "qa", "qa-review.html": "qa",
    "talent-dashboard.html": "talent", "talent-setup.html": "talent", "recording.html": "talent",
  };

  function readKey(k) { try { return JSON.parse(localStorage.getItem(k) || "null"); } catch (e) { return null; } }
  function remove(store, k) { try { store.removeItem(k); } catch (e) {} }
  function read() { var s = readKey(SK); return s && s.access_token && s.user && s.user.id ? s : null; }
  function forget() {
    remove(localStorage, SK); remove(localStorage, MK); remove(sessionStorage, "qv.me");
    // keys of the old Studio-only sign-in
    ["studio_token", "studio_role", "studio_user", "studio_talent_token", "studio_talent_user"].forEach(function (k) { remove(localStorage, k); });
  }

  // ---------- Supabase ----------
  function supabase(path, token, init) {
    var o = init || {};
    var h = { apikey: C.supabaseKey, "Content-Type": "application/json" };
    if (token) h.Authorization = "Bearer " + token;
    return fetch(String(C.supabaseUrl || "").replace(/\/+$/, "") + path, Object.assign({}, o, { headers: h }));
  }

  // -> { token } | { token: null } (signed out) | { dead: true } (login can't be renewed) | { retry: true } (try later)
  var refreshing = null;
  function token(force) {
    var s = read();
    if (!s) return Promise.resolve({ token: null });
    if (!force && s.expires_at - 60 > Date.now() / 1000) return Promise.resolve({ token: s.access_token });
    if (!refreshing) refreshing = renew(s, force).then(function (r) { refreshing = null; return r; });
    return refreshing;
  }
  async function renew(s, force) {
    var r = null, d = {};
    try {
      r = await supabase("/auth/v1/token?grant_type=refresh_token", null, { method: "POST", body: JSON.stringify({ refresh_token: s.refresh_token }) });
      d = await r.json();
    } catch (e) {}
    var now = read();
    if (!now) return { token: null, dead: true };                                   // signed out meanwhile (another tab)
    if (now.refresh_token !== s.refresh_token) return { token: now.access_token };  // another tab already renewed it
    if (r && r.ok && d.access_token) {
      try {
        localStorage.setItem(SK, JSON.stringify({
          access_token: d.access_token, refresh_token: d.refresh_token,
          expires_at: d.expires_at || Math.floor(Date.now() / 1000) + (d.expires_in || 3600),
          user: { id: d.user && d.user.id, email: d.user && d.user.email },
        }));
      } catch (e) {}
      return { token: d.access_token };
    }
    if (r && r.status >= 400 && r.status < 500 && r.status !== 429) { remove(localStorage, SK); return { token: null, dead: true }; }
    if (!force && s.expires_at > Date.now() / 1000) return { token: s.access_token };  // offline: the old token still works
    return { token: null, retry: true };
  }

  // fetch() with a fresh access token. Throws when the network / Supabase is unreachable (callers treat it as "retry").
  // A login that can no longer be renewed comes back as the same 401 "session_expired" the Studio API sends.
  async function authFetch(url, init) {
    var o = init || {};
    function send(t) {
      var h = Object.assign({}, o.headers || {});
      if (t) h.Authorization = "Bearer " + t;
      return fetch(url, Object.assign({}, o, { headers: h }));
    }
    var a = await token();
    if (a.retry) throw new TypeError(NET);
    if (a.dead) return new Response(JSON.stringify({ error: "انتهت الجلسة. يُرجى تسجيل الدخول مجددًا.", code: "session_expired" }), { status: 401, headers: { "Content-Type": "application/json" } });
    var res = await send(a.token);
    if (res.status === 401 && a.token) {      // one forced renewal before giving up (device clock off, key rotated)
      var body = null;
      try { body = await res.clone().json(); } catch (e) {}
      if (body && body.code === "session_expired") {
        var b = await token(true);
        if (b.retry) throw new TypeError(NET);
        if (b.token && b.token !== a.token) return send(b.token);
      }
    }
    return res;
  }

  // ---------- where to go ----------
  function folder() { return location.pathname.replace(/[^/]*$/, ""); }
  function here() { return location.pathname + location.search; }
  // a `next` value is only followed when it points inside this Studio folder
  function studioNext(n) {
    if (!n || n.length > 500) return null;
    try {
      var u = new URL(n, location.href);
      if (u.origin !== location.origin || u.pathname.indexOf(folder()) !== 0) return null;
      return u.pathname + u.search + u.hash;
    } catch (e) { return null; }
  }
  function toWorkspace(page, params) {
    var q = params ? "?" + new URLSearchParams(params).toString() : "";
    location.replace("../workspace/" + page + q);
  }
  function toSignIn(next, why) {
    var p = { next: next || here() };
    if (why) p.why = why;
    toWorkspace("signin.html", p);
  }
  function toEntry(next) { location.replace("index.html?next=" + encodeURIComponent(next || here())); }
  function completeProfile(next) {
    remove(sessionStorage, "qv.me");   // the Workspace must read the profile again, not a cached copy
    toWorkspace("complete-profile.html", { next: next || here() });
  }

  // A dead or suspended login: clear it and go to the Workspace sign-in (which brings the person back here).
  function expired(res, data) {
    if (res.status !== 401 || !data || (data.code !== "session_expired" && data.code !== "account_suspended")) return false;
    forget();
    toSignIn(here(), data.code === "account_suspended" ? "suspended" : "expired");
    return true;
  }

  function signOut() {
    var s = read();
    forget();
    if (s) supabase("/auth/v1/logout", s.access_token, { method: "POST", keepalive: true }).catch(function () {});
  }

  // ---------- who am I in the Studio ----------
  function cached() {
    var s = read(), c = readKey(MK);
    return s && c && c.uid === s.user.id ? c : null;
  }
  async function me() {
    var s = read();
    if (!s) { toSignIn(); return new Promise(function () {}); }
    var res, data = null;
    for (var attempt = 0; ; attempt++) {
      try { res = await authFetch(API + "/api/studio/auth/me"); } catch (e) { throw new Error(NET); }
      data = null;
      try { data = await res.json(); } catch (e) {}
      if (res.status === 503 && attempt < 2) { await new Promise(function (r) { setTimeout(r, 900 * (attempt + 1)); }); continue; }
      break;
    }
    if (expired(res, data)) return new Promise(function () {});
    if (!res.ok || !data || !data.user) throw new Error((data && data.error) || NET);
    var c = { uid: s.user.id, role: data.studioRole, user: data.user, profileComplete: data.profileComplete !== false };
    try { localStorage.setItem(MK, JSON.stringify(c)); } catch (e) {}
    try { document.dispatchEvent(new CustomEvent("qv-studio-me")); } catch (e) {}
    return c;
  }

  // Page guard, synchronous like the old one: returns the account row, or redirects and returns null.
  function guard(role) {
    if (!read()) { toSignIn(); return null; }
    var c = cached();
    if (!c || (role && c.role !== role) || (c.role === "talent" && !c.profileComplete)) { toEntry(); return null; }
    // Re-check in the background (role changed, profile emptied, suspended). Never on the recording page:
    // a redirect there could throw away a take that is being recorded.
    if (!/recording\.html$/.test(location.pathname)) {
      me().then(function (n) {
        if ((role && n.role !== role) || (n.role === "talent" && !n.profileComplete)) toEntry();
      }).catch(function () {});
    }
    return c.user;
  }

  // The person's own Workspace profile row (row level security only lets him read his own).
  async function myProfile(columns) {
    var s = read(), t = await token();
    if (!s || !t.token) return null;
    var r = await supabase("/rest/v1/profiles?id=eq." + encodeURIComponent(s.user.id) + "&select=" + columns, t.token);
    var d = r.ok ? await r.json() : null;
    return d && d[0] ? d[0] : null;
  }

  // Language picked in the Studio -> the Workspace profile (emails follow it). Best effort.
  async function saveLocale(code) {
    var s = read(), t = await token();
    if (!s || !t.token) return;
    remove(sessionStorage, "qv.me");
    await supabase("/rest/v1/profiles?id=eq." + encodeURIComponent(s.user.id), t.token,
      { method: "PATCH", body: JSON.stringify({ locale: code }), keepalive: true });
  }

  window.QVStudio = {
    saveLocale: saveLocale,
    HOME: HOME, NEEDS: NEEDS, read: read, cached: cached, me: me, guard: guard, authFetch: authFetch, expired: expired,
    signOut: signOut, toSignIn: toSignIn, completeProfile: completeProfile, studioNext: studioNext, myProfile: myProfile,
    accessToken: function () { var s = read(); return s ? s.access_token : null; },
  };
})();
