// morse-board core: two-key Morse decoder, shortcuts, speech helper.
// UMD: works as module.exports in Node and as window.Morse in a browser.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.Morse = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";

  // ITU-R M.1677-1 characters (subset used here).
  const CODE = Object.freeze({
    A: ".-", B: "-...", C: "-.-.", D: "-..", E: ".", F: "..-.", G: "--.", H: "....",
    I: "..", J: ".---", K: "-.-", L: ".-..", M: "--", N: "-.", O: "---", P: ".--.",
    Q: "--.-", R: ".-.", S: "...", T: "-", U: "..-", V: "...-", W: ".--", X: "-..-",
    Y: "-.--", Z: "--..",
    0: "-----", 1: ".----", 2: "..---", 3: "...--", 4: "....-", 5: ".....",
    6: "-....", 7: "--...", 8: "---..", 9: "----.",
    ".": ".-.-.-", ",": "--..--", ":": "---...", "?": "..--..", "'": ".----.",
    "-": "-....-", "/": "-..-.", "(": "-.--.", ")": "-.--.-", '"': ".-..-.",
    "=": "-...-", "+": ".-.-.", "@": ".--.-.",
  });
  const DECODE = {};
  for (const ch of Object.keys(CODE)) DECODE[CODE[ch]] = ch;
  Object.freeze(DECODE);

  // Command codes are not ITU characters.
  const COMMANDS = Object.freeze({
    "..--": "SPEAK", ".-.-": "CLEAR", "----": "UNDO_WORD", "---.": "NEWLINE",
  });
  const ERROR_CODE = "........";
  const MAX_ELEMENTS = 8;
  const HISTORY_MAX = 20;

  const DEFAULT_SETTINGS = Object.freeze({
    schema: 1, unitMs: 400, debounceMs: 60,
    dotKeys: Object.freeze(["Digit1", "ArrowLeft"]),
    dashKeys: Object.freeze(["Digit2", "ArrowRight"]),
    speechRate: 1.0, voice: "", autoSpeak: false,
  });

  function encode(text) {
    const unknown = [];
    const words = String(text).toUpperCase().split(/\s+/).filter(Boolean).map(function (w) {
      return Array.from(w).map(function (ch) {
        if (Object.prototype.hasOwnProperty.call(CODE, ch)) return CODE[ch];
        if (unknown.indexOf(ch) < 0) unknown.push(ch);
        return "#";
      }).join(" ");
    });
    return { code: words.join(" / "), unknown: unknown };
  }

  function unitFromWpm(wpm) { return 1200 / wpm; }

  function timing(unitMs) {
    return { unitMs: unitMs, letterGapMs: 3 * unitMs, wordGapMs: 7 * unitMs };
  }

  // Text to speak: lower case except a single "I"; newline becomes ". ".
  function speechText(text) {
    let s = String(text).toLowerCase();
    s = s.replace(/([.?!,])?[ \t]*\n[\s]*/g, function (m, p) { return p ? p + " " : ". "; });
    s = s.replace(/\bi\b/g, "I").replace(/\s+/g, " ").trim();
    return s;
  }

  // Returns false when no speech is possible.
  function speak(text, synth, opts) {
    if (!synth) return false;
    opts = opts || {};
    try {
      if (!String(text).trim()) return true;
      const U = opts.Utterance ||
        (typeof SpeechSynthesisUtterance !== "undefined" ? SpeechSynthesisUtterance : null);
      const u = U ? new U(text) : {};
      u.text = text;
      u.rate = opts.rate || 1;
      if (opts.voice && typeof opts.voice === "object") u.voice = opts.voice;
      synth.speak(u);
      return true;
    } catch (e) {
      return false;
    }
  }

  function inRange(v, lo, hi) { return typeof v === "number" && isFinite(v) && v >= lo && v <= hi; }

  function validateSettings(obj) {
    const findings = [];
    const add = function (rule, message, level) {
      findings.push({ rule: rule, level: level || "error", message: message });
    };
    if (!obj || typeof obj !== "object" || Array.isArray(obj)) {
      add("SET001", "Settings must be a JSON object with schema 1.");
      return { ok: false, findings: findings };
    }
    const s = Object.assign({}, DEFAULT_SETTINGS, obj);
    if (s.schema !== 1) add("SET001", "schema must be 1.");
    if (!Number.isInteger(s.unitMs) || !inRange(s.unitMs, 100, 2000)) add("SET002", "unitMs must be an integer from 100 to 2000.");
    if (!Number.isInteger(s.debounceMs) || !inRange(s.debounceMs, 0, 300)) add("SET003", "debounceMs must be an integer from 0 to 300.");
    const keyList = function (v) { return Array.isArray(v) && v.every(function (k) { return typeof k === "string" && k; }); };
    if (!keyList(s.dotKeys) || !keyList(s.dashKeys)) {
      add("SET005", "dotKeys and dashKeys must be lists of key codes.");
    } else {
      const both = s.dotKeys.filter(function (k) { return s.dashKeys.indexOf(k) >= 0; });
      if (both.length) add("SET004", "Key code in both lists: " + both.join(", ") + ".");
    }
    if (!inRange(s.speechRate, 0.5, 2.0)) add("SET005", "speechRate must be from 0.5 to 2.0.");
    if (typeof s.voice !== "string") add("SET005", "voice must be a string.");
    if (typeof s.autoSpeak !== "boolean") add("SET005", "autoSpeak must be true or false.");
    return { ok: !findings.some(function (f) { return f.level === "error"; }), findings: findings };
  }

  function validateShortcuts(obj) {
    const findings = [];
    const add = function (rule, message, level) {
      findings.push({ rule: rule, level: level || "error", message: message });
    };
    if (!obj || obj.schema !== 1 || !Array.isArray(obj.shortcuts)) {
      add("SHC005", "Shortcuts must be {\"schema\":1,\"shortcuts\":[...]}.");
      return { ok: false, findings: findings };
    }
    const seen = {};
    obj.shortcuts.forEach(function (sc, i) {
      const where = "Shortcut " + (i + 1) + ": ";
      const key = sc && sc.key;
      if (typeof key !== "string" || !/^[A-Z0-9]{1,6}$/.test(key)) {
        add("SHC001", where + "key must be 1 to 6 characters of A-Z and 0-9.");
      } else {
        const up = key.toUpperCase();
        if (seen[up]) add("SHC002", where + "duplicate key " + key + ".");
        seen[up] = true;
        if (key.length === 1) add("SHC004", where + "one-character key " + key + " replaces every single-letter word.", "warning");
      }
      const p = sc && sc.phrase;
      if (typeof p !== "string" || p.length < 1 || p.length > 200) add("SHC003", where + "phrase must be 1 to 200 characters.");
    });
    return { ok: !findings.some(function (f) { return f.level === "error"; }), findings: findings };
  }

  function shortcutMap(shortcuts) {
    const list = Array.isArray(shortcuts) ? shortcuts : (shortcuts && shortcuts.shortcuts) || [];
    const map = {};
    list.forEach(function (sc) {
      if (sc && typeof sc.key === "string" && typeof sc.phrase === "string") map[sc.key.toUpperCase()] = sc.phrase;
    });
    return map;
  }

  // All times come in as arguments. The decoder never reads a clock.
  function createDecoder(settings, shortcuts) {
    const s = Object.assign({}, DEFAULT_SETTINGS, settings);
    const tm = timing(s.unitMs);
    const map = shortcutMap(shortcuts);
    let text, history, letter, last, lastKey, pendingWord, needSpace, overflow, all, out;

    function reset() {
      text = ""; history = []; letter = ""; last = null; lastKey = null;
      pendingWord = false; needSpace = false; overflow = false; all = []; out = [];
    }
    reset();

    function emit(ev) { all.push(ev); out.push(ev); return ev; }
    function speakEvent(t) { emit({ type: "speak", t: t, text: speechText(text) }); }

    function addChar(ch, code, t) {
      if (needSpace && text && !/\s$/.test(text)) text += " ";
      needSpace = false;
      text += ch;
      pendingWord = true;
      emit({ type: "letter", t: t, char: ch, code: code });
      if (s.autoSpeak && (ch === "." || ch === "?")) speakEvent(t);
    }

    function endLetter(t) {
      const code = letter;
      letter = "";
      if (code === ERROR_CODE) {
        const removed = text.slice(-1);
        text = text.slice(0, -1);
        pendingWord = true;
        emit({ type: "delete", t: t, removed: removed });
      } else if (Object.prototype.hasOwnProperty.call(DECODE, code)) {
        addChar(DECODE[code], code, t);
      } else if (Object.prototype.hasOwnProperty.call(COMMANDS, code)) {
        command(COMMANDS[code], t);
      } else {
        emit({ type: "error", rule: "MRS010", t: t, code: code, message: "Unknown code " + code + "." });
      }
    }

    function command(name, t) {
      if (name === "SPEAK") {
        speakEvent(t);
      } else if (name === "CLEAR") {
        if (text) history.push(text);
        if (history.length > HISTORY_MAX) history = history.slice(-HISTORY_MAX);
        text = ""; needSpace = false; pendingWord = false;
        emit({ type: "clear", t: t });
      } else if (name === "UNDO_WORD") {
        needSpace = false;
        const before = text;
        text = text.replace(/ +$/, "");
        text = text.replace(/[^\s]*$/, "");
        pendingWord = false;
        emit({ type: "undo_word", t: t, removed: before.slice(text.length) });
      } else if (name === "NEWLINE") {
        text += "\n"; needSpace = false; pendingWord = false;
        emit({ type: "newline", t: t });
      }
    }

    function endWord(t) {
      pendingWord = false;
      if (!text || /\s$/.test(text)) return;
      emit({ type: "word", t: t });
      const m = text.match(/[^\s]+$/);
      const key = m && m[0].toUpperCase();
      if (key && Object.prototype.hasOwnProperty.call(map, key)) {
        text = text.slice(0, text.length - m[0].length) + map[key];
        emit({ type: "expand", t: t, key: key, phrase: map[key] });
        if (s.autoSpeak) speakEvent(t);
      }
      needSpace = true;
    }

    function advance(t) {
      if (last === null) return;
      const dt = t - last;
      if (overflow && dt >= tm.letterGapMs) overflow = false;
      if (letter && dt >= tm.letterGapMs) endLetter(t);
      if (pendingWord && !letter && dt >= tm.wordGapMs) endWord(t);
    }

    return {
      press: function (key, t) {
        if (key !== "dot" && key !== "dash") throw new Error("key must be dot or dash");
        out = [];
        advance(t);
        if (last !== null && key === lastKey && t - last < s.debounceMs) {
          emit({ type: "bounce", rule: "MRS001", t: t, key: key, dtMs: t - last });
          return out;
        }
        if (overflow) {
          // Ignore presses of a dropped letter until the next letter gap.
        } else if (letter.length >= MAX_ELEMENTS) {
          letter = ""; overflow = true;
          emit({ type: "error", rule: "MRS002", t: t, message: "Ninth element in one letter; letter dropped." });
        } else {
          letter += key === "dot" ? "." : "-";
        }
        last = t; lastKey = key;
        return out;
      },
      tick: function (t) { out = []; advance(t); return out; },
      text: function () { return text; },
      letter: function () { return letter; },
      history: function () { return history.slice(); },
      events: function () { return all.slice(); },
      reset: reset,
    };
  }

  // Run a press log. Stops at the first bad entry (MRS020).
  function replay(log, settings, shortcuts) {
    const fail = function (dec, rule, message, t) {
      const ev = { type: "error", rule: rule, t: t || 0, message: message };
      const events = dec ? dec.events() : [];
      events.push(ev);
      return {
        text: dec ? dec.text() : "", events: events,
        spoken: events.filter(function (e) { return e.type === "speak"; }).map(function (e) { return e.text; }),
        error: { rule: rule, message: message },
      };
    };
    if (!log || log.schema !== 1 || !Array.isArray(log.presses)) {
      return fail(null, "LOG001", "Press log must be {\"schema\":1,\"presses\":[...]}.");
    }
    const merged = Object.assign({}, settings);
    if (Number.isInteger(log.unitMs)) merged.unitMs = log.unitMs;
    const dec = createDecoder(merged, shortcuts);
    let prev = -Infinity;
    for (let i = 0; i < log.presses.length; i++) {
      const p = log.presses[i];
      const kind = Array.isArray(p) ? p[0] : null;
      const t = Array.isArray(p) ? p[1] : NaN;
      if (kind !== "dot" && kind !== "dash" && kind !== "tick") return fail(dec, "MRS020", "Entry " + i + ": key must be dot, dash, or tick.", t);
      if (typeof t !== "number" || !isFinite(t) || t < prev) return fail(dec, "MRS020", "Entry " + i + ": time decreases or is not a number.", t);
      prev = t;
      if (kind === "tick") dec.tick(t); else dec.press(kind, t);
    }
    const events = dec.events();
    return {
      text: dec.text(), events: events,
      spoken: events.filter(function (e) { return e.type === "speak"; }).map(function (e) { return e.text; }),
      error: null,
    };
  }

  return {
    CODE: CODE, DECODE: DECODE, COMMANDS: COMMANDS, ERROR_CODE: ERROR_CODE,
    DEFAULT_SETTINGS: DEFAULT_SETTINGS,
    encode: encode, unitFromWpm: unitFromWpm, timing: timing,
    createDecoder: createDecoder, validateSettings: validateSettings,
    validateShortcuts: validateShortcuts, speechText: speechText, speak: speak, replay: replay,
  };
});
