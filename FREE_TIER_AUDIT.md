# EnvNook — Free-Tier Audit

| Item | Value |
| --- | --- |
| Version | 0.1.0 |
| Checked on | 2026-12-10 |
| Status | Verified against provider pages on the date above |

Prices and limits change. Re-check every item before launch. This document does
not promise that a service stays free.

## 1. Summary

| Service | Plan | $0 now | Card needed | Main risk |
| --- | --- | --- | --- | --- |
| Supabase | Free | Yes | No, to start | Pauses after 7 idle days; no backups; 500 MB database |
| Clerk | Hobby | Yes | No | No MFA; 7-day fixed session; 50k retained users |
| Vercel | Hobby | Yes | No | Non-commercial use only |
| GitHub | Free | Yes | No | 2,000 Actions minutes per month (private repos) |
| npm libraries | Public registry | Yes | No | Licence and maintenance checks |
| npm CLI install | Public registry | Yes | No | None for consumers |

**Total fixed cost: $0 per month, with no card on file.**

The biggest hidden cost is Vercel. See section 5.

## 2. Supabase Free

Source: <https://supabase.com/pricing>, <https://supabase.com/docs/guides/platform/free-project-pausing>,
<https://supabase.com/kb/faqs/platform/free-plan-backups>,
<https://supabase.com/docs/guides/platform/backups>

| Item | Free limit |
| --- | --- |
| Price | $0/month |
| Active projects | 2 per owner/admin, across all organisations |
| Database size | 500 MB per project (shared CPU, 500 MB RAM) |
| API requests | Unlimited |
| Egress | 5 GB per month, plus 5 GB cached egress |
| File storage | 1 GB, 50 MB max per file |
| Auth users | 50,000 monthly active users |
| Edge Functions | 500,000 invocations per month, 100 functions |
| Realtime | 200 concurrent connections, 2M messages/month, 256 KB payload |
| Logs | 1 day retention for API and database logs |
| Backups | **None.** No daily backups, no point-in-time recovery |
| Support | Community only |

### 2.1 Inactivity pause (high risk)

- A Free project with low activity over 7 days is paused.
- A few database requests per day usually prevent this.
- A paused project cannot be restored by API. The owner must use the dashboard.
- The current pausing guide says a paused project can be restored for up to 1
  year. An older 2024 changelog said 90 days. Treat the shorter window as the
  safe assumption for planning.
- Pausing is not deletion, but it makes the app unusable. Every data request
  fails.

Mitigations:

1. An external weekly check that writes one row (a scheduled GitHub Action, or a
   local cron script). This creates real database activity.
2. A clear error screen that says "database paused" with a link to the dashboard.
3. A runbook for resume, with the 1-year/90-day caveat.
4. Do not store the only copy of anything important in a Free project.

### 2.2 Quota overage

- The Free plan is never billed. There is no card on the account.
- On egress or other quota overage, Supabase sends mail and gives a grace
  period. After that, API requests return `402` until the quota resets.
- Data is not deleted on a quota breach.
- If a grace period was already used, the next breach restricts immediately.
- The billing FAQ notes that restrictions can cover every project in the
  organisation.

Mitigations: small payloads, no polling, no images in the database, paginate
lists, monitor usage in the dashboard.

### 2.3 No backups (high risk)

Supabase backs up paid plans only. On Free, the owner must export:

```
supabase db dump --data-only -f backup.sql
```

Because secret values are ciphertext, a dump is not sensitive in the same way as
a plaintext dump. It still contains wrapped keys and metadata. Store it in a
private place, and test a restore once per phase.

### 2.4 Third-party auth (Clerk) on Free

Supabase supports Clerk as a first-class third-party auth provider. Supabase
docs do not list it as a paid feature. Confirm it is enabled on the actual
project during Phase 1 setup. If the provider is missing, the fallback is a Clerk
JWT template with a shared secret, which is deprecated (April 2025) and less
safe. Do not design around the fallback.

## 3. Clerk Hobby

Sources: <https://clerk.com/pricing>, <https://clerk.com/docs/guides/development/integrations/databases/supabase>

