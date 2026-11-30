# Interactive AI Visual Studio

Entry point: https://arslan-learning-studio.onrender.com/ai-visuals

The Visual Studio extends the existing roadmap with 18 interactive process models. The original eight areas and 160 topic headings remain unchanged. A generated catalog connects the models to 100 relevant topics across all eight areas. Models are related teaching demonstrations; a link does not mean that every detail of the linked topic is simulated.

## Learning interactions

- Orbit, tilt and zoom XYZ scenes through a perspective projection. Drag the canvas or use the camera buttons. Front view uses a flat projection.
- Previous/next, a stage slider, direct stage buttons, and play/pause control the process. Playback stops at the final stage and when the document becomes hidden.
- Adjust inputs and recompute the example. Calculations use full numeric precision; tables round their displayed values.
- Inspect a component by selecting its visible node or using the component menu. The inspector shows values, responsibilities and connections.
- Read the current explanation, formula and calculation tables independently of the canvas. Smart labels reduce clutter; all labels and active-only labels are also available.
- Try the supplied experiments and answer a prediction question with immediate feedback.
- Copy a view with explicit model, stage, input values and flat-view state. Camera orbit angle and zoom are intentionally not serialized.
- Follow links back to the exact existing roadmap lessons and to primary documentation/research.

There is no autoplay on arrival. Reduced-motion mode advances stages without animated particles. Keyboard controls and text alternatives remain usable if canvas drawing is unavailable. At narrow widths, the current explanation follows playback before the input controls.

## Model inventory

| Model | Main teaching mechanism |
| --- | --- |
| Tokenization | A deterministic Unicode-character BPE example with ranked merges, token IDs and a made-up embedding lookup |
| Embeddings in 3D | Actual dot products, norms, cosine similarity, scaling invariance and top-k ranking over small authored vectors |
| Neural network: forward and backward | A 2–2–1 tanh/sigmoid network, BCE loss, chain-rule gradients, simultaneous SGD and a fresh forward pass |
| Self-attention | Q/K/V projections, scaled dot products, causal visibility, softmax and weighted values |
| Inside a transformer block | A 12-stage decoder forward pass or 22-stage training pass, with two heads, residuals, normalization, FFN, next-token CE, reverse-mode gradients and a 150-parameter SGD update |
| Temperature and top-p | Temperature scaling, nucleus selection including the threshold-crossing token, renormalization and a controlled random draw |
| Generation and KV cache | Prompt prefill, autoregressive decode, cached versus recomputed positions, and cache-memory accounting |
| Low-rank adaptation | Exact `(alpha / rank) B A` updates, factorized/merged equivalence and trainable parameter counts |
| Quantization | Shared symmetric scale, integer rounding, reconstruction error, storage estimates and outlier effects |
| Teacher and student distillation | Teacher/student distributions, hard and soft targets, T-squared-scaled KL, analytic student gradients and an update |
| RAG | Parsing, chunking, embedding, tenant filtering, retrieval, reranking, context and an evidence-backed response or abstention |
| Agent loop | Observable structured tool proposals, schema checks, budgets, execution, human approval and stop states |
| MCP | Host/client/server boundaries, discovery, trusted-server checks, tool schema, authorization and a backing API result |
| Evaluation | Golden labels, scores, decisions, confusion matrix, precision/recall/F1 and a declared release gate |
| Routing and cache | Scoped exact or semantic cache, routing, model failure/fallback and hypothetical request cost |
| Security | Untrusted document instructions, tool/tenant/role/intent/approval gates, execution boundaries and audit records |
| Deployment | Candidate versions, CI/eval gates, canary cohorts, error-rate comparison, promotion or rollback |
| Backend | UI click, HTTP, identity, validation, idempotency, queue/outbox, retries, transaction, SSE/status and UI result |

## Mathematical and conceptual boundaries

Models declare their own assumptions beside the controls and source links. Token IDs and vectors are authored examples, not production tokenizer output or pretrained embedding coordinates. Three spatial dimensions are a teaching view; real embedding width is not generally three. Process depth separates lanes and does not depict a physical neural-network shape.

The transformer uses a scalar reverse-mode autodiff graph for 150 parameters. Fixed sinusoidal position signals and fixed layer-normalization affine constants do not update; tied embedding gradients accumulate contributions from input lookup and output projection. The original forward output is unaffected by the selected target.

