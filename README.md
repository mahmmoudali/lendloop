<div align="center">

<img src="app/icon.svg" alt="" height="72" />

# LendLoop

**Borrow what you need. Lend what you don't.**

![Next.js](https://img.shields.io/badge/Next.js_16-black?style=flat-square&logo=nextdotjs)
![TypeScript](https://img.shields.io/badge/TypeScript-3178c6?style=flat-square&logo=typescript&logoColor=white)
![Convex](https://img.shields.io/badge/Convex-ee342f?style=flat-square)
![Clerk](https://img.shields.io/badge/Clerk-6c47ff?style=flat-square&logo=clerk&logoColor=white)
![n8n](https://img.shields.io/badge/n8n-ea4b71?style=flat-square&logo=n8n&logoColor=white)

[Features](#features) • [Getting started](#getting-started) • [Try it out](#try-it-out) • [Architecture](#architecture) • [Security](#security) • [Automation](#automation-with-n8n) • [Production](#what-i-would-change-for-production)

</div>

LendLoop is a tool-lending board for a neighborhood. Members list tools, ask to borrow them for a date range and agree on a price. n8n sends the notifications and the daily reminders for overdue tools.

## Features

- **Public page** with the names and categories of available tools, and nothing else
- **Requests** for a date range, which the lender approves or declines, with an optional pickup note
- **Prices and offers**, with a lowest price that only the lender can see
- **Returns** that the borrower reports and the lender confirms, with a star rating
- **Live updates** in the app: counts, notification cards and the automation activity on each loan
- **Admin page** for loans, trusted lenders, ratings and failed automations
- **n8n workflows** for notifications, overdue reminders and errors, signed in both directions

## Getting started

You need [Node.js](https://nodejs.org) 22.12 or newer, [Docker](https://www.docker.com) and a free [Clerk](https://clerk.com) account.

> [!NOTE]
> No Convex account, email provider or tunnel is needed. Convex runs on your machine, and every email lands in a local inbox.

### 1. Create a Clerk application

Activate the [Convex integration](https://dashboard.clerk.com/apps/setup/convex) for it, so that Clerk issues tokens Convex accepts. Then open **Sessions**, and save these claims under **Customize session token**:

```json
{
  "aud": "convex",
  "name": "{{user.full_name}}",
  "email": "{{user.primary_email_address}}",
  "email_verified": "{{user.email_verified}}"
}
```

> [!IMPORTANT]
> Without `email`, the app cannot set up a profile. Without `email_verified`, it cannot refuse unverified addresses.

### 2. Install, and start Convex

```sh
npm install
npx convex dev
```

Choose to run locally without an account, and leave this terminal open. The first push stops with a message about missing environment variables. That is expected until step 4.

### 3. Add your Clerk keys

Add these lines to `.env.local`, which `convex dev` has created:

```sh
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...
CLERK_JWT_ISSUER_DOMAIN=https://verb-noun-00.clerk.accounts.dev
```

### 4. Start n8n and the app

In a second terminal:

```sh
npm run setup                  # creates the shared secrets, stores them in .env and Convex
docker compose up -d --wait    # starts n8n and the inbox
npm run n8n:setup              # imports and publishes the workflows
npm run dev
```

| What | Where |
| --- | --- |
| App | http://localhost:3000 |
| Inbox with every email | http://localhost:8025 |
| n8n editor | http://localhost:5678 (asks you to create a local owner account) |

### 5. Make yourself an admin

Sign in once, then run:

```sh
npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
```

<details>
<summary><b>Environment variables</b></summary>

| Variable | Lives in | Purpose |
| --- | --- | --- |
| `CONVEX_DEPLOYMENT`, `NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_CONVEX_SITE_URL` | `.env.local` | Written by `convex dev` |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | `.env.local` | Clerk |
| `CLERK_JWT_ISSUER_DOMAIN` | `.env.local`, Convex | The only token issuer Convex trusts |
| `CONVEX_TO_N8N_SECRET` | `.env`, Convex, n8n credential | Signs calls from Convex to n8n |
| `N8N_TO_CONVEX_SECRET` | `.env`, Convex, n8n credential | Signs calls from n8n to Convex |
| `N8N_LOAN_EVENTS_URL` | `.env`, Convex | Address of the n8n webhook |
| `N8N_ENCRYPTION_KEY` | `.env`, n8n container | Encrypts the credentials n8n stores |
| `CONVEX_SITE_URL` | `.env` | Address n8n uses to reach Convex |
| `GENERIC_TIMEZONE` | `.env` | Time zone of the 09:00 reminder run |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE` | `.env`, optional | A real mail server instead of the local inbox |

Both files are gitignored. The exported workflows refer to credentials by id and name, and contain no secrets.

</details>

<details>
<summary><b>Using Convex cloud instead</b></summary>

Convex cloud cannot reach n8n on your laptop. Use n8n Cloud or a tunnel, set `N8N_LOAN_EVENTS_URL` in `.env` to the public address, and run `npm run setup` again.

</details>

## Try it out

Sign in with two accounts, using a private window for the second.

1. **Fill the board.** Run `npx convex run seed:tools` to share 20 sample tools between both accounts.
2. **Borrow something.** Request a tool as one person and approve it as the other. Both emails arrive in the [inbox](http://localhost:8025), and the loan shows "Approval notification sent".
3. **Trigger a reminder.** In the Convex dashboard, set `endDate` of the approved row in `loans` to a past date. In n8n, open **LendLoop - Overdue reminders** and choose **Execute workflow**. Run it twice: only one email is sent.
4. **Return it.** Click **I returned it** as the borrower, then confirm and rate as the lender.
5. **Break something.** Run `docker compose stop mailpit` and send another request. After the last retry, the admin page shows the failure. Run `docker compose start mailpit`, then choose **Try again**.

Run the checks with:

```sh
npm test             # backend rules and the integration contract
npm run typecheck
npm run lint
```

## Architecture

```mermaid
flowchart LR
  browser[Browser] -- Clerk token --> convex
  subgraph convex[Convex]
    fn[Queries and mutations] --> db[(loans, tools, users)]
    fn -- same transaction --> outbox[(automationEvents)]
    http[Signed HTTP routes] --> outbox
  end
  subgraph n8n
    notify[Request notification]
    remind[Overdue reminders, daily]
    errors[Automation errors]
  end
  outbox -- signed webhook --> notify
  notify -- claim, result --> http
  remind -- fetch, claim, result --> http
  errors -- report --> http
  notify --> mail[Email]
  remind --> mail
  errors --> mail
```

| Path | Contents |
| --- | --- |
| `convex/lib/functions.ts` | The access checks every function is built on |
| `convex/tools.ts`, `loans.ts`, `users.ts`, `admin.ts` | Business rules |
| `convex/outbox.ts` | Sending events to n8n, retries, giving up |
| `convex/automation.ts`, `http.ts` | What n8n may do, behind signature checks |
| `convex/lib/signing.ts` | HMAC signing and verification |
| `n8n/workflows/` | Exported workflows |
| `app/`, `components/`, `lib/` | The Next.js app |
| `tests/` | Tests against the real Convex functions, in memory |

A request and the loan it turns into are one `loans` row. It moves through `pending`, `approved` and `returned`, or ends as `declined` or `cancelled`. Availability and average ratings are worked out from loans rather than stored, so they cannot disagree with them.

`transitionLoan` changes a loan's status, marks it unread and queues the email in one transaction. In-app notifications come straight from Convex, so they work even when n8n is down.

<details>
<summary><b>Lending rules</b></summary>

- The total is the daily price times the number of days, counting the first and last. Convex computes it in whole cents and stores it with the request, so later price changes do not affect it.
- An offer below the lender's lowest price is refused right away, without saying how low is too low.
- The app agrees on a price but takes no payment. People pay in person at pickup.
- Approving a request declines the pending ones that overlap it.
- An overdue tool cannot be booked until it is back.
- Only the lender can close a loan. Reminders pause while a reported return waits for an answer, and resume after "Not received".
- A rating counts right away. An admin can remove or restore it.
- An owner cannot delete a tool that is on loan. An admin can, because a bad listing may have to go right away. The loan can still be closed.
- One person can send 20 requests a day, because each one emails somebody.
- "All tools" leaves out your own tools. They are under My listings.

</details>

## Security

### Access control

Every check runs in Convex. The sign-in redirect and hidden buttons are only there for convenience.

- **Checks are built in, not added.** Functions are created with `userQuery`, `userMutation`, `adminQuery` or `adminMutation`, so the handler cannot run before the check has passed. The exceptions are the public tool list and the two functions that load or create your own profile.
- **Identity comes from the verified token.** No function takes a user id to say who is calling.
- **Emails must be verified.** Otherwise someone could sign up with a neighbor's address and have mail sent there.
- **Nobody can promote themselves.** The role changes only through an internal function that needs deployment access.
- **Admins are limited too.** They cannot edit someone's listing or approve a loan on their behalf.
- **Strangers learn nothing.** Acting on a loan you are not part of answers "not found", whether or not it exists.

### Data minimization

| Who | What they get |
| --- | --- |
| Public | Tool name and category, without ids |
| Members | First names. Email addresses never reach the browser |
| Lender deciding on a request | The borrower's average rating and number of earlier requests |
| The two people on a loan | The pickup note, which may contain an address |
| Admins | Masked emails, all loans, and ratings with their notes. No pickup notes |
| n8n | One recipient, the tool name and the dates. A first name or price only in messages that mention it. No notes |

The outbox stores no personal data: the recipient is looked up when the message is sent. n8n does not save successful runs and deletes failed ones after 72 hours. Addresses are removed from error messages before they are reported.

## Automation with n8n

| Workflow | Trigger | What it does |
| --- | --- | --- |
| Request notification | Webhook from Convex | Emails the lender or borrower when a request or loan changes |
| Overdue reminders | Daily at 09:00 | Fetches overdue loans, emails each borrower, writes back the result |
| Automation errors | Any failed run of the two above | Emails the operator and reports to the admin page |
| Signed Convex call | The other workflows | The one place that signs and sends requests to Convex |

### Signatures

```
signature = hex(HMAC-SHA256(secret, "<timestamp>.<operation>.<raw body>"))
```

- The timestamp is signed and anything more than five minutes off is refused, and a signature for one endpoint is useless on another.
- The raw body is checked before it is parsed, in constant time.
- Each direction has its own key, so a leak on one side does not let anyone forge the other.
- In n8n, the keys live in Crypto credentials. Workflows cannot read environment variables.

n8n has no Convex key. It can only fetch overdue loans, claim an event, report a result and report an error.

### Delivery and retries

A notification is saved in the same transaction as the change it describes, so it cannot get lost between the two. An accepted webhook does not count as a sent message:

1. Convex sends the event. n8n checks the signature and answers `202`.
2. n8n **claims** the event. Only one run can hold it, so a repeated webhook stops here.
3. n8n sends the email.
4. n8n writes back `sent` or `failed`. `sent` is final, so repeating the write-back changes nothing.

Reminders have a unique key of loan plus date, so running the workflow twice in a day sends nothing twice. If a tool comes back after the list was fetched, the claim is refused.

> [!WARNING]
> One gap remains. If n8n dies after the mail server accepts a message but before the write-back, that message can be sent again. I chose a rare duplicate over a lost message.

### When something fails

| Failure | What happens |
| --- | --- |
| n8n is down or answers with an error | Convex tries five times over about 18 minutes, then marks the event `failed` |
| n8n accepts an event and then goes quiet | A Convex cron notices within about 15 minutes and sends it again |
| The mail server is down | n8n tries three times, reports `failed`, and Convex schedules another attempt |
| One reminder in a batch fails | The others still go out, then the run is marked failed |
| Convex is down | n8n tries four times, then the error workflow emails the operator |
| The daily workflow stops running | The admin page shows a warning after 26 hours without a run |

> [!TIP]
> Two details are easy to get wrong. Reminders go out one at a time, because an n8n retry repeats all of a node's items and would email some people twice. The shared "Signed Convex call" workflow has no error workflow, because a Convex outage would make it trigger itself forever.

## Known limits

- A borrower who falsely reports a return gets no reminders until the lender answers.
- A determined borrower could narrow down a lender's lowest price by trying many offers.
- "Overdue" uses the UTC date, which can be off by a day in time zones far ahead of UTC.
- The browser loads up to 200 tools at once, so that search is instant. Loan lists show the newest 100 to 200 rows.
- Each reminder run handles up to 100 loans. Running it again picks up the rest.

## What I would change for production

1. **Hosting.** Convex cloud, the app on Vercel, and n8n on its own domain with TLS and Postgres. Only the webhook path would be public, with the editor behind SSO or a VPN.
2. **Email.** A provider that supports idempotency keys, using the event id as the key. This closes the duplicate gap above. I would also handle bounces and add an unsubscribe option for reminders.
3. **Secrets.** A secret manager instead of `.env`, and two valid keys at once, so they can be rotated without downtime.
4. **Monitoring.** Alerts on failed events and a missing heartbeat, from a system outside both Convex and n8n.
5. **Accounts.** A Clerk webhook to update and delete profiles, so removing an account also removes its data. Two-factor sign-in for admins, and a log of what they do.
6. **Trust.** Membership by invitation or address check, since anyone can sign up today. Limits per IP address on public endpoints.
7. **Data.** A retention rule for old loans and events, paging in Convex, and a time zone per neighborhood.
8. **Delivery.** CI that runs the checks and imports the workflows into a clean n8n, plus end-to-end tests with Clerk's testing tokens.
