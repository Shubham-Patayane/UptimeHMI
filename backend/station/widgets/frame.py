"""The sandboxed page a custom widget runs in."""

import re

# The frame document carries its own policy: an opaque-origin sandbox that may run only its inline scripts and
# load nothing from the network, embeddable only by the station page.
FRAME_CSP = (
    "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; "
    "img-src data:; font-src data:; frame-ancestors 'self'"
)


_BRIDGE = """(() => {
  const listeners = new Set()
  let state = null
  let next = 0
  window.uptime_hmi = {
    get state() { return state },
    onUpdate(listener) {
      listeners.add(listener)
      if (state) listener(state)
      return () => listeners.delete(listener)
    },
    write(tag, value) {
      next += 1
      parent.postMessage({ type: 'uptime_hmi:write', id: next, tag, value }, '*')
      return next
    },
    Fragment: 'fragment',
    h(type, props, ...kids) {
      const nodes = kids.flat(Infinity).filter(kid => kid != null && kid !== false)
      if (type === 'fragment') {
        const frag = document.createDocumentFragment()
        for (const kid of nodes) frag.append(kid instanceof Node ? kid : document.createTextNode(String(kid)))
        return frag
      }
      const el = document.createElement(type)
      for (const [name, value] of Object.entries(props || {})) {
        if (name === 'children' || value == null || value === false) continue
        if (name === 'className') el.setAttribute('class', String(value))
        else if (name.startsWith('on') && typeof value === 'function') {
          el.addEventListener(name.slice(2).toLowerCase(), value)
        }
        else if (name === 'style' && value && typeof value === 'object') Object.assign(el.style, value)
        else el.setAttribute(name, String(value))
      }
      for (const kid of nodes) el.append(kid instanceof Node ? kid : document.createTextNode(String(kid)))
      return el
    },
  }
  addEventListener('message', event => {
    if (event.source !== parent || !event.data || event.data.type !== 'uptime_hmi:update') return
    state = event.data.state
    for (const [name, value] of Object.entries(state.theme || {})) {
      document.documentElement.style.setProperty('--' + name, value)
    }
    for (const listener of listeners) listener(state)
  })
  parent.postMessage({ type: 'uptime_hmi:ready' }, '*')
})()"""


_STYLE = (
    "html,body{margin:0;width:100%;height:100%;overflow:hidden;background:transparent;color:var(--text);"
    "font:13px/1.4 system-ui,sans-serif}#root{width:100%;height:100%}"
)


def _inline(script: str) -> str:
    # Keep the plugin's text from closing or re-opening the script element it sits in.
    return re.sub(r"</(script)", r"<\\/\1", script, flags=re.IGNORECASE).replace("<!--", "<\\!--")


def frame_document(script: str) -> str:
    return (
        f'<!doctype html><html><head><meta charset="utf-8"><style>{_STYLE}</style></head>'
        f'<body><div id="root"></div><script>{_BRIDGE}</script><script>{_inline(script)}</script></body></html>'
    )
