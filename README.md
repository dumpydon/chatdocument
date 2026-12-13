# ChatDocument

[Open the live app](https://chatdocument.dumpydon.workers.dev) · [Commit history](https://github.com/dumpydon/chatdocument/commits/main)

Ask questions across a private library or select one document. Click the source under an answer to see the file, version, page and highlighted quote in context.

## Try it in a minute

1. Open the app and select **Try a sample document** or upload your own file. You can chat immediately as a guest. The sample is a fictional travel policy.
2. Ask “What’s the meal allowance?” Open the citation and check the $75 row. Then ask “What is the CEO’s birthday?” The policy has no such information.
3. Use **… → Replace file** to upload a revised policy. You can also upload a file with the same name and confirm replacement. Ask again and inspect the new version number.
4. Select **… → Delete document**. This removes the document from the library and clears the current conversation.

**Saving is optional.** A guest workspace is private to the current browser session and expires 24 hours after creation. The server checks expiry on every request. Opening a workspace removes up to 20 expired guest libraries and their indexed text, so expired rows can remain in storage while the app is idle. Select **Save library** to create an account or sign in and keep your files. Saving resets the chat. A filename conflict leaves both libraries intact so you can resolve it without overwriting the saved file. Signing out opens a fresh guest workspace.

Use non-sensitive documents for the public demo. Extracted text is stored in Cloudflare D1. Workers AI processes the question, the preceding question if present, and selected passages including filenames.

## Run locally

The hosted version requires no installation or API keys. The local version runs the same Express application with local D1 storage and uses Ollama for generation.

Use Node.js 24.24.0 (see `.node-version`) and npm. Start Ollama on its default loopback port 11434 and run `ollama pull llama3.2` once. To use another installed model, set `OLLAMA_MODEL`.

```sh
npm ci && npm start
```

Visit [localhost:3000](http://localhost:3000). The command builds the Next.js frontend, initializes the schema and starts the server. Local data persists under `.cloudflare/demo`. Without Ollama you can still use the library and run the tests. Model quality and latency will vary.

## How a question becomes an answer

- **Ingest.** Next.js with Tailwind CSS runs in the browser. PDF.js reads each page in a separate worker, groups text by baseline and sorts runs left to right. Wide gaps become column separators. Only the extracted page text and filename go to Express. TXT, Markdown and CSV use one logical page.
- **Index.** The API validates the upload, splits each page into passages of up to 1,450 characters with 160 characters of overlap, and writes the passages and their full-text index in a D1 batch. Page boundaries stay intact.
- **Retrieve.** SQLite FTS5 ranks stemmed terms with BM25. SQL joins each match to a document owned by the authenticated user and optionally restricts it to a selected version. Short follow-ups can reuse terms from the last question. Overview queries and sparse matches also draw samples from across the selected files. At most 12 passages reach the model.
- **Generate.** Workers AI runs Llama 3.3 70B Instruct. It returns answer sentences paired with passage numbers and short quotations. Filenames and document contents are untrusted input. The model has no database access, tools or authority to choose a user.
- **Verify.** Express resolves each passage number against the retrieved set, checks the quote against the text after whitespace normalization and checks numeric tokens against the quote. It drops unsupported claims. Empty evidence produces an explicit abstention. A provider failure produces a retryable error. The UI renders plain text and shows the original passage for human review.

## The decision I would defend

**A replacement must take effect everywhere at once.** A fast answer from an obsolete policy can be worse than waiting for a new index. Each replacement names the exact old version ID. In one database transaction, a trigger removes its chunks and search entries, the document gets a new ID and version, and the new text becomes searchable. A failed import leaves the previous version intact. Deletion cascades through the same index cleanup.

Every library mutation advances an account revision. The API checks the revision before retrieval and again after inference. If another tab changes the library during generation, the answer is discarded. The browser clears the conversation on a library or scope change. No server-side chat archive or answer cache can reintroduce old passages. A new filename counts as an additional document unless you explicitly choose **Replace file**.

This drove the choice of a single SQL database with a transactional text index. It keeps exact identifiers and numbers searchable and avoids coordinating deletion across a database and an external vector index. The cost is weaker recall for synonyms, paraphrases and languages other than English. I would evaluate hybrid retrieval against a labeled set of questions before adding that operational complexity.

## Boundaries and risks

| Area | Current behavior and trade-off |
| --- | --- |
| Accuracy | A real quote can still be misinterpreted, particularly when units or exceptions are elsewhere. Summaries are samples. The source viewer lets the reader check the evidence. Multi-step arithmetic and exhaustive audits are outside this version. |
| PDFs | Up to 30 MB per file in the UI, 500 pages, 1.2 million extracted characters and 30 documents per account. Image-only scans need OCR. Complex merged cells, rotated text and multi-column layouts can lose reading order. No original binary is retained, so there is no full-page preview. |
| Malicious input | Documents can contain instructions aimed at the model. Separating instructions from evidence and checking quotes reduces the risk, but cannot prove that a sentence follows from its quote. Verify consequential answers. |
| Privacy | Queries use session-derived ownership. Passwords use salted PBKDF2-SHA256 with 100,000 iterations. Session tokens are random, stored as digests and sent in Secure, HttpOnly cookies. Signed-in sessions last seven days. Logout revokes the session. Deletion removes live rows and search entries. Provider backups and copies already seen by a client are outside live deletion. |
| Abuse and cost | Rate limits cover authentication, uploads and questions. The public deployment has an application-wide ceiling of 300 chat requests per UTC day. Provider limits can apply earlier. A public service would need stronger abuse controls, verified email, password recovery, monitoring and a retention policy. |
| Conversation | The current thread lives in memory. Reloading clears it. Only the previous question accompanies a follow-up, which limits long conversational references and avoids storing a second copy of document content. |

## Development and deployment

```sh
npm run check
npm test
npm run build
```

Tests run offline with a disposable Miniflare D1 database and an injected generator. They exercise guest isolation, saving, expiry, PDF row ordering, page boundaries, invalid citations, session revocation, two-account isolation, replacement during inference, failed uploads and deletion from the search index.

The production build exports Next.js to `out/`. Vite packages those files and the Express Worker into Cloudflare Build Output. The Worker uses Cloudflare's Node HTTP adapter. Static assets and API requests share one origin.

The connected Cloudflare build runs `npm test && npm run build` from the repository root on pushes to `main` and deploys with `npm run deploy`. To deploy a separate instance, create a D1 database, change the Worker name and D1 binding in `cloudflare.config.ts`, and apply the SQL files in `migrations/` in numeric order once using D1 Studio. Authenticate the Cloudflare CLI with access to Workers, D1 and Workers AI, then run `npm run build && npm run deploy`. The D1 ID in configuration identifies a resource and grants no access. Cloudflare credentials stay outside the repository.
