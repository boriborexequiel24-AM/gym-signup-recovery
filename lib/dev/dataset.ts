import "server-only";
import { cookies } from "next/headers";
import { isDevDataset, type DevDataset } from "@/lib/dev/datasets";

/** The development data toggle's choice. Always "demo" (the real data) in production. */
export async function devDataset(): Promise<DevDataset> {
  if (process.env.NODE_ENV === "production") return "demo";
  const value = (await cookies()).get("wb-dev-data")?.value;
  return isDevDataset(value) ? value : "demo";
}
