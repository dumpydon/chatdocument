'use client'
import { useEffect, useState, type FormEvent } from 'react'
import { ArrowRight, Eye, EyeOff, LoaderCircle, LockKeyhole } from 'lucide-react'
import { api, ApiError, message } from './api'
import { Brand, Example, Mark } from './brand'
import Workspace from './workspace'

type User = { id: string; email: string }
export default function Page() {
  const [user, setUser] = useState<User | null>()
  const [problem, setProblem] = useState('')
  useEffect(() => {
    api<User>('me')
      .then(setUser)
      .catch((error) => {
        if (error instanceof ApiError && error.status === 401) setUser(null)
        else setProblem(message(error))
      })
  }, [])
  if (user === undefined)
    return (
      <main className="splash">
        <Mark size={46} />
        {problem ? (
          <>
            <p>{problem}</p>
            <button className="link" onClick={() => location.reload()}>
              Reload
            </button>
          </>
        ) : (
          <span className="sr-only">Loading</span>
        )}
      </main>
    )
  if (user) return <Workspace id={user.id} email={user.email} signOut={() => setUser(null)} />
  return <Auth onSuccess={setUser} />
}
function Auth({ onSuccess }: { onSuccess: (user: User) => void }) {
  const [login, setLogin] = useState(false)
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
          Object.fromEntries(new FormData(e.currentTarget)),
        ),
      )
    } catch (e) {
      setError(message(e))
    } finally {
      setBusy(false)
    }
  }
  return (
    <main className="auth">
      <section className="intro">
        <Brand />
        <form onSubmit={submit}>
          <h1>{login ? 'Welcome back' : 'Create your account'}</h1>
          <p>
            {login
              ? 'Sign in to continue where you left off.'
              : 'Start asking questions about your documents.'}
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
        <div className="privacy flex items-center gap-2">
          <LockKeyhole size={14} />
          Your documents are private to your account.
        </div>
      </section>
      <Example />
    </main>
  )
}
