# Meal Prep

A phone app for meal prepping: scale recipes to any number of portions, buy only what the pantry is short of, scan groceries in by barcode, cook, and keep track of the portions in the fridge and freezer.

It is a web app that installs to the home screen and works offline. Everything is stored on the device. Signing in is optional: it keeps your devices in sync and lets you import recipes from a link. Settings also has a backup file you can save and restore.

## Run it

    npm install
    npm run dev        # develop
    npm test           # portion, pantry and import calculations
    npm run build && npm run test:app   # walk through every screen in Chrome

Pushing to `main` tests the app and publishes it to GitHub Pages.

## How it works

- `src/lib` holds the calculations, with no screens or storage in them.
  - Every amount is in grams. A recipe line such as "1⅓ cups rice" is converted when it is added.
  - The grocery list is worked out from the listed recipes minus the pantry each time, so it is never out of date.
  - Cooking takes the pack with the nearest best-before date first, and uses that pack's own label for the nutrition.
- `src/db.ts` stores everything in IndexedDB through Dexie.
- Syncing (`src/sync.ts`): `src/db.ts` marks every row that changes, in the same transaction as the change. Marked rows are sent to one Supabase table, `items`, and changes from other devices are fetched by version number. The latest change to a row wins, and deletions sync too.
- Importing from a link: `supabase/functions/import-recipe` fetches the page and returns the schema.org recipe in it. Some websites refuse, and then the recipe has to be pasted.
- `src/scanner.ts` reads barcodes with zxing-wasm. Safari's own barcode reader is broken, and the zoom and crop settings were tested on an iPhone 12 Pro Max.

## Supabase

The app uses its own Supabase project. `supabase/migrations` holds the table and the rules that let each person reach only their own rows, and `supabase/functions` holds the importer. Both are already live. The key in `src/cloud.ts` is the publishable one, which is meant to be public.

Under Authentication > URL Configuration, the Site URL has to be the address of the app, or the links in sign-up and password emails lead nowhere. Supabase's built-in email service only writes to members of the Supabase organization, so nobody else can create an account.

## Food data

- Ingredients: USDA National Nutrient Database for Standard Reference, release 28 (public domain). `tools/build-foods.mjs` rebuilds the tables, and `tools/common-foods.txt` lists the everyday foods with their aisle and typical sizes.
- Barcodes: [Open Food Facts](https://world.openfoodfacts.org), under the Open Database License.
