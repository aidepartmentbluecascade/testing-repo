# AI Engineering Roadmap

Live course: https://arslan-learning-studio.onrender.com/ai-roadmap

The course uses the user's original eight area headings and 160 topic subheadings, with exactly 20 topics in each area and the original order preserved. No additional topics count toward the roadmap.

## Learning experience

Each lesson contains a definition; three explanatory paragraphs; a worked scenario with code or sample data and a walkthrough; common mistakes; a written practice task and revealable answer; one four-option knowledge check with immediate feedback and retry; takeaways; and primary documentation or research references.

The interface provides area navigation, deep links, full-curriculum search, previous/next lessons, bookmarks, a review queue, recall cards, resume position, notes and practice drafts. Studied status is a user choice. Quiz results record first-attempt correctness and latest correctness separately. Skips do not count as wrong answers. Written practice is self-assessed.

The eight labs are deterministic educational simulations. They cover context allocation, cosine ranking with Recall@k and Precision@k, agent execution/approval gates, a binary evaluation threshold, hypothetical token costs, tenant/role authorization, canary error rates, and idempotency/backoff. They make no external requests and do not execute the lesson code. Their assumptions and limits are visible beside the controls.

## Implementation

The page uses vanilla JavaScript and CSS and the existing Python standard-library server. No new runtime package or API key is required.

| File | Purpose |
| --- | --- |
| `ai-roadmap.html` | Accessible document shell, navigation, backup dialog |
| `ai-roadmap.css` | Responsive layout, lesson and lab styling, reduced-motion support |
| `ai-roadmap.js` | Curriculum navigation, quizzes, review, recall, local progress |
| `ai-roadmap-labs.js` | The eight local teaching experiments |
| `ai-roadmap-data.json` | Complete curriculum and source links |
| `ai-roadmap-home.html` | Homepage card and sidebar link injected by the existing server |
| `tests/test_ai_roadmap.py` | Topic-order/schema, route and integration checks |
| `tests/test_roadmap_labs.cjs` | Lab calculations, boundaries and action gates |
| `tests/test_roadmap_progress.cjs` | Backup roundtrip, cancellation and invalid-input checks |

The new routes explicitly allowlist HTML, CSS, JavaScript and JSON. The new page uses a CSP with same-origin external scripts/styles and no inline-script allowance. The existing courses retain their routes and storage keys.

## Curriculum schema

The JSON document contains `schemaVersion`, `title`, `reviewedAt`, and `areas`. An area has `id`, `number`, `title`, `summary`, `goals` and `topics`. A topic has `id`, `title`, `definition`, `explanation`, `example`, `pitfalls`, `exercise`, `quiz`, `takeaways` and `sources`.

An example has a `title`, `scenario`, `language`, `code` and `walkthrough`. The `code` field can contain runnable snippets, illustrative pseudocode or sample data; it is displayed as text, never executed. A quiz has a question, four options, a zero-based `correct` option index, and an explanation. Sources have a descriptive title and an HTTPS URL.

Keep topic IDs stable: progress and deep links use `area-id/topic-id`. Update the content review date when reviewing documentation. Preserve the original headings and order. Prices, example limits and lab numbers are illustrative unless a lesson explicitly says otherwise. Vendor APIs and model support change, so source links remain the authority for implementation details.

## Browser-local data

Storage key: `arslan-ai-engineering-roadmap-v1`. Only this key is modified by the new course. Progress is local to the browser/origin; it is not account storage and does not automatically sync across devices. Notes and written answers autosave, and a visible warning appears if persistence fails.

Exports use the format `arslan-ai-roadmap-progress` and contain notes and practice responses. Imports validate all topic keys, arrays, string lengths, answer bounds and schema version; unknown topics and malformed data are rejected. Import and reset ask for explicit confirmation in the UI because they replace the learner's progress. Restoring this course does not replace other courses' progress.

## Verify and run

From the repository root:

```sh
python -m unittest discover -s tests -p 'test_ai_roadmap.py' -v
node --check ai-roadmap.js
node --check ai-roadmap-labs.js
node --test tests/test_roadmap_labs.cjs
node --test tests/test_roadmap_progress.cjs
python server.py --no-browser
```

Open `http://127.0.0.1:8765/ai-roadmap`. The existing Render start command also serves this route. The page needs its server-served JSON and scripts; opening the HTML directly as a local file is not supported.

For a release, verify the overview, an example lesson, answer/retry/skip, notes across reload, review and recall, all eight labs, backup/restore, mobile layout, homepage links and direct deep links. Confirm the deployed page and data match the merged source before describing it as live.
