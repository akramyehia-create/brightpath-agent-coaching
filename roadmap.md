# Roadmap

Upgrade brief: six phases, one at a time; after each, test, report and wait for the user's OK.

- [x] Phase 1: sign-in and roles (auto-confirm sign-up, Pending until approved, Superadmin / Team Lead / Agent, User Management, enforced in the database)
- [x] Phase 2: KPIs and live sync — waits on the user's OK for Phase 1 and their description of the KPI changes
- [ ] Phase 3: teams (global switcher, side-by-side comparison) — waits on Phase 2 OK
- [ ] Phase 4: 1-on-1 sessions tab — waits on Phase 3 OK
- [ ] Phase 5: contact drivers — waits on Phase 4 OK
- [ ] Phase 6: design, performance and standards, then a test with one account per role — waits on Phase 5 OK
- [ ] "Send Copy to Agent" email — waits on the user setting up their email sender domain; then wire the send, set `sent_at`, and flip `EMAIL_READY` in `src/lib/email-config.ts`
