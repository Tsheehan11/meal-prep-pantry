import { useEffect, useState } from 'react'
import { backup, restore } from '../db'
import { today } from '../lib/dates'
import { Back, toast } from '../ui/parts'

export function Settings() {
  const [kept, setKept] = useState<boolean | null>(null)
  const [file, setFile] = useState<File | null>(null)
  useEffect(() => { navigator.storage?.persisted?.().then(setKept, () => {}) }, [])
  const save = async () => {
    const f = new File([await backup()], `meal-prep-backup-${today()}.json`, { type: 'application/json' })
    // On a phone the share sheet can save to Files. Elsewhere, download it.
    if (navigator.canShare?.({ files: [f] }) && matchMedia('(pointer: coarse)').matches) return void navigator.share({ files: [f] }).catch(() => {})
    const a = document.createElement('a')
    a.href = URL.createObjectURL(f); a.download = f.name; a.click()
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000)
  }
  const load = async () => {
    try { await restore(await file!.text()); toast('Backup restored') } catch { toast('That file isn’t a backup from this app. Nothing changed.') }
    setFile(null)
  }
  return (
    <main>
      <Back to="/">Recipes</Back>
      <h1>Settings and backup</h1>
      <section className="card pad stack"><h2>Your data</h2><p>Recipes, pantry and meals are stored only on this device. Save a backup now and then, and before you change phones.</p>{kept === false && <p className="soft">Add the app to your home screen to make it less likely that your phone clears its data.</p>}
        <button type="button" className="btn" onClick={save}>Save a backup</button>
        <label className="btn ghost">Restore a backup<input type="file" accept="application/json,.json" className="hide" onChange={(e) => { setFile(e.target.files?.[0] ?? null); e.target.value = '' }} /></label>
        {file && <div className="note stack"><p>This replaces everything in the app with {file.name}.</p><button type="button" className="btn danger" onClick={load}>Replace everything</button><button type="button" className="btn ghost" onClick={() => setFile(null)}>Cancel</button></div>}
      </section>
      <section className="card pad stack"><h2>Where the numbers come from</h2><p>Ingredients use the USDA National Nutrient Database, release 28. Scanned products use <a href="https://world.openfoodfacts.org" target="_blank" rel="noreferrer">Open Food Facts</a>, written by volunteers and shared under the Open Database License. Labels you type in always win.</p></section>
    </main>
  )
}
