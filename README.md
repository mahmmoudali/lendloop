# LendLoop

Borrow what you need. Lend what you don't.

A tool-lending board for a neighborhood. Members list tools with a daily price, ask to borrow them for a date range or make an offer, and get notifications and overdue reminders through n8n.

Built with Next.js (App Router), Clerk, Convex, n8n and TypeScript.

- [Setup](#setup)
- [Try it out](#try-it-out)
- [Architecture](#architecture)
- [Prices and offers](#prices-and-offers)
- [Access control](#access-control)
- [Returns and ratings](#returns-and-ratings)
- [In-app notifications](#in-app-notifications)
- [The n8n integration](#the-n8n-integration)
- [Data minimization](#data-minimization)
- [Known limits](#known-limits)
- [What I would change for production](#what-i-would-change-for-production)

## Setup

You need Node.js 22.12 or newer, Docker, and a free [Clerk](https://clerk.com) account. No Convex account, email provider or tunnel is needed: Convex runs on your machine, and all email lands in a local inbox.

**1. Create a Clerk application.** In the Clerk dashboard, activate the [Convex integration](https://dashboard.clerk.com/apps/setup/convex). It makes Clerk issue tokens that Convex accepts. Then open **Sessions**, edit the claims under **Customize session token**, and save:

```json
{
  "aud": "convex",
  "name": "{{user.full_name}}",
  "email": "{{user.primary_email_address}}",
  "email_verified": "{{user.email_verified}}"
}
```

LendLoop sends notifications to `email`, and refuses addresses that `email_verified` marks as unverified.

**2. Install, and start Convex.**

```sh
npm install
npx convex dev
```

Choose to run locally without an account when asked. The first push stops with a message about missing environment variables. That is expected: the deploy refuses to run without its secrets. Leave this terminal open.

**3. Add your Clerk keys.** `convex dev` has created `.env.local`. Add these three lines, using [`.env.example`](.env.example) as a guide:

```sh
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...
CLERK_JWT_ISSUER_DOMAIN=https://verb-noun-00.clerk.accounts.dev
```

**4. Generate the shared secrets, then start n8n.** In a second terminal:

```sh
npm run setup          # creates secrets, stores them in .env and in Convex
docker compose up -d --wait
npm run n8n:setup      # imports credentials and workflows, publishes them
```

**5. Start the app.**

```sh
npm run dev
```

| What | Where |
| --- | --- |
| App | http://localhost:3000 |
| Inbox with every email | http://localhost:8025 |
| n8n editor | http://localhost:5678 (asks you to create a local owner account) |

**6. Make yourself an admin.** Sign in once, then run:

```sh
npx convex run users:setRole '{"email":"you@example.com","role":"admin"}'
```

### Environment variables

| Variable | Lives in | Purpose |
| --- | --- | --- |
| `NEXT_PUBLIC_CONVEX_URL`, `NEXT_PUBLIC_CONVEX_SITE_URL`, `CONVEX_DEPLOYMENT` | `.env.local` | Written by `convex dev` |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY`, `CLERK_SECRET_KEY` | `.env.local` | Clerk |
| `CLERK_JWT_ISSUER_DOMAIN` | `.env.local`, Convex | The only token issuer Convex trusts |
| `CONVEX_TO_N8N_SECRET` | `.env`, Convex, n8n credential | Signs calls from Convex to n8n |
| `N8N_TO_CONVEX_SECRET` | `.env`, Convex, n8n credential | Signs calls from n8n to Convex |
| `N8N_LOAN_EVENTS_URL` | `.env`, Convex | Address of the n8n webhook |
| `N8N_ENCRYPTION_KEY` | `.env`, n8n container | Encrypts the credentials n8n stores |
| `CONVEX_SITE_URL` | `.env` | Address n8n uses to reach Convex |
| `GENERIC_TIMEZONE` | `.env` | Time zone of the 09:00 reminder run |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SECURE` | `.env`, optional | A real mail server instead of the local inbox |

`.env` and `.env.local` are gitignored. The exported workflows refer to credentials by id and name and contain no secrets.

**Using Convex cloud instead.** Everything works the same, except that Convex cloud cannot reach n8n on your laptop. Use n8n Cloud or a tunnel, set `N8N_LOAN_EVENTS_URL` in `.env` to the public address, and run `npm run setup` again.

### Checks

```sh
npm test             # backend rules and the integration contract
npm run typecheck
npm run lint
```

## Try it out

To fill the board, sign in with both test accounts and run `npx convex run seed:tools`. It shares 20 sample tools with random prices between them.

1. Sign in as two people, for example with a private window. As the first, list a tool. As the second, request it. An email to the lender appears in the inbox.
2. Approve the request. The borrower gets an email, and both people see "Approval notification sent" on the loan.
3. To see an overdue reminder without waiting, open the Convex dashboard, find the approved row in the `loans` table and set `endDate` to a past date. Then open **LendLoop - Overdue reminders** in n8n and choose **Execute workflow**. Run it twice: only one email is sent.
4. To see a failure, run `docker compose stop mailpit` and create another request. Convex retries with growing pauses. After the last attempt, the admin page shows the failed notification with a **Try again** button.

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

A borrow request and the loan it turns into are one `loans` row that moves through `pending`, `approved` and `returned`, or ends as `declined` or `cancelled`. Availability is worked out from approved loans rather than stored, so the two cannot disagree.

## Prices and offers

- A tool has a daily price, or is free. The total is the price times the number of days, counting the first and last day.
- A lender can be open to offers and set the lowest daily price they accept. An offer below that is refused right away, so the lender never has to deal with it.
- **The lowest price is private.** Borrowers only see "Open to offers", and the refusal does not say how low is too low.
- The total is always computed in Convex. The offer is the only number taken from the browser, and it is checked.
- The price is stored with the request, so changing a listing does not change an agreed loan.
- Money is stored in whole cents.
- The app agrees on a price but does not take payments. People pay in person at pickup.

## Access control

Every check runs in Convex. The sign-in redirect and hidden buttons are only there for convenience.

- **Checks are built in, not added.** Functions are created with `userQuery`, `userMutation`, `adminQuery` or `adminMutation`. The handler cannot run before the check has passed. The exceptions are the public tool list and the two functions that load or create your own profile.
- **Identity comes from the verified token.** No function takes a user id to say who is calling.
- **Emails must be verified.** Otherwise someone could sign up with a neighbor's address and have mail sent there.
- **Nobody can promote themselves.** New accounts are always `user`. The role changes only through an internal function that needs deployment access.
- **Admins are limited too.** They can remove a listing, see all loans and mark trusted lenders. They cannot edit someone's listing or approve a loan on their behalf.
- **Strangers learn nothing.** Acting on a loan you are not part of answers "not found", whether or not it exists.

Some rules worth knowing:

- "All tools" leaves out your own tools, since you cannot borrow them. They are under My listings.
- A borrower can report a return, but only the lender can close the loan. Reminders pause while a report waits for an answer, and resume if the lender answers "Not received".
- Approving a request declines the pending ones that overlap it.
- An overdue tool cannot be booked until it is back.
- An owner cannot delete a tool that is on loan. An admin can, because a bad listing may have to go right away. The loan keeps the tool's name and can still be closed.
- One person can send 20 requests a day, because each one emails somebody.

## Returns and ratings

1. The borrower clicks "I returned it". The tool stays on loan.
2. The lender confirms, or answers "Not received". When confirming, they can give one to five stars and a note.
3. The next lender this person asks sees their average rating and how many requests they made before.

Admins review ratings on the admin page. A rating counts right away, and an admin can remove or restore it. Removed ratings stay on record but no longer count.

The average is worked out from the loans when it is needed, so it cannot drift from them.

## In-app notifications

The menu counts requests and returns waiting for your answer, and answers to your own requests that you have not seen. A card slides in when something arrives while the app is open. All of this is live through Convex and works even if n8n is down.

One function, `transitionLoan`, changes a loan's status, marks it unread and queues the email in one transaction. No path can forget one of them.

## The n8n integration

| Workflow | Trigger | What it does |
| --- | --- | --- |
| Request notification | Webhook from Convex | Tells the lender about new and cancelled requests and reported returns, and the borrower about decisions and confirmed or missing returns |
| Overdue reminders | Daily at 09:00 | Fetches overdue loans, emails each borrower, writes back the result |
| Automation errors | Any failed run of the two above | Emails the operator and reports to the admin page |
| Signed Convex call | The other workflows | The one place that signs and sends requests to Convex |

### Signatures

Both directions use the same scheme:

```
signature = hex(HMAC-SHA256(secret, "<timestamp>.<operation>.<raw body>"))
```

- The timestamp is signed, and anything more than five minutes off is refused.
- The operation is signed, so a signature for one endpoint is useless on another.
- The raw body is checked before it is parsed.
- Each direction has its own key, so a leak on one side does not let anyone forge the other.
- Comparison takes constant time on both sides.

In n8n the keys live in Crypto credentials. Workflows cannot read environment variables, and the Code nodes only see the finished signature.

### Delivering exactly what is needed

A notification is saved in the same transaction as the change it describes (an outbox). It cannot get lost between "loan saved" and "n8n called".

An accepted webhook does not count as a sent message. The steps are:

1. Convex sends the event. n8n checks the signature and answers `202`.
2. n8n **claims** the event. Only one run can hold an event, so a repeated webhook or an overlapping run stops here.
3. n8n sends the email.
4. n8n writes back `sent` or `failed`. `sent` is final, so repeating the write-back changes nothing.

Reminders have a unique key of loan plus date. Running the workflow again on the same day finds the same record and leaves out what was sent. If a tool is returned after the list was fetched, the claim is refused and no reminder goes out.

**The remaining gap.** If n8n dies after the mail server accepts a message but before the write-back, that message can be sent a second time. Email has no transaction to close this gap. I chose a rare duplicate over a lost message.

### When something fails

| Failure | What happens |
| --- | --- |
| n8n is down or answers with an error | Convex tries five times over about 18 minutes, then marks the event `failed` |
| n8n accepts an event and then goes quiet | A Convex cron notices within about 15 minutes and sends it again |
| The mail server is down | n8n tries three times, reports `failed`, and Convex schedules another attempt |
| One reminder in a batch fails | The others still go out, then the run is marked failed |
| Convex is down | n8n tries four times, then the error workflow emails the operator |
| The daily workflow stops running | Each run leaves a heartbeat. The admin page shows a warning after 26 hours |

Failed notifications and failed runs appear on the admin page, where a notification can be retried.

Two details that are easy to get wrong, and are explained inside the workflows:

- Reminders go out one at a time. An n8n node retry repeats all of its input items, so retrying a batch would email some people twice.
- The shared "Signed Convex call" workflow has no error workflow. With one, a Convex outage would make the error workflow trigger itself forever. I hit this while testing.

## Data minimization

- **Public page:** the query returns name and category, and nothing else. No ids either.
- **Members:** see first names only. Email addresses never reach the browser. Admins see a masked form, to tell people apart.
- **Webhook payload:** one recipient, the tool name and the dates. The requester's first name is included only in the "new request" and "is it back?" messages, and the agreed price only in the "new request" and "approved" messages.
- **Pickup notes:** may contain an address, so only the two people on the loan can read them. They are not sent to n8n and admins do not see them.
- **Ratings:** a lender sees only the average and the number of earlier requests, and only while deciding. Notes are for the lender who wrote them and admins, and are not sent to n8n.
- **Outbox:** stores no personal data. The recipient is looked up when the message is sent.
- **n8n:** successful runs are not saved. Failed runs are deleted after 72 hours. Addresses are removed from error messages before they are reported.
- **n8n's access:** it can fetch overdue loans, claim an event, report a result and report an error. It has no Convex key and cannot read anything else.

## Known limits

- A borrower who reports a return that never happened gets no reminders until the lender answers. The lender gets an email, a card and a count for it.
- A determined borrower could narrow down a lender's lowest price by trying many offers. Refused offers are not counted yet.
- "Overdue" uses the UTC date. For a 09:00 run this matches the local date in most of the world, but not in time zones far ahead of UTC.
- Tools are shown ten per page, but the browser loads up to 200 at once so that search is instant. A larger board would need paging and search in Convex.
- Loan lists show the newest 100 to 200 rows, without paging.
- Reminders repeat every day until the tool is returned.
- Each run handles up to 100 reminders. Running the workflow again picks up the rest.

## What I would change for production

1. **Hosting.** Convex cloud, the app on Vercel, and n8n on its own domain with TLS and Postgres. Only the webhook path would be public. The editor would sit behind SSO or a VPN.
2. **Email.** A provider that supports idempotency keys, using the event id as the key. This closes the duplicate gap described above. I would also handle bounces and add an unsubscribe option for reminders.
3. **Secrets.** A secret manager instead of `.env`, and support for two valid keys at once so they can be rotated without downtime.
4. **Monitoring.** Alert on failed events and on a missing heartbeat from a system outside both Convex and n8n. Today the heartbeat is only visible on the admin page.
5. **Accounts.** A Clerk webhook to update and delete profiles, so removing an account also removes its data. Admin roles behind two-factor sign-in, with an audit log of admin actions.
6. **Trust.** Membership by invitation or address check, since anyone can sign up today. Limits per IP address on public endpoints.
7. **Data.** A retention rule for old loans and events, paging, a time zone per neighborhood, and counters instead of reading rows for availability.
8. **Delivery.** CI that runs the checks and imports the workflows into a clean n8n, plus end-to-end tests with Clerk's testing tokens.
