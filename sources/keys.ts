/** Account keys the sources use. The browser fills them from its own storage, a server with SERVER_FEEDS from .env. */
export interface Keys { danbooruLogin?: string; danbooruKey?: string; holodex?: string; xToken?: string }
export const keys: Keys & { pixivSession?: string; xRss?: string; /** X's embedded timelines can be read, which takes the companion. */ embeds?: boolean } = {}
