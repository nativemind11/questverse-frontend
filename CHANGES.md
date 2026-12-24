# Changes

## 2026-12-09 — Item 10 part 2: per-page layout (CSS only)
- `studio-redesign.css` now also sets layouts: recording (centred column, sticky progress, big sentence, wrapping controls), QA review (sticky submit bar), contributor dashboard (scrolling tabs, responsive quest grid), admin pages (action row).
- RUN: 14 pages x ar/en x 360/1280 px with a mocked API: no sideways scroll, no script errors. NOT SEEN: the recording page and QA review with real content (the recording page redirects without a real session id), so those two layouts were never looked at.

## 2026-12-09 — Studio browser check (mocked) + fix
- FIXED: `publish-task.html` (auto-link to project) and `studio/js/studio-leader-commission.js` used an undefined `QVS`; now `window.QVStudio.authFetch`. Both would have failed silently.
- RUN: headless Chromium over 14 Studio pages x ar/en x 360/1280 px with the API MOCKED (empty data): no sideways scroll, no script errors apart from the mock's wrong data shape; 2 screenshots looked at (tasks, admin dashboard, Arabic, 360 px).
- NOT RUN: real data, the recording page's microphone, QA review with real clips, light theme, a real phone.
- NOT DONE: per-page layout changes (moving elements).

## 2026-12-09 — Section 13 item 10: Studio redesign layer (WRITTEN, NOT SEEN IN A BROWSER)
- NEW `studio/css/studio-redesign.css`, linked after `shell.css` on every Studio page that uses `studio.css`: cards, buttons, forms, tables, badges, tabs, empty states, focus rings, phone sizes. CSS only: no id, class or script touched.
- NOT DONE: new page layouts (moving things around) per page. RUN: brace count only. NOT RUN: any browser, screenshot, Arabic or phone check.

## 2026-12-09 — Section 13 item 9: Studio emails (WRITTEN, NOT TESTED)
- NEW migration `003_notifications.sql` (queue + triggers), `workspace/config/notify.js`, `/api/workspace/notify`, `studio/config/studioNotify.js`, daily cron. Env: INTERNAL_NOTIFY_SECRET, CRON_SECRET, optional WORKSPACE_API_URL.
- 8 events, ar/en/de/fr, mute respected except rework. Link goes to the Projects page. 8 emails per run; the rest go on the next action or the daily cron.
- RUN: `node --check`, templates built once. NOT RUN: SQL, tests, real sending.

## 2026-12-09 — Leftovers of items 7 and 8 (WRITTEN, NOT TESTED)
- Publish page takes the project title and links the new task to it; contributor "Open in Studio" puts that task first.
- Project cards on the home page; admin edits a project's title and description.
- Price hint no longer says team leads see it. Per-leader commission on edit-task (2 new API routes). No migration.
- RUN: `node --check` only. NOT RUN: any test or browser.

## 2026-12-08 — Section 13 item 8b: money screens (WRITTEN, NOT TESTED)
- NEW `workspace/earnings.html` (My earnings / My commission / Payouts with CSV), `POST /api/workspace/payouts` + "paid" email (ar, en, de, fr). No new migration, no new env vars.
- Team leads no longer receive members' rates from the Studio API; `/leader/earnings` answers 410. Old tests of that route will need rewriting to this rule.
- RUN: `node --check`; the "paid" template built once per language. NOT RUN: any test, browser, real payment email.

## 2026-12-08 — Section 13 item 8a: money base (WRITTEN, NOT TESTED)
- NEW migration `workspace/supabase/migrations/002_earnings.sql`: commission tables, `earnings_ledger` + RLS, triggers (pending / confirmed / void), backfill.
- Studio API: `config/studioCommission.js`, commission accepted on publish and edit. Frontend: commission field on both pages + 3 texts in 5 dictionaries.
- RUN: `node --check` only. NOT RUN: the SQL, any test, any browser.

