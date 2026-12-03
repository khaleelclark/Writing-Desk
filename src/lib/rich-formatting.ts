export const fontChoices = [
  { label: 'Georgia', value: 'Georgia, serif' },
  { label: 'Arial', value: 'Arial, sans-serif' },
  { label: 'Verdana', value: 'Verdana, sans-serif' },
  { label: 'Times New Roman', value: 'Times New Roman, serif' },
  { label: 'Courier New', value: 'Courier New, monospace' },
]

export const fontSizes = [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 32, 36, 48, 60, 72]
export const lineHeights = ['1', '1.15', '1.5', '2']

export function isLinkHref(value: unknown): value is string {
  if (typeof value !== 'string' || /[\s\u0000-\u001f]/.test(value) || !/^(https?:\/\/|mailto:)/i.test(value)) {
    return false
  }
  try {
    const url = new URL(value)
    return url.protocol === 'mailto:' ? Boolean(url.pathname) : Boolean(url.hostname) && !url.username && !url.password
  } catch {
    return false
  }
}

export function normalizeLink(input: string): string | null {
  const trimmed = input.trim()
  if (!trimmed) return null
  // A bare domain gets HTTPS. Explicit protocols still have to pass the allowlist.
  const href = !trimmed.includes('://') && !/^[a-z][a-z\d+.-]*:/i.test(trimmed)
    ? `https://${trimmed}`
    : trimmed
  return isLinkHref(href) ? href : null
}
