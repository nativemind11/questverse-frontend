const express = require("express");
const multer = require("multer");
const { google } = require("googleapis");
const { pool } = require("../../db/pool");
const { requireStudioAuth, requireStudioRole } = require("../../config/studioAuth");
const { getAuthorizedClient, uploadSubmissionFile, isConnected } = require("../../config/googleDrive");
const { getOrCreateStudioRootFolder, getOrCreateSubfolder } = require("../../config/studioDrive");
const { readLines } = require("../../config/textFile");
const Quota = require("../../config/studioQuota");
const Scripts = require("../../config/studioScripts");
const Lock = require("../../config/studioTaskLock");
const { activityColumnReady } = require("../../config/studioExpiry");
const Price = require("../../config/studioPrice");
const QaMode = require("../../config/studioQaMode");
const Deadline = require("../../config/studioDeadline");

const router = express.Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

const Commission = require("../../config/studioCommission");
router.use(requireStudioAuth, requireStudioRole("head_leader"));

// Rework time: any whole number of hours from 1 up to 30 days (it used to be only 12 or 24).
const MAX_REWORK_HOURS = 720;
const validReworkHours = (h) => Number.isInteger(h) && h >= 1 && h <= MAX_REWORK_HOURS;
// v6: how long a started session may sit with no uploaded recording before it is withdrawn (per task, default 8)
const DEFAULT_IDLE_HOURS = 8;
const validIdleHours = (h) => Number.isInteger(h) && h >= 1 && h <= MAX_REWORK_HOURS;
const IDLE_HOURS_MSG = `مهلة الجلسة الساكتة لازم تكون عدد ساعات صحيح من 1 لـ ${MAX_REWORK_HOURS}`;
const REWORK_HOURS_MSG = `مهلة الإعادة لازم تكون عدد ساعات صحيح من 1 لـ ${MAX_REWORK_HOURS}`;

// POST /api/studio/headleader/qa-reviewers — GONE. One account per person: a QA reviewer is invited from the
// Workspace (Invitations page) and the Studio row is created on his first call.
router.post("/qa-reviewers", (req, res) => res.status(410).json({ error: "حسابات مراجعي الجودة بتتعمل من الـ Workspace (صفحة الدعوات).", code: "use_workspace_invitations" }));

// GET /api/studio/headleader/qa-reviewers — list them.
router.get("/qa-reviewers", async (req, res) => {
  try {
    const result = await pool.query(
      `SELECT id, name, email, created_at FROM studio_qa_reviewers ORDER BY created_at DESC`
    );
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "تعذر تحميل قائمة المراجعين" });
  }
});

// GET /api/studio/headleader/leaders — every leader with a quick summary (team size, tasks, state).
// The publish page uses it as a pick-list; the dashboard shows it as the "leaders" table.
router.get("/leaders", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT l.id, l.name, l.email, l.leader_code, l.is_active, l.created_at,
        (SELECT COUNT(DISTINCT talent_id) FROM recording_sessions WHERE leader_id = l.id AND status <> 'expired')::int AS talents,
        (SELECT COUNT(*) FROM recording_sessions WHERE leader_id = l.id AND status <> 'expired')::int AS sessions,
        (SELECT COUNT(*) FROM recording_task_leaders WHERE leader_id = l.id)::int AS tasks
      FROM studio_leaders l WHERE NOT l.is_system ORDER BY l.leader_code`);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "تعذر تحميل قائمة قادة الفرق" });
  }
});

// POST /api/studio/headleader/leaders — GONE. A leader is invited from the Workspace (Invitations page);
// the Studio row (and its leader code) is created on his first call.
router.post("/leaders", (req, res) => res.status(410).json({ error: "حسابات قائد الفريق بتتعمل من الـ Workspace (صفحة الدعوات).", code: "use_workspace_invitations" }));

// PATCH /api/studio/headleader/leaders/:id — switch a leader on/off or rename. Passwords live in the Workspace now.
router.patch("/leaders/:id", async (req, res) => {
  const { isActive, name } = req.body;
  const sets = [], vals = [];
  if (isActive !== undefined) { vals.push(!!isActive); sets.push(`is_active = $${vals.length}`); }
  if (name !== undefined) {
    if (!String(name).trim()) return res.status(400).json({ error: "الاسم مينفعش يبقى فاضي" });
    vals.push(String(name).trim()); sets.push(`name = $${vals.length}`);
  }
  if (!sets.length) return res.status(400).json({ error: "لا يوجد ما يمكن تعديله" });
  try {
    vals.push(req.params.id);
    const r = await pool.query(`UPDATE studio_leaders SET ${sets.join(", ")} WHERE id = $${vals.length} RETURNING id, name, email, leader_code, is_active`, vals);
    if (!r.rows.length) return res.status(404).json({ error: "قائد الفريق غير موجود" });
    res.json(r.rows[0]);
  } catch (err) {
    if (err.code === "22P02") return res.status(404).json({ error: "قائد الفريق غير موجود" });
    console.error(err);
    res.status(500).json({ error: "تعذر تعديل قائد الفريق" });
  }
});

// GET /api/studio/headleader/qa-stats — every QA reviewer with how many submissions they handled.
router.get("/qa-stats", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT q.id, q.name, q.email, q.created_at,
        COUNT(rs.id) FILTER (WHERE rs.status IN ('approved', 'rejected'))::int AS reviewed,
        COUNT(rs.id) FILTER (WHERE rs.status = 'approved')::int AS approved,
        COUNT(rs.id) FILTER (WHERE rs.status = 'rejected')::int AS rejected
      FROM studio_qa_reviewers q
      LEFT JOIN recording_sessions rs ON rs.qa_reviewer_id = q.id AND rs.status <> 'expired'
      GROUP BY q.id ORDER BY reviewed DESC, q.name`);
    res.json(result.rows);
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "تعذر تحميل إحصائيات المراجعين" });
  }
});

// POST /api/studio/headleader/tasks — create a new DRAFT task.
// Besides title + recording settings it takes: instructions (shown to the talent before the first sentence),
// reworkHours (12 | 24), useAgeBrackets, useReferenceAudio, quotas ([{gender, ageBracket?, max}]) and leaderIds
// (optional here — leaders can also be added later, but a task needs at least one to be published).
router.get("/tasks/:id/leader-commissions", async (req, res) => {
  try {
    const r = await pool.query(`SELECT l.id, l.name, c.amount FROM recording_task_leaders rtl
      JOIN studio_leaders l ON l.id = rtl.leader_id
      LEFT JOIN task_leader_commissions c ON c.task_id = rtl.task_id AND c.leader_id = l.id
      WHERE rtl.task_id = $1 ORDER BY l.name`, [req.params.id]);
    res.json({ leaders: r.rows });
  } catch (e) { console.error("[commissions:list]", e.message); res.status(500).json({ error: "Internal server error" }); }
});
// empty amount = back to the task's general commission
router.put("/tasks/:id/leader-commissions/:leaderId", async (req, res) => {
  let amount;
  try { amount = Price.parsePrice(req.body.amount); } catch (e) { return res.status(e.statusCode || 400).json({ error: e.message }); }
  const ids = [req.params.id, req.params.leaderId];
  try {
    if (amount === null) await pool.query(`DELETE FROM task_leader_commissions WHERE task_id = $1 AND leader_id = $2`, ids);
    else await pool.query(`INSERT INTO task_leader_commissions (task_id, leader_id, amount)
      SELECT task_id, leader_id, $3 FROM recording_task_leaders WHERE task_id = $1 AND leader_id = $2
      ON CONFLICT (task_id, leader_id) DO UPDATE SET amount = EXCLUDED.amount`, [...ids, amount]);
    res.json({ ok: true });
  } catch (e) { console.error("[commissions:save]", e.message); res.status(500).json({ error: "Internal server error" }); }
});

