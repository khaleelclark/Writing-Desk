import type { Metadata } from 'next'
import PreviewFrame from './PreviewFrame'

export const metadata: Metadata = {
  title: 'Page preview',
  robots: { index: false, follow: false },
}

export default function Page() {
  return <PreviewFrame />
}
