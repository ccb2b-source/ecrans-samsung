// Animations : observe les changements faits par display.js, sans le modifier.
(function () {
  var $ = function (id) { return document.getElementById(id); };
  var root = document.querySelector(".display"), wipe = document.querySelector(".wipe");
  var h = $("title"), last = "";
  var obs = new MutationObserver(function () {
    var text = h.textContent, changed = text !== last;
    last = text;
    obs.disconnect();
    var cat = $("badge").className.replace("badge", "").trim();
    root.className = "display " + cat;
    h.className = text.length > 110 ? "xl" : text.length > 70 ? "long" : "";
    h.textContent = "";
    text.split(" ").forEach(function (word, i) {
      var s = document.createElement("span");
      s.className = "w";
      s.textContent = word;
      if (changed) s.style.animationDelay = Math.min(.15 + i * .02, .55) + "s";
      else { s.style.animation = "none"; s.style.opacity = 1; }
      h.appendChild(s);
      h.appendChild(document.createTextNode(" "));
    });
    // Google News répète souvent le titre dans le résumé : on le masque.
    var p = $("summary");
    p.style.display = p.textContent.indexOf(text.slice(0, 40)) === 0 ? "none" : "";
    if (changed) { wipe.classList.remove("go"); void wipe.offsetWidth; wipe.classList.add("go"); }
    obs.observe(h, { childList: true });
  });
  obs.observe(h, { childList: true });
})();
