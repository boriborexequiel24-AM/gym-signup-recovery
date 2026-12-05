import { devDataset } from "@/lib/dev/dataset";

/**
 * The development data toggle, or nothing in production. The import sits
 * behind the NODE_ENV check so the production build drops the toggle entirely.
 */
export async function DevDataSwitch() {
  if (process.env.NODE_ENV === "production") return null;
  const { DevDataToggle } = await import("./data-toggle");
  return <DevDataToggle current={await devDataset()} />;
}
