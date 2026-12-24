const { pool } = require("../db/pool");
const { verifyAccessToken } = require("./supabaseAuth");
const { accountForUser, TABLES } = require("./studioAccounts");

// One account per person: the Studio no longer signs anybody in. The browser sends the Supabase access token it got
// from the Workspace sign-in, this middleware verifies it, finds the person's Workspace profile, and fills
// req.studioUser (the Studio row tied to that profile) and req.studioRole ('head_leader' | 'leader' | 'qa' | 'talent').
// A Studio token can never reach main-site routes: those use their own checks.

// 401 = the login itself is bad (expired / wrong signature / account gone or suspended): the site sends the person to the Workspace sign-in.
// 503 = OUR side hiccuped (database slow or busy, keys not loadable): the login is fine, so say "try again" and keep the session.
const SESSION_EXPIRED = { error: "انتهت الجلسة. يُرجى تسجيل الدخول مجددًا.", code: "session_expired" };
const ACCOUNT_SUSPENDED = { error: "الحساب ده متوقف. كلّم الأدمن.", code: "account_suspended" };
const BUSY = { error: "الخادم مشغول حاليًا. يُرجى المحاولة مجددًا.", code: "temporarily_unavailable" };

// One quick retry for a transient database hiccup (pool busy / connection dropped).
async function withRetry(fn) {
  try { return await fn(); }
  catch (err) {
    await new Promise((r) => setTimeout(r, 300));
    return fn();
  }
}

function bearer(req) {
  const header = req.headers.authorization || "";
  return header.startsWith("Bearer ") ? header.slice(7) : null;
}

// -> { ok:true, row, studioRole, profile } | { ok:false, status, body }
async function authenticate(req) {
  const token = bearer(req);
  if (!token) return { ok: false, status: 401, body: { error: "Missing token" } };
  let payload;
  try {
    payload = await verifyAccessToken(token);
  } catch (err) {
    if (err.code === "bad_token") { console.error("[studioAuth] 401 bad_token:", err.message); return { ok: false, status: 401, body: SESSION_EXPIRED }; }
    console.error("[studioAuth] cannot verify tokens:", err.code || "", err.message);
    return { ok: false, status: 503, body: BUSY };
  }
  let found;
  try {
    found = await withRetry(() => accountForUser(pool, payload.sub));
  } catch (err) {
    console.error("[studioAuth] database error while checking the login:", err.code || "", err.message);
    return { ok: false, status: 503, body: BUSY };
  }
  if (!found.ok) { console.error("[studioAuth] 401 account:", found.reason, "sub:", String(payload.sub).slice(0, 8)); return { ok: false, status: 401, body: found.reason === "suspended" ? ACCOUNT_SUSPENDED : SESSION_EXPIRED }; }
  if (found.row.is_active === false) return { ok: false, status: 403, body: { error: "الحساب ده متوقف. كلّم الأدمن." } };
  delete found.row.password_hash;
  return found;
}

async function requireStudioAuth(req, res, next) {
  const a = await authenticate(req);
  if (!a.ok) return res.status(a.status).json(a.body);
  req.studioUser = a.row;
  req.studioRole = a.studioRole;
  req.studioProfile = a.profile;
  next();
}

// Like requireStudioAuth, but never rejects: a valid token fills req.studioUser / req.studioRole, anything else
// (no token, bad token, suspended account) simply leaves them unset. For public routes that look a bit
// different for a signed-in user (e.g. the talent's own "available quests" list).
async function optionalStudioAuth(req, res, next) {
  if (!bearer(req)) return next();
  try {
    const a = await authenticate(req);
    if (a.ok) { req.studioUser = a.row; req.studioRole = a.studioRole; req.studioProfile = a.profile; }
  } catch (_) { /* treated as signed out */ }
  next();
}

function requireStudioRole(...roles) {
  return (req, res, next) => {
    if (!req.studioRole || !roles.includes(req.studioRole)) {
      return res.status(403).json({ error: "Forbidden — insufficient role" });
    }
    next();
  };
}

module.exports = { requireStudioAuth, optionalStudioAuth, requireStudioRole, TABLES };
