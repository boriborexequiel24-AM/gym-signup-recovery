# Loom script: membership signup that survives an outage

About 5 minutes (5:20 at a relaxed pace). What you say is plain text; what you show is in *italics*.
It answers their automation question with the live demo, then covers what their post asks of a
portfolio project: what the agent built, what it got wrong, and how you fixed it.

## Before you record (10 minutes)

1. **Turn real email copies on.** In n8n, open **Wattlebrook | Email copies** and switch it to
   active. Copies go only to your own Gmail.
2. **Use a fresh demo session.** Open a new incognito window, so the staff dashboard starts empty.
   Each network gets 5 demo sessions a day, so rehearse in that same window rather than opening
   new ones.
3. Open these tabs, in this order:
   1. https://gym-signup-recovery.vercel.app (the gym site)
   2. https://gym-signup-recovery.vercel.app/join in a second tab
   3. Slack, the `#wattlebrook-alerts` channel in Invoice Approvals
   4. Gmail, your inbox
   5. GitHub, https://github.com/boriborexequiel24-AM/gym-signup-recovery
4. In the `/join` tab, open **Demo controls** and check the membership system says **Up**.
5. After recording: switch **Wattlebrook | Email copies** off again in n8n.

Timing matters twice, and the order of the script handles both:

- The "finish joining" reminder arrives 2 to 3 minutes after someone leaves the payment page (the
  database job runs once a minute), so you start that checkout first, in the intro, and look at
  it in the close.
- The first retry runs 1 to 2 minutes after the failed attempt. You switch the system back on
  right after the Slack alert, then explain the dashboard and replay the webhook, so it has
  recovered by the time you point at it. If it hasn't yet, keep talking through Part 2's second
  paragraph and refresh.

Real email copies are spaced at least a minute apart, so a public demo can't flood an inbox. Every
email still shows in the on-screen outbox; Gmail may only get some of them.

## Script

### Intro (0:00 to 0:40)

*Show the gym site, scroll once, then switch to the `/join` tab.*

Hi, it's Zeki. Your automation question asked what happens when a member pays but the membership
system is down for 10 minutes. Instead of only writing about it, I built it. This is Wattlebrook
Fitness, a made-up gym with eight clubs in NSW. The website is the web developer's side; I'll show
you everything behind it.

*Fill in a made-up name (Casey) and email, click Continue to payment, then Leave without paying.*

First, someone who starts joining and leaves at the payment page. Keep an eye on them: we'll come
back to Casey in a couple of minutes.

### Part 1: the outage (0:40 to 2:20)

*Open Demo controls and click Down.*

Now I take the membership system down. This panel is only for the demo; a real member never sees
it.

*Close the panel. Fill in a second made-up member (Morgan), Continue to payment, then Pay.*

Morgan joins and pays. The payment is simulated here, but it sends the app the same signed
message Stripe would, and a Stripe test-mode version is built in as well.

*The welcome page shows the temporary pass.*

The membership system refused, but Morgan isn't stuck. They get a temporary pass straight away,
and the page tells them their member number and door code will follow. That's your first point:
the member still gets in and knows what's happening.

*Switch to Slack.*

And the team knows straight away. The first failure posts here, through n8n. If it's still not
sorted after three minutes, a critical alert follows, and after eight tries a person is asked to
finish it by hand.

*Switch to Gmail and open the temporary pass email.*

The member gets the same message by email. In the demo, every email shows on screen, and with
this switch on, a copy comes to my own inbox. It never goes to the address someone types in.

*Back to the site. Open Demo controls and click Up.*

Now the membership system comes back. I don't touch anything else.

*Open the staff dashboard (link at the bottom of the welcome page).*

This is what the team sees. The signup was saved the moment the payment arrived, before the
membership system was even called, keyed on the payment ID. Retries run inside the database, one,
two, four, then eight minutes apart, so it recovers even if nobody has this page open.

### Part 2: nothing lost, nothing doubled (2:20 to 3:20)

*Click Replay webhook on Morgan's row, then point at the new log line.*

Payment providers often send the same webhook twice. I just replayed it: it's recognised and
ignored, so no second signup and no second charge.

Each retry also checks the membership system before creating anyone. If a call times out after
the member was actually created, the next try finds them and links them, so you never get a
duplicate member. The "Flaky" setting in the demo shows exactly that.

*Refresh. Morgan's row now says Complete. Point at the top of the activity log.*

And there it is: second attempt, member created, door code emailed, and a "recovered" note for
the team. That's point three: it recovers on its own.

### Part 3: how I built it, and what the agent got wrong (3:20 to 4:55)

*Switch to GitHub and scroll the README.*

I built this with Claude Code. I wrote the plan first, split it into seven phases, each on its own
branch, and reviewed every change. The agent wrote most of the code: the Next.js app, the
database functions and jobs in Supabase, the Stripe webhook, and the n8n workflows. There are 40
tests that run against a real Postgres database, not mocks, covering outages, timeouts, repeated
webhooks and the reminder.

*Click the Actions tab and point at the green CI run.*

And every change runs typecheck, lint, those tests and a build on GitHub, on a fresh database
each time, before it goes live.

Three things it got wrong, and how I fixed them:

*Scroll to the "What happens when things go wrong" section, or stay on the README.*

One: the reminder. If someone left the payment page, came back and paid, they still got a
"finish joining" email from their first visit. The email literally says "we won't send another".
I found it while testing that exact path, and we changed the rule to one reminder per person,
with tests for leaving, coming back and paying.

Two: security, found when I reviewed it before going live. The database's calls to n8n had no
secret, so anyone who found the webhook address could post fake alerts to Slack, and the email
call carried its own recipient. Now every call carries a shared secret, and the email workflow
can only ever send to one fixed inbox.

Three: when setting up Slack, the agent created the alerts channel in the wrong Slack workspace,
because its connector was signed in to a different account. I noticed it wasn't in my sidebar,
we created it in the right place, and now I check which account a tool is using before it creates
anything.

### Close (4:55 to 5:20)

*Back to the staff dashboard. Refresh, and point at Casey's row under Checkouts started.*

One last thing: Casey, who left at the payment page, got one "finish joining" email. Only one,
and if they come back and pay, nothing else is sent.

So: the member gets in, nothing is lost or doubled, it recovers by itself, and the team hears
about it the moment it happens. It's live at the link in my email, and the code is on GitHub. I'd
be glad to build the real version of this behind your website. Thanks for watching.