| Item | Hobby limit |
| --- | --- |
| Price | $0/month, no card required |
| Applications | Unlimited |
| Monthly retained users | 50,000 per app |
| Dashboard seats | 3 |
| Session lifetime | Fixed at 7 days (not configurable) |
| Social connections | 3 |
| Organisations (B2B) | 100 monthly retained orgs, 20 members per org, admin/member roles, invitations |
| Custom domain | Included |
| User impersonation | 5 per month |
| Logs | 1 day |
| MFA (TOTP, SMS, backup codes) | **Not included** |
| Passkeys | **Not included** |
| SMS codes | **Not included** |
| Remove Clerk branding | **Not included** |
| Enterprise SSO (SAML) | **Not included** |

Free is defined by monthly retained users (MRU): a user counts if they return 24
hours or more after sign-up. A one-time visitor does not count.

### 3.1 What the limits mean for EnvNook

- 50,000 retained users is far above Phase 1 needs. This is not a near-term risk.
- No MFA is a real security gap for a secret manager. Clerk requires Pro
  ($25/month) for MFA. That breaks the free-only rule.
- The 7-day fixed session cannot be shortened in Clerk settings. Idle lock in
  the app reduces exposure but is not a server-side session control.
- The "Secured by Clerk" badge stays. Accept it in Phase 1.
- Behaviour at 50,000 MRU is not documented in detail. Assume service is
  restricted until you upgrade. Do not plan to cross it on Hobby.

Decision: launch Phase 1 without MFA and record the risk in `THREAT_MODEL.md`
(R1). Revisit before any real user stores production credentials.

## 4. Vercel Hobby

Sources: <https://vercel.com/docs/plans/hobby>,
<https://vercel.com/docs/limits/fair-use-guidelines>,
<https://vercel.com/legal/terms>, section 4

| Item | Hobby included |
| --- | --- |
| Price | $0, no card |
| Fast data transfer | 100 GB per month |
| Function invocations | 1,000,000 per month |
| Active CPU | 4 CPU-hours |
| Provisioned memory | 360 GB-hours |
| CDN requests | 1,000,000 |
| Image transformations | 5,000 |
| Deployments | Personal, non-commercial only |

On overage, most Hobby features pause until the 30-day window resets. There is no
bill, because there is no payment method.

### 4.1 Commercial use (highest risk in this audit)

The Vercel Terms, section 4, allow Hobby for "personal or non-commercial use"
only. Commercial use needs Pro. The fair-use page gives examples: taking payment,
advertising a product for sale, being paid to build or host the site, affiliate
links as the main purpose, and ads.

EnvNook is a product. If it ever charges, advertises a paid plan, or is built for
a client, Hobby is not allowed. Vercel can remove a Hobby deployment with or
without notice.

Mitigations, in order:

1. Keep the project free and non-commercial while in development and private
   beta. No payments, no ads, no "pricing" page with a buy button.
2. If EnvNook starts to earn money, move hosting before launch. Free
   alternatives with static hosting: Cloudflare Pages (free tier), GitHub Pages
   (public repos, static), Netlify Free. None of these has been audited here.
3. Do not build a payment flow while on Hobby.

Phase 1 is a personal project with no monetisation, so Hobby is acceptable for
now. Write this in the launch checklist.

## 5. GitHub Free

Sources: <https://github.com/pricing>,
<https://docs.github.com/en/billing/concepts/product-billing/github-actions>,
<https://docs.github.com/en/billing/reference/product-usage-included>

| Item | Free |
| --- | --- |
| Price | $0 |
| Repositories | Unlimited, public and private |
| Actions compute | $12 of included usage per month, about 2,000 Linux minutes |
| Actions storage | 500 MB, shared with Packages |
| Packages | 500 MB storage, 1 GB transfer |
| Cache | 10 GB per repository |
| Codespaces | 120 core-hours, 15 GB-month (not needed) |
| Support | Community |

Public repositories get Actions minutes free. A private repository uses the
$12 allowance. If the allowance runs out, jobs stop or GitHub bills, depending
on the payment settings. With no payment method, jobs stop.

Mitigation: keep CI small. One install, one typecheck, one build. Cache npm. Do
not run Playwright or a full matrix on every push.

## 6. npm dependencies

All planned packages are MIT or Apache-2.0. None needs a key or an account.

