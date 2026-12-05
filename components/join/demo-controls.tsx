import { stripeSettings } from "@/lib/config";
import { demoArea } from "@/lib/demo";
import { devDataset } from "@/lib/dev/dataset";
import type { DevDataset } from "@/lib/dev/datasets";
import { devOutbox } from "@/lib/dev/worst-case";
import type { MembershipMode } from "@/lib/signup/types";
import { createVisitorClient } from "@/lib/supabase";
import { DemoPanel, type PanelEmail } from "./demo-panel";

/**
 * The demo's switches, floating over the join pages and the staff dashboard:
 * the membership system's state and the outbox. Server side: reads the visitor's session (there may be
 * none yet: it opens on their first action).
 */
export async function DemoControls({ on = "join" }: { on?: "join" | "staff" }) {
  const demo = demoArea(await createVisitorClient());
  const session = await demo.current();
  const dataset = await devDataset();
  const { emails, readAt } = session ? await readOutbox(demo, dataset) : { emails: [], readAt: 0 };
  return (
    <DemoPanel
      hasSession={!!session}
      mode={(session?.membershipMode ?? "up") as MembershipMode}
      emails={emails}
      readAt={readAt}
      paymentMode={stripeSettings() ? "stripe" : "simulated"}
      on={on}
    />
  );
}

/** The outbox, plus when it was read, so "2 min ago" is worked out from one moment. */
async function readOutbox(demo: ReturnType<typeof demoArea>, dataset: DevDataset): Promise<{ emails: PanelEmail[]; readAt: number }> {
  const rows = dataset === "demo" ? await demo.outbox() : devOutbox(dataset, Date.now());
  return {
    readAt: Date.now(),
    emails: rows.map((e) => ({
      id: e.id,
      kind: e.kind,
      to: e.to_email,
      subject: e.subject,
      body: e.body,
      createdAt: e.created_at,
      checkoutId: e.checkout_id,
    })),
  };
}
