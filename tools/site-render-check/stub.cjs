// Stand-in for next/font/google so the landing-page templates can render outside Next (only used by run.sh).
const Module = require("module")
const orig = Module._load
Module._load = function (req, ...rest) {
  if (req === "next/font/google") return new Proxy({}, { get: () => () => ({ className: "f" }) })
  if (req.endsWith(".module.css")) return new Proxy({}, { get: (_, k) => (k === "__esModule" ? false : String(k)) })
  return orig.call(this, req, ...rest)
}
