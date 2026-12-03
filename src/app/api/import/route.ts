import { convertImport, ImportError, maxImportFileBytes } from '@/lib/import/convert'
import { createDocument, requireUser, respondError } from '@/lib/server/documents'
import { json } from '@/lib/server/http'

export const runtime = 'nodejs'

export async function POST(request: Request) {
  try {
    const user = await requireUser()
    // Allow space for multipart headers as well as the file itself.
    if (Number(request.headers.get('content-length')) > maxImportFileBytes + 16_384) {
      throw new ImportError('Choose a file of 2 MB or less.', 413)
    }

    const form = await request.formData().catch(() => {
      throw new ImportError('Choose a file to import.')
    })
    const files = form.getAll('file')
    if (files.length !== 1 || !(files[0] instanceof File)) {
      throw new ImportError('Choose one file to import.')
    }

    const draft = await convertImport(files[0])
    const document = await createDocument(user.id, draft)
    return json(document, 201)
  } catch (error) {
    if (error instanceof ImportError) {
      return json({ error: error.message }, error.status)
    }
    return respondError(error)
  }
}
