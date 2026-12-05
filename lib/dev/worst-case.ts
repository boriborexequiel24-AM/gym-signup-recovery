import type { DevDataset } from "@/lib/dev/datasets";
import type { Alert, Checkout, MembershipRecord, OutboxEmail, Signup, SignupEvent } from "@/lib/signup/types";

// Development only: worst-case data for the staff dashboard and the demo
// controls, swapped in where the real data is read (the `wb-dev-data` cookie,
// set by the toggle in components/dev/data-toggle.tsx). Never used in production.
//
// Every value is something a real member could type, or the longest the
// database accepts: names up to 80 characters, emails up to 120.

const SANDBOX = "00000000-0000-4000-8000-000000000000";

/** 120 characters: the database's limit for an email. */
export const LONGEST_EMAIL = "bartholomew.alexander.fitzgerald-montgomery.accounts-payable@northwind-industries-holdings-australia.example.com.au";

/** What the worst-case member types into the join form. */
export const WORST_MEMBER = {
  name: "Aleksandra Wiśniewska-Kowalczyk",
  email: "aleksandra.wisniewska-kowalczyk@northwind-industries-holdings.example.com",
};

const PEOPLE = [
  WORST_MEMBER,
  { name: "Jo", email: "jo@example.com" },
  { name: "Hubert Blaine Wolfeschlegelsteinhausenbergerdorff Sr.", email: "hubert.wolfeschlegelsteinhausenbergerdorff@example.com" },
  { name: "Nguyễn Thị Minh Khai", email: LONGEST_EMAIL },
  { name: "Siobhán Ó Súilleabháin-MacGiolla Phádraig", email: "siobhan.osuilleabhain@example.com" },
  { name: "李小龍", email: "li.xiaolong@example.com" },
  { name: "Mia Chen 🏋️‍♀️", email: "mia+wattlebrook@example.com" },
  // 80 characters, the database's limit.
  { name: "Maria Fernanda de los Ángeles Rodríguez-Villalobos y Castañeda-Montenegro Jr.", email: "mf.rodriguez@example.com" },
];

const STRIPE_SESSION = "cs_test_a1B2c3D4e5F6g7H8i9J0kLmNoPqRsTuVwXyZ0123456789abcdefABCDEFghij";

