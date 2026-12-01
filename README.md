# Folio

Folio is a PDF research workspace. Ask a question, inspect the evidence, and open the cited page beside the conversation.

**Antara Utane · Scaler School of Technology**

![Folio answering a deposit question and opening page four of the source PDF](docs/folio-workspace.png)

## Try it

Use Node.js 22.13 or newer in the 22.x line. On Windows, use `npm.cmd` if PowerShell blocks `npm`.

```sh
npm --prefix server ci
npm --prefix client ci
npm --prefix client run build
npm --prefix server start
```

Open [Folio locally](http://127.0.0.1:5000) and select **Try the sample PDF**. Ask **How long do standard bike loans last?**, then **Can it be extended?**. Ask **When will I receive my deposit refund?** and click **Page 4** to inspect the evidence. Try an unsupported question, such as **Can I pay the deposit with cryptocurrency?**, to see the fallback.

The default mode runs on CPU without model credentials or external requests after installation. You can also use `docker compose up --build` from the root to build the client and run the app with a persistent volume. For client development, keep the API on port 5000 and run `npm --prefix client run dev` in a second terminal.

## How it works

1. **Indexing.** Express accepts a text-based PDF up to 10 MB and 100 pages. PDF.js extracts text by page. The server creates overlapping chunks and commits the file and complete index to SQLite in one write.
2. **Retrieval.** BM25 keyword ranking runs per document. If embeddings are configured, reciprocal rank fusion combines keyword and cosine rankings. Follow-ups can reuse the previous answered question as a search hint.
3. **Answering.** The default mode returns a verbatim excerpt or an insufficient-evidence response. A configured model can call one `search_pdf` tool to retrieve additional passages from the same document. The server verifies each returned source ID and quote, makes the page link itself, and falls back to an excerpt if the response is invalid.
4. **Workspace.** React renders the conversation alongside the selected PDF page. Recent workspace IDs are stored in the browser. SQLite persists the PDF and conversation until **Delete PDF** removes them.

## Evaluation

```sh
npm --prefix server test
npm --prefix server run eval
npm --prefix server run eval -- --json
npm --prefix client run lint
npm --prefix client run build
```

| Keyless evaluation on the fictional four-page sample | Result |
| --- | ---: |
| Correct citation page and expected quoted text | 10/10 |
| Expected page in the top 3 retrieved chunks | 10/10 |
| Abstention on unsupported questions | 5/5 |

The evaluation gates on expected pages, literal evidence, follow-up context, and abstention. These results describe the bundled fixture. The automated tests also check separate uploads, persistence and deletion, invalid files, in-flight request handling, provider failures, and the model tool protocol with a local stub. The [evaluation notes](docs/evaluation.md) explain the scoring and its limits.

## Optional model configuration

Copy `server/.env.example` to `server/.env` and configure either feature independently.

| Feature | Settings |
| --- | --- |
| Generated answers | `CHAT_BASE_URL`, `CHAT_MODEL`, and provider-specific `CHAT_API_KEY` |
| Semantic search | `EMBEDDING_BASE_URL`, `EMBEDDING_MODEL`, and provider-specific `EMBEDDING_API_KEY` |

The chat endpoint must support OpenAI-compatible chat completions with JSON output. For a provider that supports JSON but lacks compatible function calling, set `CHAT_ENABLE_SEARCH_TOOL=false`. Upload your PDF again after changing the embedding model to rebuild its vectors.

## Operating limits

- The app binds to localhost by default and is intended for single-user or trusted local use. A workspace ID grants access to that workspace. Public hosting needs authentication and per-user access controls.
- Default mode uses keyword and excerpt heuristics. Scanned PDFs need OCR beforehand, and complex page layouts can affect extracted text order.
- Hosted providers receive the question and retrieved passages for generation, and the document chunks for embeddings. SQLite keeps local files and conversation data on disk. Citation verification checks that the quoted text exists in the cited passage. A model can still misinterpret that text.

## API

| Method | Endpoint | Result |
| --- | --- | --- |
| GET | `/api/health` | Server readiness and configured modes |
| POST | `/api/demo` | Opens the bundled fictional sample |
| POST | `/api/workspaces` | Indexes one multipart PDF in the `pdf` field |
| GET | `/api/workspaces/:id` | Document metadata and recent conversation |
| GET | `/api/workspaces/:id/pdf` | Original PDF bytes |
| POST | `/api/workspaces/:id/chat` | Accepts a JSON `question` and returns evidence or abstention |
| DELETE | `/api/workspaces/:id` | Deletes the workspace and its conversation |