router.post("/tasks", async (req, res) => {
  const {
    title, quantity, difficulty, sampleRate, bitDepth, format, channels,
    leaderIds, instructions, reworkHours, useAgeBrackets, useReferenceAudio, quotas,
    scriptMode, identityMode, direct, leaderQuotas, idleHours, accessPassword, price, skipQa,
  } = req.body;
  const sMode = scriptMode == null || scriptMode === "" ? "shared" : String(scriptMode);
  const iMode = identityMode == null || identityMode === "" ? "names" : String(identityMode);
  if (!["shared", "per_person"].includes(sMode)) return res.status(400).json({ error: "نمط السكريبت غير صحيح" });
  if (!["names", "codes", "real"].includes(iMode)) return res.status(400).json({ error: "نمط الهوية غير صحيح" });

  if (!title || !String(title).trim()) return res.status(400).json({ error: "اسم التاسك مطلوب" });
  const hours = reworkHours == null || reworkHours === "" ? 12 : Number(reworkHours);
  if (!validReworkHours(hours)) return res.status(400).json({ error: REWORK_HOURS_MSG });
  const idle = idleHours == null || idleHours === "" ? DEFAULT_IDLE_HOURS : Number(idleHours);
  if (!validIdleHours(idle)) return res.status(400).json({ error: IDLE_HOURS_MSG });
  const ids = Array.isArray(leaderIds) ? leaderIds : [];
  // v12: optional price in USD (empty / missing = a task with no price, exactly as before)
  let priceUsd = null;
  try { priceUsd = Price.parsePrice(price); } catch (e) { return res.status(e.statusCode || 400).json({ error: e.message }); }
  if (priceUsd !== null && !(await Price.priceColumnReady(pool))) return res.status(409).json({ error: Price.NOT_READY_MSG });
  let commission = null;
  try { commission = Price.parsePrice(req.body.commission); } catch (e) { return res.status(e.statusCode || 400).json({ error: e.message }); }
  // v13: this task skips the QA review (missing / false = the submissions go to QA first, exactly as before)
  let skipQaOn = false;
  try { skipQaOn = QaMode.parseSkipQa(skipQa) === true; } catch (e) { return res.status(e.statusCode || 400).json({ error: e.message }); }
  if (skipQaOn && !(await QaMode.skipQaColumnReady(pool))) return res.status(409).json({ error: QaMode.NOT_READY_MSG });
  // v10: optional password on the task (empty / missing = an open task)
  let lockHash = null;
  if (accessPassword != null && String(accessPassword).trim() !== "") {
    try { lockHash = await Lock.hashPassword(Lock.validatePassword(accessPassword)); }
    catch (e) { return res.status(e.statusCode || 400).json({ error: e.message }); }
  }
  let quotaRows, leaderRows = [];
  try {
    quotaRows = Quota.normalizeQuotas(quotas, !!useAgeBrackets);
    // A quota PER LEADER (optional): when sent, the task-level quota becomes the sum of the leaders' numbers.
    if (Array.isArray(leaderQuotas) && leaderQuotas.length) {
      if (direct) return res.status(400).json({ error: "النشر المباشر مفيهوش قادة فرق — استخدم العدد المطلوب العادي." });
      leaderRows = Quota.normalizeLeaderQuotas(leaderQuotas, !!useAgeBrackets, ids);
      if (leaderRows.length) quotaRows = Quota.sumLeaderQuotas(leaderRows);
    }
  } catch (e) { return res.status(e.statusCode || 400).json({ error: e.message }); }
  const total = quotaRows.length ? quotaRows.reduce((n, r) => n + r.max, 0) : (Number(quantity) > 0 ? Number(quantity) : null);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (ids.length) {
      const leadersResult = await client.query(`SELECT id FROM studio_leaders WHERE id = ANY($1::uuid[])`, [ids]);
      if (leadersResult.rows.length !== new Set(ids).size) {
        await client.query("ROLLBACK");
        return res.status(400).json({ error: "أحد قادة الفرق المحددين غير موجود. حدّث الصفحة." });
      }
    }
    const settings = {
      sampleRate: Number(sampleRate) || 16000, bitDepth: Number(bitDepth) || 16,
      format: format || "wav", channels: channels || "mono",
    };
    const taskResult = await client.query(
      `INSERT INTO recording_tasks (title, head_leader_id, quantity, difficulty, recording_settings,
                                    instructions, rework_hours, use_age_brackets, use_reference_audio,
                                    script_mode, identity_mode, direct, identity_codes)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13) RETURNING *`,
      [String(title).trim(), req.studioUser.id, total, difficulty || "medium", JSON.stringify(settings),
       instructions && String(instructions).trim() ? String(instructions).trim() : null, hours,
       !!useAgeBrackets, useReferenceAudio === undefined ? true : !!useReferenceAudio,
       sMode, iMode, !!direct, iMode === "codes" ? JSON.stringify({ male: [], female: [] }) : null]
    );
    let task = taskResult.rows[0];
    // v6: the idle limit is saved once migration_studio_v6.sql has run (until then every task simply has no limit column)
    if (await activityColumnReady(client)) {
      task = (await client.query(`UPDATE recording_tasks SET idle_hours = $1 WHERE id = $2 RETURNING *`, [idle, task.id])).rows[0];
    }
    if (lockHash) {
      task = (await client.query(`UPDATE recording_tasks SET access_password_hash = $1 WHERE id = $2 RETURNING *`, [lockHash, task.id])).rows[0];
    }
    if (priceUsd !== null) {
      task = (await client.query(`UPDATE recording_tasks SET price_usd = $1 WHERE id = $2 RETURNING *`, [priceUsd, task.id])).rows[0];
    }
    if (commission !== null) await Commission.save(client, task.id, commission);
    if (skipQaOn) {
      task = (await client.query(`UPDATE recording_tasks SET skip_qa = true WHERE id = $1 RETURNING *`, [task.id])).rows[0];
    }
    await Quota.replaceQuotas(client, task.id, quotaRows);
    if (leaderRows.length) await Quota.replaceLeaderQuotas(client, task.id, leaderRows);
    for (const id of (direct ? [] : new Set(ids))) {
      await client.query(`INSERT INTO recording_task_leaders (task_id, leader_id) VALUES ($1, $2)`, [task.id, id]);
    }
    await client.query("COMMIT");
    const [withSlots] = await Scripts.attachSlots(pool, [task]);
    res.status(201).json(withSlots);
  } catch (err) {
    try { await client.query("ROLLBACK"); } catch (_) {}
    if (err.code === "42703") return res.status(409).json({ error: "كلمة سر التاسك محتاج migration v10 — شغّلها في Supabase الأول." });
    console.error(err);
    res.status(500).json({ error: "تعذر إنشاء التاسك" });
  } finally {
    client.release();
  }
});

// PATCH /api/studio/headleader/tasks/:id — change a task at any time (even after publishing):
// title, instructions, rework hours, whether the sentences have example audio.
router.patch("/tasks/:id", async (req, res) => {
  const { title, instructions, reworkHours, useReferenceAudio, difficulty,
          sampleRate, bitDepth, format, channels, scriptMode, identityMode, direct, idleHours, accessPassword, price, skipQa, deadlineAt } = req.body;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const cur = await client.query(`SELECT * FROM recording_tasks WHERE id = $1 AND head_leader_id = $2 FOR UPDATE`, [req.params.id, req.studioUser.id]);
    if (!cur.rows.length) { await client.query("ROLLBACK"); return res.status(404).json({ error: "المهمة غير موجودة" }); }
    const task = cur.rows[0];
    const sets = [], vals = [];
    const add = (col, v) => { vals.push(v); sets.push(`${col} = $${vals.length}`); };
    const fail = async (code, msg) => { await client.query("ROLLBACK"); return res.status(code).json({ error: msg }); };

    if (title !== undefined) {
      if (!String(title).trim()) return fail(400, "اسم التاسك مينفعش يبقى فاضي");
      add("title", String(title).trim());
    }
    if (instructions !== undefined) add("instructions", instructions && String(instructions).trim() ? String(instructions).trim() : null);
    if (reworkHours !== undefined) {
      if (!validReworkHours(Number(reworkHours))) return fail(400, REWORK_HOURS_MSG);
      add("rework_hours", Number(reworkHours));
    }
    if (idleHours !== undefined && (await activityColumnReady(client))) {
      if (!validIdleHours(Number(idleHours))) return fail(400, IDLE_HOURS_MSG);
      add("idle_hours", Number(idleHours));
    }
    if (useReferenceAudio !== undefined) add("use_reference_audio", !!useReferenceAudio);
    // v10: task password. undefined = leave it; null or "" = remove it (the task opens for everybody); text = set / change it.
    // Changing it cancels the unlock of everybody who typed the old one; talents who already started keep their session.
    if (accessPassword !== undefined) {
      if (accessPassword === null || String(accessPassword).trim() === "") add("access_password_hash", null);
      else {
        let pw;
        try { pw = Lock.validatePassword(accessPassword); } catch (e) { return fail(e.statusCode || 400, e.message); }
        add("access_password_hash", await Lock.hashPassword(pw));
      }
    }
    // v12: task price (USD). undefined = leave it; null or "" = remove the price; a number = set / change it.
    if (price !== undefined) {
      let p;
      try { p = Price.parsePrice(price); } catch (e) { return fail(e.statusCode || 400, e.message); }
      if (!(await Price.priceColumnReady(client))) {
        if (p !== null || task.price_usd != null) return fail(409, Price.NOT_READY_MSG);
      } else add("price_usd", p);
    }
    let commission;   // undefined = leave it; null or "" = remove it
    if (req.body.commission !== undefined) {
      try { commission = Price.parsePrice(req.body.commission); } catch (e) { return fail(e.statusCode || 400, e.message); }
    }
    // v13: skip the QA review. undefined = leave it. Turning it ON while submissions are still waiting for QA is refused
    // (they would be hidden from the reviewers and never approved); turning it OFF only affects submissions made from now on.
    if (skipQa !== undefined) {
      let want;
      try { want = QaMode.parseSkipQa(skipQa); } catch (e) { return fail(e.statusCode || 400, e.message); }
      if (!(await QaMode.skipQaColumnReady(client))) {
        if (want === true) return fail(409, QaMode.NOT_READY_MSG);
      } else if (want !== !!task.skip_qa) {
        if (want === true) {
          const waiting = await client.query(`SELECT 1 FROM recording_sessions WHERE task_id = $1 AND status IN ('submitted', 'reviewing') LIMIT 1`, [task.id]);
          if (waiting.rows.length) return fail(409, QaMode.HAS_WAITING_MSG);
        }
        add("skip_qa", want);
      }
    }
    // v14: the task's deadline. undefined = leave it; null or "" = remove it (the task is open without a time limit);
    // a date-time = set / move it. A later time brings an ended task back to the talents' list by itself.
    // Sending the SAME moment again (the edit page sends it on every save) changes nothing, even if it is already past.
    if (deadlineAt !== undefined) {
      let d;
      try { d = Deadline.parseDeadline(deadlineAt); } catch (e) { return fail(e.statusCode || 400, e.message); }
      if (!(await Deadline.deadlineColumnReady(client))) {
        if (d !== null) return fail(409, Deadline.NOT_READY_MSG);
      } else {
        const cur = task.deadline_at ? new Date(task.deadline_at).getTime() : null;
        if (d === null) { if (cur !== null) add("deadline_at", null); }
        else if (cur === null || Math.abs(new Date(d).getTime() - cur) >= 60000) {
          const bad = Deadline.futureError(d);
          if (bad) return fail(400, bad);
          add("deadline_at", d);
        }
      }
    }
    if (difficulty !== undefined) {
      if (!["easy", "medium", "hard"].includes(String(difficulty))) return fail(400, "مستوى الصعوبة غير صحيح");
      add("difficulty", String(difficulty));
    }

    // recording settings (sample rate / bit depth / format / channels) — merged into the existing JSON
    if ([sampleRate, bitDepth, format, channels].some((v) => v !== undefined)) {
      const cs = Object.assign({ sampleRate: 16000, bitDepth: 16, format: "wav", channels: "mono" }, task.recording_settings || {});
      if (sampleRate !== undefined) { if (![16000, 22050, 44100, 48000].includes(Number(sampleRate))) return fail(400, "معدل العينة غير صحيح"); cs.sampleRate = Number(sampleRate); }
      if (bitDepth !== undefined) { if (![16, 24].includes(Number(bitDepth))) return fail(400, "عمق البت غير صحيح"); cs.bitDepth = Number(bitDepth); }
      if (format !== undefined) { if (!["wav", "mp3"].includes(String(format))) return fail(400, "الصيغة غير صحيحة"); cs.format = String(format); }
      if (channels !== undefined) { if (!["mono", "stereo"].includes(String(channels))) return fail(400, "القناة غير صحيحة"); cs.channels = String(channels); }
      add("recording_settings", JSON.stringify(cs));
    }

    // system modes (script per person / codes / direct). Changing them rewires who gets what, so it is only allowed
    // while NOBODY has started recording; the sentences / scripts uploaded for the old mode are dropped.
    const wantS = scriptMode === undefined ? task.script_mode : String(scriptMode);
    const wantI = identityMode === undefined ? task.identity_mode : String(identityMode);
    const wantD = direct === undefined ? !!task.direct : !!direct;
    if (!["shared", "per_person"].includes(wantS)) return fail(400, "نمط السكريبت غير صحيح");
    if (!["names", "codes", "real"].includes(wantI)) return fail(400, "نمط الهوية غير صحيح");
    const modesChanged = wantS !== task.script_mode || wantI !== task.identity_mode || wantD !== !!task.direct;
    if (modesChanged) {
      const started = await client.query(`SELECT 1 FROM recording_sessions WHERE task_id = $1 LIMIT 1`, [task.id]);
      if (started.rows.length) return fail(409, "بدأ أعضاء التسجيل، ولا يمكن تغيير نظام المهمة الآن.");
      if (wantS !== task.script_mode) {
        await client.query(`DELETE FROM recording_samples WHERE task_id = $1`, [task.id]);
        await client.query(`DELETE FROM studio_task_scripts WHERE task_id = $1`, [task.id]);
        add("script_file_url", null); add("script_file_name", null);
        add("script_mode", wantS);
      }
      if (wantI !== task.identity_mode) {
        add("identity_mode", wantI);
        if (wantI === "codes" && !task.identity_codes) add("identity_codes", JSON.stringify({ male: [], female: [] }));
      }
      if (wantD !== !!task.direct) add("direct", wantD);
      if (task.status === "published") add("status", "draft");   // it lost its sentences / identities: upload them, then publish again
    }

    if (!sets.length) return fail(400, "لا يوجد ما يمكن تعديله");
    vals.push(task.id);
    const r = await client.query(`UPDATE recording_tasks SET ${sets.join(", ")} WHERE id = $${vals.length} RETURNING *`, vals);
    if (commission !== undefined) await Commission.save(client, task.id, commission);
    await client.query("COMMIT");
    const [withSlots] = await Scripts.attachSlots(pool, [r.rows[0]]);
    res.json(withSlots);
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    if (err.code === "22P02") return res.status(404).json({ error: "المهمة غير موجودة" });
    if (err.code === "42703") return res.status(409).json({ error: "كلمة سر التاسك محتاج migration v10 — شغّلها في Supabase الأول." });
    console.error(err);
    res.status(500).json({ error: "تعذر تعديل التاسك" });
  } finally {
    client.release();
  }
});

