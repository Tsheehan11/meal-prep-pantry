# Meal Prep

A phone app for meal prepping: scale recipes to any number of portions, buy only what the pantry is short of, scan groceries in by barcode, cook, and keep track of the portions in the fridge and freezer.

It is a web app that installs to the home screen and works offline. Everything you enter stays on your device. Settings has a backup file you can save and restore.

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
- `src/scanner.ts` reads barcodes with zxing-wasm. Safari's own barcode reader is broken, and the zoom and crop settings were tested on an iPhone 12 Pro Max.

## Food data

- Ingredients: USDA National Nutrient Database for Standard Reference, release 28 (public domain). `tools/build-foods.mjs` rebuilds the tables, and `tools/common-foods.txt` lists the everyday foods with their aisle and typical sizes.
- Barcodes: [Open Food Facts](https://world.openfoodfacts.org), under the Open Database License.
