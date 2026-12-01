# Folio · PDF Research Workspace

**Ask questions about a PDF and open the cited page beside the answer.**

Folio is a local-first workspace for reading manuals, policies, and other text-based PDFs. It keeps the conversation scoped to one document, shows the passage behind an answer, and reports when it finds insufficient evidence. The built-in demo runs without an API key.

Built by **Antara Utane** · Scaler School of Technology

[Quick start](#quick-start) · [Try the demo](#try-the-demo) · [Architecture](#architecture) · [Evaluation](#evaluation) · [Configuration](#configuration)

![Folio shows a deposit-refund answer on the left and page 4 of the source PDF on the right](docs/folio-workspace.png)

## Quick start

Use **Node.js 22.13+ in the 22.x series** and npm. Run the following from a terminal. In Windows PowerShell, substitute `npm.cmd` if the execution policy blocks `npm`.

```sh
git clone https://github.com/Aana-1025/Folio.git
cd Folio
npm ci --prefix server
npm ci --prefix client
npm run build --prefix client
npm start --prefix server
```

Open [http://127.0.0.1:5000](http://127.0.0.1:5000). Express serves both the built React app and the API.

**Docker Compose option.** From the repository root, run `docker compose up --build` and open the same address. Compose keeps the SQLite database in the named `folio-data` volume.

## Try the demo

Choose **Try the sample PDF** to open the fictional *Harbor Bikes Field Guide*. Ask these questions in order.

| Ask | What to check |
| --- | --- |
| How long do standard bike loans last? | The excerpt says **48 hours** and cites **Page 1**. |
| Can it be extended? | The follow-up finds the **24-hour extension** on **Page 1**. |
| When will I receive my deposit refund? | The excerpt says **three business days**. Select **Page 4** to open the source beside the answer. |
| Can I pay the deposit with cryptocurrency? | Folio reports insufficient evidence and shows no citation. |

Use **New PDF** to upload your own document. Folio accepts text-based PDFs up to **10 MB** and **100 pages**. Reopen a conversation from **Recent documents** in the same browser, or use **Delete PDF** to remove the saved copy and its turns.

## Architecture

```mermaid
flowchart LR
    PDF["PDF upload"] --> IDX["Page chunks in SQLite"]
    IDX --> RET["Retrieve passages"]
    Q["Question and follow-up context"] --> RET
    RET --> A["Answer or report insufficient evidence"]
    A --> UI["Conversation and PDF viewer"]
```

- **Index by page.** PDF.js extracts page text. The server splits it into overlapping chunks with page numbers and saves the original PDF and completed index together.
- **Retrieve within the workspace.** BM25 ranks keyword matches. With embeddings configured, reciprocal rank fusion combines BM25 and cosine similarity rankings. For follow-ups, the previous answered question can supply a search hint.
- **Check the evidence.** The default mode returns a verbatim excerpt. A configured model can request one additional search with `search_pdf` and return structured claims. The server checks each source ID and quote against the retrieved passages, derives the page number, and falls back to extractive mode if the model response is invalid or unavailable.

**Stack** · React and Vite for the UI, PDF.js for parsing and viewing, Node.js and Express for the API, and SQLite for storage. See [client](client/src), [server](server/src), and [tests](server/test).

## Evaluation

The keyless evaluation parses the same four-page fictional PDF used in the demo.

| Check | Bundled fixture result |
| --- | ---: |
| Expected citation page and quoted phrase | 10/10 |
| Expected page among the top three retrieved chunks | 10/10 |
| Insufficient-evidence response on unsupported questions | 5/5 |

```sh
npm test --prefix server
npm run eval --prefix server
npm run eval --prefix server -- --json
npm run lint --prefix client
```

These scores describe the bundled fixture. The automated tests also cover upload isolation, persistence, deletion, ambiguous follow-ups, and the model tool protocol using a local stub. See the [evaluation methodology](docs/evaluation.md) and [GitHub Actions checks](https://github.com/Aana-1025/Folio/actions).

## Configuration

Folio's default mode uses local keyword retrieval and extractive answers. To add generation, semantic search, or both to the Node.js setup, copy [`server/.env.example`](server/.env.example) to `server/.env`, set the desired options, and restart the server.

| Optional feature | Environment variables | Endpoint requirements |
| --- | --- | --- |
| Model-generated answers | `CHAT_BASE_URL`, `CHAT_MODEL`, `CHAT_API_KEY` if required | OpenAI-compatible chat completions with JSON output. Set `CHAT_ENABLE_SEARCH_TOOL=false` if the endpoint lacks compatible function calling. |
| Semantic search | `EMBEDDING_BASE_URL`, `EMBEDDING_MODEL`, `EMBEDDING_API_KEY` if required | OpenAI-compatible embeddings. Re-upload documents after changing the embedding endpoint or model to rebuild their vectors. |

**Data and limits.** SQLite stores files and conversations locally. With a hosted chat provider, questions and retrieved passages go to that provider. A hosted embedding endpoint receives document chunks and search queries. A workspace ID grants access to its PDF and conversation, so keep Folio on a trusted local machine unless you add authentication and per-user access controls. Scanned PDFs need OCR before upload. For generated answers, the quote check verifies that the cited words exist in the source. Read the linked page to check the model's interpretation.

## Development and API

For hot reload, run `npm run dev --prefix server` and `npm run dev --prefix client` in separate terminals. Open the Vite URL. Its API proxy expects the backend on port 5000. If the production URL returns `Cannot GET /`, run the client build from the quick start.

<details>
<summary>HTTP endpoints</summary>

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Check server readiness and configured modes |
| POST | `/api/demo` | Create a workspace with the sample PDF |
| POST | `/api/workspaces` | Upload a PDF in the multipart `pdf` field |
| GET | `/api/workspaces/:id` | Read document metadata and recent turns |
| GET | `/api/workspaces/:id/pdf` | Download the original PDF bytes |
| POST | `/api/workspaces/:id/chat` | Send a JSON `question` and receive evidence or an insufficient-evidence result |
| DELETE | `/api/workspaces/:id` | Delete the PDF and its conversation |

</details>

For a bug or question, [open a GitHub issue](https://github.com/Aana-1025/Folio/issues) with the reproduction steps. Use the demo document when possible.
