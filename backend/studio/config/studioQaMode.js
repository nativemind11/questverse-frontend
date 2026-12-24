// v13 — a task can SKIP the QA review.
//
// The head leader chooses it when publishing (or later, from the task's edit page). A task that does not skip QA is
// exactly what it was before (skip_qa = false). When it does skip:
//   - the moment the talent submits, the session becomes 'approved' (every recording 'approved', no QA reviewer) and
//     lands in the head leader's delivery page; it is NEVER 'submitted', so it can never reach a QA reviewer's queue;
//   - the QA routes also refuse such a task by itself (belt and braces — see routes/studio/qa.js);
//   - a re-submission after the company's feedback (rework) is auto-approved the same way.
//
// Everything here is written so that it can never break a screen that already works (same rules as studioPrice.js):
//   - reading the flag is a SIDE LOOKUP (a separate, tiny query wrapped in try/catch) merged into the rows afterwards, and
//     the SQL fragment for the QA queries goes through to_jsonb(), so it is valid with or without the column;
//   - writing it needs the column, so it is refused with a clear message until migration_studio_v13.sql has run.
// This file requires nothing but plain Node, so its tests need no database.

function httpError(statusCode, message) { const e = new Error(message); e.statusCode = statusCode; return e; }

const INVALID_MSG = "اختيار مراجعة الجودة غير صحيح (لازم يكون نعم أو لا).";
const NOT_READY_MSG = "تخطّي مراجعة الجودة محتاج migration v13 — شغّلها في Supabase الأول.";
const HAS_WAITING_MSG = "توجد تسليمات بانتظار مراجعة الجودة. أنهِ مراجعتها قبل تفعيل تخطي المراجعة.";

/**
 * Cleans the choice sent by the head leader.
 *   undefined          -> undefined (not sent: leave the task as it is)
 *   true / "true" / 1 / "1" / "on"       -> true
 *   false / "false" / 0 / "0" / "off" / null / "" -> false
 * Throws { statusCode: 400 } for anything else.
 */
function parseSkipQa(raw) {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return false;
  if (raw === true || raw === 1) return true;
  if (raw === false || raw === 0) return false;
  const s = String(raw).trim().toLowerCase();
  if (["true", "1", "on", "yes"].includes(s)) return true;
  if (["false", "0", "off", "no"].includes(s)) return false;
  throw httpError(400, INVALID_MSG);
}

/** Does this task row skip the QA review? A row without the column (migration not run) never does. */
const skipsQa = (task) => !!task && task.skip_qa === true;

/**
 * SQL boolean expression "this task skips QA" for a task alias (default t). to_jsonb(...) instead of t.skip_qa makes
 * the query valid before the migration (the key is simply missing -> NULL -> false).
 */
const skipExpr = (alias = "t") => `COALESCE((to_jsonb(${alias})->>'skip_qa')::boolean, false)`;

// true once migration_studio_v13.sql has run (cached only when true, so running the migration needs no restart)
let ready = false;
async function skipQaColumnReady(db) {
  if (ready) return true;
  try {
    const r = await db.query(
      `SELECT 1 FROM information_schema.columns WHERE table_name = 'recording_tasks' AND column_name = 'skip_qa' LIMIT 1`);
    ready = r.rows.length > 0;
  } catch (_) { ready = false; }
  return ready;
}

/** Map of task id -> true for the tasks that skip QA. Never throws. */
async function skipQaMap(db, taskIds) {
  const out = new Map();
  const ids = Array.from(new Set((taskIds || []).filter(Boolean)));
  if (!ids.length) return out;
  try {
    const r = await db.query(
      `SELECT t.id, ${skipExpr("t")} AS s FROM recording_tasks t WHERE t.id = ANY($1::uuid[])`, [ids]);
    for (const row of r.rows) if (row.s === true) out.set(row.id, true);
  } catch (_) { /* no column yet / any hiccup: behave as "goes through QA" rather than fail the screen */ }
  return out;
}

/**
 * Adds rows[i][outKey] = true | false (does this row's task skip QA?). Returns the same array. Never throws.
 *   idKey  : the row field that holds the task id (default "task_id")
 *   outKey : the field to fill (default "task_skip_qa")
 */
async function attachSkipQa(db, rows, idKey = "task_id", outKey = "task_skip_qa") {
  if (!Array.isArray(rows) || !rows.length) return rows;
  const m = await skipQaMap(db, rows.map((r) => r && r[idKey]));
  for (const r of rows) if (r) r[outKey] = m.has(r[idKey]);
  return rows;
}

/**
 * The talent's submit, final step: moves the session to its new state — 'submitted' (to the QA queue, exactly as
 * before) or, for a task that skips QA, straight to 'approved' with every recording approved.
 *
 * The task row is read FOR SHARE inside the same transaction, so a head leader who switches the option at that very
 * moment (his update locks the task row) either goes first (we see the new value) or waits until we have committed
 * (and then sees our session). Therefore a session can never end up 'submitted' under a task that hides its queue.
 *
 * Before migration_studio_v13.sql has run nothing about the submit changes: the old statement runs, outside any
 * transaction, as before.
 *
 * returns { autoApproved: boolean }
 */
async function finalizeSubmit(db, { sessionId, taskId, zipFileUrl, zipFileName, partialCount }) {
  const SUBMITTED_SQL =
    `UPDATE recording_sessions
     SET status = 'submitted', zip_file_url = $1, zip_file_name = $2, updated_at = now(),
         rejection_reason = NULL, rework_deadline = NULL,
         files_on_drive = true, zip_partial_count = $4
     WHERE id = $3`;
  const args = [zipFileUrl, zipFileName, sessionId, partialCount];

  if (!(await skipQaColumnReady(db))) {
    await db.query(SUBMITTED_SQL, args);
    return { autoApproved: false };
  }
  const client = await db.connect();
  try {
    await client.query("BEGIN");
    const t = await client.query(`SELECT skip_qa FROM recording_tasks WHERE id = $1 FOR SHARE`, [taskId]);
    const skip = !!(t.rows[0] && t.rows[0].skip_qa === true);
    if (!skip) {
      await client.query(SUBMITTED_SQL, args);
    } else {
      // same fields as a normal submit, plus what a QA approval would have written (no reviewer: nobody reviewed it)
      await client.query(
        `UPDATE recording_sessions
         SET status = 'approved', zip_file_url = $1, zip_file_name = $2, updated_at = now(),
             rejection_reason = NULL, rework_deadline = NULL, rework_enforced = false,
             qa_reviewer_id = NULL, qa_reviewed_at = now(),
             files_on_drive = true, zip_partial_count = $4
         WHERE id = $3`, args);
      await client.query(
        `UPDATE recording_session_samples SET qa_status = 'approved', qa_reason = NULL WHERE session_id = $1`, [sessionId]);
    }
    await client.query("COMMIT");
    return { autoApproved: skip };
  } catch (err) {
    try { await client.query("ROLLBACK"); } catch (_) {}
    throw err;
  } finally {
    client.release();
  }
}

module.exports = {
  parseSkipQa, skipsQa, skipExpr, skipQaColumnReady, skipQaMap, attachSkipQa, finalizeSubmit,
  NOT_READY_MSG, HAS_WAITING_MSG, INVALID_MSG,
};
