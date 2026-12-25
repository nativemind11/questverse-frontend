/* edit-task.html: an optional commission per team lead (overrides the task's general one). */
(async function () {
  const box = document.getElementById("e-leader-commissions");
  const id = new URLSearchParams(location.search).get("id");
  if (!box || !id) return;
  const url = `${window.STUDIO_CONFIG.apiBase}/api/studio/headleader/tasks/${encodeURIComponent(id)}/leader-commissions`;
  const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
  const r = await window.QVStudio.authFetch(url);
  if (!r.ok) return;
  const { leaders } = await r.json();
  if (!leaders.length) return;
  box.innerHTML = "<p>عمولة خاصة لقائد معيّن</p>" + leaders.map((l) => `<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px">
    <span>${esc(l.name)}</span><input type="text" inputmode="decimal" dir="ltr" style="max-width:120px" value="${l.amount == null ? "" : Number(l.amount)}">
    <button type="button" class="btn btn-sm" data-leader="${l.id}">حفظ العمولة</button><span></span></div>`).join("");
  box.addEventListener("click", async (e) => {
    const b = e.target.closest("[data-leader]");
    if (!b) return;
    const input = b.parentNode.querySelector("input"), note = b.nextElementSibling;
    const res = await window.QVStudio.authFetch(`${url}/${b.dataset.leader}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ amount: input.value.trim() }) });
    note.textContent = res.ok ? "✓ اتحفظت" : "يجب أن تكون العمولة رقمًا أكبر من صفر.";
  });
})();
