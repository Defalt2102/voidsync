/** Stands in for Discord's API in the server that loads this first. The code someone signs in with is their name there. */
const ID = { wren: '700100200300400500', milo: '700100200300400501' }, real = globalThis.fetch
globalThis.fetch = async (url, init) => {
  const u = String(url?.url ?? url)
  if (!u.startsWith('https://discord.com/api')) return real(url, init)
  const path = u.replace(/^https:\/\/discord\.com\/api(\/v10)?/, ''), auth = new Headers(init?.headers).get('authorization') ?? ''
  if (path === '/oauth2/token') { const code = new URLSearchParams(String(init.body)).get('code'); return ID[code] ? Response.json({ access_token: code, refresh_token: `r-${code}`, scope: 'identify' }) : Response.json({ error: 'invalid_grant' }, { status: 400 }) }
  if (path === '/users/@me') { const n = auth.slice(7); return Response.json({ id: ID[n], username: `${n}.void`, global_name: n[0].toUpperCase() + n.slice(1) }) }
  if (path === '/applications/42/activity-instances/i-1-gc-7-8' && auth.startsWith('Bot ')) return Response.json({ instance_id: 'i-1-gc-7-8', location: { kind: 'gc', channel_id: '8', guild_id: '7' }, users: Object.values(ID) })
  if (path === '/channels/8') return Response.json({ id: '8', name: 'movie-night' })
  return Response.json({ message: 'Not here', code: 0 }, { status: 404 })
}