// PUT /api/studio/headleader/tasks/:id/quotas — change how many boys / girls (and age brackets) a task wants,
// even while it is running. Body: { quotas: [{gender, ageBracket?, max}], useAgeBrackets? }.
// A slot can never be set below the number of people already in it.
router.put("/tasks/:id/quotas", async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const t = await client.query(`SELECT * FROM recording_tasks WHERE id = $1 AND head_leader_id = $2 FOR UPDATE`, [req.params.id, req.studioUser.id]);
    if (!t.rows.length) { await client.query("ROLLBACK"); return res.status(404).json({ error: "المهمة غير موجودة" }); }
    const task = t.rows[0];
    // A task with a quota per leader keeps its task-level numbers equal to the sum of the leaders' numbers —
    // editing only the total would break that, so it has to be changed through /leader-quotas instead.
    if ((await Quota.loadLeaderQuotaRows(client, task.id)).length) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "لكل قائد فريق حصة. عدّل الأعداد من «حصص قادة الفرق»." });
    }
    const useB = req.body.useAgeBrackets === undefined ? !!task.use_age_brackets : !!req.body.useAgeBrackets;
    // codes uploaded split by age group need the age groups: switching them off would hide those codes from everybody
    if (!useB && Scripts.isCodes(task) && (Scripts.isSplit(task, "male") || Scripts.isSplit(task, "female"))) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: "رموز المهمة مقسمة بالفئات العمرية. ارفعها قائمة واحدة قبل إلغاء الفئات." });
    }
    const rows = Quota.normalizeQuotas(req.body.quotas, useB);
    const usage = (await Quota.loadUsage(client, [task.id])).get(task.id);
    Quota.validateEdit(useB, rows, usage);
    await Quota.replaceQuotas(client, task.id, rows);
    const updated = await client.query(
      `UPDATE recording_tasks SET use_age_brackets = $2, quantity = $3 WHERE id = $1 RETURNING *`,
      [task.id, useB, rows.length ? rows.reduce((n, r) => n + r.max, 0) : task.quantity]);
    await client.query("COMMIT");
    const [withSlots] = await Scripts.attachSlots(pool, [updated.rows[0]]);
    res.json(withSlots);
  } catch (err) {
    try { await client.query("ROLLBACK"); } catch (_) {}
    if (err.statusCode) return res.status(err.statusCode).json({ error: err.message });
    if (err.code === "22P02") return res.status(404).json({ error: "المهمة غير موجودة" });
    console.error(err);
    res.status(500).json({ error: "تعذر تعديل الحصص" });
  } finally {
    client.release();
  }
});

// PUT /api/studio/headleader/tasks/:id/leader-quotas — how many boys / girls (and age brackets) EACH LEADER may bring,
// even while the task is running. Body: { leaderQuotas: [{ leaderId, quotas: [{gender, ageBracket?, max}] }], useAgeBrackets? }.
// A leader's slot can never be set below the people already under him. Sending an empty list (or all zeros) removes
// the per-leader quota (the task-level quota is left as it is). Otherwise the task-level quota is set to the sum.
router.put("/tasks/:id/leader-quotas", async (req, res) => {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const t = await client.query(`SELECT * FROM recording_tasks WHERE id = $1 AND head_leader_id = $2 FOR UPDATE`, [req.params.id, req.studioUser.id]);
    if (!t.rows.length) { await client.query("ROLLBACK"); return res.status(404).json({ error: "المهمة غير موجودة" }); }
    const task = t.rows[0];
    if (task.direct) { await client.query("ROLLBACK"); return res.status(400).json({ error: "هذه المهمة نشر مباشر دون قادة فرق." }); }
    const useB = req.body.useAgeBrackets === undefined ? !!task.use_age_brackets : !!req.body.useAgeBrackets;
    const leaders = await client.query(
      `SELECT l.id, l.leader_code FROM recording_task_leaders rtl JOIN studio_leaders l ON l.id = rtl.leader_id WHERE rtl.task_id = $1`, [task.id]);
    const rows = Quota.normalizeLeaderQuotas(req.body.leaderQuotas, useB, leaders.rows.map((l) => l.id));
    const usage = await Quota.loadLeaderUsage(client, task.id);
    if (rows.length) Quota.validateLeaderEdit(useB, rows, usage, new Map(leaders.rows.map((l) => [l.id, l.leader_code])));
    await Quota.replaceLeaderQuotas(client, task.id, rows);
    let updated;
    if (rows.length) {
      const sums = Quota.sumLeaderQuotas(rows);
      Quota.validateEdit(useB, sums, (await Quota.loadUsage(client, [task.id])).get(task.id));
      await Quota.replaceQuotas(client, task.id, sums);
      updated = await client.query(
        `UPDATE recording_tasks SET use_age_brackets = $2, quantity = $3 WHERE id = $1 RETURNING *`,
        [task.id, useB, sums.reduce((n, r) => n + r.max, 0)]);
    } else {
      updated = await client.query(`SELECT * FROM recording_tasks WHERE id = $1`, [task.id]);
    }
    await client.query("COMMIT");
    const [withSlots] = await Scripts.attachSlots(pool, [updated.rows[0]]);
    res.json({ ...withSlots, leaderQuotaRows: rows });
  } catch (err) {
    try { await client.query("ROLLBACK"); } catch (_) {}
    if (err.statusCode) return res.status(err.statusCode).json({ error: err.message });
    if (err.code === "22P02") return res.status(404).json({ error: "المهمة غير موجودة" });
    console.error(err);
    res.status(500).json({ error: "تعذر تعديل حصص قادة الفرق" });
  } finally {
    client.release();
  }
});

