<p align="center"><img src="client/public/folio.svg" width="88" alt="Folio's little reading companion"></p>

<h1 align="center">Folio</h1>
<p align="center"><b>Ask a PDF a question. Keep the answer and the page together.</b><br>by Antara Utane</p>

<p align="center"><strong><a href="https://aana-1025.github.io/Folio/">Open the live demo</a></strong> · <a href="docs/folio-demo.mp4">Watch the walkthrough</a> · <a href="#run-it-locally">Quick start</a> · <a href="#how-i-test-it">Evaluation</a></p>

I built Folio for the moment when I read an answer and immediately want to ask, *“Wait, where did it say that?”*

Click a page number and the PDF opens beside the conversation, with the words Folio used highlighted in pink. You can keep reading around the quote, save a thought, or bring in another document and ask the same question there.

[![Folio showing a deposit refund question beside the highlighted passage on page four](docs/folio-workspace.png)](https://aana-1025.github.io/Folio/)

**[Try Folio in your browser](https://aana-1025.github.io/Folio/)** and choose **Try the sample PDF**. My favorite question to start with is *“What time do I have to return my bike?”* The answer sits right below a different time on the same page.

You can also open your own PDF. The live demo reads it on your device and saves the PDF, the last 100 turns, and your notes in this browser. Clearing site data removes them. English OCR downloads its reading files on first use. To try semantic search, open the library with **Ctrl K** or **⌘ K** and enable it. For generated answers or SQLite storage, use the local setup below.

## Run it locally

You'll need **Node.js 22.13 or newer in the 22.x series** and npm. The sample and local search work without an API key. The first build needs internet access to download the pinned model files from Hugging Face. Later builds reuse verified files in `client/node_modules/.cache/folio`.

```sh
git clone https://github.com/Aana-1025/Folio.git
cd Folio
npm ci --prefix server
npm ci --ignore-scripts --prefix client
npm run build --prefix client
npm start --prefix server
```

Open [127.0.0.1:5000](http://127.0.0.1:5000). In Windows PowerShell, use `npm.cmd` if script execution is disabled. If you're starting with the ZIP, extract it and open a terminal in the folder containing `server` and `client`. Start at the first `npm ci` command.

**Prefer Docker?** Run `docker compose up --build` in the project folder. The same address opens Folio. Compose keeps the database in the `folio-data` volume.

## Try it with me

Choose **Try the sample PDF**. I made a little four-page field guide for a fictional bike lending program so you can try the whole thing before uploading anything.

| Ask | Look for |
| --- | --- |
| How much is the deposit? | $25 at pickup, on page 4 |
| When will I receive my deposit refund? | Three business days after check-in, highlighted on page 4 |
| What time do I have to return my bike? | 6 pm on page 2. Pickup closes earlier on that same page. |
| Can I pay the deposit in cash? | An honest “I couldn’t find enough evidence” with no citation |

[Watch the short, silent walkthrough](docs/folio-demo.mp4) or [preview the home screen](docs/folio-home.png).

## A few things worth trying

- **Check a quote.** Click its page chip. Search the current page, zoom in, or drag the divider to give the PDF more room. On a phone, switch between Questions and Source PDF.
- **Keep a notebook.** Select text with your mouse to save it or put it in the question box. Heart an answer to keep it handy. Use the notebook icon to write beside your saved answers.
- **Compare up to three PDFs.** Open each PDF once. Press **Ctrl K** or **⌘ K**, check the other files, then ask one question. Each PDF gets its own answer and citations in its own conversation.
- **Find your way back.** The library searches filenames and the current conversation. **Pages** lets you browse thumbnails or search the whole PDF. **Export** saves your notes and loaded conversation as Markdown.
- **Read a scan.** Enable English OCR before uploading. Folio can read up to ten pages without selectable text per upload. OCR runs locally. Image-only pages open at the citation, but need a text layer for exact highlighting.

Uploads are limited to 10 MB, 100 pages and 400,000 extracted characters. If a document is locked or too large, try an unlocked excerpt.

## Study with me

I wanted to be able to miss a question, see the sentence I forgot and try it again without losing my place. Open a PDF and tap **Study** next to Folio.

![A flashcard with its answer and the sentence highlighted in the original guide](docs/folio-study.png)

1. Pick a page range. **Quick** gives you up to eight passages spread across the range. **Detailed** gives you a longer reading list. **Revision notes** hides one detail from each sentence until you open it.
2. Flip through **Flashcards** and mark what you got right. Tap the page number to check an answer or **Note** to keep the quote.
3. Take a **Quiz** of up to ten questions. Choose an answer or type the missing words. Retry the ones you missed, even after reopening the PDF.

The cards use sentences from your PDF. A very short or messy scan may give you few cards. Typed answers work best with the words from the page. I save your card ratings in this browser. If you prefer a manual backup, use **Notebook → Take notes to another device**.

## When a sentence needs a little more time

Click **Explain** beside an answer or a revealed flashcard. You can also select a sentence in the PDF or type *“Explain when I get my money back in simple words”* in the sample. Folio keeps the original in view, breaks out conditions, amounts or deadlines, and offers a little recall question when it can. Try the links beneath the explanation to see what the surrounding pages add.

Choose **Explain simply** or **Step by step**. On modern browsers with WebAssembly, [FLAN-T5 Small](https://huggingface.co/Xenova/flan-t5-small) runs on your device. It loads up to 120 MB from Folio the first time you ask it to explain something. If your browser offers its own [on-device AI](https://developer.chrome.com/docs/ai/prompt-api), you can choose that too.

I keep the original sentence right above the explanation so you can check the wording. Folio looks for changed amounts, time limits and restrictions, but it can still miss mistakes. If the rewrite doesn't pass those checks, FLAN-T5 can use your question to pick a detail to highlight in pink. You’ll see the words it picked alongside a guide built from the passage. That guide also works if the model can’t download.

## Take your notebook with you

I like keeping the PDF on my laptop and revising on another device. Sync is optional for each PDF. Open the **same PDF file** on each device and choose **Notebook → Automatic cloud sync**. Pick one method on both devices.

- **Choose synced folder** in a browser that supports directory access. Pick the same private OneDrive, Dropbox or Google Drive folder on each computer. Your drive app moves the files between computers. “Folder updated” means the local write succeeded. Check your drive app to see whether the upload finished. You may need to grant folder access again after a restart.
- **Connect account** with a [remoteStorage](https://remotestorage.io/) address. Approve Folio at your provider. Sign in there, never in Folio.

While the document is open, Folio saves edits automatically and checks for changes every 5 seconds for folders or 20 seconds for accounts. Offline changes stay in your browser. Reopen the document to resume. Simultaneous note edits are kept side by side. Each card keeps its latest rating.

**What gets shared** includes notes, quoted text, study prompts, ratings and a file fingerprint. Sync files are readable by anyone with access to that storage. The PDF itself, chats and stars stay outside sync. Disconnecting or deleting a local PDF leaves your saved copies in the provider or folder. Remove those separately when you no longer want them.

## How it works

The public site searches on your device. It checks the subject, units and conditions before showing a passage, and can show a general rule alongside an exception.

**Optional on-device semantic search** uses [MiniLM](https://huggingface.co/Xenova/all-MiniLM-L6-v2) with [Transformers.js](https://github.com/huggingface/transformers.js) to rerank up to 48 candidate passages. The first use loads about 46 MB from the same site. If it fails, keyword search still works. The Pages build downloads a pinned model revision and [checks the files](client/model-assets.mjs) before publishing. Both models and Transformers.js use Apache 2.0.

The local Node version works like this.

```mermaid
flowchart LR
  A[PDF] --> B[PDF.js worker]
  B --> C[Page passages in SQLite]
  Q[Question and follow-up hint] --> D[Rank passages]
  C --> D
  D --> E[Select evidence or abstain]
  D --> F[Optional model and citation checks]
  F --> E
  E --> G[React chat and PDF viewer]
```

I wanted the basic reading experience to work on a laptop with no model running. The [search code](server/src/search.js) uses BM25 to find passages, then scores individual sentences. A follow-up can borrow terms from the previous question. A question about cost needs evidence of a price. If the evidence is weak, Folio can decline.

With embeddings enabled, reciprocal rank fusion combines keyword and semantic rankings. An optional [answer model](server/src/provider.js) can request one extra search. Folio streams progress while it works and holds generated text until it has checked the source IDs, copied quotes and numeric expressions. If a check fails, it tries local excerpts. **A matching quote can still be misinterpreted.** That's why I keep the original page open.

The [viewer](client/src/PdfViewer.jsx) maps the quote back across PDF.js text spans. On scans, unusual fonts or complex layouts the exact match can fail. The page remains available to read.

## Data and optional settings

By default, Express listens on loopback. SQLite keeps the original files, passages and conversations in `server/data/folio.sqlite`. The browser stores recent documents, notes, hearts and the theme. Reopening loads the last 100 turns. Use **Delete PDF** to remove the workspace and its turns, and clear its notes in the current browser. Clearing browser storage alone leaves the database intact.

For the Node setup, copy [server/.env.example](server/.env.example) to `server/.env`, set only what you need and restart. Keep credentials out of Git.

| Setting | Use |
| --- | --- |
| `EMBEDDING_BASE_URL`, `EMBEDDING_MODEL`, optional `EMBEDDING_API_KEY` | OpenAI-compatible embeddings. The example shows a local endpoint. Upload again after changing models. |
| `CHAT_BASE_URL`, `CHAT_MODEL`, optional `CHAT_API_KEY` | OpenAI-compatible chat with JSON output. Set `CHAT_ENABLE_SEARCH_TOOL=false` for providers without tool calls. |
| `DATABASE_PATH`, `PORT`, `HOST` | Change storage location or listening address. |
| `FOLIO_USERS` | Optional JSON map of usernames to passwords for HTTP Basic authentication. Use TLS and separate browser profiles. Workspaces created before enabling accounts remain in local mode. |

Hosted embeddings receive document chunks and queries. Hosted chat receives questions, context and retrieved passages. Leave those settings blank for local reading. I keep this app on a trusted machine. Without accounts, a workspace ID grants access. A shared public service would also need abuse controls, storage quotas and managed credentials.

## How I test it

The original demo worked beautifully with the exact questions I wrote for it. Then “How long can I rent a bike?” returned instructions for a flat tire. That question now lives in the [regression suite](server/test/quality.test.js).

| Check | Local result |
| --- | ---: |
| Server tests, including the [campus library cases](server/test/campus.test.js) | 49/49 |
| Harbor Bikes evaluation | 15/15 |
| Correct passage and page across ten extra synthetic PDFs | 80/80 |
| Unsupported questions declined on those PDFs | 20/20 |
| Questions across five public PDFs | 15/15 cited · 5/5 declined |
| Browser suite with public fixtures | 19/19 local server · 20/20 Pages |

I also run the explanation tests in Chromium, Firefox and WebKit, and sync notes and a card rating between two browser profiles using a temporary Armadietto account. These small checks don't measure accuracy on arbitrary PDFs. I wrote up the [method and limitations](docs/evaluation.md).

```sh
npm test --prefix server
npm run eval --prefix server
node server/benchmark.js
npm run lint --prefix client
npm run build --prefix client
cd client
npx playwright install chromium
npx playwright test
```

To preview the GitHub Pages version from the repository root, run `npm run build:pages --prefix client`, then `npm run preview --prefix client -- --outDir dist-pages --base /Folio/`. Open the printed address with `/Folio/` at the end. The [deployment workflow](.github/workflows/checks.yml) tests both versions and publishes the browser build after checks pass on `main`.

## Working on Folio

For live editing, run `npm run dev --prefix server` and `npm run dev --prefix client` in two terminals. Open the address Vite prints. Its API proxy expects port 5000. If the production server says `Cannot GET /`, build the client first.

- [React and Vite](client/src) handle the chat, notebook and reader.
- [Express routes](server/src/app.js) handle uploads, workspace access and questions.
- [SQLite storage](server/src/store.js) keeps page passages and conversations together.
- [Checks](.github/workflows/checks.yml) run on pushes and pull requests.

<details>
<summary>HTTP API</summary>

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/api/health` | Check configured modes |
| POST | `/api/demo` | Open the sample |
| POST | `/api/workspaces` | Send one multipart `pdf` file. Add `?ocr=1` for scans. |
| GET | `/api/workspaces/:id` | Read metadata and recent turns |
| GET | `/api/workspaces/:id/study` | Read the document passages for studying and search |
| GET | `/api/workspaces/:id/pdf` | Retrieve the original PDF |
| POST | `/api/workspaces/:id/chat` | Send JSON with a `question` of up to 600 characters. Request `application/x-ndjson` for progress and verified claims. |
| DELETE | `/api/workspaces/:id` | Delete the workspace |

</details>

## Say hello

If you catch a wrong citation, [open an issue](https://github.com/Aana-1025/Folio/issues) with the question, expected page and what happened. A tiny fictional example is perfect. Please keep personal documents private.

For a contribution, branch from the latest version, add a test that shows the change, run the checks and open a pull request. Include a screenshot for a visual change.

Made with care by **Antara Utane** · Scaler School of Technology ♡
