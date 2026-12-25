// Walks through the whole app in Chrome, with a made-up camera picture and a stand-in for Open Food Facts.
//   npm run build && node test/walkthrough.mjs [folder for screenshots]
import assert from 'node:assert/strict'
import { mkdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { chromium } from 'playwright-core'
import { preview } from 'vite'
import { strToU8, zipSync } from 'fflate'

const shots = process.argv[2] ?? join(tmpdir(), 'meal-prep-shots')
mkdirSync(shots, { recursive: true })

// EAN-13 bars, drawn straight into a raw video file for Chrome's pretend camera.
const CODE = '0068100084245'
function bars(code) {
  const L = ['0001101', '0011001', '0010011', '0111101', '0100011', '0110001', '0101111', '0111011', '0110111', '0001011']
  const G = L.map((s) => [...s].reverse().map((c) => 1 - c).join('')), R = L.map((s) => [...s].map((c) => 1 - c).join(''))
  const parity = ['LLLLLL', 'LLGLGG', 'LLGGLG', 'LLGGGL', 'LGLLGG', 'LGGLLG', 'LGGGLL', 'LGLGLG', 'LGLGGL', 'LGGLGL'][code[0]]
  return '101' + [...code.slice(1, 7)].map((d, i) => (parity[i] === 'L' ? L : G)[d]).join('') + '01010' + [...code.slice(7)].map((d) => R[d]).join('') + '101'
}
function camera(file) {
  const W = 1280, H = 720, y = Buffer.alloc(W * H, 200), b = bars(CODE), m = 2, x0 = (W - b.length * m) >> 1
  for (let r = 320; r < 400; r++) for (let c = 0; c < b.length * m; c++) y[r * W + x0 + c] = b[(c / m) | 0] === '1' ? 20 : 235
  const frame = Buffer.concat([Buffer.from('FRAME\n'), y, Buffer.alloc((W * H) / 2, 128)])
  writeFileSync(file, Buffer.concat([Buffer.from(`YUV4MPEG2 W${W} H${H} F10:1 Ip A1:1 C420mpeg2\n`), frame, frame, frame]))
}
const video = join(shots, 'camera.y4m')
camera(video)

const server = await preview({ preview: { port: 4179 }, logLevel: 'error' })
const browser = await chromium.launch({
  executablePath: process.env.CHROME ?? '/usr/bin/google-chrome',
  args: ['--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', `--use-file-for-fake-video-capture=${video}`],
})
const context = await browser.newContext({ viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, hasTouch: true, permissions: ['camera'] })
let online = true
await context.route('https://world.openfoodfacts.org/**', (route) => {
  if (!online) return route.abort()
  if (!route.request().url().includes(CODE)) return route.fulfill({ status: 404, json: { status: 0 } })
  return route.fulfill({ json: { status: 1, product: { product_name: 'Old cheddar cheese', brands: 'Test Dairy', product_quantity: '400', nutriments: { 'energy-kcal_100g': 420, proteins_100g: 24, carbohydrates_100g: 2, fat_100g: 35 } } } })
})

// A stand-in for the sync server, which follows the same rules as supabase/migrations.
const saved = new Map(); let version = 0
const user = { id: '7d1f1a52-0000-4000-8000-000000000001', aud: 'authenticated', role: 'authenticated', email: 'cook@example.com', app_metadata: {}, user_metadata: {}, identities: [{}], created_at: '2026-12-21T00:00:00Z' }
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url')
const session = () => { const exp = Math.floor(Date.now() / 1000) + 3600; return { access_token: `${b64({ alg: 'HS256' })}.${b64({ sub: user.id, exp, role: 'authenticated' })}.x`, token_type: 'bearer', expires_in: 3600, expires_at: exp, refresh_token: 'r', user } }
const cors = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*, authorization', 'access-control-allow-methods': '*' }
const cloud = (route) => {
  const req = route.request(), url = new URL(req.url()), send = (json, status = 200) => route.fulfill({ status, json, headers: cors })
  if (req.method() === 'OPTIONS') return route.fulfill({ status: 200, headers: cors })
  if (url.pathname === '/auth/v1/signup') return send(user)
  if (url.pathname === '/auth/v1/token') return req.postDataJSON().password === 'correct horse' ? send(session()) : send({ code: 400, error_code: 'invalid_credentials', msg: 'Invalid login credentials' }, 400)
  if (url.pathname === '/auth/v1/logout') return route.fulfill({ status: 204, headers: cors })
  if (!req.headers().authorization?.includes('.x')) return send({ message: 'permission denied' }, 401)
  if (url.pathname === '/rest/v1/rpc/push_items') {
    for (const c of req.postDataJSON().changes) { const k = `${c.kind} ${c.id}`; if (!(saved.get(k)?.changed_at >= c.changed_at)) saved.set(k, { ...c, version: ++version }) }
    return route.fulfill({ status: 204, headers: cors })
  }
  if (url.pathname === '/rest/v1/items') return send([...saved.values()].filter((r) => r.version > Number(url.searchParams.get('version').slice(3))).sort((a, b) => a.version - b.version).slice(0, Number(url.searchParams.get('limit'))))
  if (url.pathname === '/functions/v1/import-recipe') {
    if (!req.postDataJSON().url.includes('chili')) return send({ problem: 'refused' })
    return send({ url: 'https://www.example.com/chili', recipe: { name: 'Lentil chili', recipeYield: ['6', '6 servings'], recipeIngredient: ['1½ cups rice', '2 cans black beans'], recipeInstructions: [{ text: 'Simmer it all.' }] } })
  }
  return send({ message: `no stand-in for ${url.pathname}` }, 500)
}
await context.route('https://*.supabase.co/**', cloud)
const page = await context.newPage()
page.setDefaultTimeout(6000)
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))
page.on('console', (m) => { if (m.type() === 'error' && !/404|ERR_FAILED|ERR_INTERNET|status of 400/.test(m.text())) errors.push(m.text()) })
const button = (name) => page.getByRole('button', { name })
const link = (name) => page.getByRole('link', { name })
const tab = (name) => page.locator('.nav').getByRole('link', { name })
const see = (text) => page.getByText(text).first().waitFor({ timeout: 5000 }).catch(async (e) => { await page.screenshot({ path: join(shots, 'failed.png') }); throw e })
let shot = 0
const snap = async (name) => {
  await page.waitForTimeout(150)
  const wide = await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)
  assert.ok(wide <= 0, `${name} scrolls sideways by ${wide}px`)
  await page.screenshot({ path: join(shots, `${String(++shot).padStart(2, '0')}-${name}.png`) })
}
const step = (s) => console.log('ok  ' + s)