function uuid(n: number) {
  return `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
}

export function devStaffData(dataset: Exclude<DevDataset, "demo">, now: number) {
  const ago = (seconds: number) => new Date(now - seconds * 1000).toISOString();
  const ahead = (seconds: number) => new Date(now + seconds * 1000).toISOString();

  if (dataset === "empty") {
    return { readAt: now, signups: [] as Signup[], events: [] as SignupEvent[], alerts: [] as Alert[], members: [] as MembershipRecord[], checkouts: [] as Checkout[] };
  }

  const signup = (i: number, over: Partial<Signup>): Signup => ({
    id: uuid(i),
    sandbox_id: SANDBOX,
    payment_id: i === 0 ? STRIPE_SESSION : `pay_sim_${String(i).padStart(24, "0")}`,
    name: PEOPLE[i % PEOPLE.length].name,
    email: PEOPLE[i % PEOPLE.length].email,
    plan: (["casual", "standard", "annual"] as const)[i % 3],
    amount_cents: [2395, 1995, 1695][i % 3],
    status: "complete",
    temp_pass: `WB-${String(1000 + i * 37).slice(-4)}`,
    attempts: 1,
    next_attempt_at: ago(60),
    locked_until: null,
    member_number: `WB${10000 + i}`,
    door_code: String(100000 + i * 7919).slice(0, 6),
    last_error: null,
    stale_alerted: false,
    created_at: ago(60 + i * 400),
    completed_at: ago(50 + i * 400),
    ...over,
  });

  if (dataset === "one") {
    const one = signup(1, { status: "pending", attempts: 1, member_number: null, door_code: null, completed_at: null, next_attempt_at: ahead(45) });
    return {
      readAt: now,
      signups: [one],
      events: [
        { id: 2, sandbox_id: SANDBOX, signup_id: one.id, kind: "attempt_failed", detail: "Attempt 1 failed: unavailable (503). Next try in 1 min.", created_at: ago(15) },
        { id: 1, sandbox_id: SANDBOX, signup_id: one.id, kind: "payment_received", detail: `Payment of $19.95 received (${one.payment_id}). Signup saved before contacting the membership system.`, created_at: ago(16) },
      ],
      alerts: [{ id: 1, sandbox_id: SANDBOX, signup_id: one.id, level: "warning", kind: "membership_unavailable", message: `Membership system didn't respond for ${one.name}'s signup. The payment is safe and the signup will retry automatically.`, created_at: ago(15) }],
      members: [],
      checkouts: [checkout(1, { status: "paid", paid_at: ago(16) })],
    };
  }

  function checkout(i: number, over: Partial<Checkout>): Checkout {
    const person = PEOPLE[i % PEOPLE.length];
    return {
      id: uuid(100 + i),
      sandbox_id: SANDBOX,
      payment_ref: `pay_sim_${String(100 + i).padStart(24, "0")}`,
      name: person.name,
      email: person.email,
      plan: (["casual", "standard", "annual"] as const)[i % 3],
      amount_cents: [2395, 1995, 1695][i % 3],
      status: "open",
      follow_up_at: ahead(90),
      follow_up_sent_at: null,
      paid_at: null,
      created_at: ago(30 + i * 300),
      ...over,
    };
  }

  const count = dataset === "full" ? 25 : PEOPLE.length;
  const signups: Signup[] = Array.from({ length: count }, (_, i) => {
    if (i === 0) return signup(0, { status: "needs_attention", attempts: 8, member_number: null, door_code: null, completed_at: null, last_error: "unavailable (503)" });
    if (i === 2) return signup(2, { status: "pending", attempts: 3, member_number: null, door_code: null, completed_at: null, next_attempt_at: ahead(240) });
    if (i === 4) return signup(4, { status: "pending", attempts: 1, member_number: null, door_code: null, completed_at: null, next_attempt_at: ago(5) });
    if (i === 3) return signup(3, { attempts: 2 });
    return signup(i, {});
  });

  const checkoutCount = dataset === "full" ? 40 : PEOPLE.length;
  const checkouts: Checkout[] = Array.from({ length: checkoutCount }, (_, i) => {
    switch (i % 5) {
      case 0: return checkout(i, { status: "open", follow_up_at: ago(4) });
      case 1: return checkout(i, { status: "open", follow_up_sent_at: ago(200), follow_up_at: ago(200) });
      case 2: return checkout(i, { status: "paid", paid_at: ago(100), follow_up_sent_at: ago(400) });
      case 3: return checkout(i, { status: "expired", follow_up_sent_at: ago(1800) });
      default: return checkout(i, { status: "open", follow_up_at: ahead(100) });
    }
  });

  const members: MembershipRecord[] = signups
    .filter((s) => s.member_number)
    .map((s, i) => ({
      id: uuid(200 + i),
      sandbox_id: SANDBOX,
      member_number: s.member_number!,
      door_code: s.door_code!,
      external_ref: s.payment_id,
      name: s.name,
      email: s.email,
      plan: s.plan,
      created_at: s.completed_at!,
    }));
  // One duplicate, which the system prevents: the dashboard must still show it loudly.
  if (members[0]) members.push({ ...members[0], id: uuid(299), member_number: "WB19999" });

  const eventTexts = [
    ["attempt_failed", `Attempt 8 failed (unavailable (503)). Stopped retrying after 8 attempts. A person needs to finish this signup.`, "gave_up"],
    ["payment_received", `Payment of $23.95 received (${STRIPE_SESSION}). Signup saved before contacting the membership system.`],
    ["email_sent", `Email "Finish joining Wattlebrook" sent to ${LONGEST_EMAIL} (shown in the outbox).`],
    ["attempt_failed", "Attempt 2 failed: the membership system timed out, so the member may or may not exist. The next try checks first. Next try in 2 min."],
    ["duplicate_prevented", `Attempt 3: checked the membership system first and found member WB10003 already created by an earlier attempt whose reply was lost. Linked it instead of creating a duplicate.`],
    ["member_created", `Attempt 1: member WB10001 created in the membership system.`],
    ["checkout_started", `${PEOPLE[7].name} opened the payment page ($16.95). If they don't pay within 2 min, they get one "finish joining" email.`],
  ];
  const eventCount = dataset === "full" ? 60 : eventTexts.length * 2;
  const events: SignupEvent[] = Array.from({ length: eventCount }, (_, i) => {
    const [kind, detail, override] = eventTexts[i % eventTexts.length];
    return { id: eventCount - i, sandbox_id: SANDBOX, signup_id: null, kind: override ?? kind, detail, created_at: ago(5 + i * 45) };
  });

  const alertTexts: [Alert["level"], string][] = [
    ["critical", `Action needed: ${PEOPLE[0].name} paid but their membership could not be created after 8 attempts.`],
    ["critical", `${PEOPLE[7].name}'s signup has been pending for over 3 minutes. The membership system may be down.`],
    ["warning", `Membership system didn't respond for ${PEOPLE[2].name}'s signup. The payment is safe and the signup will retry automatically.`],
    ["info", `Duplicate prevented for ${PEOPLE[3].name}: the member already existed, so it was linked, not created twice.`],
    ["info", `Recovered: ${PEOPLE[5].name}'s membership was created automatically after 2 attempts. No action needed.`],
  ];
  const alertCount = dataset === "full" ? 30 : alertTexts.length;
  const alerts: Alert[] = Array.from({ length: alertCount }, (_, i) => ({
    id: alertCount - i,
    sandbox_id: SANDBOX,
    signup_id: null,
    level: alertTexts[i % alertTexts.length][0],
    kind: "dev",
    message: alertTexts[i % alertTexts.length][1],
    created_at: ago(10 + i * 120),
  }));

  return { readAt: now, signups, events, alerts, members, checkouts };
}

