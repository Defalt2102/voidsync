import assert from 'node:assert/strict'
import { test } from 'node:test'
import { artBlocked, blockedIn, BLOCKED_TAGS, isBlocked, reader, without } from '../shared/blocked.ts'

test('tags for minors are always blocked', () => {
  for (const t of ['loli', 'lolicon', 'oppai_loli', 'shota', 'shotacon', 'toddlercon', 'toddler', 'baby', 'infant', 'child', 'female_child', 'male_child', 'aged_down', 'age_regression', 'young', 'preteen', 'underage', 'kodomo_doushi', 'kindergarten_uniform', 'elementary_school_student', 'grade_schooler', 'Loli', 'female child']) assert.ok(isBlocked(t), t)
  for (const t of ['ロリ巨乳', 'ﾛﾘ', 'ショタ', '幼女', '小学生', '中学生', '女子高生', '子供', '萝莉', '正太', '로리', '쇼타', 'JS', 'JC2', 'ＪＫ', 'high school student', 'HighSchool', 'cute loli', 'underage', 'kids']) assert.ok(isBlocked(t, true), t)
  for (const t of ['-loli', '-shota', '-child', '-oppai_loli']) assert.ok(without.includes(t))
})
test('the one line takes more tags, and hits nothing else', () => {
  for (const t of ['moon', 'lollipop', 'young_man', "child's_drawing", 'gore', 'guro']) assert.ok(!isBlocked(t), t)
  for (const t of ['lollipop', '風景', 'JKL', 'njs']) assert.ok(!isBlocked(t, true), t)
  const r = reader(`${BLOCKED_TAGS}, Spider*, c++ , blood_splatter,, * `)
  assert.deepEqual(['spider', 'spider_web', 'c++', 'blood splatter', 'loli', 'moon', 'blood'].map(t => r.isBlocked(t)), [true, true, true, true, true, false, false])
  assert.ok(r.without.includes('-blood_splatter') && !r.without.some(t => t.includes('*')))
  assert.ok(!reader('').isBlocked('moon'))
  assert.equal(blockedIn('moon ~loli'), '~loli'); assert.equal(blockedIn('moon -loli'), undefined)
  assert.ok(artBlocked({ source: 'pixiv', tags: ['a', 'cute loli'] })); assert.ok(!artBlocked({ source: 'danbooru', tags: ['cute_lollipop'] }))
})
