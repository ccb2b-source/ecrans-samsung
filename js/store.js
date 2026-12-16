(function () {
  var STATE_KEY = "signage_state_v1";
  var SCREENS_KEY = "signage_screens_v1";
  var channel = ("BroadcastChannel" in window) ? new BroadcastChannel("signage") : null;
  var listeners = [];

  function defaultState() {
    return {
      settings: {
        brand: "Info Écrans",
        city: "Rabat",
        latitude: 34.0209,
        longitude: -6.8416,
        slideSeconds: 15,
        ticker: "Bienvenue — Actualité IT, intelligence artificielle et automobile en continu",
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

  function load() {
    try {
      var raw = localStorage.getItem(STATE_KEY);
      if (!raw) return defaultState();
      var parsed = JSON.parse(raw);
      var base = defaultState();
      parsed.settings = Object.assign(base.settings, parsed.settings || {});
      parsed.settings.categories = Object.assign(base.settings.categories, (parsed.settings || {}).categories || {});
      parsed.slides = parsed.slides || [];
      parsed.commands = parsed.commands || { reloadAll: 0, reload: {} };
      return parsed;
    } catch (e) { return defaultState(); }
  }

  function notify(state) { listeners.forEach(function (fn) { fn(state); }); }

  function save(state, remote) {
    state.updatedAt = Date.now();
    localStorage.setItem(STATE_KEY, JSON.stringify(state));
    if (channel) channel.postMessage({ type: "state", state: state });
    notify(state);
    if (!remote) pushRemote(state);
    return state;
  }

  function subscribe(fn) {
    listeners.push(fn);
    window.addEventListener("storage", function (e) {
      if (e.key === STATE_KEY) fn(load());
    });
    if (channel) channel.onmessage = function (e) {
      if (e.data && e.data.type === "state") fn(e.data.state);
    };
  }

  function supabaseConfigured() {
    var c = window.SIGNAGE_CONFIG || {};
    return !!(c.supabaseUrl && c.supabaseAnonKey);
  }

  function headers(extra) {
    var c = window.SIGNAGE_CONFIG;
    var token = sessionStorage.getItem("signage_access_token") || c.supabaseAnonKey;
    return Object.assign({
      "apikey": c.supabaseAnonKey,
      "Authorization": "Bearer " + token,
      "Content-Type": "application/json"
    }, extra || {});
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
    if (!supabaseConfigured()) return Promise.resolve(null);
    var c = window.SIGNAGE_CONFIG;
    return fetch(c.supabaseUrl + "/rest/v1/signage_state?id=eq.1&select=data", { headers: headers() })
      .then(function (r) { return r.ok ? r.json() : null; })
      .then(function (rows) {
        if (!rows || !rows[0] || !rows[0].data) return null;
        var remote = rows[0].data;
        // Ne pas comparer avec l'horloge locale : si l'horloge de la TV
        // est décalée, la comparaison rejette toutes les mises à jour.
        // On applique dès que la version distante change.
        var seen = localStorage.getItem("signage_remote_seen");
        if (String(remote.updatedAt || 0) !== seen) {
          localStorage.setItem("signage_remote_seen", String(remote.updatedAt || 0));
          localStorage.setItem(STATE_KEY, JSON.stringify(remote));
          notify(remote);
          return remote;
        }
        return null;
      }).catch(function () { return null; });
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
      fetch(c.supabaseUrl + "/rest/v1/signage_screens", {
        method: "POST",
        headers: headers({ "Prefer": "resolution=merge-duplicates,return=minimal" }),
        body: JSON.stringify({ id: Number(screenId), current: currentTitle || "" })
      }).catch(function () {});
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
    supabaseConfigured: supabaseConfigured, defaultState: defaultState
  };
})();
