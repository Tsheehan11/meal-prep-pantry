/** kcal, protein, carbs and fat. Per 100 g for foods and products, totals or per portion elsewhere. */
export type Nutrition = [kcal: number, protein: number, carbs: number, fat: number]
export type Place = 'Fridge' | 'Freezer' | 'Cupboard'
export const PLACES: Place[] = ['Fridge', 'Freezer', 'Cupboard']
export const AISLES = ['Produce', 'Meat', 'Dairy', 'Frozen', 'Bakery', 'Cans', 'Dry goods', 'Oils and sauces', 'Baking', 'Spices', 'Other']

/** An ingredient as recipes name it, such as "Black beans, canned". */
export interface Food {
  id: string
  name: string
  n: Nutrition
  aisle: string
  place: Place
  /** Grams in one 240 ml cup. */
  cup?: number
  /** Grams in one `unit`, such as a can or a pepper. */
  each?: number
  unit?: string
  /** Other names a recipe may use, in the singular. */
  names: string[]
  /** The USDA food the nutrition comes from. Missing for foods the user made. */
  usda?: string
  mine?: boolean
}

/** One barcode, filed under a food. */
export interface Product {
  barcode: string
  name: string
  foodId: string
  packGrams: number
  /** From the label, per 100 g. Missing when the label is unknown, then the food's own values count. */
  n?: Nutrition
  source: 'openfoodfacts' | 'you'
}

export interface RecipeItem { foodId: string; grams: number; text: string }

export interface Recipe {
  id: string
  name: string
  portions: number
  /** How many portions Trevor last chose to prep. */
  prep: number
  items: RecipeItem[]
  steps: string[]
  createdAt: number
}

/** Something in the pantry. The same food can be there several times, with different dates. */
export interface Lot {
  id: string
  foodId: string
  grams: number
  place: Place
  barcode?: string
  /** yyyy-mm-dd */
  bestBefore?: string
  addedOn: string
  addedGrams: number
  addedAt: number
}

/** A recipe on the grocery list. What to buy is worked out from the pantry, never stored. */
export interface ListRecipe { recipeId: string; portions: number }
export interface ListExtra { id: string; name: string; got: boolean }

export interface Batch {
  id: string
  recipeId: string
  name: string
  /** Per portion. */
  n: Nutrition
  fridge: number
  freezer: number
  cookedOn: string
  fridgeBy: string
}

export interface Eaten { id: string; batchId: string; name: string; n: Nutrition; on: string; slot?: string }

export type Meal = 'breakfast' | 'lunch' | 'dinner'
export const MEALS: Meal[] = ['breakfast', 'lunch', 'dinner']
export interface Plan { id: string; date: string; meal: Meal; batchId: string; name: string; kcal: number; eaten: boolean }