await page.goto('http://localhost:4179/')
await see('Add your first recipe'); await snap('start')

// Import
await link('Add a recipe').click()
await page.getByLabel('Paste the recipe').fill('Chicken burrito bowls\nServes 4\n\nIngredients\n600 g chicken thighs\n1⅓ cups rice\n1 can black beans\n1½ bell peppers\n1 jar salsa\n80 g grated cheddar\n1½ tbsp olive oil\n3 cups water\nSalt to taste\n\nMethod\n1. Rinse the rice, then simmer it covered in the water.\n2. Slice the peppers and drain the beans.\n3. Sear the chicken in the oil.\n4. Stir in the beans and salsa, then add salt.\n5. Fill 8 containers and top with cheddar.')
await button('Read recipe').click()
await see('2 ingredients need an answer'); await snap('check-recipe')
assert.ok(await button('Save recipe').isDisabled())
await button(/^Chicken thighs, skinless, 726 kcal/).click()
await page.getByLabel('Grams of Salsa').fill('160')
await button('Save recipe').click()
await see('Portions to prep'); step('import asks about unclear ingredients, then saves')

// Scale
for (let i = 0; i < 4; i++) await button('More portions').click()
await see('1.2 kg'); await snap('recipe')
await button(/Add \d+ to groceries/).click()
await see('left to get'); await see('2 cans')
await page.getByLabel('Add something else').fill('Coffee'); await button('Add').click(); await see('Coffee')
await snap('groceries'); step('8 portions double the amounts and fill the grocery list')

// Scan with the camera, straight from the grocery list
await link('Scan groceries into pantry').click()
await button('Start camera').click()
await see('New item, from Open Food Facts'); await snap('scan')
await see('On your list as cheddar')
await page.locator('input[type=date]').fill('2027-02-10')
await button('Add to pantry').click()
await see('Hold the bars inside the frame'); step('the camera reads a barcode and the product goes into the pantry')

