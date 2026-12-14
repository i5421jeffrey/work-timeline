# Work Timeline

- Independent personal work/project tracker, not an extension of SPMS.
- React 19, TypeScript, Vite, Supabase; deploy to GitHub Pages via `.github/workflows/pages.yml`.
- Use Node.js 24 LTS. Verified commands: `npm ci`, `npm test`, `npm run build`, `npm run test:e2e`, `npm run dev`, `npm run preview`.
- Default landing is the functional workspace, styled by `src/workspace-theme.css` with layered charcoal/gray-green surfaces, rounded panels, pill controls and restrained violet/teal accents. Reference screenshots are for appearance only: do not add Agent, Autopilot, document, code or activity features. Do not copy third-party logos or change hosting.
- Desktop navigation is one integrated sidebar, collapsed to a narrow icon rail by default. Its accessible header toggle reveals project navigation; existing management buttons remain functional in either state. Preserve mobile layout. `?workspace=1` remains compatible with the same workspace. No separate static preview or backend/schema changes are needed.
- Current iteration priority is desktop UI and minimal changes; defer mobile redesign. Desktop parents use thin outlined Gantt frames; children are checklists in the left list with no child timeline, connector, or overrun graphics. Only parents extend visually to today's line in red dashes when overdue. Preserve existing data/API behavior.
- Desktop uses 40px parent rows, 28px child/add rows and no background grid or row dividers. Keep virtual row measurements in sync. Parent end-date drags and child date-picker changes that cross the original start carry the start backwards by the same offset to retain the prior duration; do not change siblings or the parent schedule.
- Keep chrome compact with no search/filter/sort controls. Switch projects in the sidebar (mobile: project strip). Quick-add inserts a real task row immediately; task/project details edit inside the fixed left list via a pencil or DR badge, never a right-side task drawer.
- Tasks have at most one subtask level; desktop expand/collapse reveals child checklist rows with a completion checkbox, name, OWNER avatar and editable DUE DATE. Checking completes the child, unchecking resets to not_started; other statuses remain editable via pencil. Parents use drag handles (plus accessible keyboard arrows), children use a native date picker. Mobile retains its previous UI. Weekdays/weekends are styled identically; show ISO week numbers with their week-year.
- Task progress is server-derived: a leaf is 100% only when completed, otherwise 0%; a parent averages child completion. Never auto-close a parent. Project moves must atomically move the entire family using the Store/RPC, with stale-state checking for undo.
- Removed task form fields (actual timestamps, effort, notes, manual progress, update notes, project selector) remain in storage; do not erase legacy data when saving visible fields.
- Project DR maturity (1–7) and health (◎/○/△/×, 1–4) are separate from task status/progress. Follow `src/project.ts` and the source guideline cited in README; never infer legacy DR values or regress a DR stage because health changes. Stage advances require Gate confirmation.
- Keep persistence behind the `Store` interface in `src/types.ts` / `src/store.ts`.
- Never commit `.env`, access tokens, passwords, service-role keys, user exports or browser test artifacts.
- Publishable/anon keys may be exposed in the frontend only with RLS enabled. Never replace RLS with UI filtering.
- Schema changes belong in versioned Supabase migrations. Run the PostgreSQL isolation tests and browser tests.
- Demo mode must remain clearly labeled, ephemeral and isolated from real cloud data.
- Preserve unrelated user changes. Do not force push. Commit intended Markdown changes to Git.
