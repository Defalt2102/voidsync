/** Links to posts on X, which chats show as the post itself. */
const POST = /https?:\/\/(?:www\.|mobile\.)?(?:x|twitter)\.com\/(\w+)(?:\/web)?\/status\/(\d{5,25})(?:[/?#][^\s<>"]*)?/
const NAMED = new RegExp(POST, 'g')
export interface XPost { id: string; handle: string; url: string }
export function postIn(s: string): XPost | null {
  const m = s.match(POST)
  return m && { id: m[2], handle: m[1] === 'i' ? '' : m[1], url: `https://x.com/${m[1]}/status/${m[2]}` }
}
/** The posts in a message, and what's left to say without their links. */
export function splitPosts(body: string): { posts: XPost[]; rest: string } {
  const posts: XPost[] = []
  const rest = body.replace(NAMED, link => {
    const p = postIn(link)!
    if (posts.some(x => x.id === p.id)) return ''
    if (posts.length >= 4) return link
    posts.push(p)
    return ''
  })
  return posts.length ? { posts, rest: rest.replace(/[ \t]{2,}/g, ' ').replace(/ *\n */g, '\n').trim() } : { posts, rest: body }
}
