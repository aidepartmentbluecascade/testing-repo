# Learning levels

The AI Engineering Roadmap, its eight labs, and all 18 models in the AI Visual Studio now offer Beginner, Intermediate, and Advanced explanations. The selector is visible above each page and on the portal's AI course cards. A new learner starts at Beginner.

## Teaching approach

Beginner lessons introduce the idea in plain words, define a few necessary terms, and walk through one small example with an explicit starting situation and result. Code is optional. The practice task includes a topic-specific hint and a worked answer.

Intermediate lessons explain how to implement the idea, using concrete numbers, data, or small code examples. Advanced lessons include the detailed mechanics, limitations, and design trade-offs. Each topic has a separate definition, explanation, example, exercise, quiz, and glossary for each level.

The original eight areas and 160 topic titles remain in their original order. The content is stored in `ai-roadmap-levels-a.json` and `ai-roadmap-levels-b.json`; the original `ai-roadmap-data.json` supplies topic identities, area structure, and primary-source references. New content is an educational adaptation, not a claim about the user's actual deployed architecture.

## Worked examples

The roadmap's Worked example tab displays one authored step at a time, with Previous, Next, and Start again controls. The final step reveals the outcome. An expandable view provides the full sequence for learners who prefer reading it together. Each level keeps its own example position for the current session.

The Understand tab also introduces the example so a learner sees a concrete use before opening another tab. Recall cards use the currently selected level's definition and example.

## Visual explanations

`ai-visuals-teaching.js` is a pure teaching adapter. Its `get(model, result, values, level)` function returns a scenario, glossary, control help, one teaching card per computed stage, experiments, and a knowledge check. Each card explains what happens, why, the example, what to watch, and a small experiment.

The adapter reads the existing calculated values. It does not change the neural network, attention, transformer, retrieval, or system simulations. Switching levels keeps the model inputs and stage. Beginner mode starts with fewer controls and places calculations and component details behind optional disclosure controls. All original controls remain available.

The eight area labs have distinct instructions for each level and a plain-language interpretation of their current result. Switching levels preserves the current lab controls and simulation state.

## Preference and progress

`learning-level.js` shares the preference through the browser key `arslan-learning-level-v1`. It accepts only `beginner`, `intermediate`, and `advanced`. A valid `level` parameter in a share URL takes precedence over the saved choice. If storage is unavailable, the current tab still works.

Roadmap progress continues to use `arslan-ai-engineering-roadmap-v1` and the existing version-1 backup format. Optional `levelAnswers`, `levelPractice`, and `levelSkipped` objects hold independent results, drafts, and skipped questions for each level. Each `levelSkipped` entry is an array of topic keys. Submitting an answer or choosing “I can explain this” on a flashcard clears only that level's skipped mark. Review queues combine the current level's missed and skipped questions with shared manual review flags. Notes, bookmarks, manual review flags, and studied marks remain associated with the concept. The progress export includes all levels and the selected preference.

Older quizzes and written drafts are retained in their original `answers` and `practice` fields. Their answer indices are not reused for new level-specific questions. The quiz tab offers a collapsed “Your earlier quiz history” record with the original question, last chosen answer, correct answer, attempt count, and first-attempt result. The practice tab can show an earlier draft separately.

The original `skipped` array remains a shared list of earlier review marks. Those concepts appear in every level's review queue until the learner chooses “Clear earlier skipped mark” in the quiz history or on the revealed flashcard. Answering a new level's question does not silently clear an earlier shared mark. Old backups without `levelSkipped` remain importable and start with empty per-level skip arrays. Imports reject unknown levels, invalid arrays, unknown topics, and oversized lists before requesting confirmation or replacing saved work; missing level lists default to empty arrays and duplicate valid keys normalize to one mark.

## Maintenance

Every original topic must have all three complete level objects. When editing a topic, keep its example scenario, walkthrough, result, practice solution, and quiz mutually consistent. Beginner prose must define necessary jargon before using it; do not create a simpler mode by only hiding paragraphs or renaming headings.

When changing a model's stages, update the teaching adapter and its coverage checks. Dynamic token merges, training versus inference, cache modes, and blocked workflow branches must still have one accurate explanation per computed stage. A shared visual URL includes the learning level as well as inputs, stage, and front-view state.

Validation commands:

```bash
node --test tests/test_learning_levels.cjs tests/test_roadmap_progress.cjs tests/test_roadmap_labs.cjs tests/test_visuals_*.cjs
python -m unittest discover -s tests -p 'test_ai_*.py' -v
node --check learning-level.js
node --check ai-roadmap.js
node --check ai-roadmap-labs.js
node --check ai-visuals.js
node --check ai-visuals-teaching.js
python -m py_compile server.py
git diff --check
```

Browser checks should include switching levels in a lesson and a visual model, a worked example, level-specific quiz feedback, per-level drafts, sharing a model, lab state preservation, and a phone-sized layout. Deployment uses the existing repository and Render service.
