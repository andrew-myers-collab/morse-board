// Write synthetic press logs and default files to samples/. No random numbers.
const fs = require("fs");
const path = require("path");
const Morse = require("../src/morse.js");
const defaults = require("../src/shortcuts-default.js");

const UNIT = 400, ELEM = 200, LETTER = 1300, WORD = 2900;
const out = path.join(__dirname, "..", "samples");
fs.mkdirSync(out, { recursive: true });

// Build a press list from a code string: letters split by " ", words by " / ".
function build(code, presses, t0) {
  let t = t0, first = presses.length === 0, gap = LETTER;
  for (const tok of code.split(" ")) {
    if (tok === "/") { gap = WORD; continue; }
    if (!first) t += gap;
    gap = LETTER; first = false;
    for (const c of tok) { presses.push([c === "." ? "dot" : "dash", t]); t += ELEM; }
    t -= ELEM;
  }
  return t;
}
function log(code) {
  const presses = [];
  const end = build(code, presses, 0);
  presses.push(["tick", end + LETTER]);
  return { schema: 1, unitMs: UNIT, presses: presses };
}
const enc = (s) => Morse.encode(s).code;
const SPEAK = "..--", UNDO = "----", ERR = Morse.ERROR_CODE;
const write = (name, obj) => fs.writeFileSync(path.join(out, name), JSON.stringify(obj, null, 2) + "\n");

write("hello.json", log(enc("HELLO WORLD") + " " + SPEAK));
write("shortcut.json", log(enc("WTR") + " / " + SPEAK));
write("edits.json", log([enc("HELP"), ERR, enc("P"), "/", enc("TEST"), UNDO].join(" ")));

// Defects: a bounce, nine dots, and an unknown code.
const d = [["dot", 0], ["dot", 30]];
for (let i = 0; i < 9; i++) d.push(["dot", 3000 + i * ELEM]);
const unk = "..-.-.";
let t = 3000 + 8 * ELEM + LETTER;
for (const c of unk) { d.push([c === "." ? "dot" : "dash", t]); t += ELEM; }
d.push(["tick", t - ELEM + LETTER]);
write("defects.json", { schema: 1, unitMs: UNIT, presses: d });

write("bad-times.json", { schema: 1, unitMs: UNIT, presses: [["dot", 0], ["dot", 500], ["dot", 300]] });
write("settings.json", Object.assign({}, Morse.DEFAULT_SETTINGS));
write("shortcuts.json", defaults);
write("bad-settings.json", Object.assign({}, Morse.DEFAULT_SETTINGS, {
  unitMs: 50, dotKeys: ["Digit1", "KeyA"], dashKeys: ["Digit1", "KeyB"],
}));
console.log("samples written to " + out);
