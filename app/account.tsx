import { useState, type FormEvent } from 'react'
import { ArrowRight, Eye, EyeOff, LoaderCircle } from 'lucide-react'
import { api, message, type User } from './api'
import { Dialog } from './dialog'

export function Account({
  workspace,
  hasFiles,
  initialLogin,
  close,
  onSuccess,
}: {
  workspace: string
  hasFiles: boolean
  initialLogin: boolean
  close: () => void
  onSuccess: (user: User) => void
}) {
  const [login, setLogin] = useState(initialLogin)
  const [save, setSave] = useState(true)
  const [busy, setBusy] = useState(false)
  const [show, setShow] = useState(false)
  const [error, setError] = useState('')
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      onSuccess(
        await api<User>(
          login ? 'login' : 'signup',
          { ...Object.fromEntries(new FormData(e.currentTarget)), save: !login || save },
          'POST',
          workspace,
        ),
      )
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Dialog
      title={login ? 'Sign in' : hasFiles ? 'Save your library' : 'Create your account'}
      close={close}
    >
      <div className="intro">
        <form onSubmit={submit}>
          <p>
            {hasFiles
              ? 'Keep your documents across devices. Your chat will reset when you switch to your account.'
              : login
                ? 'Open your saved documents.'
                : 'Keep your documents across visits and devices.'}
          </p>
          <label htmlFor="email">Email address</label>
          <input
            required
            id="email"
            name="email"
            type="email"
            autoComplete="email"
            maxLength={254}
            placeholder="you@example.com"
          />
          <label htmlFor="password">Password</label>
          <div className="relative">
            <input
              required
              id="password"
              name="password"
              type={show ? 'text' : 'password'}
              autoComplete={login ? 'current-password' : 'new-password'}
              minLength={8}
              maxLength={128}
              placeholder={login ? 'Enter your password' : 'At least 8 characters'}
            />
            <button
              type="button"
              className="reveal icon"
              onClick={() => setShow(!show)}
              aria-label={show ? 'Hide password' : 'Show password'}
            >
              {show ? <EyeOff /> : <Eye />}
            </button>
          </div>
          {hasFiles && login && (
            <>
              <label className="save-choice">
                <input type="checkbox" checked={save} onChange={(e) => setSave(e.target.checked)} />
                Save guest documents to my account
              </label>
              {!save && (
                <small className="danger">Signing in will discard the guest documents.</small>
              )}
            </>
          )}
          {error && (
            <p role="alert" className="error">
              {error}
            </p>
          )}
          <button className="primary w-full" disabled={busy}>
            {login ? 'Sign in' : 'Create account'}
            {busy ? <LoaderCircle className="animate-spin" /> : <ArrowRight />}
          </button>
          <div className="switch">
            {login ? 'New to ChatDocument?' : 'Already have an account?'}{' '}
            <button
              type="button"
              className="link"
              disabled={busy}
              onClick={() => {
                setLogin(!login)
                setError('')
                setShow(false)
              }}
            >
              {login ? 'Create an account' : 'Sign in'}
            </button>
          </div>
        </form>
      </div>
    </Dialog>
  )
}
