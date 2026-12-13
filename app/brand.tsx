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
