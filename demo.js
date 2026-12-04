// Replay press logs and print a report. Exit 0 ok, 1 error event, 2 bad file.
const fs = require("fs");
const path = require("path");
const Morse = require("./src/morse.js");
const defaults = require("./src/shortcuts-default.js");

function load(file) {
  try {
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch (e) {
    return null;
  }
}

function line(name, log) {
  const r = Morse.replay(log, Morse.DEFAULT_SETTINGS, defaults);
  const errors = r.events.filter((e) => e.type === "error");
  const count = (t) => r.events.filter((e) => e.type === t).length;
  const base = name.padEnd(15);
  const bounces = r.events.filter((e) => e.type === "bounce");
  if (errors.length || bounces.length) {
    const parts = bounces.map((e) => `MRS001 bounce at ${e.dtMs} ms`);
    for (const e of errors) {
      parts.push(e.rule === "MRS010" ? `MRS010 "${e.code}" at ${e.t} ms` : `${e.rule} at ${e.t} ms`);
    }
    return { r, text: `${base}${parts.join("; ")}   errors ${errors.length}` };
  }
  const expands = r.events.filter((e) => e.type === "expand").map((e) => e.key);
  let what;
  if (expands.length) what = "expand " + expands.join(" ");
  else if (count("undo_word") || count("delete")) what = `undo ${count("undo_word")}  delete ${count("delete")}`;
  else what = r.spoken.length ? `spoken "${r.spoken.join(" ")}"` : "";
  const col2 = `text "${r.text}"`.padEnd(41);
  return { r, text: `${base}${col2}${what.padEnd(23)}errors 0` };
}

function main() {
  const arg = process.argv[2];
  const dir = path.join(__dirname, "samples");
  const files = arg ? [arg] : ["hello.json", "shortcut.json", "edits.json", "defects.json"].map((f) => path.join(dir, f));
  const logs = files.map((f) => ({ f, log: load(f) }));
  for (const l of logs) {
    if (!l.log) { console.error(`demo: cannot read ${l.f}`); return 2; }
  }
  const unit = Number.isInteger(logs[0].log.unitMs) ? logs[0].log.unitMs : Morse.DEFAULT_SETTINGS.unitMs;
  const tm = Morse.timing(unit);
  console.log(`morse-board replay  unit ${tm.unitMs} ms  letter gap ${tm.letterGapMs} ms  word gap ${tm.wordGapMs} ms`);
  let code = 0;
  for (const l of logs) {
    const { r, text } = line(path.basename(l.f), l.log);
    console.log(text);
    if (r.error) { console.error(`demo: ${r.error.rule} ${r.error.message}`); return 2; }
    // With no argument the defects file is reported, not counted.
    if (arg && r.events.some((e) => e.type === "error")) code = 1;
  }
  return code;
}

process.exitCode = main();
