# Project instructions

## UI / UX work

For dashboard and feature changes, follow [내부 업무 화면과 지점 선택](docs/UI_UX_GUIDELINES.md#내부-업무-화면과-지점-선택-2026-12-31). Keep the 3D viewer first and branch filters local to each feature.

Codex and Grok share the same [UI contract](docs/UI_UX_GUIDELINES.md). [GROK.md](GROK.md) links to this file and the same contract. Check the current worktree and [recent history](docs/CHANGELOG.md) before editing to preserve concurrent work.

- For detail pages, drawers and dialogs, follow [상세 화면과 팝업](docs/UI_UX_GUIDELINES.md#상세-화면과-팝업). Use the same rules as Grok.
- Before changing any visible interface, read [docs/UI_UX_GUIDELINES.md](docs/UI_UX_GUIDELINES.md).
- Treat that document and `assets/ui-foundation.css` as the shared UI contract. Reuse existing components and tokens before adding page-specific styles.
- Follow the user's current request when it deliberately changes a documented decision; update the rule and shared component together. Do not ask for an extra approval just because a rule needs updating.
- Preserve API behavior, authentication, live status node IDs, unread tracking, and print/PDF output when making visual changes.
- Keep the external, scoped `support-share.html` flow separate from internal navigation and its UI enforcement.
- Run `python -m unittest test_ui_consistency.py` for interface changes and the existing tests relevant to changed behavior. Fix failures before delivery. Do not create tests that merely repeat CSS declarations.
- Apply the verification checklist in the guideline. Use browser QA when the user has authorized it; otherwise perform the applicable static and integration checks and state that limit.
- Keep user-facing reports focused on visible changes and verification, not tool or deployment details.

## Existing application

- The whole Site requires the shared server password before any page, API, or data asset, including external share and staff evaluation entry pages. Only the minimal login assets and the existing Bearer-authenticated website ingestion POST bypass this visitor gate. Reuse `facility_access.py` and the existing password-hash variable; do not restore anonymous business routes or a separate map password prompt.

This repository is the existing Python/static application served at `app.aivida.tech`. Preserve its architecture and Railway deployment flow; do not initialize a replacement app or migrate hosting to perform a UI edit. Do not change secrets, storage, collectors, business calculations, or authentication as part of styling work.

## Change history

For every site change, update `docs/CHANGELOG.md` in the same commit with the user-visible change, source or reason, verification, and deployment result. If runtime, local setup, or deployment details change, also update `docs/DEVELOPMENT_ENVIRONMENT.md`. Git remains the exact file-level history; the Markdown log is the human-readable history. Never record secret values or personal data.

For **every new feature**, including database-backed and initially empty pages, register its ID and release date in `data/card_updates.json`. For a user-visible feature addition to an existing page, update the owning feature's publication date. For a dated list, persist the item's first collection or actual content revision, render it with the shared `NewsBadge` helper, and supply the same item timestamp to `card_updates.recent`. Follow the N badge checks in [the UI/UX contract](docs/UI_UX_GUIDELINES.md). Extend the DOM checks for new list renderers. Run `npm ci --prefix scripts/badge-qa` and `node --test test_navigation.cjs test_news_badge.cjs scripts/badge-qa/verify.cjs` (also enforced by the Docker build). For trend and support resource lists, record the date on each item you add or change as described in [TREND_IDEAS.md](data/TREND_IDEAS.md) and [SUPPORT_RESOURCES.md](data/SUPPORT_RESOURCES.md).
