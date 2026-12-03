# Writing Desk

A document editor with rich formatting, autosave, page layout, imports, and read-only sharing.

## 1. Open the live demo

[Open Writing Desk on Vercel](https://writing-desk-ponderosa1.vercel.app/)

### Create your first document

1. Select **Sign in as Alex**. The demo accounts are shared, so use sample text.
2. Select **New document**. Replace **Untitled document** with a title like “Weekend plans.”
3. Type a sentence in the editor. Select a word and click **Bold** to try the formatting toolbar.
4. Wait for **Saved** beside the title. Select **Documents**, then reopen your document under **My documents** to see your changes.

### How autosave works

Autosave starts about 2 seconds after you stop editing, or after about 10 seconds of continuous editing. **Saved** means the server confirmed your latest changes. Select **Save now** if you want to save before the timer runs.

If you see **Unsaved · Retry**, keep the editor open and read the error. Correct any flagged formatting, or select **Retry** when your connection returns. If saving stays blocked, use **Download draft** to keep a formatted HTML copy. If another tab saved first, download your draft before reloading to see the newer version.

## 2. Run with Docker

Start Docker. From the extracted source folder, run:

```sh
docker compose up --build
```

Open [http://localhost:3001](http://localhost:3001). Compose starts the app and Postgres and seeds both demo accounts. Run `docker compose down` to stop them. Documents persist in a Docker volume.

## 3. Run directly on your machine

Install Node.js 24, pnpm 11.10.0, and PostgreSQL. Use the extracted source folder and create an empty local database. Copy the example environment file and set `DATABASE_URL` in `.env.local` to match your local database name, user, and password.

```sh
pnpm install --frozen-lockfile
cp -n .env.example .env.local
```

After setting `DATABASE_URL`, run:

```sh
pnpm db:migrate
pnpm db:seed
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000). Rerunning the seed preserves existing documents.

## Try the editor

- Switch to **Pages view** to preview the printed pages.
- Import `.txt`, `.md`, or `.docx` from the document list. Use **Export to Markdown** to download the current draft. For PDF, choose **Export PDF**, then **Print / Save as PDF**.
- Share a document with Sam. In a separate browser session signed in as Sam, open it under **Shared with me**. Revoke access as Alex and refresh Sam’s view.

## Tests and deployment

With a seeded local database, run `pnpm exec playwright install chromium` and `pnpm test`. To test a deployed copy, set `PLAYWRIGHT_BASE_URL` to its URL.

For a separate deployment, migrate and seed your Neon database with its direct connection string. Set the pooled connection string as `DATABASE_URL` in your linked Vercel project, run `vercel deploy --prod`, and verify both demo accounts at the generated URL. [Neon connection guide](https://neon.com/docs/connect/connect-from-any-app) · [Vercel CLI guide](https://vercel.com/docs/projects/deploy-from-cli)
