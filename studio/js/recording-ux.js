/* Recording page helpers: keyboard shortcuts and a privacy note.
   Shortcuts only click the existing buttons, so recording rules stay in one place. */
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var card = $("sentence-card");
  if (!card) return;
  var TXT = {
    ar: { keys: "اختصارات: مسافة للتسجيل والإيقاف، P للاستماع، R للإعادة، Enter للاعتماد، والأسهم للتنقل.", privacy: "كيف نتعامل مع تسجيلك: ", link: "سياسة الخصوصية" },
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
  var STEPS = {
    ar: ["الخطوة ١: اختبر الميكروفون", "الخطوة ٢: سجّل كل جملة", "الخطوة ٣: أرسل التسجيلات", "محفوظ على السيرفر", "بانتظار الاتصال"],
    en: ["Step 1: check your mic", "Step 2: record each sentence", "Step 3: send your recordings", "Saved to server", "Waiting for connection"],
    de: ["Schritt 1: Mikrofon prüfen", "Schritt 2: Jeden Satz aufnehmen", "Schritt 3: Aufnahmen senden", "Auf dem Server gespeichert", "Wartet auf Verbindung"],
    fr: ["Étape 1 : testez votre micro", "Étape 2 : enregistrez chaque phrase", "Étape 3 : envoyez vos enregistrements", "Enregistré sur le serveur", "En attente de connexion"],
    el: ["Βήμα 1: ελέγξτε το μικρόφωνο", "Βήμα 2: ηχογραφήστε κάθε πρόταση", "Βήμα 3: στείλτε τις ηχογραφήσεις", "Αποθηκεύτηκε στον διακομιστή", "Αναμονή σύνδεσης"],
    pt: ["Passo 1: teste o microfone", "Passo 2: grave cada frase", "Passo 3: envie as gravações", "Guardado no servidor", "A aguardar ligação"]
  };
  function words() { return STEPS[(document.documentElement.lang || "ar").slice(0, 2)] || STEPS.en; }
  var status = document.createElement("p"), list = [];
  status.className = "rec-upload"; status.setAttribute("role", "status");
  card.appendChild(status);
  function paintSteps() {
    var w = words();
    ["setup-card", "sentence-card", "submit-card"].forEach(function (id, i) { if ($(id)) $(id).setAttribute("data-step", w[i]); });
    var waiting = list.filter(function (x) { return x.queued; }).length;
    var saved = list.filter(function (x) { return x.audio_file_url && !x.queued; }).length;
    status.textContent = list.length ? w[3] + ": " + saved + (waiting ? " | " + w[4] + ": " + waiting : "") : "";
  }
  window.showUploadStatus = function (samples) { list = samples || []; paintSteps(); };
  paintSteps();
  new MutationObserver(paintSteps).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });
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

/* Microphone permission help, and keep the phone screen on while recording. */
(function () {
  var setup = document.getElementById("setup-card");
  if (!setup) return;
  function ar() { return document.documentElement.lang === "ar"; }
  var help = document.createElement("div");
  help.className = "mic-help"; help.hidden = true; setup.appendChild(help);
  var denied = false;
  function paint() {
    var ios = /iPad|iPhone|iPod/.test(navigator.userAgent), android = /Android/.test(navigator.userAgent);
    var steps = ios
      ? (ar() ? ["اضغط «aA» أو أيقونة الإعدادات بجوار العنوان", "اختر إعدادات الموقع ثم الميكروفون", "اختر «سماح» وحدّث الصفحة"] : ["Tap “aA” or the settings icon next to the address", "Open Website Settings, then Microphone", "Choose Allow and reload"])
      : android
      ? (ar() ? ["اضغط أيقونة القفل بجوار العنوان", "اختر الأذونات ثم الميكروفون", "اختر «سماح» وحدّث الصفحة"] : ["Tap the lock icon next to the address", "Open Permissions, then Microphone", "Choose Allow and reload"])
      : (ar() ? ["اضغط أيقونة القفل 🔒 بجوار العنوان", "بجوار «الميكروفون» اختر «سماح»", "حدّث الصفحة"] : ["Click the lock icon 🔒 next to the address", "Set Microphone to Allow", "Reload the page"]);
    help.textContent = "";
    var title = document.createElement("strong"), ol = document.createElement("ol");
    title.textContent = ar() ? "لتفعيل الميكروفون:" : "To turn the microphone on:";
    steps.forEach(function (s) { var li = document.createElement("li"); li.textContent = s; ol.appendChild(li); });
    help.appendChild(title); help.appendChild(ol); help.hidden = !denied;
  }
  if (navigator.permissions && navigator.permissions.query) {
    navigator.permissions.query({ name: "microphone" }).then(function (st) {
      function sync() {
        denied = st.state === "denied"; paint();
        var err = document.getElementById("setup-error");
        if (st.state === "granted" && err) err.style.display = "none";
      }
      st.onchange = sync; sync();
    }).catch(function () {});
  }
  new MutationObserver(paint).observe(document.documentElement, { attributes: true, attributeFilter: ["lang"] });

  var lock = null;
  function awake() {
    if (!navigator.wakeLock || lock || document.visibilityState !== "visible") return;
    navigator.wakeLock.request("screen").then(function (l) { lock = l; l.addEventListener("release", function () { lock = null; }); }).catch(function () {});
  }
  var btn = document.getElementById("main-record-btn");
  if (btn) btn.addEventListener("click", awake);
})();
