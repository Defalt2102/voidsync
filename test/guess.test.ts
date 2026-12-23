import assert from 'node:assert/strict'
import { test } from 'node:test'
import { names } from '../shared/guess.ts'

test('guessing: part of a series’ name doesn’t end the round', () => {
  const who = (name: string, series: string, alt = series, others: string[] = [], native = '') => ({ name, first: name.split(' ')[0], native, others, series, alt })
  const is = (g: string, c: ReturnType<typeof who>, right: boolean) => assert.equal(names(g, c), right, `${g} / ${c.name}`)
  const naruto = who('Naruto Uzumaki', 'Naruto: Shippuden', 'NARUTO: Shippuuden', ['Shippuden'], 'うずまきナルト')
  for (const g of ['Naruto', 'is it naruto?', 'Shippuden', 'is it from Naruto?', 'from Naruto: Shippuden', 'Uzumaki', 'from', '?']) is(g, naruto, false)
  for (const g of ['Naruto Uzumaki', 'is it Uzumaki Naruto?', 'narutouzumaki', 'うずまき ナルト', 'Naruto Uzumaki from Naruto']) is(g, naruto, true)
  // The whole title, where it's also the first name.
  is('Naruto', who('Naruto Uzumaki', 'Naruto'), true); is('is it from Naruto?', who('Naruto Uzumaki', 'Naruto'), false)
  const haruhi = who('Haruhi Suzumiya', 'The Melancholy of Haruhi Suzumiya')
  is('Haruhi', haruhi, false); is('Suzumiya Haruhi', haruhi, true)
  // Someone with only one name can still be guessed.
  const frieren = who('Frieren', 'Frieren: Beyond Journey’s End', 'Sousou no Frieren')
  is('Frieren', frieren, true); is('is it from Frieren?', frieren, false); is('Beyond Journey’s End', frieren, false)
  const ed = who('Edward Elric', 'Fullmetal Alchemist', undefined, ['Fullmetal', 'Ed', 'The Fullmetal Alchemist'])
  is('Edward', ed, true); is('Ed', ed, true); is('is it Edward from Fullmetal Alchemist?', ed, true); is('Fullmetal', ed, false); is('Alchemist', ed, false); is('Fullmetal Alchemist', ed, true)
})
