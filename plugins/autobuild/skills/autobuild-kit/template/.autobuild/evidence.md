# Evidence in <repo name>

How a reviewer proves that something works in this repo. Save everything to the
folder the job gives you (`evidence/<item-id>/`); set `AUTOBUILD_EVIDENCE_DIR` to
it and the kit's scripts will write there too.

## What to capture

| Kind of item | Capture | How |
|---|---|---|
| <API behaviour> | <request and response, as JSON files> | <Invoke-RestMethod ... ; ConvertTo-Json> |
| <stored data> | <query result as text> | <the query command> |
| <outbound calls (email, payments)> | <the mock's request log> | <how to read it> |
| <UI> | <screenshot of each state, compared against the design> | <how to screenshot> |

## Name files so they read in order

`01-request.json`, `02-response.json`, `03-screen-after-save.png`, and a short
`notes.md` saying what was done and what each file shows.

## Things that look like proof but aren't

- <for example: a passing unit test is not evidence for a behaviour item>
- <for example: a 200 from the mock, rather than the real path, proves nothing about the integration>