## 2026-12-08 — Section 13 item 7: voice projects (WRITTEN, NOT TESTED)
- Backend: NEW `workspace/supabase/migrations/001_voice_projects.sql` (projects + RLS, my_projects(), admin_studio_tasks(), close sync). No API code, no new env vars.
- Frontend: NEW `workspace/projects.html`, `workspace/js/pages/projects.js`; nav entry and titles.
- RUN: `node --check` only. NOT RUN: the SQL, any test, any browser.
- Not included: "added to a project" email, prefilled publish page, deep link to one task, project cards on the home page, editing title/description.

## 2026-12-08 — Section 13 item 6: go-live (frontend repo: one file added)
- Nothing removed. 7 root files (`js/studio-i18n-core.js`, `js/studio-queue.js`, `js/studio-task-card.js`, `js/studio-workitem.js`, `js/wav-engine.js`, `js/wav-recorder.js`, `js/waveform.js`) are byte-identical to their `studio/js/` copy, but the OLD Studio pages still left at the root (`recording.html`, `tasks.html`, `feedback.html` ...) load them, so removing them alone would half-break those pages. The whole set of old root Studio files should go in ONE step the owner approves: the list and a ready command are in the backend repo, `docs/STALE-FILES.md`.
- NEW `studio/robots.txt` (`Disallow: /`, same as `workspace/robots.txt`; only the Workspace had one). It only takes effect when the site sits at the root of its own domain.
- Checked, no change needed: every HTML page in `workspace/` and `studio/` already has `noindex,nofollow`; the public pages do not link to `workspace/` or `studio/`; the old root Studio pages are noindex too.
- `workspace/js/config.js` stays EMPTY on purpose; the values to fill are in the backend `DEPLOY-AR.md`.
- RUN: scan of noindex and of links from the public pages. NOT RUN: no test, no browser, no GitHub Pages deploy.

## 2026-12-08 — Section 13 item 4: final vocabulary (WRITTEN, NOT TESTED)
Final names (owner): Task = تاسك / Task; Talent = عضو / Contributor; Head leader = مدير البرنامج / Program Manager; Leader = قائد فريق / Team Lead; QA = مراجع جودة / Quality Reviewer. Replaces the earlier Quest idea.
- One script changed the Arabic source text AND the dictionary keys together in `studio/*.html`, `studio/js/*.js`, `studio/js/i18n/*.js`, `workspace/js/i18n/ar.js`, `workspace/js/shell.js` (Arabic nouns, Egyptian masculine agreement after "تاسك", QA phrases).
- English values (`studio/js/i18n/en.js`, `workspace/js/i18n/en.js`) and the six-language role/task labels in `workspace/js/shell.js` use the final names. "Quest" is gone from the code.
- Duplicate dictionary keys created by the merge were removed (first kept): en 4, de/fr/el/pt-PT 3 each.
- UNTOUCHED: recording engine files, database/API technical names (`talent`, `head_leader`, `qa`), file names, ids, the public site, `studio/tests-optional`, `studio/tools`.
- de, fr, el, pt-PT dictionary VALUES keep their old native words for talent / leader / head leader / QA (only the Arabic keys changed). Native review needed (see REVIEW.md).
- RUN: the rename script only; a leftover-word scan (no old Arabic words remain in pages or dictionaries). NOT RUN: no test, no browser, no `node --check` on every file, no real Supabase or API.
- Known risk: Arabic agreement after "تاسك" is rule-based; a few sentences may still need a human read (pronouns referring to the task).

# CHANGES — questverse-frontend (public site + Studio + Workspace)

## Item 3 of PROMPT section 13 (WRITTEN) — one app shell and one look (2026-12-08)

### What changed
- NEW `workspace/js/shell.js` + `workspace/css/shell.css`, used by both sides: side navigation (Workspace and Studio groups, per role), top bar with language list, theme toggle, user menu and sign out. Off-canvas under 960 px. Own labels in six languages.
- Workspace: the old top bar is gone; light theme added; sign-in pages got the theme toggle.
- Studio: the shell replaces its language buttons and theme button; the old page header keeps only back links and the code pill. Same tokens, fonts and component shapes as the Workspace. Page content layout is unchanged (item 10).
- Dark is now the default on both. Language and theme are shared; a language picked in the Studio is also saved to the profile.
- DELETED `studio/js/studio-theme.js` (also in `studio/DELETED.txt`).

