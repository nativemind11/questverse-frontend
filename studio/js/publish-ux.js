/* Publish form: sub-sections fold on demand. Any primary action opens them all, so errors are never hidden. */
(function () {
  var cards = [];
  Array.prototype.forEach.call(document.querySelectorAll("main .studio-card .studio-card"), function (c) {
    var h = c.querySelector(":scope > h3");
    if (!h) return;
    cards.push(c); c.classList.add("fold");
    h.tabIndex = 0; h.setAttribute("role", "button");
    function set(open) { c.classList.toggle("closed", !open); h.setAttribute("aria-expanded", open); }
    function flip() { set(c.classList.contains("closed")); }
    h.addEventListener("click", flip);
    h.addEventListener("keydown", function (e) { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); flip(); } });
    c.qvOpen = function () { set(true); };
    set(!(window.matchMedia && matchMedia("(max-width: 600px)").matches) || cards.length === 1);
  });
  document.addEventListener("click", function (e) {
    if (e.target.closest(".studio-btn-primary")) cards.forEach(function (c) { c.qvOpen(); });
  }, true);
})();
