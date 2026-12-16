(function () {
  var params = new URLSearchParams(location.search);
  var screenId = params.get("screen") || "1";
  var preview = params.get("preview") === "1";
  var pageLoadedAt = Date.now();
  var state = SignageStore.load();
  var articles = [];
  var currentIndex = -1;
  var currentTitle = "";

  var el = {};
  ["brand","screenLabel","temp","weatherCity","weatherText","weatherIcon","clock","date","hero","heroImg","heroContent","badge","title","summary","source","nextList","progressBar","ticker","messageBanner","messageFull","messageFullText"]
    .forEach(function (id) { el[id] = document.getElementById(id); });
  function renderDiag() {
    var diag = window.__signageDiag || {};
    var when = diag.at ? new Date(diag.at).toLocaleTimeString("fr-FR") : "--:--:--";
    el.screenLabel.textContent = (preview ? "Aperçu backoffice" : ["Écran P0","Écran P1","Écran P2","Bureau IT"][Number(screenId)-1] || "Écran " + screenId)
      + " • v23 • synchro " + (diag.sync || "?") + " " + when
      + (diag.error ? " (" + diag.error + ")" : "");
  }
  renderDiag();
  setInterval(renderDiag, 2000);

  function categoryLabel(cat) {
    return { it: "IT", ia: "Intelligence artificielle", auto: "Mobilité", custom: "Annonce" }[cat] || cat;
  }

  function playlist() {
    var cats = state.settings.categories || {};
    var news = articles.filter(function (a) { return cats[a.category] !== false; });
    var custom = (state.slides || []).filter(function (s) { return s.active; }).map(function (s) {
      return { category: "custom", title: s.title, summary: s.text, source: state.settings.brand, image: s.image || "" };
    });
    if (!news.length) return custom;
    var out = [];
    news.forEach(function (a, i) {
      out.push(a);
      if (custom.length && (i + 1) % 4 === 0) out.push(custom[Math.floor(i / 4) % custom.length]);
    });
    if (custom.length && news.length < 4) out.push(custom[0]);
    return out;
  }

  function priorityItem() {
    var p = state.prioritySlide;
    if (!p || Date.now() > (p.until || 0)) return null;
    var slide = (state.slides || []).filter(function (s) { return s.id === p.id && s.active; })[0];
    if (!slide) return null;
    return { category: "custom", title: slide.title, summary: slide.text, source: state.settings.brand, image: slide.image || "" };
  }

  function renderSlide() {
    var list = playlist();
    if (!list.length && !priorityItem()) return;
    var seconds = Math.max(5, Number(state.settings.slideSeconds) || 15);
    var slot = Math.floor(Date.now() / (seconds * 1000));
    var index = list.length ? ((slot % list.length) + list.length) % list.length : 0;
    var elapsed = (Date.now() % (seconds * 1000)) / (seconds * 1000);
    el.progressBar.style.width = (elapsed * 100) + "%";
    var prio = priorityItem();
    var key = prio ? "prio:" + prio.title : "slot:" + index + ":" + list.length;
    if (key === currentIndex) return;
    currentIndex = key;
    var item = prio || list[index];
    currentTitle = item.title || "";
    el.badge.textContent = categoryLabel(item.category);
    el.badge.className = "badge " + item.category;
    el.title.textContent = item.title || "";
    el.summary.textContent = item.summary || "";
    el.source.textContent = item.source ? "Source : " + item.source : "";
    el.heroImg.removeAttribute("src"); el.heroImg.style.display = "none";
    el.heroContent.classList.remove("fade"); void el.heroContent.offsetWidth; el.heroContent.classList.add("fade");

    el.nextList.innerHTML = "";
    for (var i = 1; i <= 2 && list.length; i++) {
      var n = list[(index + i) % list.length];
      var div = document.createElement("div"); div.className = "next";
      if (n.image) { var im = document.createElement("img"); im.className = "next-img"; im.src = n.image; im.alt = ""; div.appendChild(im); }
      var cat = document.createElement("div"); cat.className = "cat " + n.category; cat.textContent = categoryLabel(n.category);
      var t = document.createElement("div"); t.className = "title"; t.textContent = n.title;
      div.appendChild(cat); div.appendChild(t); el.nextList.appendChild(div);
    }
    if (!preview) SignageStore.heartbeat(screenId, currentTitle);
  }

  function renderSettings() {
    var bn = document.getElementById("brandName"); if (bn) bn.textContent = (state.settings.brand || "AVL InfoWall").replace(/^AVL\s*/i, "");
    el.ticker.textContent = state.settings.ticker || ""; setTickerSpeed();
    el.weatherCity.textContent = state.settings.city || "";
    currentIndex = -1;
  }

  function setTickerSpeed() {
    var len = (el.ticker.textContent || "").length;
    el.ticker.style.animationDuration = Math.max(18, Math.min(70, 14 + len * .45)) + "s";
  }
  function renderMessage() {
    var m = state.message;
    var active = m && m.text && (!m.target || m.target === "all" || String(m.target) === String(screenId))
      && Date.now() >= (m.startsAt || 0) && Date.now() <= (m.endsAt || Infinity);
    el.messageBanner.classList.add("hidden");
    el.messageFull.classList.add("hidden");
    // Plus de bandeau orange : le message défile dans la barre du bas,
    // avant le texte habituel du bandeau défilant.
    var baseTicker = state.settings.ticker || "";
    if (!active) { el.ticker.textContent = baseTicker; setTickerSpeed(); return; }
    if (m.mode === "full") {
      el.messageFullText.textContent = m.text;
      el.messageFull.classList.remove("hidden");
      el.ticker.textContent = baseTicker;
    } else {
      el.ticker.textContent = m.text + (baseTicker ? "   •   " + baseTicker : ""); setTickerSpeed();
    }
  }

  function freshUrl() {
    return location.pathname + "?screen=" + screenId + (preview ? "&preview=1" : "") + "&v=" + Date.now();
  }
  function checkReload() {
    var c = state.commands || {};
    // Vider le cache : on efface les données locales de l'app puis on
    // recharge avec une URL unique, ce qui force le navigateur TV à
    // retélécharger page, CSS et JS au lieu de servir son cache.
    if ((c.clearCache || 0) > pageLoadedAt + 1000) {
      try {
        localStorage.removeItem("signage_state_v1");
        localStorage.removeItem("signage_screens_v1");
        localStorage.removeItem("signage_remote_seen");
      } catch (e) {}
      location.replace(freshUrl());
      return;
    }
    var at = Math.max(c.reloadAll || 0, (c.reload || {})[screenId] || 0);
    if (at > pageLoadedAt + 1000) location.replace(freshUrl());
  }

  function applyState(next) {
    state = next;
    renderSettings(); renderMessage(); checkReload(); renderSlide();
  }

  function tickClock() {
    var now = new Date();
    el.clock.textContent = now.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
    el.date.textContent = now.toLocaleDateString("fr-FR", { weekday: "long", day: "numeric", month: "long", year: "numeric" });
    renderSlide(); renderMessage();
  }

  var weatherCodes = {0:"Ciel dégagé",1:"Peu nuageux",2:"Partiellement nuageux",3:"Couvert",45:"Brouillard",48:"Brouillard",51:"Bruine",53:"Bruine",55:"Bruine",61:"Pluie faible",63:"Pluie",65:"Pluie forte",80:"Averses",81:"Averses",82:"Averses fortes",95:"Orage"};
  function wxIcon(kind) {
    var sun = '<svg viewBox="0 0 64 64"><g class="wx-rays" stroke="#ffd400" stroke-width="4" stroke-linecap="round">'
      + '<line x1="32" y1="4" x2="32" y2="12"/><line x1="32" y1="52" x2="32" y2="60"/>'
      + '<line x1="4" y1="32" x2="12" y2="32"/><line x1="52" y1="32" x2="60" y2="32"/>'
      + '<line x1="12" y1="12" x2="18" y2="18"/><line x1="46" y1="46" x2="52" y2="52"/>'
      + '<line x1="52" y1="12" x2="46" y2="18"/><line x1="18" y1="46" x2="12" y2="52"/></g>'
      + '<circle cx="32" cy="32" r="12" fill="#ffd400"/></svg>';
    var cloud = '<svg viewBox="0 0 64 64"><g class="wx-cloud" fill="#fff">'
      + '<circle cx="24" cy="38" r="12"/><circle cx="40" cy="32" r="15"/>'
      + '<rect x="14" y="36" width="38" height="14" rx="7"/></g></svg>';
    var moon = '<svg viewBox="0 0 64 64"><path d="M42 8a24 24 0 1 0 14 34A27 27 0 0 1 42 8z" fill="#ffd400"/></svg>';
    if (kind === "moon") return moon;
    if (kind === "partly-night") return '<div class="wx-mini-sun">' + moon + '</div>' + cloud;
    if (kind === "sun") return sun;
    if (kind === "partly") return '<div class="wx-mini-sun">' + sun + '</div>' + cloud;
    if (kind === "cloud" || kind === "fog") return cloud;
    var drops = kind === "snow"
      ? '<g fill="#fff"><circle class="wx-drop d1" cx="22" cy="54" r="3"/><circle class="wx-drop d2" cx="34" cy="54" r="3"/><circle class="wx-drop d3" cx="46" cy="54" r="3"/></g>'
      : kind === "storm"
      ? '<polygon class="wx-bolt" points="34,44 24,60 33,60 28,64 44,50 35,50 40,44" fill="#ffd400"/>'
      : '<g stroke="#9fdcff" stroke-width="4" stroke-linecap="round"><line class="wx-drop d1" x1="22" y1="52" x2="19" y2="60"/><line class="wx-drop d2" x1="34" y1="52" x2="31" y2="60"/><line class="wx-drop d3" x1="46" y1="52" x2="43" y2="60"/></g>';
    return '<svg viewBox="0 0 64 64"><g class="wx-cloud" fill="#fff">'
      + '<circle cx="24" cy="34" r="11"/><circle cx="40" cy="28" r="14"/>'
      + '<rect x="14" y="32" width="38" height="13" rx="6"/></g>' + drops + '</svg>';
  }
  function loadWeather() {
    var s = state.settings;
    var url = "https://api.open-meteo.com/v1/forecast?latitude=" + encodeURIComponent(s.latitude)
      + "&longitude=" + encodeURIComponent(s.longitude)
      + "&current=temperature_2m,weather_code,is_day&daily=temperature_2m_max,temperature_2m_min&timezone=auto";
    fetch(url).then(function (r) { return r.json(); }).then(function (d) {
      el.temp.textContent = Math.round(d.current.temperature_2m) + "°C";
      var wc = d.current.weather_code;
      var night = d.current.is_day === 0;
      var wx = wc === 0 ? (night ? "moon" : "sun") : wc <= 2 ? (night ? "partly-night" : "partly") : wc === 3 ? "cloud"
        : (wc === 45 || wc === 48) ? "fog"
        : (wc >= 71 && wc <= 77) || wc === 85 || wc === 86 ? "snow"
        : wc >= 95 ? "storm" : "rain";
      el.weatherIcon.className = "wx wx-" + wx;
      el.weatherIcon.innerHTML = wxIcon(wx);
      el.weatherText.innerHTML = (weatherCodes[d.current.weather_code] || "Météo")
        + "<br><span style=\"white-space:nowrap\">Min " + Math.round(d.daily.temperature_2m_min[0]) + "° / Max " + Math.round(d.daily.temperature_2m_max[0]) + "°</span>";
    }).catch(function () { el.weatherText.textContent = "Météo indisponible"; });
  }

  function loadNews() {
    fetch("data/news.json?v=" + Math.floor(Date.now() / 600000))
      .then(function (r) { return r.json(); })
      .then(function (d) { articles = d.articles || d || []; currentIndex = -1; renderSlide(); })
      .catch(function () {
        if (!articles.length) articles = [{ category: "it", title: "Actualités momentanément indisponibles", summary: "Vérifie la connexion ou relance la mise à jour des flux.", source: "Système", image: "" }];
        renderSlide();
      });
  }

  SignageStore.subscribe(applyState);
  renderSettings(); renderMessage(); loadNews(); loadWeather(); tickClock();
  setInterval(tickClock, 1000);
  setInterval(loadWeather, 30 * 60 * 1000);
  setInterval(loadNews, 10 * 60 * 1000);
  setInterval(function () { SignageStore.pullRemote(); }, 2000);
  // Secours synchro : certains navigateurs TV ne livrent ni l'événement
  // storage ni BroadcastChannel entre onglets. On relit l'état local
  // toutes les 2 secondes et on applique s'il a changé.
  setInterval(function () {
    var fresh = SignageStore.load();
    if ((fresh.updatedAt || 0) !== (state.updatedAt || 0)) applyState(fresh);
  }, 2000);
  if (!preview) setInterval(function () { SignageStore.heartbeat(screenId, currentTitle); }, 10000);
  // Auto-actualisation anti-cache toutes les 3 heures.
  if (!preview) setTimeout(function () { location.replace(freshUrl()); }, 3 * 60 * 60 * 1000);
  SignageStore.pullRemote();
})();
