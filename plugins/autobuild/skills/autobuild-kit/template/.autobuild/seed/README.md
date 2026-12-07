# Seed data

Fake data that `reset.ps1` loads, so every run starts from the same state.

- Fake only: `example.test` email addresses, obviously made-up names, test card
  numbers from the provider's docs. Never a copy of real customer data.
- Prefix what you create (`autobuild-` or `AB `) so it is easy to spot.
- Logins belong to the API kit. A client repo's kit names the logins it uses and
  says they come from the API kit, instead of creating its own.
- Keep it small: what the selftest and typical acceptance items need, not a
  production-sized dataset.