// Unknown product, typed label per serving. Leaving the screen turns the camera off first.
await tab('Pantry').click(); await see('Cheddar'); await tab('Scan').click(); await button('Start camera').waitFor()
await page.getByLabel('Barcode number').fill('00602556'); await button('Find').click()
await see('have this one. Fill it in once')
await page.getByLabel('Product name').fill('Store salsa')
await button('Pick').click(); await page.getByLabel('Search foods').fill('salsa'); await page.getByRole('button', { name: /^Salsa/ }).first().click()
for (const [k, v] of [['Serving size in grams', '30'], ['Calories', '10'], ['Protein, g', '0,5'], ['Carbohydrate, g', '2'], ['Fat, g', '0'], ['Pack size in grams', '430']]) await page.getByLabel(k, { exact: true }).fill(v)
await snap('new-product'); await button('Add to pantry').click()
online = false
await page.getByLabel('Barcode number').fill('12345670'); await button('Find').click(); await see('reach Open Food Facts'); await button('Skip').click()
await page.getByLabel('Barcode number').fill('00602556'); await button('Find').click(); await see('Store salsa'); await button('Skip').click()
step('an unknown product is remembered, and scanning copes without a connection')

// Produce without barcodes
await tab('Groceries').click(); await see('Bell peppers')
assert.equal(await page.getByRole('checkbox', { name: /^Cheddar/ }).count(), 0, 'scanned cheddar should be off the list')
for (const c of await page.getByRole('checkbox').all()) await c.click()
await see('All in the cart'); await button(/ticked away without scanning/).click()
await see('left off, because you have enough'); step('ticked items go into the pantry and leave the list')
await tab('Pantry').click(); await see('400 g'); await snap('pantry')

// Cook
await tab('Recipes').click(); await see(/All \d+ in pantry/); await snap('recipes')
await page.getByRole('link', { name: /Chicken burrito/ }).click()
await link('Start cooking').click(); await see('Step 1 of 5'); await see('For this step')
await button('Next step').click(); await button('Next step').click(); await see('1.2 kg'); await snap('cook')
await button('Next step').click(); await button('Next step').click(); await link('Finish cooking').click()
await page.getByLabel('Grams of Cheddar').fill('200'); await see('200 g left in pantry'); await snap('finish')
const kcal = await page.locator('.macros b').first().textContent()
await button('Save 8 portions').click()
await see('8 portions ready'); await see(`${kcal} kcal`)
await button('Ate one').click(); await see('7 portions ready')
await button('Undo').click(); await see('8 portions ready')
await button('Ate one').click(); await see('7 portions ready'); await snap('prepped')
step('finishing takes ingredients from the pantry, and eating a portion can be undone')
await tab('Pantry').click(); await see('200 g')
await tab('Groceries').click(); await see('Nothing to buy'); assert.equal(await page.getByText('Chicken burrito bowls').count(), 0, 'a cooked recipe should leave the list')

// Staples
await tab('Pantry').click(); await page.getByRole('button', { name: /^Olive oil: have/ }).click(); await see('Running low')
await snap('staples'); await tab('Groceries').click(); await see('Olive oil'); step('a staple that runs low goes on the grocery list')

// Flavorish ZIP
await page.goto('http://localhost:4179/#/import')
await page.locator('input[type=file]').setInputFiles({ name: 'flavorish-recipes.zip', mimeType: 'application/zip', buffer: Buffer.from(zipSync({ 'manifest.json': strToU8('{}'), 'recipes/1.json': strToU8(JSON.stringify({ title: 'Turkey chili', servings: 6, ingredients: ['900 g ground turkey', '2 cans kidney beans', '1 packet mystery mix'], instructions: ['Brown the turkey.', 'Simmer with the beans.'] })) })) })
await see('Turkey chili'); await see('Needs a check'); await page.getByRole('link', { name: /Turkey chili/ }).click(); await see('1 ingredient to check')
await page.getByText('1 ingredient to check').click(); await see('Edit recipe'); await button('Remove 1 packet mystery mix').click(); await button('Save recipe').click(); await see('Portions to prep')
assert.equal(await page.getByText('to check').count(), 0); step('a Flavorish ZIP imports, and unclear lines get asked about')

// Plan
await tab('Recipes').click(); await link(/Weekly plan/).click()
await button('Later').click()
for (const s of ['lunch', 'dinner']) await page.getByRole('button', { name: new RegExp(`${s}, open`) }).first().click()
await see('5 left'); await snap('week'); step('portions can be planned over the week')