### Default I chose
- Recording page: side navigation stays closed behind the menu button, and there is no sign out there (it would cut the login while a take is uploading).
- `terms.html`, `privacy.html`, `404.html` and the redirect pages have no shell.
- New shell labels already say Quest / Contributor / Admin; the rest of the Studio is renamed in item 4.

### RUN
- `node --check` on every JS file and inline script of `studio/` and `workspace/` (61): ok. CSS brace count balanced. Static check: no element id was removed from any Studio page; recording engine and upload queue files are byte-identical to before.

### NOT RUN / NOT DONE
- No test and NO BROWSER: the look, RTL, mobile widths, both themes and the menus were never seen.

## Item 2 of PROMPT section 13 (WRITTEN) — the Studio uses the Workspace sign-in (2026-12-08)

### What changed
- NEW `studio/js/studio-session.js`: reads `qv.session`, renews it before requests and uploads, one forced renewal on a 401, page guard by Studio role (from `GET /api/studio/auth/me`, cached in `qv.studio.me`), sign-out for both parts. Dead or suspended login -> Workspace sign-in with `next`.
- `studio-shared.js`, `studio-talent.js` use it; the old Studio login / sign-up code is gone.
- `studio/index.html` is now the entry: asks the role, sends the person to his page (or `next`); a contributor with `profileComplete:false` goes to the Workspace complete-profile page.
- `login.html`, `talent-login.html`, `forgot-password.html`, `reset-password.html` are redirects to the Workspace.
- `studio/js/config.js` takes `apiBase` from `workspace/js/config.js` (one place). Every Studio page that loads it also loads that file.
- Share links point to the Workspace sign-up; a leader's link carries his team code.
- Admin dashboard: the "add leader" / "add QA" forms and the leader password button are replaced by a link to Workspace invitations (the API refused them already).
- Workspace: `studioReady:true`; a contributor's name must be English letters (sign-up, complete profile, profile; same rule as the API); new text `signin.why.expired`, `f.nameLatinHint`, `err.nameLatin` (en, ar). 4 new Studio strings in en, de, fr, el, pt-PT.

### Default I chose
- `talent-setup.html` is NOT redirected (the prompt listed it): it is the page that starts a Quest (code / fake name, Quest password, Start). Only its sign-in guard and the "create a new account" button changed.
- The recording page is never redirected by the background role check, so a take in progress is not lost.

### RUN
- `node --check` on every JS file and inline script of `studio/` and `workspace/` (61, tests-optional left out): ok.
- Static checks: every name exported by `NMStudio` / `NMTalent` is defined; the five Studio dictionaries have 1573 keys each.

### NOT RUN / NOT DONE
- No test, no browser, no real Supabase or API. Nothing of the sign-in flow was executed.
- Optional UI tests in `studio/tests-optional/` still expect the old login pages and `studio_token`; not changed.
- Recording engine files untouched; `recording.html` only got the two new script tags.
- Old Studio copies at the repo root are still there (section 11.3), and they no longer work against the new API.

## Item 1 of PROMPT section 13 (DONE, delivery 2) — Arabic dictionary (2026-12-08)

- `workspace/js/i18n/ar.js` written: 256 of 256 keys of `en.js` (formal Arabic UI wording; contributor = متعاون, admin = المدير, Quest = كويست where it already appears). Nothing else changed.
- RUN: `node --check ar.js`; a node script compared `ar.js` with `en.js`: 0 missing, 0 extra, placeholders match. Nothing else.
- NOT RUN: no test, no browser, no real Supabase. Backend unchanged, no migration, `DELETED.txt` empty.
- Item 1 is now complete as written; the open points listed in delivery 1 (Supabase redirect URLs, "Secure password change", studioReady) still hold.

## Item 1 of PROMPT section 13 (PARTIAL, delivery 1) — Workspace front (2026-12-08)

**Status: pages, sign-in layer, look and English text are WRITTEN. The Arabic dictionary is NOT written yet (Arabic shows the English text).**

