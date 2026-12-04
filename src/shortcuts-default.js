// Default shortcut list. Works as module.exports and as window.MorseShortcuts.
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.MorseShortcuts = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  return {
    schema: 1,
    shortcuts: [
      { key: "YES", phrase: "Yes." },
      { key: "NO", phrase: "No." },
      { key: "HLP", phrase: "Please help me." },
      { key: "WTR", phrase: "I would like some water, please." },
      { key: "PAIN", phrase: "I am in pain." },
      { key: "TY", phrase: "Thank you." },
      { key: "BR", phrase: "I need the bathroom." },
      { key: "TIRD", phrase: "I am tired." },
      { key: "COLD", phrase: "I am cold." },
      { key: "HOT", phrase: "I am hot." },
      { key: "WAIT", phrase: "Please wait, I am typing." },
      { key: "AGN", phrase: "Please say that again." },
    ],
  };
});
