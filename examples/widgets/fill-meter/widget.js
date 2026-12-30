const root = document.getElementById('root')
root.style.cssText = 'display:flex;flex-direction:column;justify-content:center;gap:6px;height:100%;padding:8px;box-sizing:border-box'

const tones = { ok: 'var(--green)', warn: 'var(--accent)', alarm: 'var(--red)' }

uptime_hmi.onUpdate(state => {
  const tag = state.tag
  const value = typeof state.value === 'number' ? state.value : null
  const min = tag?.min ?? 0
  const max = tag?.max ?? 100
  const share = value == null || max === min ? 0 : Math.min(1, Math.max(0, (value - min) / (max - min)))
  const caption = state.props.caption ?? state.label
  const tone = tones[state.props.tone] ?? tones.ok
  const unit = tag?.unit ? ` ${tag.unit}` : ''
  const shown = value == null ? '—' : `${Number(value.toFixed(1))}${unit}`
  root.replaceChildren()
  const head = document.createElement('div')
  head.style.cssText = 'display:flex;justify-content:space-between;gap:8px'
  const name = document.createElement('span')
  name.textContent = caption
  const reading = document.createElement('strong')
  reading.textContent = shown
  head.append(name, reading)
  const track = document.createElement('div')
  track.style.cssText = 'height:10px;border-radius:999px;background:color-mix(in srgb, var(--muted) 22%, transparent);overflow:hidden'
  const fill = document.createElement('i')
  fill.style.cssText = `display:block;height:100%;width:${Math.round(share * 100)}%;background:${tone}`
  track.append(fill)
  root.style.color = tone
  root.append(head, track)
})
