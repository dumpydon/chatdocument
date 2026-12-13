import { useState, useRef, useEffect, useCallback } from 'react'
import {
  Upload,
  Clock3,
  Bookmark,
  Files,
  FileText,
  FileUp,
  LogOut,
  PanelLeft,
  SquarePen,
  Ellipsis,
  Trash2,
  RefreshCw,
  ArrowUp,
  Sparkles,
  LoaderCircle,
  Plus,
  X,
  BookOpen,
  ChevronRight,
  Check,
} from 'lucide-react'
import { type DocumentInfo, type Answer, type Claim, canonical } from '../shared/library'
import { Account } from './account'
import { type User, api as requestApi, ApiError, message } from './api'
import { Brand, Mark } from './brand'
import { Dialog, Evidence } from './dialog'
import { sample } from './sample'
import { extract } from './extract'

type Library = { documents: DocumentInfo[]; revision: number }
type Turn = { question: string; answer?: Answer }
type Action =
  | { type: 'manage'; doc: DocumentInfo }
  | { type: 'delete'; doc: DocumentInfo }
  | { type: 'replace'; doc: DocumentInfo; file: File }

export default function Workspace({
  user,
  signOut,
  signIn,
}: {
  user: User
  signOut: () => void
  signIn: (user: User) => void
}) {
  const { id: account, email, expires } = user
  const [showAccount, setShowAccount] = useState<'login' | 'save'>()
  const api = useCallback(
    <T,>(path: string, data?: unknown, method?: string) =>
      requestApi<T>(path, data, method, account),
    [account],
  )
  const [library, setLibrary] = useState<Library>()
  const docs = library?.documents ?? []
  const [scope, setScope] = useState<string | null>(null)
  const selected = docs.find((d) => d.id === scope)
  const [turns, setTurns] = useState<Turn[]>([])
  const [draft, setDraft] = useState('')
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const [note, setNote] = useState('')
  const [sidebar, setSidebar] = useState(false)
  const [drag, setDrag] = useState(false)
  const [source, setSource] = useState<Claim>()
  const [action, setAction] = useState<Action>()
  const picker = useRef<HTMLInputElement>(null)
  const replacing = useRef<DocumentInfo | undefined>(undefined)
  const bottom = useRef<HTMLDivElement>(null)
  const revision = useRef<number | undefined>(undefined)
  const channel = useRef<BroadcastChannel | null>(null)
  const request = useRef(0)
  const box = useRef<HTMLTextAreaElement>(null)

  const reset = useCallback((id: string | null) => {
    setTurns([])
    setScope(id)
    setDraft('')
    setSource(undefined)
    setSidebar(false)
    setError('')
    setNote('')
  }, [])
  const fail = useCallback(
    (e: unknown) => {
      if (e instanceof ApiError && e.status === 401) {
        if (revision.current !== undefined) signOut()
        else setError('Allow cookies for this site and reload to open a private workspace.')
      } else setError(message(e))
    },
    [signOut],
  )
  const refresh = useCallback(async () => {
    const library = await api<Library>('documents')
    if (revision.current !== undefined && library.revision < revision.current) return
    if (revision.current !== undefined && library.revision !== revision.current) {
      reset(null)
      setAction(undefined)
    }
    revision.current = library.revision
    setLibrary(library)
  }, [api, reset])
  useEffect(() => {
    const sync = () => {
      if (!document.hidden) refresh().catch(fail)
    }
    sync()
    const updates = new BroadcastChannel('chatdocument')
    channel.current = updates
    updates.onmessage = sync
    window.addEventListener('focus', sync)
    return () => {
      updates.close()
      channel.current = null
      window.removeEventListener('focus', sync)
    }
  }, [refresh, fail])
  useEffect(() => {
    if (!expires) return
    const timer = setTimeout(signOut, Math.max(0, expires - Date.now() + 1000))
    return () => clearTimeout(timer)
  }, [expires, signOut])
  useEffect(() => {
    bottom.current?.scrollIntoView({ behavior: 'smooth' })
  }, [turns])
  useEffect(() => {
    if (note) {
      const t = setTimeout(() => setNote(''), 4000)
      return () => clearTimeout(t)
    }
  }, [note])

  function notifyTabs() {
    channel.current?.postMessage('refresh')
  }
  function pick(doc?: DocumentInfo) {
    replacing.current = doc
    setAction(undefined)
    picker.current?.click()
  }
  async function upload(file: File, replace?: DocumentInfo, confirmed = false) {
    if (busy || !library) return
    setError('')
    setSidebar(false)
    const match = replace ?? docs.find((d) => canonical(file.name) === canonical(d.name))
    if (match && !confirmed) {
      setAction({ type: 'replace', doc: match, file })
      return
    }
    setAction(undefined)
    setBusy('Reading document…')
    try {
      const pages = await extract(file, setBusy)
      setBusy('Indexing document…')
      const saved = await api<DocumentInfo>('documents', {
        name: file.name,
        pages,
        replace: match?.id,
      })
      notifyTabs()
      await refresh()
      reset(match && scope === match.id ? saved.id : null)
      setNote(
        pages.some((p) => !p.trim())
          ? 'Some pages had no readable text. Only text was indexed.'
          : match
            ? 'Replaced with version ' + saved.version
            : 'Document ready',
      )
    } catch (e) {
      fail(e)
    } finally {
      setBusy('')
    }
  }
  async function remove(doc: DocumentInfo) {
    setAction(undefined)
    setBusy('Deleting…')
    try {
      await api('documents/' + doc.id, undefined, 'DELETE')
      notifyTabs()
      await refresh()
      reset(null)
      setNote('Document deleted')
    } catch (e) {
      fail(e)
    } finally {
      setBusy('')
    }
  }
  async function ask(value: string) {
    const question = value.trim()
    if (!question || busy || !library) return
    const id = ++request.current
    setBusy('Searching documents…')
    setDraft('')
    setError('')
    setNote('')
    setTurns([...turns, { question }])
    try {
      const result = await api<Answer>('chat', {
        question,
        previous: turns.at(-1)?.question,
        doc: scope,
        revision: library.revision,
      })
      if (id === request.current && revision.current === library.revision)
        setTurns([...turns, { question, answer: result }])
    } catch (e) {
      if (revision.current === library.revision) {
        setDraft(question)
        setTurns(turns)
      }
      if (e instanceof ApiError && e.status === 409) await refresh().catch(fail)
      fail(e)
    } finally {
      setBusy('')
      requestAnimationFrame(() => box.current?.focus())
    }
  }
  const usingSample =
    (selected ?? (docs.length === 1 ? docs[0] : undefined))?.name === 'Travel policy.txt'
  const prompts = usingSample
    ? ['What’s the meal allowance?', 'When are receipts required?', 'How do I get reimbursed?']
    : ['Summarize the key points', 'What dates are mentioned?', 'List the main requirements']
  const waiting = turns.length > 0 && !turns.at(-1)?.answer
  const status = error || note || (!waiting && busy)
  return (
    <main
      className="workspace"
      onDragOver={(e) => {
        e.preventDefault()
        if (!busy) setDrag(true)
      }}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node)) setDrag(false)
      }}
      onDrop={(e) => {
        e.preventDefault()
        setDrag(false)
        const files = e.dataTransfer.files
        if (files.length === 1) void upload(files[0])
        else setError('Drop one file at a time.')
      }}
    >
      <input
        hidden
        type="file"
        ref={picker}
        accept=".pdf,.txt,.csv,.md"
        onChange={(e) => {
          const file = e.target.files?.[0]
          if (file) void upload(file, replacing.current)
          e.target.value = ''
        }}
      />
      {sidebar && (
        <button className="scrim" aria-label="Hide documents" onClick={() => setSidebar(false)} />
      )}
      <aside className={'sidebar ' + (sidebar ? 'open' : '')}>
        <div className="flex items-center justify-between">
          <Brand />
          <button
            className="icon mobile"
            aria-label="Close sidebar"
            onClick={() => setSidebar(false)}
          >
            <X />
          </button>
        </div>
        <button className="primary" disabled={!!busy || !library} onClick={() => pick()}>
          <Plus />
          Upload document
        </button>
        <button
          className={'doc ' + (!scope ? 'active' : '')}
          disabled={!!busy}
          onClick={() => reset(null)}
        >
          <Files />
          All documents<span className="count">{docs.length}</span>
        </button>
        <h3>Library</h3>
        <div className="doclist">
          {!docs.length && <p className="muted">{library ? 'No documents yet' : 'Loading…'}</p>}
          {docs.map((d) => (
            <div key={d.id} className={'docrow ' + (d.id === scope ? 'active' : '')}>
              <button className="doc" disabled={!!busy} title={d.name} onClick={() => reset(d.id)}>
                <FileText />
                <span className="truncate">
                  {d.name}
                  <small>
                    {d.pages} {d.pages === 1 ? 'page' : 'pages'} · v{d.version}
                  </small>
                </span>
              </button>
              <button
                aria-label={'Manage ' + d.name}
                disabled={!!busy}
                className="icon"
                onClick={() => setAction({ type: 'manage', doc: d })}
              >
                <Ellipsis />
              </button>
            </div>
          ))}
        </div>
        {email ? (
          <footer>
            <span className="avatar">{email[0].toUpperCase()}</span>
            <span title={email} className="truncate">
              {email}
            </span>
            <button
              className="icon ml-auto"
              title="Sign out"
              aria-label="Sign out"
              disabled={!!busy}
              onClick={() =>
                api('logout', {})
                  .then(() => {
                    notifyTabs()
                    signOut()
                  })
                  .catch(fail)
              }
            >
              <LogOut />
            </button>
          </footer>
        ) : (
          <footer className="guest-footer">
            <div className="flex items-center gap-2">
              <Clock3 size={16} />
              Guest workspace
            </div>
            <small>
              {expires
                ? 'Expires ' +
                  new Date(expires).toLocaleString(undefined, {
                    month: 'short',
                    day: 'numeric',
                    hour: 'numeric',
                    minute: '2-digit',
                  })
                : 'Temporary documents'}
            </small>
            <button
              className="link"
              disabled={!!busy || !library}
              onClick={() => setShowAccount('login')}
            >
              Sign in
            </button>
          </footer>
        )}
      </aside>
      {showAccount && (
        <Account
          workspace={account}
          hasFiles={docs.length > 0}
          initialLogin={showAccount === 'login'}
          close={() => setShowAccount(undefined)}
          onSuccess={(next) => {
            notifyTabs()
            signIn(next)
          }}
        />
      )}
      <section className="main">
        <header>
          <button
            className="icon mobile"
            aria-label="Open documents"
            onClick={() => setSidebar(true)}
          >
            <PanelLeft />
          </button>
          <span className="truncate">{selected?.name ?? 'All documents'}</span>
          {!email && docs.length > 0 && (
            <button
              className="secondary ml-auto shrink-0"
              disabled={!!busy}
              onClick={() => setShowAccount('save')}
            >
              <Bookmark />
              Save library
            </button>
          )}
          {turns.length > 0 && (
            <button
              className={'secondary shrink-0 ' + (email ? 'ml-auto' : '')}
              aria-label="New chat"
              disabled={!!busy}
              onClick={() => {
                reset(scope)
                box.current?.focus()
              }}
            >
              <SquarePen />
              <span className="new-chat-label">New chat</span>
            </button>
          )}
        </header>
        {status && (
          <div role={error ? 'alert' : 'status'} className={'status ' + (error ? 'error' : '')}>
            {error ? (
              <button className="icon" aria-label="Dismiss" onClick={() => setError('')}>
                <X />
              </button>
            ) : busy ? (
              <LoaderCircle className="animate-spin" />
            ) : (
              <Check />
            )}
            {status}
          </div>
        )}
        {!library ? (
          <div className="splash">
            {error ? (
              <button className="link" onClick={() => location.reload()}>
                Reload
              </button>
            ) : (
              <LoaderCircle className="animate-spin" />
            )}
          </div>
        ) : !docs.length ? (
          <div className="empty">
            <div className="upload-art">
              <FileText />
              <FileUp />
            </div>
            <h1>Chat with your documents</h1>
            <p>
              Drop a file here or choose one from your device.
              <br />
              Get answers with links to the exact passages.
            </p>
            <button className="primary" disabled={!!busy} onClick={() => pick()}>
              <Upload />
              Choose file
            </button>
            <small>PDF, TXT, MD or CSV · Up to 30 MB</small>
            <button
              className="sample"
              disabled={!!busy}
              onClick={() => upload(new File([sample], 'Travel policy.txt'))}
            >
              <BookOpen />
              Try a sample document
              <ChevronRight />
            </button>
          </div>
        ) : (
          <div className={'conversation ' + (!turns.length ? 'start' : '')}>
            {!turns.length ? (
              <div className="welcome">
                <Mark size={50} />
                <h1>What would you like to know?</h1>
                <p>
                  Ask about{' '}
                  {selected
                    ? selected.name
                    : docs.length === 1
                      ? docs[0].name
                      : 'all ' + docs.length + ' documents'}
                  .
                </p>
              </div>
            ) : (
              <div className="scroll">
                <div className="thread">
                  {turns.map(({ question, answer }, i) => (
                    <article key={i}>
                      <div className="question">{question}</div>
                      <div className="answer">
                        <Mark size={29} />
                        <div className="min-w-0">
                          {!answer ? (
                            <div className="flex items-center gap-2 muted">
                              <LoaderCircle size={16} className="animate-spin" />
                              Checking passages…
                            </div>
                          ) : (
                            <>
                              {answer.claims.map((c, j) => (
                                <div key={j} className="claim">
                                  {c.text}
                                  <button
                                    className="chip"
                                    title="View source passage"
                                    onClick={() => setSource(c)}
                                  >
                                    <FileText />
                                    <span className="truncate">{c.source.name}</span>
                                    <span className="shrink-0">· p. {c.source.page}</span>
                                  </button>
                                </div>
                              ))}
                              {!answer.claims.length && (
                                <p>
                                  I couldn’t verify an answer in the selected documents. Try a more
                                  specific question or check that the relevant file is included.
                                </p>
                              )}
                              {!!answer.claims.length && answer.partial && (
                                <p className="muted">
                                  Some details couldn’t be verified and were left out.
                                </p>
                              )}
                            </>
                          )}
                        </div>
                      </div>
                    </article>
                  ))}
                  <div ref={bottom} />
                </div>
              </div>
            )}
            <div className="compose-wrap">
              <form
                className="composer"
                onSubmit={(e) => {
                  e.preventDefault()
                  void ask(draft)
                }}
              >
                <textarea
                  ref={box}
                  aria-label="Your question"
                  value={draft}
                  onChange={(e) => setDraft(e.target.value)}
                  placeholder="Ask a question…"
                  maxLength={1000}
                  rows={1}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                      e.preventDefault()
                      void ask(draft)
                    }
                  }}
                />
                <div className="flex items-center gap-2">
                  <button
                    className="icon"
                    type="button"
                    title="Upload document"
                    aria-label="Add document"
                    disabled={!!busy}
                    onClick={() => pick()}
                  >
                    <Plus />
                  </button>
                  <span className="truncate muted">
                    {selected?.name ??
                      (docs.length === 1 ? '1 document' : docs.length + ' documents')}
                  </span>
                  <button
                    className="send ml-auto"
                    aria-label="Send question"
                    disabled={!draft.trim() || !!busy}
                  >
                    <ArrowUp />
                  </button>
                </div>
              </form>
              {!turns.length ? (
                <div className="prompts">
                  {prompts.map((q) => (
                    <button key={q} onClick={() => ask(q)} disabled={!!busy}>
                      <Sparkles />
                      {q}
                    </button>
                  ))}
                </div>
              ) : (
                <div className="hint">Check the cited passages before relying on an answer.</div>
              )}
            </div>
          </div>
        )}
      </section>
      {drag && (
        <div className="drop">
          <FileUp size={38} />
          Drop one document to upload
        </div>
      )}
      {source && <Evidence claim={source} close={() => setSource(undefined)} />}
      {action && (
        <Dialog
          title={
            action.type === 'manage'
              ? 'Manage document'
              : action.type === 'replace'
                ? 'Replace document?'
                : 'Delete document?'
          }
          close={() => setAction(undefined)}
        >
          <div className="break-all font-medium">{action.doc.name}</div>
          <p className="muted mt-1">
            Version {action.doc.version} · {action.doc.pages}{' '}
            {action.doc.pages === 1 ? 'page' : 'pages'}
          </p>
          {action.type === 'manage' ? (
            <div className="options">
              <button onClick={() => pick(action.doc)}>
                <RefreshCw />
                Replace file
              </button>
              <button
                className="danger"
                onClick={() => setAction({ type: 'delete', doc: action.doc })}
              >
                <Trash2 />
                Delete document
              </button>
            </div>
          ) : (
            <>
              <p className="my-5 break-words">
                {action.type === 'replace'
                  ? 'Replace this version with ' + action.file.name + '?'
                  : 'Delete the document and its indexed text?'}{' '}
                This clears the current chat and can’t be undone.
              </p>
              <div className="flex justify-end gap-2">
                <button className="secondary" onClick={() => setAction(undefined)}>
                  Cancel
                </button>
                {action.type === 'delete' ? (
                  <button className="primary destructive" onClick={() => remove(action.doc)}>
                    Delete
                  </button>
                ) : (
                  <button className="primary" onClick={() => upload(action.file, action.doc, true)}>
                    Replace
                  </button>
                )}
              </div>
            </>
          )}
        </Dialog>
      )}
    </main>
  )
}
