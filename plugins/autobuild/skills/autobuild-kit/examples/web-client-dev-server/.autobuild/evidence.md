# Evidence in the Example Web Portal

Save to the job's `evidence/<item-id>/`. Set `AUTOBUILD_EVIDENCE_DIR` to that
folder and `selftest.ps1` writes there too.

| Kind of item | Capture | How |
|---|---|---|
| A screen or state | Screenshot, named after the design it is compared to | A Playwright script like `browser/signin.mjs`, or the Claude desktop app's built-in browser pointed at `$AppUrl`. Same viewport as the design (1280x800 unless the design says otherwise) |
| A flow | Numbered screenshots, one per step, plus `notes.md` | A Playwright script that signs in with a seeded login and follows the flow |
| What the page sent | The API requests and responses for the flow | Playwright's `page.on('response')`, saved as JSON; tokens replaced with `<redacted>` |
| Errors | Browser console errors during the flow | `page.on('console')`, as `browser/signin.mjs` does. Empty is good |
| Data the flow changed | The API's view of it | Call the API, or query the API kit's database (see its `evidence.md`) |
| Existing tests | Summary line and any failures | `npm test` from the repo root |

Sign in with the API kit's seeded logins only, in a clean browser profile, so
one check's session never leaks into the next.

## Things that look like proof but aren't

- A passing component or unit test is not evidence for a behaviour item. Use
  the running app in a browser.
- A screenshot without the URL and the login it was taken as. Say both in
  `notes.md`.
- Anything checked against staging, production or a real identity provider.