### What changed
- NEW folder `workspace/` (public site at the root and `studio/` NOT touched):
  - Pages: `signin.html` (also receives the sign-up confirmation link), `signup.html` (contributor only, optional team code, `?team=CODE` pre-fills it, terms checkbox linking to `../studio/terms.html` and `privacy.html`), `reset-password.html` (ask for link, then new password), `accept-invite.html?token=` (preview, then name + password, then the API creates the account, then sign in), `complete-profile.html` (name; contributors also gender + age), `index.html` (home per role), `team.html` (admin: everyone with role / team / suspend-restore through the API; leader: his team read only), `invitations.html` (admin: invite leader or QA, list, resend, cancel), `announcements.html` (read by audience; admin posts and deletes), `profile.html` (details, language, mute optional emails, change password). `robots.txt` = `Disallow: /`; every page has `noindex,nofollow`.
  - `js/config.js`: `supabaseUrl`, `supabaseKey` (publishable only), `apiBase`, `workspaceUrl`, `studioReady:false`, `studioPath` — all empty, to fill on deploy.
  - `js/core.js`: no library; Supabase Auth over HTTPS (password sign-in, sign-up and reset with PKCE, refresh, sign-out), REST through RLS, the `team_code_valid` RPC, the Workspace API with the bearer token, page guard (signed in, not suspended, profile complete, allowed role), `next` limited to the same origin. Session in `localStorage` key `qv.session` (the Studio reads it in item 2).
  - `js/i18n.js` + `js/i18n/en.js` (256 keys; 195 referenced directly, the rest built per role/status) + `js/i18n/ar.js` (EMPTY, filled in delivery 2). Switcher with six languages, RTL for Arabic, choice in `qv.lang` and mirrored to `studio_lang`; de, fr, el, pt-PT fall back to English (Phase 8).
  - `js/ui.js` (top bar with role navigation, language switcher, sign out; auth card layout; messages; API error code -> text), `js/pages/*.js` one per page, `css/workspace.css` (Questverse tokens: ink, navy, mist, blue, teal; Syne, Instrument Sans, IBM Plex Sans Arabic, Noto Kufi Arabic; logo mark of the site).
- Defaults I chose: the Studio link is hidden until item 2 (`studioReady:false`) because the old Studio login answers 410; only the admin assigns a team to a contributor who signed up without a code (the API has no leader endpoint for it); sign-up answers the same way whether the email existed or not (no account probing); a self-made account always becomes a contributor (decided by the database trigger).

### RUN
- `node --check` on every new JS file: ok.
- A small node script checked that every text key used in the pages exists in `en.js`: 195 used, 0 missing. Nothing else.

### NOT RUN / NOT DONE
- No test written, none run (PROMPT 13 rule 1). No page opened in a browser, no screenshot, nothing run against real Supabase or the Workspace API.
- `js/i18n/ar.js` is EMPTY: Arabic pages show the English text until it is written (next delivery of item 1).
- Supabase settings needed on deploy: Site URL and Redirect URLs must include `<workspace>/signin.html` and `<workspace>/reset-password.html`; "Confirm email" ON; if "Secure password change" is ON, the profile password change will be refused (not handled).
- Announcement emails, leader assigning a contributor, theme toggle and the full shell: later items.
- Backend repo unchanged in this delivery. No migration. `DELETED.txt` empty.

## Phase 2 (PARTIAL, delivery 4) — translation 100% (2026-12-07)

**Status: translation finished; tests and native review still open.**

- `js/i18n/de.js`, `fr.js`, `el.js`, `pt-PT.js`: the last 203 unique texts (index 1355 on: real names, scripts by gender/age, codes by age group, task price, deadline, QA boxes, privacy, terms, validation messages) translated. Now 1569/1569 keys in each language, no empty value, placeholders match.
- RUN: `node tools/i18n-check.js` = 100% for all four; `STUDIO_I18N_STRICT=1 node --test tests-optional/i18n-core.test.js` = 12 of 12 pass; `node tools/i18n-scan.js`: only the Drive result page of the API is not covered.
- No page, script or CSS changed. `DELETED.txt` empty.
- NOT DONE: jsdom test that opens every page in every language; the 6 failing optional UI tests (not investigated); opening the pages in a real browser (360 px switcher, `recording.html` live switch); native review of the four languages (`REVIEW.md`).

