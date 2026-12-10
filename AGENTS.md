# Work Timeline

- Independent personal work/project tracker, not an extension of SPMS.
- React 19, TypeScript, Vite, Supabase; deploy to GitHub Pages via `.github/workflows/pages.yml`.
- Use Node.js 24 LTS. Verified commands: `npm ci`, `npm test`, `npm run build`, `npm run test:e2e`, `npm run dev`, `npm run preview`.
- Keep the main view a today-centered Gantt chart with a Vercel-inspired dark theme: true black, neutral grays, white primary actions, crisp grids and restrained semantic status colors. Do not copy Vercel branding or change hosting as part of visual work.
- Keep chrome compact and filters collapsed by default. Quick-add inserts a real task row immediately; task/project details edit inside the fixed left list via a pencil or DR badge, never a right-side task drawer.
- Project DR maturity (1–7) and health (◎/○/△/×, 1–4) are separate from task status/progress. Follow `src/project.ts` and the source guideline cited in README; never infer legacy DR values or regress a DR stage because health changes. Stage advances require Gate confirmation.
- Keep persistence behind the `Store` interface in `src/types.ts` / `src/store.ts`.
- Never commit `.env`, access tokens, passwords, service-role keys, user exports or browser test artifacts.
- Publishable/anon keys may be exposed in the frontend only with RLS enabled. Never replace RLS with UI filtering.
- Schema changes belong in versioned Supabase migrations. Run the PostgreSQL isolation tests and browser tests.
- Demo mode must remain clearly labeled, ephemeral and isolated from real cloud data.
- Preserve unrelated user changes. Do not force push. Commit intended Markdown changes to Git.