// POST /api/studio/headleader/tasks/:id/leaders — add one more leader to a task (before or after publishing).
router.post("/tasks/:id/leaders", async (req, res) => {
  const { leaderId } = req.body;
  if (!leaderId) return res.status(400).json({ error: "اختار قائد الفريق" });
  try {
    const t = await pool.query(`SELECT id, direct FROM recording_tasks WHERE id = $1 AND head_leader_id = $2`, [req.params.id, req.studioUser.id]);
    if (!t.rows.length) return res.status(404).json({ error: "المهمة غير موجودة" });
    if (t.rows[0].direct) return res.status(400).json({ error: "هذه المهمة نشر مباشر دون قادة فرق." });
    const l = await pool.query(`SELECT id, is_active FROM studio_leaders WHERE id = $1`, [leaderId]);
    if (!l.rows.length) return res.status(404).json({ error: "قائد الفريق غير موجود" });
    if (!l.rows[0].is_active) return res.status(400).json({ error: "قائد الفريق هذا موقوف" });
    await pool.query(`INSERT INTO recording_task_leaders (task_id, leader_id) VALUES ($1, $2) ON CONFLICT DO NOTHING`, [req.params.id, leaderId]);
    const leaders = await pool.query(`
      SELECT l.id, l.name, l.leader_code, l.email FROM recording_task_leaders rtl
      JOIN studio_leaders l ON l.id = rtl.leader_id WHERE rtl.task_id = $1 ORDER BY l.leader_code`, [req.params.id]);
    res.status(201).json({ leaders: leaders.rows });
  } catch (err) {
    if (err.code === "22P02") return res.status(404).json({ error: "التاسك أو قائد الفريق غير موجود" });
    console.error(err);
    res.status(500).json({ error: "تعذر إضافة قائد الفريق" });
  }
});

// POST /api/studio/headleader/tasks/:id/script — upload the .txt script.
// Every non-empty line becomes one recording_samples row, in order. Calling
// this again on the same task REPLACES the sentence list entirely (safer
// than trying to merge/diff two scripts).
router.post("/tasks/:id/script", upload.single("file"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "لازم ترفع ملف txt" });

  const client = await pool.connect();
  try {
    const taskResult = await client.query(
      `SELECT * FROM recording_tasks WHERE id = $1 AND head_leader_id = $2`,
      [req.params.id, req.studioUser.id]
    );
    if (!taskResult.rows.length) return res.status(404).json({ error: "المهمة غير موجودة" });
    const task = taskResult.rows[0];
    if (Scripts.isPerPerson(task)) return res.status(400).json({ error: "نصوص المهمة منفصلة لكل شخص. ارفعها من خطوة النصوص." });

    const lines = readLines(req.file.buffer);
    if (!lines.length) return res.status(400).json({ error: "الملف فاضي أو مفيهوش جمل" });

    const started = await client.query(`SELECT 1 FROM recording_sessions WHERE task_id = $1 AND status <> 'expired' LIMIT 1`, [task.id]);
    if (started.rows.length) return res.status(409).json({ error: "بدأ التسجيل في المهمة، ولا يمكن استبدال ملف الجمل الآن." });

    const scriptFile = await uploadWithFolderRetry(client, task, req.file);

    await client.query("BEGIN");
    await client.query(`DELETE FROM recording_samples WHERE task_id = $1`, [task.id]);
    // ONE statement for all sentences (a script can have 600 lines; one round-trip
    // per line to the database took long enough to hit the server time limit).
    await client.query(
      `INSERT INTO recording_samples (task_id, sentence_name, order_index)
       SELECT $1, x.name, x.ord - 1 FROM unnest($2::text[]) WITH ORDINALITY AS x(name, ord)`,
      [task.id, lines]
    );
    await client.query(
      `UPDATE recording_tasks SET script_file_url = $1, script_file_name = $2 WHERE id = $3`,
      [scriptFile.webViewLink || scriptFileSafe(scriptFile), req.file.originalname, task.id]
    );
    await client.query("COMMIT");

    const samples = await pool.query(
      `SELECT * FROM recording_samples WHERE task_id = $1 ORDER BY order_index`, [task.id]
    );
    res.json({ sampleCount: lines.length, samples: samples.rows });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error(err);
    if (err.code === "DRIVE_NOT_CONNECTED") {
      return res.status(503).json({ error: "لم يتم ربط Google Drive بالخادم بعد." });
    }
    if (err.code === "DRIVE_SCOPE") {
      return res.status(503).json({ error: "لم يمنح حساب Drive صلاحية الرفع. افصله وأعد ربطه مع تحديد جميع الصلاحيات." });
    }
    const reason = String((err.errors && err.errors[0] && err.errors[0].reason) || err.message || "");
    if (/invalid_grant/i.test(reason)) {
      return res.status(503).json({ error: "اتصال جوجل درايف انتهى. اربطه من جديد من كارت Google Drive في لوحة مدير البرنامج." });
    }
    if (/storageQuotaExceeded|quota/i.test(reason)) {
      return res.status(503).json({ error: "امتلأت مساحة Google Drive. يُرجى تحرير مساحة من صفحة التسليم ثم المحاولة." });
    }
    // route is head-leader only, so showing the technical reason is safe and lets us diagnose without server logs
    res.status(500).json({ error: `تعذر رفع ملف السكريبت — السبب: ${reason.slice(0, 160) || "غير معروف"}` });
  } finally {
    client.release();
  }
});

// small guard: uploadSubmissionFile's return shape may not always include
// webViewLink depending on the Drive API response — fall back to the id.
function scriptFileSafe(file) { return file.id ? `https://drive.google.com/file/d/${file.id}/view` : null; }


// ---------------------------------------------------------------------
// Drive upload that survives a stale folder id.
// A cached folder id (the Studio root, or a task's folder) can stop being usable: it was made by another Google
// account / OAuth app, or it was deleted. Google then answers "insufficientPermissions" / "notFound" even though
// the connected account is fine. We tell the two cases apart:
//   - the token itself lacks the Drive permission  -> DRIVE_SCOPE (the head leader must reconnect Drive)
//   - the token is fine                            -> forget the cached folders, make fresh ones, retry ONCE
// ---------------------------------------------------------------------
const STALE_FOLDER = /insufficientPermissions|insufficientFilePermissions|notFound|forbidden|File not found|insufficient/i;
const errReason = (e) => String((e && e.errors && e.errors[0] && e.errors[0].reason) || (e && e.message) || "");

async function uploadOnce(client, task, file) {
  const authClient = await getAuthorizedClient();
  const drive = google.drive({ version: "v3", auth: authClient });
  const studioRoot = await getOrCreateStudioRootFolder();
  const folderId = await ensureTaskRootFolder(client, drive, task, studioRoot);
  return uploadSubmissionFile(folderId, file.originalname, file.mimetype, file.buffer);
}

async function uploadWithFolderRetry(client, task, file) {
  try { return await uploadOnce(client, task, file); }
  catch (err) {
    if (err && err.code === "DRIVE_NOT_CONNECTED") throw err;
    if (!STALE_FOLDER.test(errReason(err))) throw err;
    const ok = await isConnected().catch(() => null);          // checks the live token AND its scopes
    if (!ok) throw Object.assign(new Error("drive scope missing"), { code: "DRIVE_SCOPE" });
    console.warn("[studio:script] cached Drive folder unusable, recreating:", errReason(err));
    await pool.query(`UPDATE google_auth SET studio_root_folder_id = NULL`);
    await client.query(`UPDATE recording_tasks SET drive_root_folder_id = NULL WHERE id = $1`, [task.id]);
    task.drive_root_folder_id = null;
    return uploadOnce(client, task, file);
  }
}

// Lazily creates (and caches on the task row) the Drive folder for this
// task, named after its title.
async function ensureTaskRootFolder(client, drive, task, studioRootId) {
  if (task.drive_root_folder_id) return task.drive_root_folder_id;
  const folderId = await getOrCreateSubfolder(drive, studioRootId, `${task.title} — ${task.id.slice(0, 8)}`);
  await client.query(`UPDATE recording_tasks SET drive_root_folder_id = $1 WHERE id = $2`, [folderId, task.id]);
  return folderId;
}

// POST /api/studio/headleader/tasks/:id/fake-names — upload the .txt pool
// of fake names talents will pick from (one per line). Separate from the
// sentences script. Calling this again REPLACES the whole pool — any name
// already reserved by a talent (in recording_sessions) stays reserved
// regardless, since reservations are checked against sessions, not this list.
router.post("/tasks/:id/fake-names", upload.single("file"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "لازم ترفع ملف txt" });

  try {
    const taskResult = await pool.query(
      `SELECT * FROM recording_tasks WHERE id = $1 AND head_leader_id = $2`,
      [req.params.id, req.studioUser.id]
    );
    if (!taskResult.rows.length) return res.status(404).json({ error: "المهمة غير موجودة" });

    if (Scripts.isCodes(taskResult.rows[0])) return res.status(400).json({ error: "تستخدم هذه المهمة رموزًا. ارفع قائمة الرموز بدل الأسماء." });
    if (Scripts.isReal(taskResult.rows[0])) return res.status(400).json({ error: "تستخدم المهمة الأسماء الحقيقية، فلا توجد قائمة أسماء للرفع." });
    const names = readLines(req.file.buffer);
    if (!names.length) return res.status(400).json({ error: "الملف فاضي أو مفيهوش أسامي" });

    await pool.query(`UPDATE recording_tasks SET fake_names = $1 WHERE id = $2`, [names, req.params.id]);
    res.json({ nameCount: names.length });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "تعذر رفع ملف الأسامي" });
  }
});

