# Release validation

Reviewed on 30 November 2026.

## Automated checks

- Six Python test methods validate all 160 exact topic titles and their order, lesson completeness, sources, route responses, content types, CSP, existing course routes, and path/host restrictions.
- Ten Node lab tests cover calculations and boundary conditions, agent approval and budget rules, authorization, and duplicate-action handling.
- Four Node progress tests execute the actual application handlers with DOM/storage stubs. They cover backup roundtrip, Unicode and pending drafts, cancellation, malformed or oversized payloads, correctness normalization, and resume position.
- Both JavaScript files pass syntax checking. The Python server compiles. The staged diff passes whitespace checking.

## Browser checks

Verified the overview, topic headings, lesson tabs and code examples, written practice and reveal, wrong/correct quiz feedback and retry, studied/bookmarked states, review queue, recall cards, search, resume navigation, notes across reload, and backup export. Exercised every lab's main controls.

Checked the overview and a code-heavy lesson in a 390 px iframe viewport. The lesson body measures 375 px wide with a 375 px scroll width; code scrolls inside its panel without widening the page. The mobile course menu opens correctly.

The browser file-picker automation timed out during backup import, so a complete file-picker-based import was not verified in the browser. The actual export/import handlers passed the four automated progress tests above. This is a verification limitation, not an observed application failure.

## Deployment check

After merging, verify the public `/ai-roadmap` route, assets and curriculum against the merged source, and follow the new homepage link in a browser. A successful local preview alone does not establish a successful live deployment.
