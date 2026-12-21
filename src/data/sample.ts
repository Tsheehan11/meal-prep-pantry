import type { Recipe } from '../lib/types'

export const SAMPLE: Recipe = {
  id: 'sample-burrito-bowls', name: 'Chicken burrito bowls', portions: 4, prep: 8, createdAt: 0,
  items: [
    { foodId: 'chicken-thighs-skinless', grams: 600, text: '600 g skinless chicken thighs' },
    { foodId: 'long-grain-rice-dry', grams: 240, text: '1⅓ cups rice' },
    { foodId: 'black-beans-canned', grams: 240, text: '1 can black beans' },
    { foodId: 'bell-peppers', grams: 200, text: '1½ bell peppers' },
    { foodId: 'salsa', grams: 160, text: '⅔ cup salsa' },
    { foodId: 'cheddar', grams: 80, text: '¾ cup grated cheddar' },
    { foodId: 'olive-oil', grams: 20, text: '1½ tbsp olive oil' },
  ],
  steps: [
    'Rinse the rice, then simmer it covered for about 15 minutes. Leave it off the heat for 10 more.',
    'Slice the peppers and drain the beans while the rice cooks.',
    'Sear the chicken in the oil until it reaches 74°C in the middle. Work in batches so the pan stays hot.',
    'Soften the peppers in the same pan, then stir in the beans and salsa. About 6 minutes.',
    'Slice the chicken, fill the containers and top with cheddar. Refrigerate or freeze within 2 hours.',
  ],
}
