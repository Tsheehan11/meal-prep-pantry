import { describe, expect, it } from 'vitest'
import foodsJson from '../src/data/foods.json'
import { readFields } from '../src/lib/flavorish'
import { parseIngredient } from '../src/lib/parse'
import type { Food } from '../src/lib/types'
import { isPublicIp, publicUrl } from '../supabase/functions/import-recipe/address'
import { findRecipe, plain } from '../supabase/functions/import-recipe/extract'

const page = (...json: string[]) => `<html><head>${json.map((j) => `<script class="x" type="application/ld+json">${j}</script>`).join('')}</head></html>`
const recipe = { '@type': 'Recipe', name: 'Mum&#39;s chili', recipeYield: ['6', '6 servings'], recipeIngredient: ['1&frac12; cups rice', '2 cans black beans'], recipeInstructions: [{ '@type': 'HowToStep', name: 'Cook', text: '<p>Cook &amp; stir.</p>' }] }

describe('finding the recipe in a page', () => {
  it('reads a plain recipe, with entities and tags cleaned up', () => {
    const r = readFields(findRecipe(page('{"@type":"WebSite"}', JSON.stringify(recipe))))!
    expect(r).toEqual({ name: 'Mum\'s chili', portions: 6, items: ['1½ cups rice', '2 cans black beans'], steps: ['Cook & stir.'] })
    expect(parseIngredient(r.items[0], foodsJson as unknown as Food[]).grams).toBeGreaterThan(200)
  })
  it('looks inside @graph, lists and several types', () => {
    expect(findRecipe(page(JSON.stringify({ '@graph': [{ '@type': 'Article' }, { ...recipe, '@type': ['Recipe', 'NewsArticle'] }] })))?.name).toBe('Mum\'s chili')
    expect(findRecipe(page(JSON.stringify([{ '@type': 'WebPage', mainEntity: recipe }])))?.name).toBe('Mum\'s chili')
  })
  it('reads sections of steps, and steps in one block of HTML', () => {
    const sections = [{ '@type': 'HowToSection', name: 'Sauce', itemListElement: [{ '@type': 'HowToStep', text: 'Whisk.' }, { '@type': 'HowToStep', text: 'Simmer.' }] }]
    expect(readFields(findRecipe(page(JSON.stringify({ ...recipe, recipeInstructions: sections }))))!.steps).toEqual(['Whisk.', 'Simmer.'])
    expect(readFields(findRecipe(page(JSON.stringify({ ...recipe, recipeInstructions: '<ol><li>1. Whisk.</li><li>2. Simmer.</li></ol>' }))))!.steps).toEqual(['Whisk.', 'Simmer.'])
  })
  it('copes with line breaks inside strings, broken blocks and missing recipes', () => {
    expect(findRecipe(page('{oops', '{"@type":"Recipe","name":"Two\nlines","recipeIngredient":["1 egg"]}'))?.name).toBe('Two lines')
    expect(findRecipe(page('{"@type":"Recipe","name":"No ingredients"}'))).toBeNull()
    expect(findRecipe('<html></html>')).toBeNull()
  })
  it('leaves portions open when the page has none', () => expect(readFields({ ...recipe, recipeYield: undefined })!.portions).toBeNull())
  it('unescapes twice where a site escaped twice', () => expect(plain('1 &amp;frac12; cups &lt;b&gt;milk&lt;/b&gt;')).toBe('1 ½ cups milk'))
})

describe('addresses the importer may open', () => {
  it('accepts websites, with or without https', () => {
    expect(publicUrl('www.example.com/chili?x=1')?.href).toBe('https://www.example.com/chili?x=1')
    expect(publicUrl('/print', 'https://example.com/chili')?.href).toBe('https://example.com/print')
  })
  it.each(['localhost', 'http://127.0.0.1/', 'http://2130706433/', 'http://0x7f.1/', 'http://[::1]/', 'http://metadata.google.internal/', 'http://db.internal./', 'file:///etc/passwd', 'ftp://example.com', 'https://example.com:8443', 'https://a:b@example.com', 'just words', ''])('refuses %s', (x) => expect(publicUrl(x)).toBeNull())
  it('tells public from private addresses', () => {
    for (const ip of ['93.184.216.34', '172.32.0.1', '2606:4700::1111']) expect(isPublicIp(ip), ip).toBe(true)
    for (const ip of ['10.1.2.3', '127.0.0.1', '169.254.169.254', '172.20.0.1', '192.168.1.1', '100.64.0.1', '0.0.0.0', '255.255.255.255', '::1', '::ffff:10.0.0.1', 'fd00::1', 'fe80::1', '2002:7f00:1::', '64:ff9b::a00:1', 'x']) expect(isPublicIp(ip), ip).toBe(false)
  })
})
