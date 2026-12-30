/** Plays Genesis in the real program, there and back, and takes pictures of the screen: `SHOTS=folder node test/genesis-look.mjs`. */
process.env.REST = '1'; process.env.SHOTS ??= 'shots'
const { setUp, seen, shot } = await import('./rift.test.js'), { pause, until } = await import('../../desktop/test/drive.js')
const began = Date.now(), log = (...a) => console.log('LOOK', ((Date.now() - began) / 1000).toFixed(1), ...a), tag = process.env.TAG ?? '', bad = []
const { app, button, end } = await setUp({ config: { effect: 'genesis' }, more: [`--pace=${process.env.PACE ?? 1.5}`, '--rest=2000', ...(process.env.SCREENS ? [`--screens=${process.env.SCREENS}`] : [])] })
app.kid.stderr.on('data', d => { for (const l of String(d).split('\n')) if (/RIFT.*(genesis|closes|opens)|Genesis:|Error/.test(l)) log(l.slice(0, 300)) })
const watch = setTimeout(async () => { log('TOO LONG'); shot(`${tag}late`); await end(); process.exit(1) }, 150_000)
const over = async (name, every) => { const from = app.said().length; return async () => { for (let i = 0; !/genesis over/.test(app.said().slice(from)); i++) { shot(`${tag}${name}-${String(i).padStart(2, '0')}`); await pause(every) } } }
try {
  await button.see('button'); await pause(2000)
  let done = await over('1-opens', 1800); await button.click('button'); await done(); await pause(1500); shot(`${tag}2-open`)
  const back = await app.page('back.html'); log('back', JSON.stringify(await back.run(() => ({ w: innerWidth, h: innerHeight, hash: location.hash, ground: getComputedStyle(document.body).backgroundColor }))))
  const page = await app.page('localhost:' + (await app.targets()).map(t => t.url).find(u => /^http:\/\/localhost:2\d+\/$/.test(u)).match(/:(\d+)\/$/)[1])
  if (!await seen(page)) bad.push('VoidSync isn’t there after opening')
  // What's opened large is on the main screen, all of it.
  if (process.env.SCREENS) {
    const all = JSON.parse(process.env.SCREENS), x = Math.min(...all.map(r => r.x)), y = Math.min(...all.map(r => r.y)), [m] = all
    const got = await page.run(() => ['lightbox', 'viewer'].map(c => { const d = Object.assign(document.createElement('dialog'), { className: c }); document.body.append(d); d.showModal(); const r = d.getBoundingClientRect(); d.remove(); return [r.x, r.y, r.width, r.height].map(Math.round).join() }))
    log('large', got.join(' and ')); if (got.some(r => r !== [m.x - x, m.y - y, m.width, m.height].join())) bad.push(`Not on the main screen: ${got}`)
  }
  done = await over('3-closes', 1800); await back.click('button'); await done(); await pause(1200); shot(`${tag}4-closed`)
  if (await button.run(() => document.querySelector('button').getAttribute('aria-pressed') === 'true')) bad.push('The button still says it’s open')
  if (await seen(page).catch(() => false)) bad.push('VoidSync still shows')
  await until('VoidSync is unloaded', async () => !(await app.targets()).some(t => /^http:\/\/localhost:2\d+\/$/.test(t.url)), 20_000).catch(() => bad.push('VoidSync is never unloaded'))
} catch (e) { bad.push(e.stack); shot(`${tag}failed`) } finally { clearTimeout(watch); log(bad.length ? `BAD ${bad.join('; ')}` : 'all as it should be'); await end(); process.exit(bad.length ? 1 : 0) }
