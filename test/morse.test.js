const test = require("node:test");
const assert = require("node:assert");
const fs = require("fs");
const path = require("path");
const { spawnSync } = require("child_process");
const Morse = require("../src/morse.js");
const defaults = require("../src/shortcuts-default.js");

const root = path.join(__dirname, "..");
const sample = (n) => JSON.parse(fs.readFileSync(path.join(root, "samples", n), "utf8"));
const { CODE, DECODE, COMMANDS } = Morse;

// Send a code string ("." "-", letters split by " ", words by " / ").
function send(dec, code, t0 = 0) {
  let t = t0, first = true, gap = 1300;
  for (const tok of code.split(" ")) {
    if (tok === "/") { gap = 2900; continue; }
    if (!first) t += gap;
    gap = 1300; first = false;
    for (const c of tok) { dec.press(c === "." ? "dot" : "dash", t); t += 200; }
    t -= 200;
  }
  return t;
}
const mk = (settings, sc) => Morse.createDecoder(Object.assign({ unitMs: 400, debounceMs: 60 }, settings), sc || defaults);
const finish = (dec, t) => dec.tick(t + 1200);
const units = (code) => {
  // Units for a code string with the 1-3-1-3-7 ratios.
  let u = 0;
  for (const tok of code.split(" ")) {
    if (tok === "/") { u += 7 - 3; continue; }
    if (u) u += 3;
    for (let i = 0; i < tok.length; i++) u += (tok[i] === "-" ? 3 : 1) + (i ? 1 : 0);
  }
  return u;
};

// table
test("26 letters present", () => { for (const c of "ABCDEFGHIJKLMNOPQRSTUVWXYZ") assert.ok(CODE[c], c); });
test("10 digits present", () => { for (const c of "0123456789") assert.ok(CODE[c], c); });
test("13 punctuation marks present", () => {
  const p = ".,:?'-/()\"=+@";
  assert.strictEqual(p.length, 13);
  for (const c of p) assert.ok(CODE[c], c);
  assert.strictEqual(Object.keys(CODE).length, 49);
});
test("sample codes match ITU table", () => {
  assert.strictEqual(CODE.A, ".-"); assert.strictEqual(CODE.R, ".-.");
  assert.strictEqual(CODE["0"], "-----"); assert.strictEqual(CODE["?"], "..--..");
  assert.strictEqual(CODE["@"], ".--.-.");
});
test("DECODE is the inverse of CODE", () => {
  for (const ch of Object.keys(CODE)) assert.strictEqual(DECODE[CODE[ch]], ch);
  assert.strictEqual(Object.keys(DECODE).length, Object.keys(CODE).length);
});
test("no code longer than 8 elements", () => {
  for (const c of Object.values(CODE)) assert.ok(c.length <= 8);
  assert.ok(Object.isFrozen(CODE));
});
test("commands and error signal do not clash with DECODE", () => {
  for (const c of Object.keys(COMMANDS)) assert.ok(!(c in DECODE), c);
  assert.ok(!(Morse.ERROR_CODE in DECODE));
});
test("encode SOS", () => { assert.deepStrictEqual(Morse.encode("SOS"), { code: "... --- ...", unknown: [] }); });
test("encode uses slash between words", () => { assert.strictEqual(Morse.encode("a  b").code, ".- / -..."); });
test("encode lists unknown characters", () => {
  const r = Morse.encode("A~B~$");
  assert.strictEqual(r.code, ".- # -... # #");
  assert.deepStrictEqual(r.unknown, ["~", "$"]);
});

// timing
test("timing(400)", () => {
  assert.deepStrictEqual(Morse.timing(400), { unitMs: 400, letterGapMs: 1200, wordGapMs: 2800 });
});
test("unitFromWpm(20) is 60", () => { assert.strictEqual(Morse.unitFromWpm(20), 60); });
test("unitFromWpm(5) is 240", () => { assert.strictEqual(Morse.unitFromWpm(5), 240); });
test("PARIS is 50 units with rule 1 ratios", () => {
  const code = Morse.encode("PARIS").code;
  assert.strictEqual(units(code) + 7, 50);
  const tm = Morse.timing(Morse.unitFromWpm(20));
  assert.strictEqual(tm.letterGapMs, 180);
  assert.strictEqual(tm.wordGapMs, 420);
  assert.strictEqual((units(code) + 7) * tm.unitMs, 3000);
});