// POST /api/studio/headleader/tasks/:id/samples/:sampleId/audio — upload
// the reference/example audio for ONE sentence.
router.post("/tasks/:id/samples/:sampleId/audio", upload.single("file"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "لازم ترفع ملف صوتي" });

  try {
    const taskResult = await pool.query(
      `SELECT * FROM recording_tasks WHERE id = $1 AND head_leader_id = $2`,
      [req.params.id, req.studioUser.id]
    );
    if (!taskResult.rows.length) return res.status(404).json({ error: "المهمة غير موجودة" });
    const task = taskResult.rows[0];

    const sampleResult = await pool.query(
      `SELECT * FROM recording_samples WHERE id = $1 AND task_id = $2`,
      [req.params.sampleId, task.id]
    );
    if (!sampleResult.rows.length) return res.status(404).json({ error: "الجملة غير موجودة" });

    const authClient = await getAuthorizedClient();
    const drive = google.drive({ version: "v3", auth: authClient });
    const studioRoot = await getOrCreateStudioRootFolder();
    const client = await pool.connect();
    let taskFolderId;
    try { taskFolderId = await ensureTaskRootFolder(client, drive, task, studioRoot); }
    finally { client.release(); }

    const referenceFolderId = await getOrCreateSubfolder(drive, taskFolderId, "Reference Audio");
    const uploaded = await uploadSubmissionFile(referenceFolderId, req.file.originalname, req.file.mimetype, req.file.buffer);
    const audioUrl = uploaded.id ? `https://drive.google.com/file/d/${uploaded.id}/view` : null;

    const duration = req.body.duration ? Number(req.body.duration) : null;
    await pool.query(
      `UPDATE recording_samples SET audio_url = $1, duration = $2 WHERE id = $3`,
      [audioUrl, duration, req.params.sampleId]
    );
    res.json({ audioUrl });
  } catch (err) {
    console.error(err);
    if (err.code === "DRIVE_NOT_CONNECTED") {
      return res.status(503).json({ error: "لم يتم ربط Google Drive بالخادم بعد." });
    }
    res.status(500).json({ error: "تعذر رفع الملف الصوتي" });
  }
});

// POST /api/studio/headleader/tasks/:id/samples/bulk-audio — upload ONE
// reference audio file and apply it to several sentences at once (e.g.
// "Fast1, Fast2, Fast3" all sharing the same reference clip), instead of
// uploading the same file over and over per sentence.
router.post("/tasks/:id/samples/bulk-audio", upload.single("file"), async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "لازم ترفع ملف صوتي" });

  let sampleIds;
  try { sampleIds = JSON.parse(req.body.sampleIds || "[]"); } catch (_) { sampleIds = []; }
  if (!Array.isArray(sampleIds) || !sampleIds.length) {
    return res.status(400).json({ error: "اختار جملة واحدة على الأقل قبل رفع السامبل" });
  }

  try {
    const taskResult = await pool.query(
      `SELECT * FROM recording_tasks WHERE id = $1 AND head_leader_id = $2`,
      [req.params.id, req.studioUser.id]
    );
    if (!taskResult.rows.length) return res.status(404).json({ error: "المهمة غير موجودة" });
    const task = taskResult.rows[0];

    const samplesCheck = await pool.query(
      `SELECT id FROM recording_samples WHERE task_id = $1 AND id = ANY($2::uuid[])`,
      [task.id, sampleIds]
    );
    if (samplesCheck.rows.length !== sampleIds.length) {
      return res.status(400).json({ error: "إحدى الجمل المحددة غير موجودة. حدّث الصفحة وحاول مجددًا" });
    }

    const authClient = await getAuthorizedClient();
    const drive = google.drive({ version: "v3", auth: authClient });
    const studioRoot = await getOrCreateStudioRootFolder();
    const client = await pool.connect();
    let taskFolderId;
    try { taskFolderId = await ensureTaskRootFolder(client, drive, task, studioRoot); }
    finally { client.release(); }

    const referenceFolderId = await getOrCreateSubfolder(drive, taskFolderId, "Reference Audio");
    const uploaded = await uploadSubmissionFile(referenceFolderId, req.file.originalname, req.file.mimetype, req.file.buffer);
    const audioUrl = uploaded.id ? `https://drive.google.com/file/d/${uploaded.id}/view` : null;
    const duration = req.body.duration ? Number(req.body.duration) : null;

    await pool.query(
      `UPDATE recording_samples SET audio_url = $1, duration = $2 WHERE id = ANY($3::uuid[])`,
      [audioUrl, duration, sampleIds]
    );

    const samples = await pool.query(
      `SELECT * FROM recording_samples WHERE task_id = $1 ORDER BY order_index`, [task.id]
    );
    res.json({ audioUrl, appliedTo: sampleIds.length, samples: samples.rows });
  } catch (err) {
    console.error(err);
    if (err.code === "DRIVE_NOT_CONNECTED") {
      return res.status(503).json({ error: "لم يتم ربط Google Drive بالخادم بعد." });
    }
    res.status(500).json({ error: "تعذر رفع السامبل المشترك" });
  }
});


// POST /api/studio/headleader/tasks/:id/scripts — per-person tasks: upload many .txt files, EACH FILE = ONE script
// (its lines are that script's sentences). Field name "files".
//   gender (v9): "any" (default — any talent can get these scripts), "male" (only boys get them) or "female" (only girls).
//   mode: "append" (default, adds after the existing scripts)
//         "replace"     throws away the existing scripts OF THIS GENDER GROUP only (only while nobody holds one of them)
//         "replace_all" throws away every script of the task (only while nobody has started)
const SCRIPT_TARGETS = { any: null, male: "male", female: "female" };
router.post("/tasks/:id/scripts", upload.array("files", 100), async (req, res) => {
  const files = req.files || [];
  if (!files.length) return res.status(400).json({ error: "لازم ترفع ملف txt واحد على الأقل" });
  const target = req.body.gender == null || req.body.gender === "" ? "any" : String(req.body.gender);
  if (!(target in SCRIPT_TARGETS)) return res.status(400).json({ error: "نوع السكريبتات غير صحيح (أي حد / ولاد / بنات)" });
  const gender = SCRIPT_TARGETS[target];
  const mode = ["replace", "replace_all"].includes(req.body.mode) ? req.body.mode : "append";
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const t = await client.query(`SELECT * FROM recording_tasks WHERE id = $1 AND head_leader_id = $2 FOR UPDATE`, [req.params.id, req.studioUser.id]);
    if (!t.rows.length) { await client.query("ROLLBACK"); return res.status(404).json({ error: "المهمة غير موجودة" }); }
    const task = t.rows[0];
    if (!Scripts.isPerPerson(task)) { await client.query("ROLLBACK"); return res.status(400).json({ error: "لم تُضبط هذه المهمة على نص منفصل لكل شخص." }); }

    const parsed = [], empty = [];
    for (const f of [...files].sort((a, b) => Scripts.byName(a.originalname, b.originalname))) {
      const lines = readLines(f.buffer);
      if (!lines.length) empty.push(f.originalname); else parsed.push({ name: f.originalname, lines });
    }
    if (empty.length) { await client.query("ROLLBACK"); return res.status(400).json({ error: `هذه الملفات فارغة: ${empty.slice(0, 5).join(", ")}${empty.length > 5 ? "…" : ""}` }); }

    if (mode === "replace_all") {
      const started = await client.query(`SELECT 1 FROM recording_sessions WHERE task_id = $1 AND script_id IS NOT NULL LIMIT 1`, [task.id]);
      if (started.rows.length) { await client.query("ROLLBACK"); return res.status(409).json({ error: "مينفعش تستبدل السكريبتات بعد ما فيه ناس بدأت. ضيف سكريبتات جديدة بس." }); }
      await client.query(`DELETE FROM studio_task_scripts WHERE task_id = $1`, [task.id]);   // its sentences go with it (cascade)
    } else if (mode === "replace") {
      const started = await client.query(
        `SELECT 1 FROM recording_sessions rs JOIN studio_task_scripts s ON s.id = rs.script_id
         WHERE s.task_id = $1 AND s.gender IS NOT DISTINCT FROM $2 LIMIT 1`, [task.id, gender]);
      if (started.rows.length) { await client.query("ROLLBACK"); return res.status(409).json({ error: "لا يمكن استبدال النصوص بعد بدء التسجيل بها. يمكنك إضافة نصوص جديدة فقط." }); }
      await client.query(`DELETE FROM studio_task_scripts WHERE task_id = $1 AND gender IS NOT DISTINCT FROM $2`, [task.id, gender]);
    }
    let pos = (await client.query(`SELECT COALESCE(MAX(position) + 1, 0)::int AS n FROM studio_task_scripts WHERE task_id = $1`, [task.id])).rows[0].n;
    // Speed: ONE statement for all the script rows and ONE for all the sentences of all the files (it used to be
    // two database round-trips per file, so dozens of files could run past the server time limit).
    if (parsed.length) {
      const scriptRows = await client.query(
        `INSERT INTO studio_task_scripts (task_id, position, filename, gender)
         SELECT $1, $2::int + x.ord::int - 1, x.name, $4::text FROM unnest($3::text[]) WITH ORDINALITY AS x(name, ord)
         RETURNING id, position`, [task.id, pos, parsed.map((p) => p.name), gender]);
      const idAt = new Map(scriptRows.rows.map((r) => [r.position, r.id]));
      const sIds = [], sNames = [], sOrd = [];
      parsed.forEach((p, i) => {
        const sid = idAt.get(pos + i);
        p.lines.forEach((line, k) => { sIds.push(sid); sNames.push(line); sOrd.push(k); });
      });
      await client.query(
        `INSERT INTO recording_samples (task_id, script_id, sentence_name, order_index)
         SELECT $1, x.sid, x.name, x.ord FROM unnest($2::uuid[], $3::text[], $4::int[]) AS x(sid, name, ord)`,
        [task.id, sIds, sNames, sOrd]);
    }
    await client.query("COMMIT");
    res.json({ added: parsed.length, ...(await scriptCounts(task.id)) });
  } catch (err) {
    try { await client.query("ROLLBACK"); } catch (_) {}
    if (err.code === "22P02") return res.status(404).json({ error: "المهمة غير موجودة" });
    console.error(err);
    res.status(500).json({ error: "تعذر رفع السكريبتات" });
  } finally {
    client.release();
  }
});

