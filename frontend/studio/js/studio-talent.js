// Studio — talent-side helpers. The sign-in is the Workspace one (js/studio-session.js); a recording session is
// additionally identified by the session_token returned when it starts, kept in localStorage AND in the URL
// so a bookmark/reload works.
(function () {
  const API_BASE_URL = window.STUDIO_CONFIG.apiBase;
  const QVS = window.QVStudio;

  const authToken = () => QVS.accessToken();
  function currentTalent() { const c = QVS.cached(); return c && c.role === "talent" ? c.user : null; }
  function logout() { QVS.signOut(); }
  function requireLogin() { return QVS.guard("talent"); }

  // Same idea as js/studio-shared.js: a dead login goes to the Workspace sign-in (and returns here after).
  const sessionExpired = (res, data) => QVS.expired(res, data);

  async function apiFetch(path, options = {}) {
    const headers = { "Content-Type": "application/json", ...(options.headers || {}) };
    let res;
    try {
      res = await QVS.authFetch(`${API_BASE_URL}${path}`, { ...options, headers });
    } catch (err) {
      throw new Error("تعذر الاتصال بالخادم. يُرجى التحقق من الإنترنت والمحاولة مجددًا.");
    }
    let data = null;
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) {
      sessionExpired(res, data);
      const err = new Error((data && data.error) || "حصل خطأ غير متوقع.");
      err.status = res.status;
      err.code = data && data.code;       // e.g. "task_locked", "wrong_password"
      throw err;
    }
    return data;
  }

  async function apiUploadFile(path, file, extraFields) {
    const form = new FormData();
    form.append("file", file);
    Object.entries(extraFields || {}).forEach(([k, v]) => form.append(k, v));
    let res;
    try {
      res = await QVS.authFetch(`${API_BASE_URL}${path}`, { method: "POST", body: form });
    } catch (_) {
      // no status on purpose: the upload queue treats this as a retryable network failure
      throw new Error("تعذر الاتصال بالسيرفر. اتأكد من اتصالك بالنت.");
    }
    let data = null;
    try { data = await res.json(); } catch (_) {}
    if (!res.ok) {
      // an upload on a dead login is NOT redirected: the take stays safe in the device queue and is retried after login
      const err = new Error((data && data.error) || "تعذر رفع الملف");
      err.status = res.status;          // 4xx = permanent (rejected), 5xx/none = retryable
      err.code = data && data.code;     // machine-readable reason, e.g. "wrong_sample_rate"
      throw err;
    }
    return data;
  }

  // The live account row (gender / age / age bracket live here since v8); the browser's copy is refreshed too.
  async function getMe() { return (await QVS.me()).user; }

  function getMySessions() { return apiFetch("/api/studio/talent/me/sessions"); }
  function getMyEarnings() { return apiFetch("/api/studio/talent/me/earnings"); }
  function getMyFeedback() { return apiFetch("/api/studio/feedback/mine"); }
  // "باقي 7 ساعات و 20 دقيقة" / "المهلة خلصت من 3 ساعات"
  function timeLeft(iso) {
    if (!iso) return { text: "", overdue: false };
    const ms = new Date(iso).getTime() - Date.now();
    const abs = Math.abs(ms);
    const h = Math.floor(abs / 3600000), m = Math.floor((abs % 3600000) / 60000);
    const span = h ? `${h} ساعة${m ? ` و ${m} دقيقة` : ""}` : `${Math.max(m, 1)} دقيقة`;
    return ms >= 0 ? { text: `باقي ${span}`, overdue: false } : { text: `المهلة خلصت من ${span}`, overdue: true };
  }

  // v10: a password-protected task. The unlock token (valid 12 h, only for this task and this talent) is kept for the
  // life of the tab — it is what the server asks for before it lists names / codes or starts a session.
  function unlockKey(taskId) { return `studio_task_unlock_${taskId}`; }
  function getUnlock(taskId) { try { return sessionStorage.getItem(unlockKey(taskId)) || ""; } catch (_) { return ""; } }
  function setUnlock(taskId, token) {
    try { if (token) sessionStorage.setItem(unlockKey(taskId), token); else sessionStorage.removeItem(unlockKey(taskId)); } catch (_) {}
  }
  async function unlockTask(taskId, password) {
    const data = await apiFetch(`/api/studio/talent/tasks/${taskId}/unlock`, { method: "POST", body: JSON.stringify({ password }) });
    setUnlock(taskId, data.unlockToken || "");
    return data;
  }

  function getTasks() { return apiFetch("/api/studio/talent/tasks"); }
  function getTaskDetail(taskId) { return apiFetch(`/api/studio/talent/tasks/${taskId}`); }
  function getAvailableFakeNames(taskId, gender, bracket) {
    const q = [gender ? "gender=" + encodeURIComponent(gender) : "", bracket ? "bracket=" + encodeURIComponent(bracket) : ""].filter(Boolean).join("&");
    const unlock = getUnlock(taskId);
    return apiFetch(`/api/studio/talent/tasks/${taskId}/fake-names${q ? "?" + q : ""}`, unlock ? { headers: { "X-Task-Unlock": unlock } } : {});
  }

  function createSession(payload) {
    const unlock = payload && payload.taskId ? getUnlock(payload.taskId) : "";
    return apiFetch("/api/studio/talent/sessions", { method: "POST", body: JSON.stringify(unlock ? { ...payload, unlockToken: unlock } : payload) });
  }
  function getSession(token) { return apiFetch(`/api/studio/talent/sessions/${token}`); }
  function uploadSampleAudio(token, sampleId, file, duration) {
    return apiUploadFile(`/api/studio/talent/sessions/${token}/samples/${sampleId}/audio`, file, duration ? { duration } : {});
  }
  function submitSession(token) {
    return apiFetch(`/api/studio/talent/sessions/${token}/submit`, { method: "POST" });
  }

  function saveSessionToken(taskId, token) {
    localStorage.setItem(`studio_talent_session_${taskId}`, token);
  }
  function loadSessionToken(taskId) {
    return localStorage.getItem(`studio_talent_session_${taskId}`);
  }

  window.NMTalent = {
    getTasks, getTaskDetail, getAvailableFakeNames, unlockTask, getUnlock, setUnlock,
    createSession, getSession, uploadSampleAudio, submitSession,
    saveSessionToken, loadSessionToken,
    authToken, currentTalent, logout, requireLogin,
    getMe, getMySessions, getMyFeedback, getMyEarnings, timeLeft,
  };
})();
