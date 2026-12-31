/* ZozoQueue booking widget: <script src="https://your-domain/widget.js" data-shop="your-shop"></script> */
(function () {
  var tag = document.currentScript
  var shop = tag && tag.getAttribute("data-shop")
  if (!shop || !/^[a-z0-9-]+$/.test(shop)) return
  var url = new URL("/embed/" + shop, tag.src).href

  function el(name, css, text) {
    var n = document.createElement(name)
    n.style.cssText = css
    if (text) n.textContent = text
    if (name === "button") n.type = "button"
    return n
  }

  function start() {
    var open = el("button", "position:fixed;right:16px;bottom:16px;z-index:2147483000;padding:14px 22px;border:0;border-radius:999px;background:" +
      (tag.getAttribute("data-color") || "#0b4938") + ";color:#fff;font:700 16px system-ui,sans-serif;cursor:pointer;box-shadow:0 8px 24px rgba(0,0,0,.25)",
      tag.getAttribute("data-label") || "Book now")
    var back = el("div", "position:fixed;inset:0;z-index:2147483001;display:none;align-items:center;justify-content:center;background:rgba(0,0,0,.55)")
    var box = el("div", "display:flex;flex-direction:column;width:min(420px,calc(100% - 24px));height:min(640px,calc(100% - 24px));background:#fff;border-radius:16px;overflow:hidden")
    var close = el("button", "align-self:flex-end;padding:10px 16px;border:0;background:none;color:#0f172a;font:600 15px system-ui,sans-serif;cursor:pointer", "Close")
    var frame = el("iframe", "flex:1;width:100%;border:0")
    frame.title = "Book a time"
    function hide() { back.style.display = "none"; open.focus() }
    open.onclick = function () { frame.src = url; back.style.display = "flex"; close.focus() }
    close.onclick = hide
    back.onclick = function (e) { if (e.target === back) hide() }
    document.addEventListener("keydown", function (e) { if (e.key === "Escape" && back.style.display === "flex") hide() })
    box.append(close, frame)
    back.append(box)
    document.body.append(open, back)
  }
  if (document.body) start()
  else document.addEventListener("DOMContentLoaded", start)
})()
