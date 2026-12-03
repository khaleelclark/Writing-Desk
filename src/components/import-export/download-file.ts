export function downloadFile(title: string, extension: string, blob: Blob): void {
  const url = URL.createObjectURL(blob)
  const link = document.createElement('a')
  link.href = url
  const filename = title.trim().replace(/[<>:"/\\|?*\x00-\x1f]/g, '-').slice(0, 120)
    .replace(/[\uD800-\uDBFF]$/, '')
  link.download = `${filename || 'Untitled document'}.${extension}`
  document.body.append(link)
  link.click()
  link.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 1000)
}
