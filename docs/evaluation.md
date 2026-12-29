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

The 14 Harbor Bikes challenge cases run inside `npm test --prefix server`. They include contradictory amounts from a model stub, paraphrases, a short answer and a two-part question. The campus tests add 21 cases covering similar equipment, timing exceptions, contradictory prices, follow-ups, citations and abstentions. One test gives an incorrect passage a deliberately high similarity score. The Pages browser test also loads the real quantized model and checks that requests stay on the site. It does not measure the model's accuracy across domains.

The Playwright tests exercise the real viewer, mobile layout, notes, persistence, deletion, comparison, Markdown export, revision notes, flashcards, quiz feedback, missed-question review, backups and page search.