export function devOutbox(dataset: Exclude<DevDataset, "demo">, now: number): OutboxEmail[] {
  if (dataset === "empty") return [];
  const ago = (seconds: number) => new Date(now - seconds * 1000).toISOString();
  const all: OutboxEmail[] = [
    {
      id: 5,
      sandbox_id: SANDBOX,
      signup_id: null,
      checkout_id: uuid(100),
      kind: "finish_joining",
      to_email: LONGEST_EMAIL,
      subject: "Finish joining Wattlebrook",
      body: `Hi ${PEOPLE[7].name},\n\nYou started joining Wattlebrook but didn't finish paying. Your plan is saved: $16.95 for your first week, no joining fee.\n\nUse the link below to pick up where you left off. If you've changed your mind, ignore this email. We won't send another.\n\nThe Wattlebrook team`,
      created_at: ago(20),
    },
    {
      id: 4,
      sandbox_id: SANDBOX,
      signup_id: uuid(0),
      checkout_id: null,
      kind: "team_follow_up",
      to_email: WORST_MEMBER.email,
      subject: "Your Wattlebrook membership: our team will be in touch today",
      body: `Hi ${WORST_MEMBER.name},\n\nWe're still finishing your membership card. Our team will contact you at ${WORST_MEMBER.email} today. Your temporary pass WB-1000 keeps working until then.\n\nThe Wattlebrook team`,
      created_at: ago(400),
    },
    {
      id: 3,
      sandbox_id: SANDBOX,
      signup_id: uuid(6),
      checkout_id: null,
      kind: "welcome",
      to_email: PEOPLE[6].email,
      subject: "Welcome to Wattlebrook",
      body: `Hi ${PEOPLE[6].name},\n\nMember number: WB10006\nDoor code: 147514\n\nThe Wattlebrook team`,
      created_at: ago(3700),
    },
  ];
  return dataset === "one" ? all.slice(0, 1) : dataset === "full" ? Array.from({ length: 30 }, (_, i) => ({ ...all[i % 3], id: 30 - i })) : all;
}