// Backup, and everything survives a restart
await page.goto('http://localhost:4179/#/settings')
const [file] = await Promise.all([page.waitForEvent('download'), button('Save a backup').click().catch(() => {})]).catch(() => [null])
if (file) {
  const path = join(shots, 'backup.json'); await file.saveAs(path)
  await page.locator('input[type=file]').setInputFiles(path); await button('Replace everything').click(); await see('Backup restored')
  step('a backup can be saved and restored')
} else assert.fail('no backup file')
await page.evaluate(() => navigator.serviceWorker.ready); await page.waitForTimeout(1500)
await context.setOffline(true); await page.goto('http://localhost:4179/#/prepped'); await page.reload(); await see('7 portions ready')
step('the app opens without a connection and keeps its data')

// Sign in, sync to a second device, and import from a link
await context.setOffline(false)
await page.goto('http://localhost:4179/#/import'); await see('Import from a link'); await page.goto('http://localhost:4179/#/settings')
await page.getByLabel('Email').fill('cook@example.com'); await page.getByLabel(/^Password/).fill('wrong password'); await snap('sign-in')
await button('Create account').click(); await see('We sent an email to cook@example.com')
await button('Sign in').click(); await see('That email and password don’t match an account')
await page.getByLabel(/^Password/).fill('correct horse'); await button('Sign in').click()
await see('Signed in as cook@example.com'); await see('Up to date'); await snap('account')
assert.ok([...saved.keys()].some((k) => k.startsWith('batches ')), 'data from before signing in should be sent')
assert.ok([...saved.values()].filter((r) => r.kind === 'foods').length < 200)

const laptop = await browser.newContext({ viewport: { width: 1200, height: 800 } }); await laptop.route('https://*.supabase.co/**', cloud)
const second = await laptop.newPage(); second.setDefaultTimeout(6000); second.on('pageerror', (e) => errors.push(`second: ${e}`))
await second.goto('http://localhost:4179/#/settings')
await second.getByLabel('Email').fill('cook@example.com'); await second.getByLabel(/^Password/).fill('correct horse'); await second.getByRole('button', { name: 'Sign in' }).click()
await second.getByText('Up to date').waitFor()
await second.goto('http://localhost:4179/#/prepped'); await second.getByText('7 portions ready').waitFor()
await second.screenshot({ path: join(shots, 'second-device.png') })
await second.getByRole('button', { name: 'Ate one' }).click(); await second.getByText('6 portions ready').waitFor()
await second.waitForResponse((r) => r.url().includes('push_items'))
await page.goto('http://localhost:4179/#/settings'); await button('Sync now').click(); await see('Up to date')
await page.goto('http://localhost:4179/#/prepped'); await see('6 portions ready'); step('a second device gets everything, and its changes come back')

await page.goto('http://localhost:4179/#/import')
await page.getByLabel('Link to a recipe').fill('https://www.example.com/private'); await button('Get recipe').click(); await see('let apps read its pages'); await snap('import-refused')
await page.getByLabel('Link to a recipe').fill('https://www.example.com/chili'); await button('Get recipe').click(); await see('Check the recipe')
assert.equal(await page.getByLabel('Name').inputValue(), 'Lentil chili'); await snap('import-link')
const pushed = page.waitForResponse((r) => r.url().includes('push_items'))
await button('Save recipe').click(); await see('Portions to prep'); await link('example.com').waitFor(); await snap('imported'); await pushed
await second.goto('http://localhost:4179/#/settings'); await second.getByRole('button', { name: 'Sync now' }).click(); await second.getByText('Up to date').waitFor()
await second.goto('http://localhost:4179/#/'); await second.getByText('Lentil chili').click(); await second.getByRole('link', { name: 'Edit' }).click()
const removed = second.waitForResponse((r) => r.url().includes('push_items'))
await second.getByRole('button', { name: 'Delete recipe' }).click(); await second.getByText('Lentil chili deleted').waitFor(); await removed
await page.goto('http://localhost:4179/#/settings'); await button('Sync now').click(); await see('Up to date'); await page.goto('http://localhost:4179/#/'); await see('Turkey chili')
await page.getByText('Lentil chili').waitFor({ state: 'detached' }); step('a recipe imports from a link, reaches the other device, and is deleted on both')
await page.goto('http://localhost:4179/#/settings'); await button('Sign out').click(); await see('Sync your devices')
await page.goto('http://localhost:4179/#/prepped'); await see('6 portions ready'); step('signing out keeps the data on the device')
await page.goto('http://localhost:4179/#error=access_denied&error_code=otp_expired'); await page.reload(); await see('That email link was already used')
assert.deepEqual(errors, [])
await browser.close(); await server.close()
console.log(`Screenshots are in ${shots}`)
process.exit(0)
