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
