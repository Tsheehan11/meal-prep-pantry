import { StrictMode, useEffect } from 'react'
import { createRoot } from 'react-dom/client'
import '@fontsource/schibsted-grotesk/latin-400.css'
import '@fontsource/schibsted-grotesk/latin-600.css'
import '@fontsource/schibsted-grotesk/latin-700.css'
import '@fontsource/schibsted-grotesk/latin-800.css'
import '@fontsource/kalam/latin-700.css'
import './style.css'
import { DataProvider, useData } from './data'
import { loadFoods } from './db'
import { useRoute } from './router'
import { AddRecipe, EditRecipe } from './screens/AddRecipe'
import { Cook, Finish } from './screens/Cook'
import { Groceries } from './screens/Groceries'
import { Pantry } from './screens/Pantry'
import { Prepped } from './screens/Prepped'
import { Recipe } from './screens/Recipe'
import { Recipes } from './screens/Recipes'
import { Scan } from './screens/Scan'
import { Settings } from './screens/Settings'
import { WeekPlan } from './screens/WeekPlan'
import { startSync } from './sync'
import { Nav, Toast, toast } from './ui/parts'

function App() {
  const { parts, query } = useRoute()
  const { recipes } = useData()
  const [page = 'recipes', id, sub] = parts
  const r = recipes.get(id ?? '')
  useEffect(() => { window.scrollTo(0, 0) }, [page, id, sub])
  const missing = <main><h1>That page isn’t here</h1><a className="btn" href="#/">See recipes</a></main>
  const [screen, tab] =
    page === 'recipes' ? [<Recipes />, 'Recipes']
      : page === 'import' ? [<AddRecipe />, 'Recipes']
        : page === 'recipe' && r ? [sub === 'edit' ? <EditRecipe key={r.id} r={r} /> : <Recipe r={r} />, 'Recipes']
          : page === 'cook' && r ? [<Cook r={r} step={Number(query.get('step')) || 0} />, null]
            : page === 'finish' && r ? [<Finish key={r.id} r={r} />, null]
              : page === 'groceries' ? [<Groceries />, 'Groceries']
                : page === 'scan' ? [<Scan />, 'Scan']
                  : page === 'pantry' ? [<Pantry />, 'Pantry']
                    : page === 'prepped' ? [<Prepped />, 'Prepped']
                      : page === 'plan' ? [<WeekPlan />, 'Recipes']
                        : page === 'settings' ? [<Settings />, 'Recipes'] : [missing, 'Recipes']
  return <div className={tab ? 'app' : 'app bare'}>{screen}<Toast />{tab && <Nav tab={tab as string} />}</div>
}

// A used or expired link from a sign-in email comes back with an error in place of a screen.
const badLink = window.location.hash.includes('error_code=')
const root = createRoot(document.getElementById('root')!)
loadFoods().then(
  () => {
    root.render(<StrictMode><DataProvider><App /></DataProvider></StrictMode>)
    startSync()
    if (badLink) { window.location.replace('#/settings'); setTimeout(() => toast('That email link was already used or is too old. Try signing in, or ask for a new one.'), 500) }
  },
  () => root.render(<main><h1>The app can’t store data here</h1><p>Private browsing blocks it. Open the app in a normal tab, or from your home screen.</p></main>),
)
// Asks the browser not to clear the pantry when the phone runs low on space.
void navigator.storage?.persist?.()
