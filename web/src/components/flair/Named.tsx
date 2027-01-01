/** Someone's name in the style they chose. Emoji keep their own colours. */
import { memo, useRef } from 'react'
import type { User } from '../../../../shared/types.ts'
import { readFlair, type Kind } from '../../../../shared/flair.ts'
import { tones, useSeen } from '../../lib/flair.ts'
import './names.css'

const EMOJI = /((?:\p{Extended_Pictographic}|\p{Regional_Indicator})(?:\p{Emoji_Modifier}|\uFE0F|\u200D\p{Extended_Pictographic}|\p{Regional_Indicator})*)/u
export const Named = memo(({ user, name }: { user: Partial<Pick<User, 'flair'>> & { displayName: string }; name?: string }) => {
  const style = user.flair ? readFlair(user.flair).name : undefined, text = name ?? user.displayName
  return style ? <Styled kind={style.kind} color={style.color} text={text} /> : <>{text}</>
})
export function Styled({ kind, color, text }: { kind: Kind<'name'>; color: string; text: string }) {
  const ref = useRef<HTMLSpanElement>(null)
  useSeen(ref)
  return <span ref={ref} className={`nm on-${kind}`} style={tones(color)}>{text.split(EMOJI).map((t, i) => (i % 2 ? t : t && <span key={i} className={`nm-${kind}`}>{t}</span>))}</span>
}
