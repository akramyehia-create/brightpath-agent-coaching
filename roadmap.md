# Roadmap

- [x] Four portal pages (KPI dashboard, WBR/MBR reviews, 1-on-1s, agent directory) with sign-in
- [x] Shared access for several team leads (first sign-up is a lead, leads invite others by email)
- [ ] "Send Copy to Agent" email — waits on the user setting up their email sender domain; then wire the send, set `sent_at`, and flip `EMAIL_READY` in `src/lib/email-config.ts`
- [x] Use the Google Sheet KPIs (AHT, QA, CSAT, THT, score vs target) and sync them from the sheet
