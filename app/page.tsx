'use client'
import { useEffect, useState, useCallback } from 'react'
import { api, type User, message } from './api'
import { Mark } from './brand'
import Workspace from './workspace'

export default function Page() {
  const [user, setUser] = useState<User>()
  const [problem, setProblem] = useState('')
  const open = useCallback(() => {
    setUser(undefined)
    const start = () => api<User>('workspace', {})
    // Serialize simultaneous first visits so tabs share the same browser session.
    const ready = async () =>
      navigator.locks ? navigator.locks.request('chatdocument-session', start) : start()
    ready()
      .then(setUser)
      .catch((error) => setProblem(message(error)))
  }, [])
  useEffect(open, [open])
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
  return <Workspace key={user.id} user={user} signOut={open} signIn={setUser} />
}
