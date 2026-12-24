/* Recording page helpers: keyboard shortcuts and a privacy note.
   Shortcuts only click the existing buttons, so recording rules stay in one place. */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var card = $("sentence-card");
  if (!card) return;
  var TXT = {
    ar: { keys: "اختصارات: مسافة للتسجيل والإيقاف، P للاستماع، R للإعادة، Enter للاعتماد، والأسهم للتنقل.", privacy: "اعرف إزاي بنتعامل مع تسجيلك: ", link: "سياسة الخصوصية" },
    en: { keys: "Shortcuts: Space to record or stop, P to play, R to redo, Enter to keep, arrows to move.", privacy: "How your recording is handled: ", link: "Privacy policy" }
  };
  var keys = document.createElement("p"), note = document.createElement("p"), a = document.createElement("a");
  keys.className = "rec-keys"; note.className = "rec-privacy";
  a.href = "privacy.html"; a.target = "_blank"; a.rel = "noopener";
  card.appendChild(keys);
  $("setup-card").appendChild(note);
  function paint() {
    var t = TXT[document.documentElement.lang === "en" ? "en" : "ar"];
    keys.textContent = t.keys; note.textContent = t.privacy; a.textContent = t.link; note.appendChild(a);
  }
  paint();
  new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });

  document.addEventListener("keydown", function (e) {
    if (e.repeat || e.ctrlKey || e.metaKey || e.altKey || !card.offsetParent) return;
    if (e.target.closest("input,select,textarea,button,a,audio,[contenteditable]")) return;
    var rtl = document.documentElement.dir === "rtl";
    var id = { Space: "main-record-btn", KeyP: "play-btn", KeyR: "retake-btn", Enter: "confirm-btn",
      ArrowLeft: rtl ? "next-btn" : "prev-btn", ArrowRight: rtl ? "prev-btn" : "next-btn" }[e.code];
    var b = id && $(id);
    if (!b) return;
    e.preventDefault();
    if (!b.disabled && b.offsetParent) b.click();
  });
})();