## Phase 2 (PARTIAL, delivery 3) — translation 87% of the keys (2026-12-07)

**Status: NOT finished.** Only the translation moved forward in this delivery.

### What changed
- `js/i18n/de.js`, `fr.js`, `el.js`, `pt-PT.js`: 385 more unique English texts translated (indexes 949 to 1354). Now 1253 of 1456 unique texts (1366 of 1569 keys, 87%) in each of the four languages. Word choices of `REVIEW.md` kept.
- No page, engine, tool or test file changed. No file deleted (`DELETED.txt` empty).

### RUN
- `node tools/i18n-check.js`: de / fr / el / pt-PT each 1366 of 1569, no empty value, no placeholder mismatch.
- `node --test tests-optional/i18n-core.test.js`: 12 tests, 8 pass, 4 skipped (strict completeness, would fail until the translation ends).
- jsdom could be installed this time, so the optional UI tests ran for the first time (NOT investigated, NOT fixed): task-card-ui 1 pass (skips its body without STUDIO_FRONT); ui-drive 5 pass 1 fail; ui-login-back 3 pass 1 fail; ui-password printed no result; ui-publish 3 pass; ui-qa-boxes 1 pass; ui-talent 9 pass 2 fail; ui-v9 10 pass 1 fail. Whether these failures come from Phase 1/2 or from the original code is NOT checked yet.

### Not done yet (Phase 2 continues)
1. 203 unique English texts (index 1355 on) into the four languages: `node tools/i18n-todo.js 0 2000`.
2. API error codes (329 Arabic literals), the jsdom page-by-language test, the strict test on, the failing UI tests above.
3. Native review (`REVIEW.md`).

## Phase 2 (PARTIAL, delivery 2) — six languages: engine done, translation 62% of the keys done (2026-12)

**Status: NOT finished. Do not call Phase 2 done.** The engine, the loader, the English dictionary, the page changes and the tools are complete; the German / French / Greek / Portuguese texts are translated for 868 of 1456 unique English texts (975 of 1569 keys, 62%); delivery 1 had 394 (27%). Missing keys show in ENGLISH (never in Arabic), so the site works in all six languages today, with the untranslated part in English.