// decoder
test("one letter ends on tick", () => {
  const d = mk(); const t = send(d, ".-");
  d.tick(t + 1199); assert.strictEqual(d.text(), "");
  const ev = d.tick(t + 1200);
  assert.strictEqual(d.text(), "A");
  assert.strictEqual(ev[0].type, "letter");
});
test("two letters", () => {
  const d = mk(); finish(d, send(d, ".- -..."));
  assert.strictEqual(d.text(), "AB");
});
test("word gap adds one space", () => {
  const d = mk(); const t = send(d, ".");
  const ev = d.tick(t + 2800);
  assert.ok(ev.some((e) => e.type === "word"));
  send(d, ".", t + 2900); finish(d, t + 2900);
  assert.strictEqual(d.text(), "E E");
});
test("no leading space", () => {
  const d = mk(); d.tick(100000);
  const t = send(d, ".", 100000); finish(d, t);
  assert.strictEqual(d.text(), "E");
});
test("no double space", () => {
  const d = mk(); const t = send(d, ".");
  d.tick(t + 2800); d.tick(t + 6000); d.tick(t + 9000);
  const t2 = send(d, ".", t + 10000); finish(d, t2);
  assert.strictEqual(d.text(), "E E");
});
test("letter ends on next press after the gap", () => {
  const d = mk(); d.press("dot", 0);
  const ev = d.press("dot", 1300);
  assert.strictEqual(ev[0].char, "E");
  assert.strictEqual(d.letter(), ".");
});
test("MRS001 bounce is ignored", () => {
  const d = mk(); d.press("dot", 0);
  const ev = d.press("dot", 30);
  assert.strictEqual(ev[0].rule, "MRS001");
  assert.strictEqual(d.letter(), ".");
  d.press("dot", 60); assert.strictEqual(d.letter(), "..");
});
test("different key inside debounce time is accepted", () => {
  const d = mk(); d.press("dot", 0); d.press("dash", 10);
  assert.strictEqual(d.letter(), ".-");
});
test("debounce 0 accepts all", () => {
  const d = mk({ debounceMs: 0 }); d.press("dot", 0); d.press("dot", 0);
  assert.strictEqual(d.letter(), "..");
});
test("MRS002 ninth element drops the letter", () => {
  const d = mk(); const evs = [];
  for (let i = 0; i < 9; i++) evs.push(...d.press("dot", i * 200));
  assert.strictEqual(evs.filter((e) => e.rule === "MRS002").length, 1);
  assert.strictEqual(d.letter(), "");
  d.press("dot", 9 * 200); assert.strictEqual(d.letter(), "");
  d.tick(100000); assert.strictEqual(d.text(), "");
});
test("MRS010 unknown code adds nothing", () => {
  const d = mk(); const t = send(d, "..-.-.");
  const ev = finish(d, t);
  assert.strictEqual(ev[0].rule, "MRS010");
  assert.strictEqual(ev[0].code, "..-.-.");
  assert.strictEqual(d.text(), "");
});
test("error signal deletes the last character", () => {
  const d = mk(); finish(d, send(d, ".- -... " + Morse.ERROR_CODE));
  assert.strictEqual(d.text(), "A");
});
test("error signal on empty text does nothing", () => {
  const d = mk(); finish(d, send(d, Morse.ERROR_CODE));
  assert.strictEqual(d.text(), "");
});
test("UNDO_WORD removes the last word and keeps the space", () => {
  const d = mk(); finish(d, send(d, ".... .. / - . ... - ----"));
  assert.strictEqual(d.text(), "HI ");
  finish(d, send(d, "----", 100000));
  assert.strictEqual(d.text(), "");
});
test("NEWLINE adds a line break", () => {
  const d = mk(); finish(d, send(d, ". ---. -"));
  assert.strictEqual(d.text(), "E\nT");
});
test("CLEAR moves text to history and keeps 20", () => {
  const d = mk(); let t = 0;
  for (let i = 0; i < 25; i++) { t = send(d, ". .-.-", t + 1300); }
  finish(d, t);
  assert.strictEqual(d.text(), "");
  assert.strictEqual(d.history().length, 20);
  assert.strictEqual(d.history()[0], "E");
});
test("decoder never reads a clock", () => {
  assert.ok(!/Date\.now|performance\.now/.test(fs.readFileSync(path.join(root, "src", "morse.js"), "utf8")));
});

