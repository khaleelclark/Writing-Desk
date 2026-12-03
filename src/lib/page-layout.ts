import type { RichText } from './contracts'

export const pageSize = {
  letter: { label: 'Letter', width: 8.5, height: 11 },
  a4: { label: 'A4', width: 210 / 25.4, height: 297 / 25.4 },
} as const

export const pageMargin = { normal: 1, narrow: 0.5, wide: 1.25 } as const

export type PageFormat = keyof typeof pageSize
export type PageMargins = keyof typeof pageMargin

export function isPageFormat(value: unknown): value is PageFormat {
  return typeof value === 'string' && Object.hasOwn(pageSize, value)
}

export function isPageMargins(value: unknown): value is PageMargins {
  return typeof value === 'string' && Object.hasOwn(pageMargin, value)
}

export function readPageLayout(content: RichText): { pageFormat: PageFormat; pageMargins: PageMargins } {
  const { pageFormat, pageMargins } = content.attrs ?? {}
  return {
    pageFormat: isPageFormat(pageFormat) ? pageFormat : 'letter',
    pageMargins: isPageMargins(pageMargins) ? pageMargins : 'normal',
  }
}
