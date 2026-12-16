(function () {
  var STATE_KEY = "signage_state_v1";
  var SCREENS_KEY = "signage_screens_v1";
  var channel = ("BroadcastChannel" in window) ? new BroadcastChannel("signage") : null;
  var listeners = [];

  function defaultState() {
    return {
      settings: {
        brand: "AVL InfoWall",
        city: "Sala Al Jadida — Technopolis",
        latitude: 33.99102,
        longitude: -6.73368,
        slideSeconds: 15,
        ticker: "Bienvenue — Actualité IT, intelligence artificielle et mobilité en continu",
        categories: { it: true, ia: true, auto: true }
      },
      message: null,
      slides: [
        { id: "welcome", title: "Bienvenue", text: "Diffusion synchronisée sur les 4 écrans Samsung.", active: true }
      ],
      commands: { reloadAll: 0, reload: {} },
      updatedAt: Date.now()
    };
  }

  function normalize(parsed) {
    var base = defaultState();
    if (!parsed || typeof parsed !== "object") return base;
    parsed.settings = Object.assign(base.settings, parsed.settings || {});
    parsed.settings.categories = Object.assign(base.settings.categories, parsed.settings.categories || {});
    if (!Array.isArray(parsed.slides)) parsed.slides = base.slides;
    parsed.commands = parsed.commands || { reloadAll: 0, reload: {} };
    if (!parsed.commands.reload) parsed.commands.reload = {};
    return parsed;
  }
  function load() {
    try {
      var raw = localStorage.getItem(STATE_KEY);
      if (!raw) return defaultState();
      return normalize(JSON.parse(raw));
    } catch (e) { return defaultState(); }
  }

  function notify(state) { listeners.forEach(function (fn) { fn(state); }); }

  function save(state, remote) {
    state.updatedAt = Date.now();
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
    if (channel) channel.postMessage({ type: "state", state: state });
    notify(state);
    if (!remote) return pushRemote(state).then(function (ok) { return { state: state, remoteOk: ok }; });
    return Promise.resolve({ state: state, remoteOk: true });
  }

  function subscribe(fn) {
    listeners.push(fn);
    window.addEventListener("storage", function (e) {
      if (e.key === STATE_KEY) fn(load());
    });
    if (channel) channel.onmessage = function (e) {
      if (e.data && e.data.type === "state") fn(normalize(e.data.state));
    };
  }

  function supabaseConfigured() {
    var c = window.SIGNAGE_CONFIG || {};
    return !!(c.supabaseUrl && c.supabaseAnonKey);
  }

  function headers(extra) {
    var c = window.SIGNAGE_CONFIG;
    var token = sessionStorage.getItem("signage_access_token") || c.supabaseAnonKey;
    var h = {
      "apikey": c.supabaseAnonKey,
      "Content-Type": "application/json"
    };
    // La clé publishable n'est PAS un jeton Bearer : l'envoyer en
    // Authorization donne HTTP 401 sur les écrans non connectés (TV).
    // Seul un vrai jeton de session admin va en Authorization.
    if (token && token.indexOf("eyJ") === 0) h["Authorization"] = "Bearer " + token;
    return Object.assign(h, extra || {});
  }

  window.__signageDiag = { sync: "en attente", at: 0, error: "" };
  function xhr(method, url, hdrs, body) {
    return new Promise(function (resolve, reject) {
      var x = new XMLHttpRequest();
      x.open(method, url, true);
      Object.keys(hdrs || {}).forEach(function (k) { x.setRequestHeader(k, hdrs[k]); });
      x.onreadystatechange = function () {
        if (x.readyState !== 4) return;
        if (x.status >= 200 && x.status < 300) {
          var data = null;
          try { data = x.responseText ? JSON.parse(x.responseText) : null; } catch (e) {}
          resolve({ ok: true, status: x.status, data: data });
        } else reject(new Error("HTTP " + x.status));
      };
      x.onerror = function () { reject(new Error("réseau")); };
      x.ontimeout = function () { reject(new Error("timeout")); };
      x.timeout = 10000;
      x.send(body || null);
    });
  }

  function pushRemote(state) {
    if (!supabaseConfigured()) return Promise.resolve(false);
    if (!sessionStorage.getItem("signage_access_token")) return Promise.resolve(false);
    var c = window.SIGNAGE_CONFIG;
    return fetch(c.supabaseUrl + "/rest/v1/signage_state?id=eq.1", {
      method: "PATCH",
      headers: headers({ "Prefer": "return=minimal" }),
      body: JSON.stringify({ data: state, updated_at: new Date().toISOString() })
    }).then(function (r) { return r.ok; }).catch(function () { return false; });
  }

  function pullRemote() {
    if (!supabaseConfigured()) { window.__signageDiag.sync = "non configuré"; return Promise.resolve(null); }
    var c = window.SIGNAGE_CONFIG;
    return xhr("GET", c.supabaseUrl + "/rest/v1/signage_state?id=eq.1&select=data", headers())
      .then(function (res) {
        window.__signageDiag.sync = "OK";
        window.__signageDiag.at = Date.now();
        window.__signageDiag.error = "";
        var rows = res.data;
        if (!rows || !rows[0] || !rows[0].data) return null;
        var remote = normalize(rows[0].data);
        var seen = localStorage.getItem("signage_remote_seen");
        if (String(remote.updatedAt || 0) !== seen || !localStorage.getItem(STATE_KEY)) {
          localStorage.setItem("signage_remote_seen", String(remote.updatedAt || 0));
          localStorage.setItem(STATE_KEY, JSON.stringify(remote));
          notify(remote);
          return remote;
        }
        return null;
      }).catch(function (e) {
        window.__signageDiag.sync = "échec";
        window.__signageDiag.error = e.message || "erreur";
        window.__signageDiag.at = Date.now();
        return null;
      });
  }

  function heartbeat(screenId, currentTitle) {
    var screens = loadScreens();
    screens[screenId] = screens[screenId] || {};
    screens[screenId].lastSeen = Date.now();
    screens[screenId].current = currentTitle || "";
    localStorage.setItem(SCREENS_KEY, JSON.stringify(screens));
    if (channel) channel.postMessage({ type: "screens" });
    if (supabaseConfigured()) {
      var c = window.SIGNAGE_CONFIG;
      xhr("POST", c.supabaseUrl + "/rest/v1/signage_screens",
        headers({ "Prefer": "resolution=merge-duplicates,return=minimal" }),
        JSON.stringify({ id: Number(screenId), current: currentTitle || "" })
      ).catch(function () {});
    }
  }

  function loadScreens() {
    try { return JSON.parse(localStorage.getItem(SCREENS_KEY) || "{}"); }
    catch (e) { return {}; }
  }

  function pullScreensRemote() {
    if (!supabaseConfigured()) return Promise.resolve(null);
    var c = window.SIGNAGE_CONFIG;
    return fetch(c.supabaseUrl + "/rest/v1/signage_screens?select=*&order=id.asc", { headers: headers() })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (rows) {
        if (!rows) return null;
        var screens = {};
        rows.forEach(function (row) {
          screens[row.id] = { lastSeen: new Date(row.last_seen).getTime(), current: row.current || "" };
        });
        return screens;
      }).catch(function () { return null; });
  }

  window.SignageStore = {
    load: load, save: save, subscribe: subscribe, heartbeat: heartbeat,
    loadScreens: loadScreens, pullRemote: pullRemote, pullScreensRemote: pullScreensRemote,
    supabaseConfigured: supabaseConfigured, defaultState: defaultState, normalize: normalize
  };
})();