// shortcuts
test("shortcut expands on word end", () => {
  const d = mk(); const t = send(d, Morse.encode("WTR").code);
  const ev = d.tick(t + 2800);
  assert.strictEqual(d.text(), "I would like some water, please.");
  assert.ok(ev.some((e) => e.type === "expand" && e.key === "WTR"));
});
test("shortcut match is case-insensitive", () => {
  const d = mk({}, { schema: 1, shortcuts: [{ key: "wtr", phrase: "Water." }] });
  d.tick(send(d, Morse.encode("WTR").code) + 2800);
  assert.strictEqual(d.text(), "Water.");
});
test("a phrase is not expanded twice", () => {
  const sc = { schema: 1, shortcuts: [{ key: "ONE", phrase: "TWO" }, { key: "TWO", phrase: "nope" }] };
  const d = mk({}, sc); const t = send(d, Morse.encode("ONE").code);
  d.tick(t + 2800); d.tick(t + 6000);
  assert.strictEqual(d.text(), "TWO");
});
test("unknown word is kept", () => {
  const d = mk(); d.tick(send(d, Morse.encode("XYZ").code) + 2800);
  assert.strictEqual(d.text(), "XYZ");
});
test("only a whole word expands", () => {
  const d = mk(); d.tick(send(d, Morse.encode("WTRS").code) + 2800);
  assert.strictEqual(d.text(), "WTRS");
});
test("SHC001 key format", () => {
  const r = Morse.validateShortcuts({ schema: 1, shortcuts: [{ key: "TOOLONGKEY", phrase: "x" }, { key: "a-b", phrase: "x" }] });
  assert.strictEqual(r.ok, false);
  assert.strictEqual(r.findings.filter((f) => f.rule === "SHC001").length, 2);
});
test("SHC002 duplicate key", () => {
  const r = Morse.validateShortcuts({ schema: 1, shortcuts: [{ key: "AB", phrase: "x" }, { key: "AB", phrase: "y" }] });
  assert.ok(r.findings.some((f) => f.rule === "SHC002"));
});
test("SHC003 phrase length and SHC004 warning", () => {
  const r = Morse.validateShortcuts({ schema: 1, shortcuts: [{ key: "A", phrase: "x" }, { key: "BB", phrase: "" }, { key: "CC", phrase: "x".repeat(201) }] });
  assert.strictEqual(r.findings.filter((f) => f.rule === "SHC003").length, 2);
  const w = r.findings.find((f) => f.rule === "SHC004");
  assert.strictEqual(w.level, "warning");
});
test("default shortcuts are valid and number 12", () => {
  const r = Morse.validateShortcuts(defaults);
  assert.ok(r.ok); assert.strictEqual(r.findings.length, 0);
  assert.strictEqual(defaults.shortcuts.length, 12);
});

// speech
test("speechText lower case keeps single I", () => {
  assert.strictEqual(Morse.speechText("I Would Like WATER, I AM"), "I would like water, I am");
});
test("speechText newline becomes a period and spaces collapse", () => {
  assert.strictEqual(Morse.speechText("HELLO\nWORLD   NOW "), "hello. world now");
  assert.strictEqual(Morse.speechText("Hi.\nYou"), "hi. you");
});
test("speak records one utterance with rate", () => {
  const spoken = [];
  class U { constructor(t) { this.text = t; } }
  const ok = Morse.speak("hello", { speak: (u) => spoken.push(u) }, { rate: 1.5, Utterance: U });
  assert.strictEqual(ok, true);
  assert.strictEqual(spoken.length, 1);
  assert.strictEqual(spoken[0].text, "hello");
  assert.strictEqual(spoken[0].rate, 1.5);
});
test("speak without synth returns false; a throwing synth returns false", () => {
  assert.strictEqual(Morse.speak("x", null), false);
  assert.strictEqual(Morse.speak("x", { speak() { throw new Error("no"); } }), false);
});
test("autoSpeak speaks after a question mark", () => {
  const d = mk({ autoSpeak: true }); const t = send(d, Morse.encode("OK?").code);
  const ev = finish(d, t);
  assert.ok(ev.some((e) => e.type === "speak" && e.text === "ok?"));
  const d2 = mk(); const t2 = send(d2, Morse.encode("OK?").code);
  assert.ok(!finish(d2, t2).some((e) => e.type === "speak"));
});
test("SPEAK command emits speechText", () => {
  const d = mk(); const t = send(d, Morse.encode("HI").code + " ..--");
  const ev = finish(d, t);
  assert.strictEqual(ev.find((e) => e.type === "speak").text, "hi");
});
test("autoSpeak speaks after a shortcut expansion", () => {
  const d = mk({ autoSpeak: true }); const t = send(d, "-- ---");
  d.tick(t + 2800);
  const d2 = mk({ autoSpeak: true }); const t2 = send(d2, Morse.encode("TY").code);
  assert.ok(d2.tick(t2 + 2800).some((e) => e.type === "speak" && e.text === "thank you."));
});