/** { scriptCount, byGender: { male, female, any } } — how many scripts a task has, and for whom they are reserved. */
async function scriptCounts(taskId) {
  const r = await pool.query(`SELECT gender, COUNT(*)::int AS n FROM studio_task_scripts WHERE task_id = $1 GROUP BY gender`, [taskId]);
  const byGender = { male: 0, female: 0, any: 0 };
  for (const x of r.rows) byGender[x.gender || "any"] = x.n;
  return { scriptCount: byGender.male + byGender.female + byGender.any, byGender };
}

// POST /api/studio/headleader/tasks/:id/scripts/assign — decide who an ALREADY uploaded script is for.
// Body: { scriptIds: [...], gender: "male" | "female" | "any" }. Only scripts nobody holds can be changed
// (a script a talent is recording / has delivered stays what it was).
router.post("/tasks/:id/scripts/assign", async (req, res) => {
  const ids = Array.isArray(req.body.scriptIds) ? [...new Set(req.body.scriptIds.map(String))] : [];
  const target = String(req.body.gender || "");
  if (!ids.length) return res.status(400).json({ error: "اختار سكريبت واحد على الأقل" });
  if (!(target in SCRIPT_TARGETS)) return res.status(400).json({ error: "نوع السكريبتات غير صحيح (أي حد / ولاد / بنات)" });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const t = await client.query(`SELECT * FROM recording_tasks WHERE id = $1 AND head_leader_id = $2 FOR UPDATE`, [req.params.id, req.studioUser.id]);
    if (!t.rows.length) { await client.query("ROLLBACK"); return res.status(404).json({ error: "المهمة غير موجودة" }); }
    const found = await client.query(`SELECT id FROM studio_task_scripts WHERE task_id = $1 AND id = ANY($2::uuid[])`, [req.params.id, ids]);
    if (found.rows.length !== ids.length) { await client.query("ROLLBACK"); return res.status(404).json({ error: "أحد النصوص غير موجود في المهمة. حدّث الصفحة وحاول مجددًا" }); }
    const held = await client.query(
      `SELECT COUNT(DISTINCT script_id)::int AS n FROM recording_sessions WHERE script_id = ANY($1::uuid[]) AND status <> 'expired'`, [ids]);
    if (held.rows[0].n) {
      await client.query("ROLLBACK");
      return res.status(409).json({ error: `${held.rows[0].n} من النصوص المختارة محجوزة ولا يمكن تغييرها. أزلها وحاول مجددًا.` });
    }
    await client.query(`UPDATE studio_task_scripts SET gender = $2 WHERE task_id = $1 AND id = ANY($3::uuid[])`, [req.params.id, SCRIPT_TARGETS[target], ids]);
    await client.query("COMMIT");
    res.json({ updated: ids.length, ...(await scriptCounts(req.params.id)) });
  } catch (err) {
    try { await client.query("ROLLBACK"); } catch (_) {}
    if (err.code === "22P02") return res.status(404).json({ error: "المهمة غير موجودة" });
    console.error(err);
    res.status(500).json({ error: "تعذر تغيير نوع السكريبتات" });
  } finally {
    client.release();
  }
});

// POST /api/studio/headleader/tasks/:id/codes — tasks that use CODES instead of fake names. A talent only sees the
// codes of his own gender (and of his own age group, when those were uploaded split by age group).
// Files (all optional, send at least one) — for each gender EITHER one plain list OR three lists by age group:
//   male, female                                   plain list for that gender (every age group)
//   male_child, male_adult, male_elderly           the boys' codes split by age group   (the task must use age groups)
//   female_child, female_adult, female_elderly     the girls' codes split by age group
// mode: "replace" (default) swaps the lists that were sent, "append" adds new codes to them. A code a talent already
// holds stays theirs. A code can be in ONE list only (never in two genders / two age groups).
const BR = Quota.BRACKETS;
const CODE_FIELDS = [{ name: "male", maxCount: 1 }, { name: "female", maxCount: 1 },
  ...["male", "female"].flatMap((g) => BR.map((b) => ({ name: `${g}_${b}`, maxCount: 1 })))];
const CODE_LABEL = { male: "الأولاد", female: "البنات" };
const BRACKET_LABEL = { child: "الأطفال", adult: "البالغين", elderly: "كبار السن" };
router.post("/tasks/:id/codes", upload.fields(CODE_FIELDS), async (req, res) => {
  const files = req.files || {};
  if (!Object.keys(files).length) return res.status(400).json({ error: "ارفع قايمة أكواد واحدة على الأقل (ولاد أو بنات)" });
  const mode = req.body.mode === "append" ? "append" : "replace";
  const fail = (client, status, error) => client.query("ROLLBACK").then(() => res.status(status).json({ error }));
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const t = await client.query(`SELECT * FROM recording_tasks WHERE id = $1 AND head_leader_id = $2 FOR UPDATE`, [req.params.id, req.studioUser.id]);
    if (!t.rows.length) { await client.query("ROLLBACK"); return res.status(404).json({ error: "المهمة غير موجودة" }); }
    const task = t.rows[0];
    if (!Scripts.isCodes(task)) return fail(client, 400, Scripts.isReal(task) ? "تستخدم هذه المهمة الأسماء الحقيقية لا الرموز." : "تستخدم هذه المهمة أسماء مستعارة لا رموزًا.");

    // one file -> its clean lines (no empty file, no code twice inside the same file)
    const read = (f, label) => {
      const lines = readLines(f.buffer);
      if (!lines.length) throw Object.assign(new Error(`قايمة أكواد ${label} فاضية`), { statusCode: 400 });
      const seen = new Set();
      for (const c of lines) {
        if (seen.has(c)) throw Object.assign(new Error(`الكود "${c}" اتكرر في قايمة ${label}`), { statusCode: 400 });
        seen.add(c);
      }
      return lines;
    };
    const merge = (cur, lines) => {
      if (mode !== "append") return { list: lines, skipped: 0 };
      const have = new Set(cur), fresh = lines.filter((c) => !have.has(c));
      return { list: [...cur, ...fresh], skipped: lines.length - fresh.length };
    };

    const next = { male: Scripts.codeList(task, "male"), female: Scripts.codeList(task, "female") };
    for (const g of ["male", "female"]) if (Scripts.isSplit(task, g)) next[g] = Scripts.codeLists(task, g);
    let skipped = 0;
    for (const g of ["male", "female"]) {
      const flat = files[g] && files[g][0];
      const parts = BR.filter((b) => files[`${g}_${b}`]);
      if (!flat && !parts.length) continue;
      if (flat && parts.length) return fail(client, 400, `قائمة ${CODE_LABEL[g]}: ارفع قائمة واحدة أو قوائم بالفئات العمرية، لا الاثنين.`);
      const curSplit = !Array.isArray(next[g]);
      const curCount = curSplit ? BR.reduce((n, b) => n + next[g][b].length, 0) : next[g].length;
      if (flat) {
        if (curSplit && curCount && mode === "append") return fail(client, 400, `أكواد ${CODE_LABEL[g]} متقسمة بالفئات العمرية — ارفعهم بالفئات، أو اختار "استبدال" عشان تبدّل القايمة كلها بقايمة واحدة`);
        const r = merge(curSplit ? [] : next[g], read(flat, CODE_LABEL[g]));
        next[g] = r.list; skipped += r.skipped;
      } else {
        if (!task.use_age_brackets) return fail(client, 400, "الفئات العمرية غير مفعلة لهذه المهمة — فعّله الأول من الأعداد، أو ارفع قايمة واحدة من غير فئات");
        if (!curSplit && curCount && mode === "append") return fail(client, 400, `رموز ${CODE_LABEL[g]} الحالية قائمة واحدة. اختر "استبدال" لاعتماد قوائم الفئات العمرية.`);
        const base = curSplit ? next[g] : { child: [], adult: [], elderly: [] };
        for (const b of parts) {
          const r = merge(base[b], read(files[`${g}_${b}`][0], `${CODE_LABEL[g]} (${BRACKET_LABEL[b]})`));
          base[b] = r.list; skipped += r.skipped;
        }
        next[g] = base;
      }
    }

    // a code lives in ONE list only: not in both genders, not in two age groups
    const where = new Map();
    for (const g of ["male", "female"]) {
      const lists = Array.isArray(next[g]) ? [[CODE_LABEL[g], next[g]]] : BR.map((b) => [`${CODE_LABEL[g]} (${BRACKET_LABEL[b]})`, next[g][b]]);
      for (const [label, list] of lists) for (const c of list) {
        if (where.has(c)) return fail(client, 400, `الكود "${c}" موجود في قايمتين (${where.get(c)} و ${label}) — لازم كل كود يبقى في قايمة واحدة بس`);
        where.set(c, label);
      }
    }

    await client.query(`UPDATE recording_tasks SET identity_codes = $2 WHERE id = $1`, [task.id, JSON.stringify(next)]);
    await client.query("COMMIT");
    const count = (v) => (Array.isArray(v) ? v.length : BR.reduce((n, b) => n + v[b].length, 0));
    res.json({ male: count(next.male), female: count(next.female), skipped,
      byBracket: { male: Array.isArray(next.male) ? null : Object.fromEntries(BR.map((b) => [b, next.male[b].length])),
                   female: Array.isArray(next.female) ? null : Object.fromEntries(BR.map((b) => [b, next.female[b].length])) } });
  } catch (err) {
    try { await client.query("ROLLBACK"); } catch (_) {}
    if (err.statusCode) return res.status(err.statusCode).json({ error: err.message });
    if (err.code === "22P02") return res.status(404).json({ error: "المهمة غير موجودة" });
    console.error(err);
    res.status(500).json({ error: "تعذر رفع الأكواد" });
  } finally {
    client.release();
  }
});