Training models show one deterministic update on a small example. A lower example loss is not evidence of better generalization. Inference computes outputs without updating weights. Agent models expose application/tool events rather than a model's hidden chain of thought. Security demonstrations use deterministic gates and do not claim that a visual prompt filter makes arbitrary agents safe.

The final emitted token in the cache example has not entered the cache until it is used as an input to a later forward call. Quantization uses a symmetric narrow integer range and an ideal packed-storage estimate. Cache and routing prices are explicitly hypothetical. Process models are not claims about the deployed TableOS implementation.

## Files and extension contract

`ai-visuals.html`, `ai-visuals.css` and `ai-visuals.js` own the interface and playback. `ai-visuals-renderer.js` is a dependency-free Canvas 2D renderer of three-dimensional scene coordinates, using camera rotation, perspective, depth sorting, cube faces, shaded spheres, picking and active-edge particles. It does not require WebGL, a CDN or a runtime package.

`ai-visuals-math.js`, `ai-visuals-foundations.js` and `ai-visuals-systems.js` contain pure model calculations, steps and graph data. They expose browser models plus CommonJS helpers for numerical tests. Model code has no browser or network dependency.

A model provides stable `id`, `group`, title/description, controls, exact related lesson keys, assumptions, sources, and a pure `compute(values)` function. The result supplies shared or per-step `{nodes, edges}` scenes; explained steps with active node/edge IDs, optional reverse flow, value overrides, metrics and rectangular tables; suggested experiments; and a prediction question.

After metadata changes, regenerate the small catalog used by the roadmap:

```sh
node scripts/build_visual_catalog.cjs
```

The generator validates all related topic IDs. Commit the generated `ai-visuals-links.js` with its model source changes. The existing Python server explicitly serves the new routes with the existing same-origin script/style CSP; it does not expose a general static directory.

## Validation commands

```sh
node --test tests/test_visuals_*.cjs
node --test tests/test_roadmap_labs.cjs tests/test_roadmap_progress.cjs
python -m unittest discover -s tests -p 'test_ai_*.py' -v
node --check ai-visuals.js
node --check ai-visuals-renderer.js
python -m py_compile server.py
git diff --check
```

Numerical tests independently check gradients with centered finite differences, probability normalization, causal isolation, matrix identities, quantization bounds, retrieval scope, release denominators and duplicate-effect boundaries. Controller tests exercise the real controller with DOM/renderer stubs for shared-state restoration, input recomputation/reset, playback completion and visibility pauses. HTTP tests check actual response bodies, content types, CSP and route restrictions.

Browser QA covers all model entry points and final stages, selected intermediate calculations, target/input changes, causal versus bidirectional attention, prediction feedback, camera and keyboard controls, playback, mobile menu/layout and direct lesson-to-model links. Release verification must compare public asset bytes to the merged source and open the new entry point through the existing live portal.

## Release check results

On 30 November 2026, 67 Node tests and 9 Python test methods passed. This includes the existing roadmap's curriculum, route, lab and backup regressions. JavaScript syntax checks, Python compilation and diff checks passed.

Desktop browser checks opened all 18 models and their final stages; verified camera buttons, mouse drag, keyboard rotation, stage navigation, playback pause/advance, input recomputation, attention-mask changes and prediction feedback; and followed a roadmap lesson directly to its model. At a 390 px mobile viewport, the 375 px document body also had a 375 px scroll width, including a calculation-heavy final stage. The mobile model menu and component inspector worked.

The final transformer browser check verified the attention-gradient tables, inference switching to 12 stages, training returning to 22 stages, and the default before/after loss (1.932618 to 1.810348). The same 22-stage result fit a 390 px mobile viewport without horizontal page overflow.

## Explanations by learning level

The visual studio now defaults to Beginner and shares a Beginner / Intermediate / Advanced preference with the roadmap. `ai-visuals-teaching.js` adds an authored explanation for every model stage, using the current calculation results. Each stage explains what happens, why, the current example, what to watch, and something to try. Beginner calculations and component details are optional. Level changes preserve the inputs and current stage, and shared URLs include the chosen level. See [Learning levels](LEARNING_LEVELS.md).
