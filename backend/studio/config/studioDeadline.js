// v14 — an OPTIONAL deadline (ديدلاين) on a task.
//
// The head leader may set a deadline when publishing a task (or later, from the task's edit page). A task without one
// is exactly what it was before (deadline_at IS NULL). Once the deadline has passed:
//   - the task is no longer in the talents' "available tasks" list and nobody can START it any more
//     (the server refuses it even from an old link);
//   - talents who ALREADY started keep their session and can finish and submit it (nothing is taken away from them);
//   - when the head leader moves the deadline to a later time (or removes it) the task is available again by itself,
//     because "expired" is decided by comparing deadline_at with now() every time — nothing is flipped or stored.
//
// Everything here is written so that it can never break a screen that already works (same rules as studioPrice.js):
//   - reading the deadline is a SIDE LOOKUP (a separate, tiny query wrapped in try/catch) merged into the rows afterwards,
//     and the SQL fragment for the talents' list goes through to_jsonb(), so it is valid with or without the column;
//   - writing it needs the column, so it is refused with a clear message until migration_studio_v14.sql has run.
// This file requires nothing but plain Node, so its tests need no database.

function httpError(statusCode, message) { const e = new Error(message); e.statusCode = statusCode; return e; }

const INVALID_MSG = "الموعد النهائي غير صحيح. اختر تاريخًا ووقتًا صحيحين.";
const PAST_MSG = "ميعاد الديدلاين لازم يكون في المستقبل.";
const NOT_READY_MSG = "الديدلاين محتاج migration v14 — شغّلها في Supabase الأول.";
const ENDED_MSG = "انتهى موعد هذه المهمة.";
const MAX_YEARS = 5;

/**
 * Cleans the deadline sent by the head leader (an ISO date-time or a number of milliseconds).
 *   undefined          -> undefined  (not sent: leave the task as it is)
 *   null / ""          -> null       (no deadline / remove it)
 *   a valid moment     -> its ISO string (UTC)
 * Throws { statusCode: 400 } for anything else.
 */
function parseDeadline(raw) {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  const d = typeof raw === "number" ? new Date(raw) : new Date(String(raw).trim());
  if (!isFinite(d.getTime())) throw httpError(400, INVALID_MSG);
  if (d.getTime() > Date.now() + MAX_YEARS * 366 * 86400000) throw httpError(400, INVALID_MSG);
  return d.toISOString();
}

/** null when the moment is in the future, otherwise the message to show. */
function futureError(iso) { return new Date(iso).getTime() > Date.now() ? null : PAST_MSG; }

/** Has this task row's deadline passed? A row without a deadline (or without the column) never has. */
function isExpired(task) {
  if (!task || task.deadline_at == null || task.deadline_at === "") return false;
  const t = new Date(task.deadline_at).getTime();
  return isFinite(t) && t <= Date.now();
}

/**
 * SQL boolean expression "this task's deadline has passed" for a task alias (default t). to_jsonb(...) instead of
 * t.deadline_at makes the query valid before the migration (the key is simply missing -> NULL -> not expired).
 */
const expiredExpr = (alias = "t") =>
  `COALESCE(((to_jsonb(${alias})->>'deadline_at')::timestamptz) <= now(), false)`;

// true once migration_studio_v14.sql has run (cached only when true, so running the migration needs no restart)
let ready = false;
async function deadlineColumnReady(db) {
  if (ready) return true;
  try {
    const r = await db.query(
      `SELECT 1 FROM information_schema.columns WHERE table_name = 'recording_tasks' AND column_name = 'deadline_at' LIMIT 1`);
    ready = r.rows.length > 0;
  } catch (_) { ready = false; }
  return ready;
}

/** Map of task id -> ISO string for the tasks that have a deadline. Never throws. */
async function deadlineMap(db, taskIds) {
  const out = new Map();
  const ids = Array.from(new Set((taskIds || []).filter(Boolean)));
  if (!ids.length) return out;
  try {
    const r = await db.query(
      `SELECT t.id, to_char((to_jsonb(t)->>'deadline_at')::timestamptz AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS d
       FROM recording_tasks t WHERE t.id = ANY($1::uuid[])`, [ids]);
    for (const row of r.rows) if (row.d) out.set(row.id, row.d);
  } catch (_) { /* no column yet / any hiccup: show no deadline rather than fail the screen */ }
  return out;
}

/**
 * Adds rows[i][outKey] = ISO string | null (the deadline of the row's task). Returns the same array. Never throws.
 *   idKey  : the row field that holds the task id (default "task_id")
 *   outKey : the field to fill (default "deadline_at")
 */
async function attachDeadline(db, rows, idKey = "task_id", outKey = "deadline_at") {
  if (!Array.isArray(rows) || !rows.length) return rows;
  const m = await deadlineMap(db, rows.map((r) => r && r[idKey]));
  for (const r of rows) if (r) r[outKey] = m.has(r[idKey]) ? m.get(r[idKey]) : null;
  return rows;
}

module.exports = {
  parseDeadline, futureError, isExpired, expiredExpr, deadlineColumnReady, deadlineMap, attachDeadline,
  NOT_READY_MSG, ENDED_MSG, PAST_MSG, INVALID_MSG,
};
