// Page wiring only. All decoding is in morse.js.
(function () {
  "use strict";
  var M = window.Morse;
  var $ = function (id) { return document.getElementById(id); };
  var SKEY = "morse-board.settings.v1", HKEY = "morse-board.shortcuts.v1";

  function store(key, val) {
    try { if (val === undefined) return JSON.parse(localStorage.getItem(key)); localStorage.setItem(key, JSON.stringify(val)); } catch (e) { /* storage not available */ }
    return null;
  }
  function copy(o) { return JSON.parse(JSON.stringify(o)); }

  var settings = copy(M.DEFAULT_SETTINGS);
  var shortcuts = copy(window.MorseShortcuts);
  var saved = store(SKEY);
  if (saved && M.validateSettings(saved).ok) settings = Object.assign(settings, saved);
  var savedSc = store(HKEY);
  if (savedSc && M.validateShortcuts(savedSc).ok) shortcuts = savedSc;

  var dec;
  var voices = [];
  var statusEl = $("status"), textEl = $("text");

  function setStatus(msg) { statusEl.textContent = msg; }

  function newDecoder() { dec = M.createDecoder(settings, shortcuts); render(); }

  function render() {
    var l = dec.letter().split("").map(function (c) { return c === "." ? "●" : "▬"; }).join(" ");
    $("letter").textContent = l || " ";
    textEl.textContent = dec.text();
  }

  function voiceObject() {
    return voices.filter(function (v) { return v.name === settings.voice; })[0] || null;
  }

  function doSpeak(text) {
    var synth = null;
    try { synth = window.speechSynthesis || null; } catch (e) { synth = null; }
    var ok = M.speak(text, synth, { rate: settings.speechRate, voice: voiceObject() });
    textEl.classList.toggle("big", !ok);
    if (!ok) setStatus("Speech is not available in this browser; show the screen.");
  }

  function handle(events) {
    events.forEach(function (e) {
      if (e.type === "speak") doSpeak(e.text);
      else if (e.type === "bounce") setStatus("Bounce ignored (MRS001).");
      else if (e.type === "error") setStatus(e.message + " (" + e.rule + ")");
      else if (e.type === "expand") setStatus("Shortcut " + e.key + " expanded.");
      else if (e.type === "letter") setStatus("Letter " + e.char);
    });
    render();
  }

  function press(kind, el) {
    handle(dec.press(kind, performance.now()));
    if (el) { el.classList.add("active"); setTimeout(function () { el.classList.remove("active"); }, 120); }
  }

  ["dot", "dash"].forEach(function (k) {
    $(k).addEventListener("pointerdown", function (ev) { ev.preventDefault(); press(k, $(k)); });
  });
  $("speak").addEventListener("click", function () { doSpeak(M.speechText(dec.text())); });
  $("clear").addEventListener("click", function () { dec.reset(); render(); setStatus("Cleared."); });

  document.addEventListener("keydown", function (ev) {
    if (ev.repeat) return;
    var tag = ev.target && ev.target.tagName;
    if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
    var kind = settings.dotKeys.indexOf(ev.code) >= 0 ? "dot" : settings.dashKeys.indexOf(ev.code) >= 0 ? "dash" : null;
    if (!kind) return;
    ev.preventDefault();
    press(kind, $(kind));
  });

  setInterval(function () { handle(dec.tick(performance.now())); }, 50);

  // Settings panel.
  function fillForm() {
    $("unit").value = settings.unitMs;
    $("wpm").value = Math.round(1200 / settings.unitMs);
    $("debounce").value = settings.debounceMs;
    $("dotkeys").value = settings.dotKeys.join(", ");
    $("dashkeys").value = settings.dashKeys.join(", ");
    $("rate").value = settings.speechRate;
    $("voice").value = settings.voice;
    $("auto").checked = settings.autoSpeak;
    $("shortcuts").value = JSON.stringify(shortcuts, null, 2);
  }
  function list(v) { return v.split(",").map(function (s) { return s.trim(); }).filter(Boolean); }
  function showFindings(r) {
    $("findings").textContent = r.findings.map(function (f) { return f.rule + " " + f.level + ": " + f.message; }).join("\n");
  }
  function readForm() {
    return {
      schema: 1, unitMs: Number($("unit").value), debounceMs: Number($("debounce").value),
      dotKeys: list($("dotkeys").value), dashKeys: list($("dashkeys").value),
      speechRate: Number($("rate").value), voice: $("voice").value, autoSpeak: $("auto").checked,
    };
  }
  function applySettings(obj) {
    var r = M.validateSettings(obj);
    showFindings(r);
    if (!r.ok) { setStatus("Settings not applied."); return; }
    settings = Object.assign({}, M.DEFAULT_SETTINGS, obj);
    store(SKEY, settings); fillForm(); newDecoder(); setStatus("Settings applied.");
  }
  function applyShortcuts(obj) {
    var r = M.validateShortcuts(obj);
    showFindings(r);
    if (!r.ok) { setStatus("Shortcuts not applied."); return; }
    shortcuts = obj; store(HKEY, shortcuts); fillForm(); newDecoder(); setStatus("Shortcuts applied.");
  }
  function download(name, obj) {
    var a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([JSON.stringify(obj, null, 2) + "\n"], { type: "application/json" }));
    a.download = name; a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); }, 1000);
  }
  function readFile(input, cb) {
    var f = input.files && input.files[0];
    if (!f) return;
    var rd = new FileReader();
    rd.onload = function () {
      try { cb(JSON.parse(rd.result)); } catch (e) { setStatus("That file is not valid JSON."); }
    };
    rd.readAsText(f);
    input.value = "";
  }
  $("wpm").addEventListener("change", function () {
    var w = Number($("wpm").value);
    if (w > 0) $("unit").value = Math.round(M.unitFromWpm(w));
  });
  $("apply").addEventListener("click", function () { applySettings(readForm()); });
  $("apply-shortcuts").addEventListener("click", function () {
    try { applyShortcuts(JSON.parse($("shortcuts").value)); } catch (e) { setStatus("Shortcuts are not valid JSON."); }
  });
  $("export-settings").addEventListener("click", function () { download("settings.json", readForm()); });
  $("export-shortcuts").addEventListener("click", function () { download("shortcuts.json", shortcuts); });
  $("import-settings").addEventListener("change", function () { readFile($("import-settings"), applySettings); });
  $("import-shortcuts").addEventListener("change", function () { readFile($("import-shortcuts"), applyShortcuts); });
  $("reset-defaults").addEventListener("click", function () {
    shortcuts = copy(window.MorseShortcuts); settings = copy(M.DEFAULT_SETTINGS);
    store(SKEY, settings); store(HKEY, shortcuts); fillForm(); newDecoder(); setStatus("Defaults restored.");
  });

  // Voices load late in some browsers.
  function loadVoices() {
    try {
      voices = window.speechSynthesis.getVoices();
      var sel = $("voice");
      sel.innerHTML = "";
      var d = document.createElement("option"); d.value = ""; d.textContent = "Default"; sel.appendChild(d);
      voices.forEach(function (v) {
        var o = document.createElement("option"); o.value = v.name; o.textContent = v.name + " (" + v.lang + ")"; sel.appendChild(o);
      });
      sel.value = settings.voice;
    } catch (e) { /* no speech in this browser */ }
  }
  try {
    if (window.speechSynthesis) { window.speechSynthesis.onvoiceschanged = loadVoices; loadVoices(); }
    else setStatus("Speech is not available in this browser; show the screen.");
  } catch (e) { setStatus("Speech is not available in this browser; show the screen."); }

  // Code chart.
  var chart = $("chart");
  Object.keys(M.CODE).forEach(function (ch) {
    var d = document.createElement("div"); d.textContent = ch + "  " + M.CODE[ch]; chart.appendChild(d);
  });

  fillForm();
  newDecoder();
})();