// settings and replay
test("settings: defaults are valid", () => {
  assert.ok(Morse.validateSettings(Morse.DEFAULT_SETTINGS).ok);
  assert.ok(Morse.validateSettings(sample("settings.json")).ok);
});
test("SET001 schema", () => {
  const r = Morse.validateSettings({ schema: 2 });
  assert.ok(r.findings.some((f) => f.rule === "SET001")); assert.strictEqual(r.ok, false);
});
test("SET002 unitMs range", () => {
  for (const v of [99, 2001, 400.5]) assert.ok(Morse.validateSettings({ schema: 1, unitMs: v }).findings.some((f) => f.rule === "SET002"), String(v));
});
test("SET003 debounceMs range", () => {
  for (const v of [-1, 301]) assert.ok(Morse.validateSettings({ schema: 1, debounceMs: v }).findings.some((f) => f.rule === "SET003"));
});
test("SET004 key in both lists", () => {
  const r = Morse.validateSettings({ schema: 1, dotKeys: ["KeyA"], dashKeys: ["KeyA"] });
  assert.ok(r.findings.some((f) => f.rule === "SET004"));
});
test("bad-settings sample gives SET002 and SET004", () => {
  const r = Morse.validateSettings(sample("bad-settings.json"));
  assert.deepStrictEqual(r.findings.map((f) => f.rule).sort(), ["SET002", "SET004"]);
});
test("every sample replays to its stated text", () => {
  const run = (n) => Morse.replay(sample(n), Morse.DEFAULT_SETTINGS, defaults);
  const h = run("hello.json");
  assert.strictEqual(h.text, "HELLO WORLD");
  assert.deepStrictEqual(h.spoken, ["hello world"]);
  assert.strictEqual(run("shortcut.json").text, "I would like some water, please.");
  assert.deepStrictEqual(run("shortcut.json").spoken, ["I would like some water, please."]);
  assert.strictEqual(run("edits.json").text, "HELP ");
});
test("defects sample reports MRS001, MRS002, MRS010", () => {
  const r = Morse.replay(sample("defects.json"), Morse.DEFAULT_SETTINGS, defaults);
  const rules = r.events.filter((e) => e.rule).map((e) => e.rule);
  assert.deepStrictEqual(rules, ["MRS001", "MRS002", "MRS010"]);
  assert.strictEqual(r.error, null);
});
test("MRS020 stops replay", () => {
  const r = Morse.replay(sample("bad-times.json"), Morse.DEFAULT_SETTINGS, defaults);
  assert.strictEqual(r.error.rule, "MRS020");
  const r2 = Morse.replay({ schema: 1, presses: [["dot", 0], ["wave", 5]] }, {}, defaults);
  assert.strictEqual(r2.error.rule, "MRS020");
});
test("replay rejects a bad log structure", () => {
  assert.ok(Morse.replay({ schema: 9 }, {}, defaults).error);
});

// demo exit codes
const demo = (...a) => spawnSync(process.execPath, [path.join(root, "demo.js"), ...a], { encoding: "utf8" });
test("demo exits 0 and prints four lines", () => {
  const r = demo();
  assert.strictEqual(r.status, 0);
  assert.strictEqual(r.stdout.trim().split("\n").length, 5);
  assert.ok(r.stdout.includes('spoken "hello world"'));
});
test("demo exits 1 for defects and names the rules", () => {
  const r = demo(path.join("samples", "defects.json").replace(/^/, root + path.sep));
  assert.strictEqual(r.status, 1);
  for (const k of ["MRS001", "MRS002", "MRS010"]) assert.ok(r.stdout.includes(k), k);
});
test("demo exits 2 for bad times and a missing file", () => {
  assert.strictEqual(demo(path.join(root, "samples", "bad-times.json")).status, 2);
  assert.strictEqual(demo(path.join(root, "samples", "none.json")).status, 2);
});

// page smoke
test("index.html makes no network reference and loads morse.js", () => {
  const html = fs.readFileSync(path.join(root, "index.html"), "utf8");
  for (const m of html.matchAll(/\b(?:src|href)\s*=\s*["']([^"']*)["']/g)) assert.ok(!/http/i.test(m[1]), m[1]);
  assert.ok(!/http/i.test(html));
  assert.ok(/src="src\/morse\.js"/.test(html));
});
