import { createClient } from '@supabase/supabase-js'

// Both values are meant to be public: they only name the project. What a person can read or change is
// decided on the server, by the rules in supabase/migrations.
export const cloud = createClient('https://yludaullcperdajlibqo.supabase.co', 'sb_publishable_kmoN0mHEqsOyRfREDKdLFA_HO6zSYSc')

/** Where the links in sign-up and password emails lead back to. */
const home = () => window.location.origin + window.location.pathname

const REASONS: Record<string, string> = {
  invalid_credentials: 'That email and password don’t match an account.',
  email_not_confirmed: 'Tap the link in the email we sent you first, then sign in.',
  email_address_not_authorized: 'Only the email address of the Supabase account can be used here.',
  over_email_send_rate_limit: 'Too many emails were sent. Wait an hour, then try again.',
  user_already_exists: 'You already have an account. Sign in instead.',
  weak_password: 'Choose a longer password.',
  same_password: 'That is already your password.',
  signup_disabled: 'New accounts are switched off.',
}
/** Thrown with a sentence that can be shown as it is. */
export class Told extends Error {}
const told = (e: { code?: string; status?: number; message: string }) =>
  new Told(REASONS[e.code ?? ''] ?? (e.status ? `That didn’t work: ${e.message}` : 'The server can’t be reached. Check your connection, then try again.'))

export async function signIn(email: string, password: string) {
  const { error } = await cloud.auth.signInWithPassword({ email, password })
  if (error) throw told(error)
}
/** True when signed in right away, false when the email address has to be confirmed first. */
export async function signUp(email: string, password: string) {
  const { data, error } = await cloud.auth.signUp({ email, password, options: { emailRedirectTo: home() } })
  if (error) throw told(error)
  if (data.user?.identities?.length === 0) throw new Told(REASONS.user_already_exists)
  return !!data.session
}
export async function sendReset(email: string) {
  const { error } = await cloud.auth.resetPasswordForEmail(email, { redirectTo: home() })
  if (error) throw told(error)
}
export async function setPassword(password: string) {
  const { error } = await cloud.auth.updateUser({ password })
  if (error) throw told(error)
}
/** Only this device is signed out. */
export const signOut = () => cloud.auth.signOut({ scope: 'local' })

const PROBLEMS: Record<string, string> = {
  address: 'That isn’t a web address. Copy the link from your browser.',
  unreachable: 'That website isn’t answering. Try again later, or paste the recipe below.',
  refused: 'That website doesn’t let apps read its pages. Copy the recipe from the page and paste it below.',
  missing: 'There is no page at that link. Check that you copied all of it.',
  'no-recipe': 'No recipe was found on that page. Copy the recipe from the page and paste it below.',
}
export async function fetchRecipe(url: string): Promise<{ url: string; recipe: unknown }> {
  const { data, error } = await cloud.functions.invoke('import-recipe', { body: { url } })
  if (error) throw new Told((error.context as Response | undefined)?.status === 401 ? 'Sign in again in Settings, then try the link once more.' : 'The link can’t be read right now. Check your connection, or paste the recipe below.')
  if (!data?.recipe) throw new Told(PROBLEMS[data?.problem] ?? PROBLEMS.unreachable)
  return data
}
