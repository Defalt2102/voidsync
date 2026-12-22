/** Makes a picture on Danbooru leave the browser in full size when it's dragged. Two ways, chosen in the popup:
 *  picture:  the full picture is loaded into the page's own <img> first. Browsers hand over a dragged picture's data as a file.
 *  download: the drag carries an address, and the browser downloads it for whoever takes the drop. */
{
  /** Discord takes up to 10 MB without Nitro. Bigger ones go in Danbooru's smaller size. */
  const LIMIT = 9.5 * 1048576
  const TYPES = { jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif' }
  /** As in VoidSync: never beyond the general rating. */
  const MINORS = new Set(['loli', 'shota', 'oppai_loli', 'toddlercon', 'toddler', 'baby', 'infant', 'child', 'female_child', 'male_child', 'aged_down', 'kindergarten_uniform'])

  let way = 'picture'
  chrome.storage.local.get('way').then(s => { way = s.way ?? way })
  chrome.storage.onChanged.addListener(c => { if (c.way) way = c.way.newValue })

  /* A line at the bottom that says what a drag would carry. */
  const line = document.createElement('div')
  line.id = 'voidsync-drag'
  line.setAttribute('role', 'status')
  line.style.cssText = 'position:fixed;z-index:99999;left:50%;bottom:18px;transform:translateX(-50%);padding:9px 15px;border-radius:12px;background:#1a1228;color:#efe8ff;border:1px solid #7c4dff;font:600 13px/1.3 system-ui,sans-serif;pointer-events:none;opacity:0;transition:opacity .15s'
  document.body.append(line)
  let hide = 0
  const say = text => { line.textContent = text; line.style.opacity = '1'; clearTimeout(hide); hide = setTimeout(() => { line.style.opacity = '0' }, 4000) }

  const posts = new Map()
  const post = id => {
    if (!posts.has(id)) posts.set(id, fetch(`/posts/${id}.json`).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.json() }).catch(e => { posts.delete(id); throw e }))
    return posts.get(id)
  }
  const size = n => (n > 1048576 ? `${(n / 1048576).toFixed(1)} MB` : `${Math.round(n / 1024)} KB`)
  const pictureAt = el => {
    const img = el.closest?.('img') ?? el.closest?.('.post-preview, .image-container')?.querySelector('img.post-preview-image, #image')
    const id = img?.closest('[data-id]')?.dataset.id
    return id && /(^|\.)donmai\.us$/.test(new URL(img.currentSrc || img.src, location).hostname) ? { img, id } : null
  }

  /** What's under the mouse, and how far it is. */
  let now = null
  async function prepare({ img, id }) {
    const mine = now = { img, id, ready: false, off: false }
    try {
      // Moving across a page of thumbnails shouldn't load them all.
      await new Promise(r => setTimeout(r, 150))
      if (now !== mine) return
      const p = await post(id)
      if (now !== mine) return
      if (p.rating !== 'g' && p.tag_string.split(' ').some(t => MINORS.has(t))) return void (mine.off = true)
      if (!p.file_url) { mine.off = true; return say('Danbooru doesn’t give out this picture.') }
      if (!TYPES[p.file_ext]) { mine.off = true; return say('This test only takes pictures, not videos.') }
      const whole = p.file_size <= LIMIT
      mine.url = whole ? p.file_url : p.large_file_url
      mine.name = `danbooru-${id}.${mine.url.split('.').pop()}`
      mine.type = TYPES[mine.url.split('.').pop()] ?? 'image/jpeg'
      // Danbooru turns dragging off for its thumbnails.
      for (let el = img; el && el !== document.body; el = el.parentElement) if (el.getAttribute('draggable') === 'false') el.removeAttribute('draggable')
      say('Loading the full picture…')
      const full = new Image()
      full.src = mine.url
      await full.decode()
      if (now !== mine) return
      mine.full = full
      mine.ready = true
      say(`Ready to drag: ${full.naturalWidth} × ${full.naturalHeight}${whole ? `, ${size(p.file_size)}` : `, smaller because the original has ${size(p.file_size)}`}`)
    } catch (e) { if (now === mine) { say(`Couldn’t load the full picture (${e.message}).`); mine.off = true } }
  }
  // Moving, not entering: the mouse may already be there when the page opens.
  document.addEventListener('pointermove', e => {
    if (e.buttons) return
    const at = pictureAt(e.target)
    if (at && now?.img !== at.img) void prepare(at)
    else if (!at) now = null
  }, true)

  /** Has to happen before the browser decides what is dragged. The page keeps its looks. */
  let swapped = null
  function swap() {
    const { img, url } = now, { width, height } = img.getBoundingClientRect(), sources = [...img.parentElement.querySelectorAll(':scope > source')]
    swapped = { img, src: img.getAttribute('src'), srcset: img.getAttribute('srcset'), style: img.getAttribute('style'), sources: sources.map(s => [s, s.nextSibling]) }
    img.style.cssText += `;width:${width}px;height:${height}px;object-fit:cover`
    sources.forEach(s => s.remove())
    img.removeAttribute('srcset')
    img.src = url
  }
  function restore() {
    if (!swapped) return
    const { img, src, srcset, style, sources } = swapped, parent = img.parentElement
    swapped = null
    for (const [s] of sources) parent?.insertBefore(s, img)
    for (const [name, value] of Object.entries({ src, srcset, style })) value === null ? img.removeAttribute(name) : img.setAttribute(name, value)
  }
  document.addEventListener('pointerdown', e => {
    restore()
    if (!e.button && e.pointerType === 'mouse' && way === 'picture' && now?.ready && pictureAt(e.target)?.img === now.img) swap()
  }, true)
  document.addEventListener('dragstart', e => {
    if (!now || now.off || pictureAt(e.target)?.img !== now.img) return
    if (!now.ready) { e.preventDefault(); return say('Still loading. Try again in a moment.') }
    e.dataTransfer.effectAllowed = 'copy'
    if (way === 'download') { e.dataTransfer.items.clear(); e.dataTransfer.setData('DownloadURL', `${now.type}:${now.name}:${now.url}`) }
    const small = document.createElement('canvas'), { naturalWidth: w, naturalHeight: h } = now.full, k = 160 / Math.max(w, h)
    small.width = w * k; small.height = h * k
    small.getContext('2d').drawImage(now.full, 0, 0, small.width, small.height)
    small.style.cssText = 'position:fixed;left:-999px;top:0'
    document.body.append(small)
    e.dataTransfer.setDragImage(small, small.width / 2, small.height / 2)
    setTimeout(() => small.remove())
    say('Drop it on Discord.')
  }, true)
  for (const type of ['dragend', 'pointerup']) addEventListener(type, restore, true)
}