### What changed
- **New engine, six languages (ar, en, de, fr, el, pt-PT).** `js/studio-i18n-core.js` (pure lookup logic, also used by Node tools and tests), `js/studio-i18n.js` (DOM, switcher, dates, alert/confirm), `js/studio-i18n-load.js` (reads the saved language and loads ONLY that language's dictionary, so Arabic loads none and German loads English + German). Every page now has one `<script src="js/studio-i18n-load.js">` instead of the two old script tags. The loader works from any page depth.
- **Dictionaries split per language** in `js/i18n/`: `en.js` (1569 keys, the source of the keys, never reorder it, only append), `de.js`, `fr.js`, `el.js`, `pt-PT.js` (same keys). `js/studio-i18n-dict.js` is deleted (see `DELETED.txt`). A key missing in a language falls back to English.
- **Switcher with six buttons** (AR EN DE FR EL PT), RTL only for Arabic (`dir` follows the language), live switching without reload except on the pages that already reloaded (`data-i18n-reload`), which format dates when they render. A language chosen on one page is kept on all pages (same `studio_lang` key; old values `ar` / `en` still work).
- **Dates:** pages that ask for `ar-EG` (or the browser default) get `en-GB`, `de-DE`, `fr-FR`, `el-GR` or `pt-PT` in the other languages. `acceptance.html` and `feedback.html` take their locale from the engine and no longer use an Arabic comma in LTR languages.
- **`privacy.html`, `terms.html`, `404.html`** were static English + Arabic pages with no engine. They are now Arabic-source pages (the English section was removed and its authored text became the English dictionary values) and use the engine, theme and switcher like every other page.
- **94 new keys**: texts the old dictionary did not cover were found by the new scanner and added (confirm dialogs of `edit-task.html`, privacy/terms, price table, share texts, API messages such as quota and task-password errors, composed labels such as "boys" / "girls").
- **Tools:** `tools/i18n-scan.js` (walks the pages, the shared JS and the API and reports Arabic texts the English dictionary does not cover), `tools/i18n-check.js` (per-language coverage, empty values, placeholder mismatches; `--strict` fails when incomplete), `tools/i18n-todo.js` and `tools/i18n-merge.js` (the way to finish the translation: list the untranslated English texts, translate a batch, merge it with validation).
- **Tests:** new `tests-optional/i18n-core.test.js` (pure Node). `tests-optional/ui-helper.js` and `ui-password.test.js` were updated for the new script layout (the helper inlines what the loader would load, because jsdom does not fetch `document.write` scripts).

### RUN
- `node --test tests-optional/i18n-core.test.js`: 12 tests, 8 pass, 4 skipped (the completeness tests, which only run with `STUDIO_I18N_STRICT=1` and WOULD FAIL now).
- `node tools/i18n-scan.js`: 0 real gaps. It still lists 9 lines that are not page text: two code fragments, the SQL of a cleanup query (its stored message IS in the dictionary), the password-reset e-mail subject, and the Drive result page of the API (those pages are made on the server, see "Not done").
- `node tools/i18n-check.js`: de / fr / el / pt-PT each 975 of 1569 (delivery 2; 493 in delivery 1), no empty value, no placeholder mismatch.
- API suite after the rebuild: 168 tests, 75 pass, 12 files fail (module not found), 81 skipped, exactly as in Phase 1. The API was not changed in this delivery.

### NOT RUN
- The jsdom page-by-page run (every page in every language, no Arabic left in an LTR page) is NOT written and NOT run: `jsdom` is not installable here. Every existing UI test in `tests-optional/` is NOT RUN for the same reason, including the ones I touched.
- Nothing was opened in a real browser: the six-button switcher on a 360 px phone, the first-paint hiding, live switching on `recording.html`, and the `document.write` loader are unverified.

### Not done yet (Phase 2 continues in the next chat)
1. Translate the remaining 588 unique English texts (594 keys) into de / fr / el / pt-PT (`node tools/i18n-todo.js 460` lists them, `tools/i18n-merge.js` merges them).
2. API: add a machine code to every error that still returns only an Arabic sentence (329 Arabic literals in the API). Planned default: a small response wrapper adds a deterministic `code` (existing codes are kept); the front keeps translating by the Arabic text, so the Arabic stays the fallback.
3. The jsdom test of every page in every language.
4. Server-made pages still Arabic: the Google Drive result page (`routes/studio/drive.js`, already Arabic + English) and the reset e-mail (moves to Resend in Phase 7).
5. `REVIEW.md` is written; a native speaker must still check the four new languages.

### Default I chose
- German "Sie", French "vous", Greek formal plural, European Portuguese ("utilizador", "palavra-passe", "ficheiro", "guião", "colaborador"). The words for the roles are in `REVIEW.md`.
- A missing translation falls back to English, not Arabic.
- Messages that mention old migration files (for example "run migration_studio_v7.sql") were translated as they are; they are obsolete since Phase 1 folded the migrations into `db/schema_studio.sql`, and should be reworded when the API is touched.

## Phase 1 — Questverse Studio as a straight rebranded copy (2026-12)

Base: the Gigverse Studio frontend, copied in full and rebranded. Layout and behaviour are unchanged.

### What changed
- **Identity from the public Questverse site:** `css/studio.css` tokens (ink / mist / blue `#3d7bff` / `#2a5fe0`), fonts (IBM Plex Sans Arabic, Instrument Sans, Noto Kufi Arabic for titles, Syne, JetBrains Mono), light and dark themes re-coloured, logo mark in every header (the Questverse mark from the public site's `favicon.svg`), favicons and touch icon replaced.
- **Names:** no old brand name, domain or email is left in the code (privacy and terms pages say Questverse Studio; their contact line is a placeholder `contact@YOUR-DOMAIN.example` that the owner must replace).
- **Private:** `noindex,nofollow` meta on all 21 pages, new `robots.txt` (`Disallow: /`), `CNAME` removed, domain-bound `og:url` / `og:image` / `twitter:image` tags and `og-image.png` / `favicon.ico` removed.
- `js/config.js`: `apiBase` is now the placeholder `https://YOUR-STUDIO-API.vercel.app` (set it after deploying the API).
- `README.md`, `package.json`, GitHub Pages workflow comment updated.

### Recording engine
`js/wav-engine.js` and `js/wav-recorder.js` are byte-identical to the source. `js/waveform.js` differs in ONE comment (`// Nativoya purple` is now `// legacy default colour`). Every `<script>` block and the inline `<style>` of `recording.html` are identical (checked by script); only its head tags and header logo changed.

### Tests
NOT RUN: the optional UI tests in `tests-optional/` need `jsdom`, which could not be installed here (no package registry). Only the test helper's fake page address was changed.
RUN: a script confirmed all 18 pages with a header carry the new logo, all 21 pages carry `noindex`, and no page still references the removed icon or og files.

### Default I chose / not changed
- The waveform colours inside `recording.html`'s script (`#7BB4F2` / `#007AFF`) are left exactly as they are, because that file's script is part of the protected recording engine. They are close to the new blue. Say so if you want a colour-only change there.
- Page titles keep "— Studio" (they are dictionary keys; Phase 2). Storage keys unchanged (see the API's CHANGES.md).
- Fonts load from Google Fonts like before. Not checked on a real device or in a real browser here.

## Visual polish pass (hand-off)
- Home hero: the globe + ring now sit on the right (portrait: above the text) through a camera lens shift (`js/scene.js`, frame loop), the camera is a little further back (`js/app.js`), and the headline is smaller (`.hero__title`), so no text sits on the globe.
- Floating UI: the WhatsApp bubble fades out over the footer and while a form field is focused; the "Request a quote" pill appears later (1.6 screens) and stays closed for the session once dismissed (`js/features.js`, `.wa-float.is-away`).
- Join page: privacy link is now inside the consent sentence (no repeated "Privacy notice"); the left illustration stays beside the form while scrolling.
- Contact / Quote tabs have a solid pill background; "How it works" photo is calmer and the steps sit on a soft scrim.
- Studio: `404.html` uses the same dark Studio theme as every other Studio page; `tasks.html` shows an icon + "Try again" button when the server is not reachable; input borders are clearer (Studio + Workspace).
- Workspace sign-in: says "Studio" when the person came from the Studio; the card block is centred on tall screens.
- NOT changed (owner decisions): `og.jpg` still says "Questverse Solutions"; light vs dark default theme; contact details / domain in `js/config.js`.

## ISO certificates on the Home page
- `js/config.js`: `iso.ownerApproved` is now `true`, so the three ISO badges show. Set it back to `false` to hide them. Fill `issuer`, `certId`, `scope`, `expires`, `verifyUrl` (and `verified: true`) per standard when you have the certificate details; a "Verify certificate" link then appears automatically.
- New Home section right after the hero (`GD.isoBand` in `js/core.js`, styles `.certband*`): one card per standard with its own badge (`images/iso-18587|9001|17100.png/.webp`, cropped from `legacy_iso_badge_trio.png`) and what the standard covers. Texts are translated in en/ar/de/es/fr (others fall back to English).
- Trust Center: heading now says the company is certified (was "Documentation available on request"), and the standards list shows what each covers.
- The badge strip was previously only inside the stats block (hidden while the stats are pending), which is why it never showed; it is no longer repeated there.

## Second polish pass
- Footer newsletter note no longer shows the development sentence ("Until email sending is configured, no emails go out at all.").
- Inner-page headlines (Case studies, Languages, About…) are a little smaller so the last word stays clear of the 3D object.
- Service pages: "Representative workflow" pill has readable contrast on the light theme.

## Case Studies note removed
- The yellow "Each case study is labelled Verified, Representative workflow or Demo illustration…" notice no longer renders on the Case Studies page (`js/app.js`). The text key `cs.sampleNotice` is still in the i18n files, unused.
- Brand: "Questverse Solutions" is the company name (page `<title>`, `og.jpg`, testimonials). The logo wordmark stays "Questverse" because the wordmark graphic joins the two words ("QuestverseSolutions") and pushes the mobile menu button off screen.

## Third polish pass (3D scenes)
- Services hero cubes: fewer (90) and a tighter orbit so they no longer run under the headline; scene shifted right.
- About "A community, not a crowd": globe pulled back a little and a soft scrim sits behind the caption text in dark mode.
- Sticky "Request a quote" pill now appears only while scrolling up, so it stops covering content while reading.

## Studio + Workspace redesign ("Atlas" identity)
- `workspace/css/qv-pro.css` (linked last in every Studio/Workspace page; the 4 Studio redirect stubs have no CSS) now gives these two apps their own identity, deliberately unlike the marketing site: forest green + warm stone + amber instead of blue.
- Dark (default): green-black canvas, emerald action colour. Light: warm paper, forest-green action colour.
- Serif headlines (Fraunces; Noto Kufi for Arabic), DM Sans body, flat bordered surfaces with 8px corners, solid buttons (6px), underline tabs, square-ish badges, uppercase table headers, sidebar item with a left accent bar, plain top bar.
- Sign-in / sign-up / reset: form on the left on plain canvas, solid forest panel on the right (mirrors in Arabic) with tagline; one column on mobile. `workspace/js/ui.js` `authPage()` adds the tagline.
- To revert: remove the `qv-pro.css` link from the HTML files.

## Studio + Workspace: type and navigation pass
- Calmer type scale (15.5px base, smaller serif page titles, sans card titles, 70ch line length, clearer labels and hints), 42px fields.
- Tabs are now one full-width underline row directly under the page title on every page (counts as small chips, hidden when empty, scrolls sideways on small screens). Inline `max-width` on the delivery tabs is overridden.
- Search + action buttons share one row; the Studio top bar's logout is a quiet text action; Studio logo gets a small "Studio" tag; sidebar spacing and group labels tidied.
- All in `workspace/css/qv-pro.css`.

## Studio + Workspace: one menu, new Studio work surfaces
- `workspace/js/shell.js`: for every role except admin the side menu is now ONE flat list (Home, Studio work items, then Workspace items, Announcements and Profile last; "Projects" is hidden for contributors; no "Workspace / Studio" headings). Admin keeps two groups because of the longer list. Pages and permissions are unchanged; only what the menu shows changed.
- `workspace/css/qv-pro.css`: Studio task cards (flat, accent edge, small status tag, mono numbers, calm deadline box), same style for the progress bars and tables.
- To revert the menu: restore the previous `groups()` return in shell.js (the added block is marked with the "one account, one menu" comment).

## Studio + Workspace: single menu for every role + consistency pass
- `shell.js`: the admin menu is now one flat list too (12 items fit without scrolling); the sidebar/top-bar brand label is always "Workspace" (Studio pages no longer say "Studio"); logo recoloured to the green palette.
- `qv-pro.css`: one accent colour (green; amber only for warnings), eyebrow labels neutral and the duplicate "WORKSPACE" eyebrow above page titles hidden, all selects share one height/chevron (RTL-aware), admin/leader/QA badges unified, title and description stacked in page headers.

## Studio + Workspace merge pass (checked with signed-in pages)
Checked on the real pages with a fake session and sample data (admin, contributor; dark, Arabic): Workspace home/team, Studio head-leader dashboard and talent dashboard.
- Workspace home: the cards that repeated the side menu (Team, Invitations, Announcements, Profile) are gone. One primary "Studio" card remains and opens the person's own Studio home (dashboard / my work / reviews). Admin numbers sit in one responsive row.
- Studio dashboard (head leader): the three buttons that repeated the menu (Delivery, Feedback, Acceptance) are removed; only "Publish a new task" stays.
- Studio pages read like Workspace pages: the small eyebrow above Studio titles is hidden, same card/table/tab/button styles.
- Decorative emoji removed from Studio pages and render strings (static HTML + `studio/js`); the male/female markers used by `delivery-ui.test.js` and `delivery.html` are untouched. Theme button now uses clean SVG sun/moon icons.
- Dense Studio tables: title column wider, other columns on one line, horizontal scroll inside the card.
- Backend tests that read the front (`recorder`, `deadline`, `price`, `work-item`) pass on this front. `delivery-ui` and `feedback-ui` fail identically on the ORIGINAL front too (not caused by these changes).
