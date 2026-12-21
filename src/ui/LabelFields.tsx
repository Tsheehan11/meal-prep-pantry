import type { Nutrition } from '../lib/types'
import { per100 } from '../lib/nutrition'
import { NumberBox } from './parts'

export interface Label { serving: number | null; n: (number | null)[] }
export const emptyLabel = (l: Label) => l.n.every((v) => v === null)
/** Per 100 g, or null until every box is filled in. */
export const labelNutrition = (l: Label): Nutrition | null =>
  l.serving && l.n.every((v) => v !== null) ? per100(l.n as Nutrition, l.serving) : null

/** The nutrition label, typed in the way the package prints it. */
export const LabelFields = ({ label, set }: { label: Label; set: (l: Label) => void }) => (
  <fieldset className="label">
    <legend>Nutrition label</legend>
    <label><span>Serving size, in g or ml</span><NumberBox label="Serving size in grams" value={label.serving} set={(serving) => set({ ...label, serving })} /></label>
    {['Calories', 'Protein, g', 'Carbohydrate, g', 'Fat, g'].map((name, i) => (
      <label key={name}><span>{name}</span><NumberBox label={name} value={label.n[i]} set={(v) => set({ ...label, n: label.n.map((x, j) => (j === i ? v : x)) })} /></label>
    ))}
  </fieldset>
)
