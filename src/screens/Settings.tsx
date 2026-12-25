import { useEffect, useState } from 'react'
import { backup, restore } from '../db'
import { sendReset, setPassword, signIn, signOut, signUp, Told } from '../cloud'
import { today } from '../lib/dates'
import { passwordChanged, syncNow, useSync } from '../sync'
import { Back, toast } from '../ui/parts'

export function Settings() {
  const { email } = useSync()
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
      <Account />
      <section className="card pad stack"><h2>Your data</h2><p>{email ? 'Recipes, pantry and meals are stored on this device and in your account.' : 'Recipes, pantry and meals are stored only on this device. Sign in to keep a copy in your account, or save a backup now and then.'}</p>{kept === false && <p className="soft">Add the app to your home screen to make it less likely that your phone clears its data.</p>}
        <button type="button" className="btn" onClick={save}>Save a backup</button>
        <label className="btn ghost">Restore a backup<input type="file" accept="application/json,.json" className="hide" onChange={(e) => { setFile(e.target.files?.[0] ?? null); e.target.value = '' }} /></label>
        {file && <div className="note stack"><p>This replaces everything in the app with {file.name}{email && ', on your other devices too'}.</p><button type="button" className="btn danger" onClick={load}>Replace everything</button><button type="button" className="btn ghost" onClick={() => setFile(null)}>Cancel</button></div>}
      </section>
      <section className="card pad stack"><h2>Where the numbers come from</h2><p>Ingredients use the USDA National Nutrient Database, release 28. Scanned products use <a href="https://world.openfoodfacts.org" target="_blank" rel="noreferrer">Open Food Facts</a>, written by volunteers and shared under the Open Database License. Labels you type in always win.</p></section>
    </main>
  )
}

const SAID = { idle: 'Up to date', syncing: 'Syncing', offline: 'No connection. Changes are sent when you’re back online.', failed: 'The server can’t be reached. Your changes are safe here, and the app keeps trying.' }

function Account() {
  const s = useSync()
  const [email, setEmail] = useState('')
  const [password, setPass] = useState('')
  const [busy, setBusy] = useState(false)
  const [say, setSay] = useState<{ text: string; bad?: boolean } | null>(null)
  const run = async (f: () => Promise<string | void>) => {
    setBusy(true); setSay(null)
    try { const text = await f(); if (text) setSay({ text }) } catch (e) { setSay({ text: e instanceof Told ? e.message : 'That didn’t work. Try again.', bad: true }) }
    setBusy(false)
  }
  const message = say && <p className={say.bad ? 'note warn' : 'note'} role="status">{say.text}</p>
  const secret = (label: string, use: 'new-password' | 'current-password') =>
    <label className="lab">{label}<input className="field" type="password" required minLength={8} autoComplete={use} value={password} onChange={(e) => setPass(e.target.value)} /></label>

  if (s.newPassword) return (
    <form className="card pad stack" onSubmit={(e) => { e.preventDefault(); void run(async () => { await setPassword(password); setPass(''); passwordChanged(); toast('Password changed') }) }}>
      <h2>Choose a new password</h2>{secret('New password, 8 characters or more', 'new-password')}<button className="btn" disabled={busy}>Save password</button>{message}
    </form>
  )
  if (s.email) return (
    <section className="card pad stack"><h2>Account</h2><p>Signed in as {s.email}</p>
      <p className="soft" role="status">{SAID[s.status]}{s.status === 'idle' && s.at ? `, ${new Date(s.at).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}` : ''}</p>
      <div className="actions"><button type="button" className="btn ghost" disabled={s.status === 'syncing'} onClick={() => void syncNow()}>Sync now</button><button type="button" className="btn ghost" onClick={() => void signOut()}>Sign out</button></div>
      <p className="soft">Signing out keeps what is on this device.</p>
    </section>
  )
  const mail = email.trim()
  return (
    <form className="card pad stack" onSubmit={(e) => { e.preventDefault(); void run(() => signIn(mail, password).then(() => setPass(''))) }}>
      <h2>Sync your devices</h2><p>Sign in with the same account on your phone and computer. It also lets you import recipes from a link.</p>
      <label className="lab">Email<input className="field" type="email" required autoComplete="username" value={email} onChange={(e) => setEmail(e.target.value)} /></label>
      {secret('Password, 8 characters or more', 'current-password')}
      <button className="btn" disabled={busy}>Sign in</button>
      <button type="button" className="btn ghost" disabled={busy} onClick={(e) => { if (e.currentTarget.form!.reportValidity()) void run(async () => { if (!(await signUp(mail, password))) return `We sent an email to ${mail}. Tap the link in it, then come back here and sign in.` }) }}>Create account</button>
      <button type="button" className="link" disabled={busy || !mail} onClick={() => void run(async () => { await sendReset(mail); return `If ${mail} has an account, a link to choose a new password is on its way.` })}>Forgot your password?</button>
      {message}
    </form>
  )
}
