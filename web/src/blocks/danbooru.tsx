import { useWalled } from '../lib/remoteImage.ts'
import { ArtWall } from './ArtWall.tsx'
import { BooruSearch, BooruSettings, BooruWall } from './Booru.tsx'
import { NeedsCompanion } from './FeedShell.tsx'
import type { BlockProps } from './registry.ts'

export function View({ config, setConfig }: BlockProps) {
  const walled = useWalled(s => s['cdn.donmai.us'])
  // Rather than a wall of holes.
  if (walled) return <NeedsCompanion>Danbooru stopped showing its pictures inside other websites. With the VoidSync companion, they work.</NeedsCompanion>
  return <BooruWall site="danbooru" config={config} setConfig={setConfig}>{feed => <ArtWall items={feed.items} size={config.size} scroller={feed.scroller} onEnd={feed.more} />}</BooruWall>
}
export const Settings = ({ config, setConfig }: BlockProps) => <BooruSettings site="danbooru" config={config} setConfig={setConfig} now="Right now" />
export const Head = ({ block, config, setConfig }: BlockProps) => <BooruSearch narrow={block.w < 340} site="danbooru" config={config} setConfig={setConfig} hint="Put a space between tags to find posts with all of them. Free accounts can use two, Gold more." />
