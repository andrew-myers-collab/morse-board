# morse-board

[![ci](https://github.com/andrew-myers-collab/morse-board/actions/workflows/ci.yml/badge.svg)](https://github.com/andrew-myers-collab/morse-board/actions/workflows/ci.yml)

A person who cannot speak and has reliable control of only one or two movements (two switches, two keys, or two large screen buttons) needs a fast, low-cost way to say words. This page turns dot and dash presses into text with stated timing rules, expands short word-list codes into full phrases, and speaks the result with the browser's built-in speech. It has no dependencies and no network calls.

## Quick start

1. Open `index.html` in a browser (it works from `file://`), or
2. Run `node demo.js` to replay the sample press logs (Node 20 or later).

Tests: `node --test`. To rebuild the sample files: `node scripts/gen-samples.js`.

## Layout

```
+--------------------------------------+
|  current letter:  ● ▬ ●              |
|  +--------------------------------+  |
|  | text in large type             |  |
|  +--------------------------------+  |
|  status line (aria-live)             |
|  [        Dot        ] [   Dash   ]  |   each at least 160 x 160 px
|  [Speak] [Clear]                     |
|  > Settings   > Commands   > Chart   |
+--------------------------------------+
```

## How to type

1. Press Dot or Dash (button, or a mapped key). Each press adds one element to the current letter.
2. Wait about 3 units for the letter to end. The letter appears.
3. Wait about 7 units for the word to end. The next letter starts a new word, with one space.

Defaults: Dot = `1` or Left arrow, Dash = `2` or Right arrow. Because dot and dash are separate keys, press length does not matter.

## Timing

Ratios follow ITU-R M.1677-1: dash 3 units, gap inside a letter 1, between letters 3, between words 7. With two keys the page does not measure press length; gaps run from one accepted keydown to the next.

| Unit | Letter gap (3) | Word gap (7) | WPM (PARIS, 1200 / unit) |
|------|----------------|--------------|--------------------------|
| 200 ms | 600 ms | 1400 ms | 6 |
| 400 ms | 1200 ms | 2800 ms | 3 |
| 800 ms | 2400 ms | 5600 ms | 1.5 |

`unitFromWpm(20)` is 60 ms. The PARIS word (50 units) is common amateur radio practice, not an ITU text.

## Code chart

Letters A-Z, digits 0-9, and `. , : ? ' - / ( ) " = + @` from ITU-R M.1677-1 (this subset only). The page shows the full chart under "Code chart". Examples: `A .-`, `R .-.`, `0 -----`, `? ..--..`, `@ .--.-.`.

## Command codes and the error signal

| Code | Action |
|------|--------|
| `..--` | SPEAK |
| `.-.-` | CLEAR (text moves to history, 20 kept) |
| `----` | UNDO_WORD |
| `---.` | NEWLINE |
| `........` | ITU error signal: delete the last character |

The four commands are not ITU characters. They are national extension letters in other code sets and are used here only as commands. The error signal is from the ITU table.

A word gap adds its space when the next character arrives, so text ends with no trailing space until you type more.

## Shortcuts

Type a short word and wait for the word gap. The page replaces the word with its phrase. Matching is case-insensitive, whole word only, and runs once.

```json
{"schema":1,"shortcuts":[{"key":"WTR","phrase":"I would like some water, please."}]}
```

`key` is 1 to 6 characters of A-Z and 0-9. `phrase` is 1 to 200 characters. Twelve defaults are built in (`YES`, `NO`, `HLP`, `WTR`, `PAIN`, `TY`, `BR`, `TIRD`, `COLD`, `HOT`, `WAIT`, `AGN`). To load a file, open Settings and use "Load shortcuts file". "Save shortcuts file" writes the current list for another device.

## Switch setup

Use a switch interface that sends keyboard keys. Press the switch once and read its key code (for example `KeyA`, `Space`, `Digit1`). In Settings, enter the codes in "Dot keys" and "Dash keys" (comma separated), then Apply. No key code may be in both lists. Settings save in this browser and export to a JSON file.

## Speech

The page uses `speechSynthesis`. Voices differ by browser and device; offline voices depend on the device. If speech is missing, the page shows the text at 2x size and the status "Speech is not available in this browser; show the screen."

## Privacy

No network call, no analytics, no fonts or scripts from other sites. Settings and shortcuts stay in this browser (`localStorage`).

## Sample output

```
morse-board replay  unit 400 ms  letter gap 1200 ms  word gap 2800 ms
hello.json     text "HELLO WORLD"                       spoken "hello world"   errors 0
shortcut.json  text "I would like some water, please."  expand WTR             errors 0
edits.json     text "HELP "                             undo 1  delete 1       errors 0
defects.json   MRS001 bounce at 30 ms; MRS002 at 4600 ms; MRS010 "..-.-." at 8200 ms   errors 2
```

`node demo.js samples/defects.json` exits 1. A missing or invalid file exits 2.

## Design notes

- Two keys: press length is never timed, so a user who cannot hold or release on time still gets exact dots and dashes.
- Gaps run from keydown to keydown. This needs no key-up events, which some switch interfaces do not send.
- Debounce: the same key twice inside `debounceMs` counts once (rule MRS001, a warning).
- The decoder takes every time as an argument and never reads a clock, so tests and replays are exact.
- Rule IDs: DEC001-004 decoding, SHC001-004 shortcuts, SET001-005 settings, MRS001 bounce, MRS002 ninth element, MRS010 unknown code, MRS020 bad press log.

## Limits

- No single-key (press-length) entry, iambic modes, audio tones, word prediction, or non-Latin letters.
- `src/page.js` has no unit tests; it is checked by hand in a browser. The tests cover the module, the samples, the demo, and a static check of `index.html`.
- Changing settings starts a new text buffer.
- This README does not claim conformance with any standard.

All data is synthetic. This page is a communication aid, not a medical device; ask the user's speech-language professional about the access method.