// POST /api/studio/headleader/tasks/:id/publish
router.post("/tasks/:id/publish", async (req, res) => {
  try {
    const taskResult = await pool.query(
      `SELECT * FROM recording_tasks WHERE id = $1 AND head_leader_id = $2`,
      [req.params.id, req.studioUser.id]
    );
    if (!taskResult.rows.length) return res.status(404).json({ error: "المهمة غير موجودة" });
    const task = taskResult.rows[0];

    const sampleCount = await pool.query(`SELECT COUNT(*) FROM recording_samples WHERE task_id = $1`, [task.id]);
    if (Number(sampleCount.rows[0].count) === 0) {
      return res.status(400).json({ error: Scripts.isPerPerson(task) ? "لازم ترفع ملفات السكريبتات الأول قبل النشر" : "لازم ترفع ملف السكريبت الأول قبل النشر" });
    }
    if (!task.direct) {
      const leaderCount = await pool.query(`SELECT COUNT(*) FROM recording_task_leaders WHERE task_id = $1`, [task.id]);
      if (Number(leaderCount.rows[0].count) === 0) {
        return res.status(400).json({ error: "لازم تحدد كود قائد فريق واحد على الأقل قبل النشر" });
      }
    }
    if (Scripts.isCodes(task)) {
      if (!Scripts.codeList(task, "male").length && !Scripts.codeList(task, "female").length) {
        return res.status(400).json({ error: "لازم ترفع قايمة الأكواد قبل النشر" });
      }
    } else if (!Scripts.isReal(task) && (!task.fake_names || task.fake_names.length === 0)) {
      // real-name tasks need no list: every talent's own account name is used
      return res.status(400).json({ error: "لازم ترفع ملف الأسامي المستعارة قبل النشر" });
    }

    // v14: an optional deadline chosen on the publish page (undefined / null = leave the task's deadline as it is)
    let deadlineIso = null;
    try { deadlineIso = Deadline.parseDeadline(req.body && req.body.deadlineAt) || null; }
    catch (e) { return res.status(e.statusCode || 400).json({ error: e.message }); }
    if (deadlineIso) {
      if (!(await Deadline.deadlineColumnReady(pool))) return res.status(409).json({ error: Deadline.NOT_READY_MSG });
      const bad = Deadline.futureError(deadlineIso);
      if (bad) return res.status(400).json({ error: bad });
    }

    const result = await pool.query(
      `UPDATE recording_tasks SET status = 'published', published_at = now() WHERE id = $1 RETURNING *`,
      [task.id]
    );
    let published = result.rows[0];
    if (deadlineIso) {
      published = (await pool.query(`UPDATE recording_tasks SET deadline_at = $1 WHERE id = $2 RETURNING *`, [deadlineIso, task.id])).rows[0];
    }
    res.json(Lock.expose(published));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "تعذر نشر التاسك" });
  }
});

// GET /api/studio/headleader/tasks — every task this head_leader created,
// with a quick submission-count summary per task.
router.get("/tasks", async (req, res) => {
  try {
    const result = await pool.query(`
      SELECT t.*,
        (SELECT COUNT(*) FROM recording_samples WHERE task_id = t.id AND script_id IS NOT DISTINCT FROM
           (CASE WHEN t.script_mode = 'per_person' THEN (SELECT id FROM studio_task_scripts WHERE task_id = t.id ORDER BY position LIMIT 1) END)) AS sample_count,
        (SELECT COUNT(*) FROM studio_task_scripts WHERE task_id = t.id) AS script_count,
        (SELECT COUNT(*) FROM recording_task_leaders WHERE task_id = t.id) AS leader_count,
        (SELECT COUNT(*) FROM recording_sessions WHERE task_id = t.id AND status <> 'expired') AS submission_count,
        (SELECT COUNT(*) FROM recording_sessions WHERE task_id = t.id AND status = 'approved' AND gender = 'male') AS approved_male_count,
        (SELECT COUNT(*) FROM recording_sessions WHERE task_id = t.id AND status = 'approved' AND gender = 'female') AS approved_female_count,
        (SELECT COALESCE(json_agg(x ORDER BY x.n DESC, x.name), '[]'::json) FROM (
           SELECT q.name, COUNT(*)::int AS n FROM recording_sessions rs
           JOIN studio_qa_reviewers q ON q.id = rs.qa_reviewer_id
           WHERE rs.task_id = t.id AND rs.status <> 'expired' GROUP BY q.id, q.name) x) AS qa_summary
      FROM recording_tasks t
      WHERE t.head_leader_id = $1
      ORDER BY t.created_at DESC
    `, [req.studioUser.id]);
    res.json(await Scripts.attachSlots(pool, result.rows));
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "تعذر تحميل التاسكات" });
  }
});

// GET /api/studio/headleader/tasks/:id — full detail: samples + assigned leaders.
router.get("/tasks/:id", async (req, res) => {
  try {
    const taskResult = await pool.query(
      `SELECT * FROM recording_tasks WHERE id = $1 AND head_leader_id = $2`,
      [req.params.id, req.studioUser.id]
    );
    if (!taskResult.rows.length) return res.status(404).json({ error: "المهمة غير موجودة" });

    const samples = await pool.query(
      `SELECT * FROM recording_samples WHERE task_id = $1 AND script_id IS NULL ORDER BY order_index`, [req.params.id]
    );
    const leaders = await pool.query(`
      SELECT l.id, l.name, l.leader_code, l.email
      FROM recording_task_leaders rtl JOIN studio_leaders l ON l.id = rtl.leader_id
      WHERE rtl.task_id = $1 ORDER BY l.leader_code
    `, [req.params.id]);
    const scripts = await pool.query(`
      SELECT s.id, s.position, s.filename, s.gender, COUNT(sm.id)::int AS sentence_count,
             EXISTS (SELECT 1 FROM recording_sessions rs WHERE rs.script_id = s.id AND rs.status <> 'expired') AS taken
      FROM studio_task_scripts s LEFT JOIN recording_samples sm ON sm.script_id = s.id
      WHERE s.task_id = $1 GROUP BY s.id ORDER BY s.position`, [req.params.id]);

    const [task] = await Scripts.attachSlots(pool, [taskResult.rows[0]]);
    const qa = await pool.query(`
      SELECT q.id, q.name, COUNT(*)::int AS n FROM recording_sessions rs
      JOIN studio_qa_reviewers q ON q.id = rs.qa_reviewer_id
      WHERE rs.task_id = $1 AND rs.status <> 'expired' GROUP BY q.id, q.name ORDER BY n DESC, q.name`, [req.params.id]);
    // v4: per-leader quota (empty when the task has none) — { leaderId, gender, ageBracket, max } + the places left per leader
    let leaderQuotas = [], leaderSlots = {};
    try {
      leaderQuotas = await Quota.loadLeaderQuotaRows(pool, req.params.id);
      if (leaderQuotas.length) leaderSlots = Quota.computeLeaderSlots(!!task.use_age_brackets, leaderQuotas, await Quota.loadLeaderUsage(pool, req.params.id));
    } catch (e) { if (e.code !== "42P01") throw e; }          // 42P01 = migration_studio_v4.sql not run yet -> behave as before
    task.leader_commission_usd = await Commission.get(pool, task.id);
    res.json({ task, samples: samples.rows, leaders: leaders.rows, qa: qa.rows, scripts: scripts.rows, leaderQuotas, leaderSlots });
  } catch (err) {
    console.error(err);
    res.status(500).json({ error: "تعذر تحميل تفاصيل التاسك" });
  }
});

// ---------------------------------------------------------------------
// "Finish the task for good": deletes every file of a finished task from storage.
//   GET  /tasks/:id/finalize  -> what would be deleted + what is in the way (nothing is touched)
//   POST /tasks/:id/finalize  -> does it. Stops after ~40 s with { done:false } — call again to continue.
// ---------------------------------------------------------------------
const F = require("../../config/studioFinalize");
const finalizeBlob = require("../../config/studioBlob");
const finalizeStorage = require("../../config/studioStorage");

