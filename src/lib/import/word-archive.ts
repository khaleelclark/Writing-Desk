import { inflateRawSync } from 'node:zlib'

const maxExpandedWordBytes = 12_000_000
const localHeader = 0x04034b50
const centralHeader = 0x02014b50
const endSignature = Buffer.from([0x50, 0x4b, 0x05, 0x06])

export class ExpandedWordSizeError extends Error {}

export function checkWordArchive(archive: Buffer) {
  const end = archive.lastIndexOf(endSignature)
  if (end < 0 || end + 22 > archive.length) throw new Error('Missing ZIP directory.')

  const entries = archive.readUInt16LE(end + 10)
  const directory = archive.readUInt32LE(end + 16)
  if (archive.readUInt32LE(end + 4) !== 0 ||
      archive.readUInt16LE(end + 8) !== entries ||
      directory + archive.readUInt32LE(end + 12) !== end ||
      end + 22 + archive.readUInt16LE(end + 20) !== archive.length) {
    throw new Error('Invalid ZIP directory.')
  }
  if (entries > 1024) throw new ExpandedWordSizeError()

  let offset = directory
  let totalSize = 0
  for (let index = 0; index < entries; index++) {
    if (offset + 46 > end || archive.readUInt32LE(offset) !== centralHeader) {
      throw new Error('Invalid ZIP entry.')
    }

    const method = archive.readUInt16LE(offset + 10)
    const storedSize = archive.readUInt32LE(offset + 20)
    const expandedSize = archive.readUInt32LE(offset + 24)
    const local = archive.readUInt32LE(offset + 42)
    offset += 46 + archive.readUInt16LE(offset + 28) +
      archive.readUInt16LE(offset + 30) + archive.readUInt16LE(offset + 32)

    totalSize += expandedSize
    if (totalSize > maxExpandedWordBytes) throw new ExpandedWordSizeError()
    if (local + 30 > directory || archive.readUInt32LE(local) !== localHeader) {
      throw new Error('Invalid ZIP file header.')
    }
    const data = local + 30 + archive.readUInt16LE(local + 26) + archive.readUInt16LE(local + 28)
    if (data + storedSize > directory) throw new Error('Invalid ZIP file size.')

    // ZIP metadata alone cannot bound Mammoth's later decompression.
    if (method === 8) {
      const bytes = archive.subarray(data, data + storedSize)
      if (inflateRawSync(bytes, { maxOutputLength: expandedSize + 1 }).length !== expandedSize) {
        throw new Error('Invalid ZIP file size.')
      }
    } else if (method !== 0 || storedSize !== expandedSize) {
      throw new Error('Invalid ZIP compression.')
    }
  }
  if (offset !== end) throw new Error('Invalid ZIP directory size.')
}
