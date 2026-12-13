import type { ReactNode } from 'react'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/source-serif-4'
import './globals.css'
export const metadata = {
  title: 'ChatDocument',
  description:
    'Ask questions across your documents and check the original passages behind each answer.',
}
export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  )
}