router.get("/tasks/:id/finalize", async (req, res) => {
  try {
    const info = await F.getFinalizeInfo({ repo: F.makeRepo(pool), taskId: req.params.id, headLeaderId: req.studioUser.id });
    if (info.notFound) return res.status(404).json({ error: "المهمة غير موجودة" });
    res.json(info);
  } catch (err) {
    console.error("[finalize:info]", err);
    res.status(500).json({ error: "تعذر فحص التاسك" });
  }
});

router.post("/tasks/:id/finalize", async (req, res) => {
  try {
    const out = await F.runFinalize({
      repo: F.makeRepo(pool), taskId: req.params.id, headLeaderId: req.studioUser.id,
      deps: { blob: finalizeBlob, getDrive: finalizeStorage.driveClient, getQuota: finalizeStorage.getQuota },
    });
    const { status, ...body } = out;
    res.status(status).json(body);
  } catch (err) {
    console.error("[finalize:run]", err);
    res.status(500).json({ error: "تعذر إفراغ مساحة المهمة. حاول مجددًا، ولن يتأثر ما حُذف." });
  }
});

// ---------------------------------------------------------------------
// More task editing
// ---------------------------------------------------------------------

// DELETE /tasks/:id/leaders/:leaderId — take a leader off a task (people already recorded under them stay).
router.delete("/tasks/:id/leaders/:leaderId", async (req, res) => {
  try {
    const t = await pool.query(`SELECT id, status, direct FROM recording_tasks WHERE id = $1 AND head_leader_id = $2`, [req.params.id, req.studioUser.id]);
    if (!t.rows.length) return res.status(404).json({ error: "المهمة غير موجودة" });
    if (t.rows[0].status === "published" && !t.rows[0].direct) {
      const n = await pool.query(`SELECT COUNT(*)::int AS n FROM recording_task_leaders WHERE task_id = $1`, [t.rows[0].id]);
      if (n.rows[0].n <= 1) return res.status(400).json({ error: "المهمة المنشورة تتطلب قائد فريق. أضف آخر أولًا." });
    }
    await pool.query(`DELETE FROM recording_task_leaders WHERE task_id = $1 AND leader_id = $2`, [req.params.id, req.params.leaderId]);
    const leaders = await pool.query(`
      SELECT l.id, l.name, l.leader_code, l.email FROM recording_task_leaders rtl
      JOIN studio_leaders l ON l.id = rtl.leader_id WHERE rtl.task_id = $1 ORDER BY l.leader_code`, [req.params.id]);
    res.json({ leaders: leaders.rows });
  } catch (err) {
    if (err.code === "22P02") return res.status(404).json({ error: "التاسك أو قائد الفريق غير موجود" });
    console.error(err);
    res.status(500).json({ error: "تعذر شيل قائد الفريق" });
  }
});

// PATCH /tasks/:id/samples/:sampleId — fix the text of ONE sentence (only while nobody recorded it yet).
router.patch("/tasks/:id/samples/:sampleId", async (req, res) => {
  const text = req.body && req.body.sentenceName != null ? String(req.body.sentenceName).trim() : "";
  if (!text) return res.status(400).json({ error: "اكتب نص الجملة" });
  try {
    const own = await pool.query(`SELECT 1 FROM recording_tasks WHERE id = $1 AND head_leader_id = $2`, [req.params.id, req.studioUser.id]);
    if (!own.rows.length) return res.status(404).json({ error: "المهمة غير موجودة" });
    const rec = await pool.query(`SELECT 1 FROM recording_session_samples WHERE sample_id = $1 AND audio_file_url IS NOT NULL LIMIT 1`, [req.params.sampleId]);
    if (rec.rows.length) return res.status(409).json({ error: "سجّل أعضاء هذه الجملة بنصها السابق، ولا يمكن تغييرها." });
    const r = await pool.query(`UPDATE recording_samples SET sentence_name = $1 WHERE id = $2 AND task_id = $3 RETURNING *`, [text, req.params.sampleId, req.params.id]);
    if (!r.rows.length) return res.status(404).json({ error: "الجملة غير موجودة" });
    res.json(r.rows[0]);
  } catch (err) {
    if (err.code === "22P02") return res.status(404).json({ error: "الجملة غير موجودة" });
    console.error(err);
    res.status(500).json({ error: "تعذر تعديل الجملة" });
  }
});

// DELETE /tasks/:id/scripts/:scriptId — remove one per-person script that nobody took.
router.delete("/tasks/:id/scripts/:scriptId", async (req, res) => {
  try {
    const own = await pool.query(`SELECT 1 FROM recording_tasks WHERE id = $1 AND head_leader_id = $2`, [req.params.id, req.studioUser.id]);
    if (!own.rows.length) return res.status(404).json({ error: "المهمة غير موجودة" });
    const used = await pool.query(`SELECT 1 FROM recording_sessions WHERE script_id = $1 LIMIT 1`, [req.params.scriptId]);
    if (used.rows.length) return res.status(409).json({ error: "تم حجز هذا النص من قبل، ولا يمكن حذفه." });
    const r = await pool.query(`DELETE FROM studio_task_scripts WHERE id = $1 AND task_id = $2`, [req.params.scriptId, req.params.id]);   // its sentences go with it
    if (!r.rowCount) return res.status(404).json({ error: "النص غير موجود" });
    res.json({ deleted: true });
  } catch (err) {
    if (err.code === "22P02") return res.status(404).json({ error: "النص غير موجود" });
    console.error(err);
    res.status(500).json({ error: "تعذر مسح السكريبت" });
  }
});

// ---------------------------------------------------------------------
// DELETE /tasks/:id — delete a task FOR GOOD: its files (Drive + bucket) and every database row about it
// (sentences, scripts, talents' sessions and recordings, QA reviews, feedback, delivery history).
// Body: { confirm: "<the task title>" } — the head leader has to type the title. Cannot be undone.
// A storage problem (Drive not connected, ...) does not stop the delete: it is reported as storageWarning.
// ---------------------------------------------------------------------
router.delete("/tasks/:id", async (req, res) => {
  if (!F.UUID.test(String(req.params.id || ""))) return res.status(404).json({ error: "المهمة غير موجودة" });
  try {
    const t = await pool.query(`SELECT id, title, drive_root_folder_id FROM recording_tasks WHERE id = $1 AND head_leader_id = $2`, [req.params.id, req.studioUser.id]);
    if (!t.rows.length) return res.status(404).json({ error: "المهمة غير موجودة" });
    const task = t.rows[0];
    if (String((req.body && req.body.confirm) || "").trim() !== String(task.title).trim()) {
      return res.status(400).json({ error: "اكتب اسم المهمة مطابقًا لتأكيد الحذف." });
    }

    // 1) files first (best effort)
    const warnings = [];
    try {
      if (finalizeBlob.enabled()) {
        const r = await finalizeBlob.removePrefix(`studio/${task.id}/`, { budgetMs: 25000 });
        if (!r.complete) warnings.push("ملفات R2 مخلصتش كلها");
      }
    } catch (e) { console.error("[task:delete:r2]", e); warnings.push("تعذر مسح ملفات R2"); }
    try {
      const has = task.drive_root_folder_id || (await pool.query(`SELECT 1 FROM google_auth LIMIT 1`)).rows.length;
      if (has) {
        const drive = await finalizeStorage.driveClient();
        const ids = new Set();
        if (task.drive_root_folder_id) ids.add(task.drive_root_folder_id);
        const root = (await pool.query(`SELECT studio_root_folder_id FROM google_auth LIMIT 1`)).rows[0];
        if (root && root.studio_root_folder_id) {
          const name = `${task.title} — ${task.id.slice(0, 8)}`.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
          const found = await drive.files.list({ q: `'${root.studio_root_folder_id}' in parents and name = '${name}' and mimeType = 'application/vnd.google-apps.folder' and trashed = false`, fields: "files(id)" });
          for (const f of (found.data && found.data.files) || []) ids.add(f.id);
        }
        for (const id of ids) {
          try { await drive.files.delete({ fileId: id }); }
          catch (e) { if (!(e && (e.code === 404 || e.status === 404))) throw e; }
        }
      }
    } catch (e) { console.error("[task:delete:drive]", e); warnings.push("تعذر مسح ملفات جوجل درايف (ممكن تتمسح يدويًا)"); }

    // 2) database, one transaction, children before parents
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const id = task.id;
      await client.query(`DELETE FROM studio_feedback_items WHERE task_id = $1`, [id]);
      await client.query(`DELETE FROM studio_delivery_batch_sessions WHERE session_id IN (SELECT id FROM recording_sessions WHERE task_id = $1)
                          OR batch_id IN (SELECT id FROM studio_delivery_batches WHERE task_id = $1)`, [id]);
      await client.query(`DELETE FROM recording_sessions WHERE task_id = $1`, [id]);          // + their recordings and QA reviews (cascade)
      await client.query(`DELETE FROM studio_delivery_batches WHERE task_id = $1`, [id]);
      await client.query(`DELETE FROM recording_samples WHERE task_id = $1`, [id]);
      await client.query(`DELETE FROM studio_task_scripts WHERE task_id = $1`, [id]);
      await client.query(`DELETE FROM recording_tasks WHERE id = $1`, [id]);                  // quotas, leaders, drive folders (cascade)
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      client.release();
    }
    res.json({ deleted: true, storageWarning: warnings.length ? warnings.join(" — ") : null });
  } catch (err) {
    console.error("[task:delete]", err);
    res.status(500).json({ error: "تعذر حذف المهمة وما زالت كما هي. حاول مجددًا." });
  }
});

module.exports = router;
