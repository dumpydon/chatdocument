import { FileText, Sparkles } from 'lucide-react'

export function Mark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 36 36" fill="none" aria-hidden>
      <path d="M3 8a5 5 0 0 1 5-5h14a5 5 0 0 1 5 5v14a5 5 0 0 1-5 5H12l-8 6V8Z" fill="#65b69c" />
      <path d="M11 12a5 5 0 0 1 5-5h12a5 5 0 0 1 5 5v20l-6-4H16a5 5 0 0 1-5-5Z" fill="#105746" />
      <path d="M17 15h10m-10 5h7" stroke="white" strokeWidth="2.2" strokeLinecap="round" />
    </svg>
  )
}
export function Brand() {
  return (
    <div className="brand flex items-center gap-2">
      <Mark />
      ChatDocument
    </div>
  )
}

// A product example made of live type and vector shapes, with no external assets.
export function Example() {
  return (
    <aside className="example" aria-label="Example question and cited answer">
      <div className="art">
        <div className="paper back" />
        <div className="paper">
          <div className="flex items-center justify-between">
            <span className="travel">
              <span /> NORTHLINE
            </span>
            <span>03</span>
          </div>
          <div className="rule" />
          <h3>Travel policy</h3>
          <div className="lines">
            <i />
            <i />
            <i />
          </div>
          <strong>Daily allowances</strong>
          <div className="table-row-art">
            <span>Transport</span>
            <span>$45</span>
          </div>
          <div className="table-row-art highlight">
            <span>Meals</span>
            <span>$75</span>
          </div>
          <div className="table-row-art">
            <span>Lodging</span>
            <span>$180</span>
          </div>
          <div className="lines">
            <i />
            <i />
          </div>
        </div>
        <div className="ask">What’s my daily meal allowance?</div>
        <div className="reply">
          <Sparkles size={20} strokeWidth={1.75} />
          <div>
            You can spend up to <b>$75 per day</b> on meals while traveling.
            <div className="chip">
              <FileText size={14} /> Travel policy.pdf <span>·</span> p. 3
            </div>
          </div>
        </div>
      </div>
      <div className="caption">
        <h2>Answers you can trace.</h2>
        <p>
          Ask in plain language. Check each answer
          <br /> against the original passage.
        </p>
      </div>
    </aside>
  )
}
