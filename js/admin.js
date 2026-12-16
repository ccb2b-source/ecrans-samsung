(function () {
  var state = SignageStore.load();
  function $(id) { return document.getElementById(id); }
  function toast(text) {
    var t = $("toast"); t.textContent = text; t.classList.add("show");
    setTimeout(function () { t.classList.remove("show"); }, 2600);
  }
  function save(msg, reloadAll) {
    // Après chaque modification du dashboard, les écrans rechargent
    // toute la page en anti-cache (demande d'Ayoub), sauf commande
    // ciblée sur un seul écran.
    state.commands = state.commands || {};
    if (reloadAll !== false) state.commands.reloadAll = Date.now();
    var logged = !!sessionStorage.getItem("signage_access_token");
    SignageStore.save(state).then(function (res) {
      if (!msg) return;
      if (!SignageStore.supabaseConfigured()) toast(msg + " (local)");
      else if (!logged) toast("Non connecté : changement local uniquement, écrans non mis à jour");
      else if (res && res.remoteOk) toast(msg);
      else toast("Échec d'envoi Supabase : changement local uniquement");
    });
    render();
  }


  // --- Verrouillage dashboard : connexion Supabase obligatoire ---
  function lockState() {
    try { return JSON.parse(localStorage.getItem("signage_login_lock") || "{}"); } catch (e) { return {}; }
  }
  function saveLock(st) { localStorage.setItem("signage_login_lock", JSON.stringify(st)); }
  function lockRemaining() {
    var st = lockState();
    return Math.max(0, (st.lockUntil || 0) - Date.now());
  }
  function renderLock() {
    var ms = lockRemaining(), el = $("lockMsg");
    if (!el) return;
    if (ms > 0) {
      var min = Math.ceil(ms / 60000);
      el.textContent = "Accès bloqué après trop de tentatives. Réessaie dans " + min + " min.";
      $("login").disabled = true;
    } else {
      el.textContent = "";
      $("login").disabled = !SignageStore.supabaseConfigured();
    }
  }
  function registerFail() {
    var st = lockState();
    st.fails = (st.fails || 0) + 1;
    if (st.fails >= 5) {
      st.level = (st.level || 0) + 1;
      st.lockUntil = Date.now() + st.level * 5 * 60 * 1000;
      st.fails = 0;
    }
    saveLock(st); renderLock();
  }
  function unlock() {
    document.body.classList.remove("locked");
    localStorage.removeItem("signage_login_lock");
  }
  function lock() { document.body.classList.add("locked"); renderLock(); }
  function verifySession() {
    var token = sessionStorage.getItem("signage_access_token");
    var c = window.SIGNAGE_CONFIG;
    if (!token || !c || !c.supabaseUrl) { lock(); return; }
    fetch(c.supabaseUrl + "/auth/v1/user", {
      headers: { "apikey": c.supabaseAnonKey, "Authorization": "Bearer " + token }
    }).then(function (r) {
      if (r.ok) { unlock(); render(); }
      else {
        sessionStorage.removeItem("signage_access_token");
        sessionStorage.removeItem("signage_refresh_token");
        lock(); renderSupabaseStatus();
      }
    }).catch(function () { lock(); });
  }

  function supabaseSession() {
    var token = sessionStorage.getItem("signage_access_token");
    if (!token) return null;
    try {
      var payload = JSON.parse(atob(token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/")));
      if (payload.exp && payload.exp * 1000 <= Date.now()) {
        sessionStorage.removeItem("signage_access_token");
        sessionStorage.removeItem("signage_admin_email");
        return null;
      }
      return { email: payload.email || sessionStorage.getItem("signage_admin_email") || "" };
    } catch (e) { return { email: sessionStorage.getItem("signage_admin_email") || "" }; }
  }
  function renderSupabaseStatus() {
    var configured = SignageStore.supabaseConfigured();
    var session = configured ? supabaseSession() : null;
    var text, cls;
    if (!configured) { text = "● Supabase : non configuré"; cls = "status-pill off"; }
    else if (session) { text = "● Supabase : connecté" + (session.email ? " (" + session.email + ")" : ""); cls = "status-pill ok"; }
    else { text = "● Supabase : non connecté — les changements restent sur cet appareil"; cls = "status-pill off"; }
    ["supabaseStatus", "supabaseStatusCard"].forEach(function (id) {
      var el = $(id); if (el) { el.textContent = text; el.className = cls; }
    });
    return !!session;
  }
  function render() {
    var configured = SignageStore.supabaseConfigured();
    var logged = renderSupabaseStatus();
    $("modeLabel").textContent = configured
      ? (logged ? "Mode Supabase connecté — les changements partent vers les écrans." : "Supabase configuré — connecte-toi pour envoyer vers les écrans.")
      : "Mode démo local — les changements n’apparaissent que sur les écrans ouverts dans CE navigateur. Pour piloter les Samsung depuis ton téléphone, il faut brancher Supabase.";
    $("supabaseHelp").textContent = configured
      ? "Utilise le compte admin créé dans Supabase Auth."
      : "Non configuré : remplis js/config.js après avoir exécuté supabase/schema.sql. Voir README.md.";
    $("login").disabled = !configured;

    var s = state.settings;
    function setVal(id, v) { var el = $(id); if (document.activeElement !== el) el.value = v; }
    setVal("brand", s.brand || ""); setVal("city", s.city || "");
    setVal("latitude", s.latitude); setVal("longitude", s.longitude);
    setVal("slideSeconds", s.slideSeconds); setVal("ticker", s.ticker || "");
    $("catIt").checked = s.categories.it !== false;
    $("catIa").checked = s.categories.ia !== false;
    $("catAuto").checked = s.categories.auto !== false;

    var m = state.message;
    $("activeMsg").textContent = m && Date.now() <= (m.endsAt || 0)
      ? "Message actif jusqu’à " + new Date(m.endsAt).toLocaleTimeString("fr-FR") + " : « " + m.text + " »"
      : "Aucun message actif.";

    var box = $("slides"); box.innerHTML = "";
    (state.slides || []).forEach(function (slide) {
      var div = document.createElement("div"); div.className = "slideitem";
      var left = document.createElement("div");
      var title = document.createElement("strong"); title.textContent = slide.title;
      var text = document.createElement("div"); text.className = "muted"; text.textContent = slide.text;
      left.appendChild(title); left.appendChild(text);
      var actions = document.createElement("div"); actions.className = "row";
      var toggle = document.createElement("button"); toggle.className = "btn secondary";
      toggle.textContent = slide.active ? "Masquer" : "Afficher";
      toggle.onclick = function () { slide.active = !slide.active; save("Annonce mise à jour"); };
      var del = document.createElement("button"); del.className = "btn danger"; del.textContent = "Supprimer";
      del.onclick = function () {
        state.slides = state.slides.filter(function (x) { return x.id !== slide.id; });
        save("Annonce supprimée");
      };
      actions.appendChild(toggle); actions.appendChild(del);
      div.appendChild(left); div.appendChild(actions); box.appendChild(div);
    });
    renderScreens(SignageStore.loadScreens());
  }

  function renderScreens(screens) {
    var box = $("screens"); box.innerHTML = "";
    [1,2,3,4].forEach(function (id) {
      var info = screens[id] || {};
      var online = info.lastSeen && (Date.now() - info.lastSeen < 35000);
      var div = document.createElement("div"); div.className = "screenbox";
      var h = document.createElement("strong"); h.textContent = ["Écran P0","Écran P1","Écran P2","Bureau IT"][Number(id)-1] || "Écran " + id;
      var status = document.createElement("div"); status.className = online ? "ok" : "off";
      status.textContent = online ? "● En ligne" : "● Hors ligne";
      var detail = document.createElement("div"); detail.className = "muted";
      detail.textContent = info.lastSeen
        ? "Vu à " + new Date(info.lastSeen).toLocaleTimeString("fr-FR") + (info.current ? " — " + info.current : "")
        : "Jamais connecté";
      var link = document.createElement("a");
      link.href = "display.html?screen=" + id; link.target = "_blank"; link.textContent = "Ouvrir";
      var btn = document.createElement("button"); btn.className = "btn secondary"; btn.textContent = "Actualiser";
      btn.style.marginLeft = "10px";
      btn.onclick = function () {
        state.commands.reload = state.commands.reload || {};
        state.commands.reload[id] = Date.now();
        save("Actualisation envoyée à l’écran " + id, false);
      };
      div.appendChild(h); div.appendChild(status); div.appendChild(detail);
      div.appendChild(document.createElement("br")); div.appendChild(link); div.appendChild(btn);
      box.appendChild(div);
    });
  }

  $("sendMsg").onclick = function () {
    var text = $("msgText").value.trim();
    if (!text) { toast("Écris d’abord le message"); return; }
    var duration = Number($("msgDuration").value) * 1000;
    state.message = {
      id: String(Date.now()), text: text, mode: $("msgMode").value,
      target: $("msgTarget").value, startsAt: Date.now(), endsAt: Date.now() + duration
    };
    save("Message envoyé");
  };
  $("clearMsg").onclick = function () { state.message = null; save("Message retiré"); };
  $("reloadAll").onclick = function () {
    state.commands.reloadAll = Date.now();
    save("Actualisation envoyée aux 4 écrans", false);
  };
  $("clearCache").onclick = function () {
    state.commands.clearCache = Date.now();
    save("Cache vidé : les écrans rechargent la dernière version", false);
  };
  $("saveSettings").onclick = function () {
    state.settings.brand = $("brand").value.trim() || "Info Écrans";
    state.settings.city = $("city").value.trim();
    state.settings.latitude = Number($("latitude").value);
    state.settings.longitude = Number($("longitude").value);
    state.settings.slideSeconds = Math.max(5, Number($("slideSeconds").value) || 15);
    state.settings.ticker = $("ticker").value;
    state.settings.categories = { it: $("catIt").checked, ia: $("catIa").checked, auto: $("catAuto").checked };
    save("Réglages enregistrés");
  };
  $("addSlide").onclick = function () {
    var title = $("slideTitle").value.trim(), text = $("slideText").value.trim();
    if (!title) { toast("Donne un titre à l’annonce"); return; }
    var slide = { id: String(Date.now()), title: title, text: text, image: $("slideImage").value.trim(), active: true };
    state.slides.push(slide);
    // Affichage immédiat sur les écrans, puis retour à la rotation.
    state.prioritySlide = { id: slide.id, until: Date.now() + Math.max(10, Number(state.settings.slideSeconds) || 15) * 1000 };
    $("slideTitle").value = ""; $("slideText").value = ""; $("slideImage").value = "";
    save("Annonce ajoutée");
  };
  $("login").onclick = function () {
    if (lockRemaining() > 0) { renderLock(); return; }
    var c = window.SIGNAGE_CONFIG;
    fetch(c.supabaseUrl + "/auth/v1/token?grant_type=password", {
      method: "POST",
      headers: { "apikey": c.supabaseAnonKey, "Content-Type": "application/json" },
      body: JSON.stringify({ email: $("email").value, password: $("password").value })
    }).then(function (r) { return r.json().then(function (d) { return { ok: r.ok, d: d }; }); })
      .then(function (res) {
        if (!res.ok || !res.d.access_token) { registerFail(); toast("Connexion refusée"); return; }
        sessionStorage.setItem("signage_access_token", res.d.access_token);
        if (res.d.refresh_token) sessionStorage.setItem("signage_refresh_token", res.d.refresh_token);
        sessionStorage.setItem("signage_admin_email", $("email").value.trim());
        // Récupérer l'état distant, ne jamais l'écraser avec un état local obsolète.
        unlock(); SignageStore.pullRemote().then(function () { toast("Connecté à Supabase"); render(); });
      }).catch(function () { toast("Erreur de connexion"); });
  };
  $("logout").onclick = function () {
    sessionStorage.removeItem("signage_access_token"); sessionStorage.removeItem("signage_refresh_token"); sessionStorage.removeItem("signage_admin_email"); toast("Déconnecté"); lock(); renderSupabaseStatus();
  };

  function refreshSession() {
    var rt = sessionStorage.getItem("signage_refresh_token");
    var c = window.SIGNAGE_CONFIG;
    if (!rt || !c || !c.supabaseUrl) return;
    fetch(c.supabaseUrl + "/auth/v1/token?grant_type=refresh_token", {
      method: "POST",
      headers: { "apikey": c.supabaseAnonKey, "Content-Type": "application/json" },
      body: JSON.stringify({ refresh_token: rt })
    }).then(function (r) { return r.ok ? r.json() : null; }).then(function (d) {
      if (d && d.access_token) {
        sessionStorage.setItem("signage_access_token", d.access_token);
        if (d.refresh_token) sessionStorage.setItem("signage_refresh_token", d.refresh_token);
      }
      renderSupabaseStatus();
    }).catch(function () {});
  }
  setInterval(refreshSession, 30 * 60 * 1000);
  setInterval(renderSupabaseStatus, 15000);
  SignageStore.subscribe(function (next) { state = next; render(); });
  window.addEventListener("storage", function () { renderScreens(SignageStore.loadScreens()); });
  setInterval(function () {
    SignageStore.pullScreensRemote().then(function (screens) {
      if (screens) renderScreens(screens); else renderScreens(SignageStore.loadScreens());
    });
  }, 10000);
  render(); renderLock(); setInterval(renderLock, 15000);
  verifySession();
  SignageStore.pullRemote();
})();
