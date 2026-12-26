/** Account keys the sources use. The browser fills them from its own storage, a server with SERVER_FEEDS from .env. */
export interface Keys { danbooruLogin?: string; danbooruKey?: string; holodex?: string; github?: string }
export const keys: Keys & { pixivSession?: string; xToken?: string; xRss?: string } = {}
