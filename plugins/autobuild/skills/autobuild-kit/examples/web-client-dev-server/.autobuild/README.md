# Autobuild kit: Example Web Portal (React, Vite)

> **Example.** This shows a filled-in kit for a browser app that runs on a dev
> server on the host and is verified in a real browser, against the API kit's
> local stack. It uses no Docker. Script names, ports, labels and screen text are
> illustrative: check every one against the real repo before copying.

Everything an unattended agent needs to start, sign in to, drive and verify the
portal on its own.

## What this repo provides

The web portal venue managers use to set up menus and see orders.

| Thing | URL or address | Notes |
|---|---|---|
| Portal | http://localhost:5173 | Vite dev server. Sign-in page at `/login` |

## What it needs

| Need | Provided by | Notes |
|---|---|---|
| The API | the API repo's kit: run its `up.ps1` first | `AUTOBUILD_API_URL`, default `http://localhost:5080` plus the port offset. Passed to the app as `VITE_API_URL` |
| Sign-in | the API's own password sign-in, with the API kit's seeded logins | The portal's dev build has `VITE_AUTH_MODE=password`. See "Sign-in" below |
| Node.js and npm | the host | Version in `.nvmrc` |
| A browser for checks | Playwright's Chromium, from the repo's dev dependencies | Once per machine: `npx playwright install chromium` |

Start order: API kit `up.ps1`, then this kit's `up.ps1`.

## Commands

`powershell -NoProfile -File .autobuild/<command>.ps1`. Each exits 0 on success
or non-zero with a one-line reason. Each is safe to run twice.

| Command | Does |
|---|---|
| `up.ps1` | Checks the API answers, installs packages if `node_modules` is missing, starts the dev server pointed at the API, waits until it serves the app. |
| `down.ps1` | Stops the dev server. |
| `reset.ps1` | Nothing to reset: this kit owns no data. Each browser check starts with a clean profile. Reset data with the API kit's `reset.ps1`. |
| `health.ps1` | The dev server serves the app and the API answers. Checks once. |
| `selftest.ps1` | reset, up, health, then signs in through the real sign-in page as the seeded manager and checks the dashboard shows the seeded venue, with screenshots. Ends with the dev server running. |
| `copy-local.ps1 -From <checkout>` | Copies the local files below from another checkout. Run it in every new worktree before `up`. |

## Test data and logins

This kit creates no data. It uses the API kit's seeded logins:

| Login | Used for |
|---|---|
| autobuild.manager@example.test | Manager screens: menus, settings, reports |
| autobuild.staff@example.test | Checking that staff cannot reach manager screens |

## Sign-in

The real portal signs in through an outside identity provider, which an
unattended run cannot use: it needs real accounts, and sometimes a second
factor. The kit avoids it, in this order of preference:

1. **The app's own test sign-in.** The dev build reads `VITE_AUTH_MODE`; with
   `password` it signs in through the API's password endpoint, using the API
   kit's seeded logins. This kit sets it in `up.ps1`. Production builds ignore it.
2. **A fake identity provider.** If the app can only sign in through OpenID
   Connect, run a mock provider in Docker (for example
   `ghcr.io/navikt/mock-oauth2-server`) from the API kit, and point both the
   API and the app at it. It issues tokens for any user name, so the API kit's
   seed decides who exists.
3. **Neither is possible.** Then sign-in itself cannot be verified unattended:
   say so under "Known gaps", and have the API kit issue a test token that the
   app accepts in development.

Never use a real account, and never automate a real provider's sign-in page.

## Running two at once

Single instance: no. Set `AUTOBUILD_PORT_OFFSET` (for example 100) and the dev
server moves to 5273; set `AUTOBUILD_API_URL` if that copy should use a
different API stack.

## Local files and secrets

`local-files.txt` is empty: the dev build needs no secrets. The API URL and the
sign-in mode are set by `up.ps1`, not read from a local file.

## Off limits

- The staging and production portals and APIs, and the real identity provider.
- Analytics and error-reporting keys: the dev build runs with them unset.

## Known gaps

- Email links (password reset, invitations) are checked at the API kit's email
  mock, not by following them in a mail client.
