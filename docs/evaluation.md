# Evaluating Folio

The reproducible fixture is the four-page fictional Harbor Bikes Field Guide. `server/src/demo.js` builds the same PDF that the app uses. `server/eval.js` parses its bytes and runs the keyless answer pipeline.

- **Citation and excerpt check.** The system must answer with the expected page, contain the expected evidence phrase, and quote text present in the indexed chunk from that page.
- **Recall@3.** At least one of the first three chunks must come from the expected page on each supported question.
- **Abstention.** Unsupported questions must produce an insufficient-evidence result with zero citations. The cases include topical distractors and a request to reveal server data.
- **Local timing.** The p95 timer starts after document ingestion and covers only the default answer pipeline. The CLI computes it on every run. It excludes HTTP, browser, and provider latency.

The fixture is small. A perfect score here measures regression coverage on these questions. A broader evaluation would use PDFs from several domains, ambiguous and multi-page questions, and human judgments of whether generated claims follow from their citations.

```sh
npm --prefix server run eval -- --json
```

## Additional checks

Run `node server/benchmark.js` from the repository root. It creates ten fictional two-page PDFs covering a library, museum, workshop, orchid nursery, studio, train, residence, survey, bakery and trail. Each has eight source sentences and two unsupported questions. Each question starts with empty history. The benchmark exercises PDF creation, parsing, ranking and answer selection without a provider.

A supported answer must cite the intended page, appear in the intended sentence and include the target phrase. An unsupported result must have no citations. The release run matched 80 of 80 answerable prompts and declined 20 of 20 unsupported prompts. An earlier version missed three of these. The questions about watering, luggage and the workshop host helped me find inconsistent handling of auxiliary verbs and inflections. Because I used those failures to tune the code, the result measures regression coverage.

All ten PDFs share a simple layout and the questions are visible during development. These are regression examples, not an independent sample of real documents. The benchmark does not score OCR, generated summaries, semantic model quality or dense tables.

The 14 Harbor Bikes challenge cases run inside `npm test --prefix server`. They include contradictory amounts from a model stub, paraphrases, a short answer and a two-part question. The campus tests add 22 cases covering similar equipment, timing exceptions, contradictory prices, follow-ups, citations and abstentions. One test gives an incorrect passage a deliberately high similarity score. The Pages browser test also loads the real quantized model and checks that requests stay on the site. It does not measure the model's accuracy across domains.

The Playwright tests exercise the real viewer, mobile layout, notes, persistence, deletion, comparison, Markdown export, revision notes, flashcards, quiz feedback, missed-question review, backups and page search.

## Real PDF checks

I ran [the browser tests](../client/e2e/public.spec.mjs) on these public documents. Save them outside the repository using the names below to repeat the checks.

| File | Document | What I looked for |
| --- | --- | --- |
| `attention.pdf` | [Attention Is All You Need](https://arxiv.org/pdf/1706.03762) | Model layers, optimizer and training steps |
| `bert.pdf` | [BERT](https://aclanthology.org/N19-1423.pdf) | A masked-token percentage split across lines, corpus size and chip counts |
| `git.pdf` | [GitHub Git Cheat Sheet](https://education.github.com/git-cheat-sheet-education.pdf) | Commands paired with explanations and the staged flag |
| `hubble.pdf` | [NASA’s Hubble overview](https://www.nasa.gov/wp-content/uploads/2015/02/hst_overview_fact_sheet.pdf) | Launch, orbit count and physical length |
| `resnet.pdf` | [Deep Residual Learning for Image Recognition](https://arxiv.org/pdf/1512.03385) | Several datasets, batch size and momentum |

On my first pass, seven of the first 16 questions missed the required evidence. The fifth paper then showed that a question about image counts could have multiple answers. I adjusted search and turned all 20 prompts into regression checks. Each of the 15 supported questions must return the expected phrase, open the expected page and show a highlight. The five unsupported questions must get an insufficient-evidence message. These are examples used in development. They don’t predict performance across all PDFs.

Run the normal build steps from the README first. From `client/`, set `FOLIO_PDF_DIR` to the absolute folder containing those five files and run `npx playwright test`. To test Pages, build it first and also set `FOLIO_PAGES=1`. The public documents are optional, downloaded separately and excluded from routine CI.

For an extra check, set `FOLIO_TUTOR=1` along with `FOLIO_PDF_DIR` and `FOLIO_PAGES=1`, then run `npx playwright test public.spec.mjs --browser=all`. This loads FLAN-T5 for the first question in each document. In these examples the model’s first rewrite lost details or repeated the source. A second pass uses the question to locate a specific phrase. The test checks both the highlighted phrase and the source-based guide. It doesn't count these as successful free-form rewrites.

## Testing explanations and sync

The [portable tutor tests](../client/e2e/portable.spec.mjs) disable the browser’s built-in AI and load the actual FLAN-T5 model from Folio. They check the amount and refund condition, try both explanation styles, then block the model files to check that a reading guide is still available. The [browser AI tests](../client/e2e/coach.spec.mjs) use a simulated Prompt API to exercise failure cases such as an invented amount. MiniLM runs in the Pages suite. These checks don't establish that every generated explanation is correct.

The [account test](../client/e2e/account.spec.mjs) starts [Armadietto](https://github.com/remotestorage/armadietto) on the test machine and creates one temporary account. Two browser profiles sign in through its authorization form. A reverse proxy forwards the test hostname to the server, which handles discovery, access tokens and file storage. The test checks a note in both directions and a flashcard rating, disconnects the profiles and removes the temporary store. The same test runs on a GitHub-hosted runner. It doesn't exercise a public provider’s network or a desktop sync client.

The separate [sync tests](../client/e2e/sync.spec.mjs) use a simulated service and the browser’s private file system. To repeat the real account and browser engine checks, install the normal dependencies first and start from the repository root.

```sh
npm ci --ignore-scripts --prefix checks/remote
npm run build:pages --prefix client
cd client
npx playwright install chromium firefox webkit
FOLIO_PAGES=1 FOLIO_RS=1 npx playwright test account.spec.mjs
FOLIO_PAGES=1 npx playwright test portable.spec.mjs --browser=all
```

In PowerShell, set `$env:FOLIO_PAGES='1'` and `$env:FOLIO_RS='1'` before running the two test commands starting with `npx`. To run the full suite with the public PDFs, set `FOLIO_PDF_DIR` as described above and run `npx playwright test`.