| Package | Licence | Cost | Note |
| --- | --- | --- | --- |
| react, react-dom | MIT | $0 | |
| vite, @vitejs/plugin-react | MIT | $0 | |
| typescript | Apache-2.0 | $0 | |
| tailwindcss, @tailwindcss/vite | MIT | $0 | v4, no PostCSS config needed |
| react-icons | MIT | $0 | Icon sets have their own licences (MIT/CC BY) |
| @clerk/clerk-react | MIT | $0 | Service limits apply, not the SDK |
| @supabase/supabase-js | MIT | $0 | |
| react-router-dom | MIT | $0 | |
| zod | MIT | $0 | |
| hash-wasm | MIT | $0 | Argon2id in WASM, about 11 KB gzipped |
| eslint, typescript-eslint, prettier | MIT | $0 | Dev only |
| vitest, @testing-library/react | MIT | $0 | Dev only |

Rejected for cost or licence reasons: paid UI kits, paid icon sets, hosted
component libraries with a paid tier, error-reporting SaaS, hosted feature flags,
hosted search, hosted email.

Checks before adding any package:

1. Licence is OSI-approved and permissive (MIT, Apache-2.0, BSD, ISC).
2. No network call to a paid service.
3. No postinstall script that needs a token.
4. Last release within 12 months, or a clear maintenance statement.
5. `npm audit` has no unresolved high finding.

React Icons carries the licences of the icon packs it bundles. Check the specific
pack, not only the wrapper. MIT packs such as Feather, Lucide and Simple Icons
are safe. Some packs use CC BY 4.0 and need attribution. Prefer MIT packs.

## 7. Costs that could appear without a card

| Event | Cost | How it appears |
| --- | --- | --- |
| Supabase quota breach | $0, service returns 402 | Grace period, then restriction |
| Supabase pause | $0, app down | Dashboard resume |
| Clerk MRU over 50,000 | Service restricted | Not documented in detail; assume blocked |
| Vercel overage | $0, feature paused for 30 days | Banner in dashboard |
| Vercel commercial use | Account action, possible removal | Terms enforcement |
| GitHub Actions over $12 | Jobs stop | Billing settings |
| npm package with a paid API | Could bill the owner | Only if a key is added |

No service in this stack charges a card automatically on the Free/Hobby plans,
because no card is on file. Keep it that way. Do not add a card "just to be
safe". A card converts a hard limit into a possible charge.

## 8. Monitoring tasks (owner)

| Frequency | Task |
| --- | --- |
| Weekly | Open the Supabase dashboard; confirm the project is active |
| Monthly | Check Supabase usage: database size, egress, storage |
| Monthly | Check Clerk MRU and dashboard seats |
| Monthly | Check Vercel usage and transfer |
| Monthly | Check GitHub Actions minutes used |
| Quarterly | Re-read this document against the provider pages |
| Quarterly | Run a backup restore test |
| Before launch | Confirm no monetisation while on Vercel Hobby |
| Before launch | Re-check every free-tier claim, with dates |

## 9. Upgrade triggers

Upgrade only when one of these is true, and record the reason:

- Supabase: over 400 MB database, or the pause becomes disruptive, or real users
  need backups. Pro is $25/month.
- Clerk: MFA is required, or over 50,000 MRU, or an organisation needs more than
  20 members. Pro is $25/month; B2B add-on is $100/month.
- Vercel: the project becomes commercial. Pro is $20 per seat per month.
- GitHub: CI exceeds $12 of compute in a month. Team is $4 per user per month.

Each upgrade breaks the "100% free" rule. Ask the owner first.

## 10. Facts that could not be confirmed

1. Supabase: whether Clerk third-party auth is enabled on every Free project.
   Confirm in the project dashboard during Phase 1.
2. Supabase: the exact pause restore window (docs say 1 year, 2024 changelog
   said 90 days). Plan for 90 days.
3. Clerk: the exact behaviour above 50,000 MRU on Hobby. Assume hard block.
4. Vercel: whether a private beta with no payment counts as commercial. Ask
   Vercel support if unsure.
5. GitHub: which of 2,000 minutes or $12 applies to a given runner mix. Treat
   $12 as the real limit.
