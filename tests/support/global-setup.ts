import { execSync } from "node:child_process";
import { createClient } from "@supabase/supabase-js";
import type { TestProject } from "vitest/node";

export type LocalStack = { url: string; anonKey: string; serviceRoleKey: string };

declare module "vitest" {
  export interface ProvidedContext {
    localStack: LocalStack;
  }
}

// Tests only ever run against the local Supabase stack in Docker. The keys come
// from the Supabase CLI, never from .env files, so a file pointing at the live
// project can't leak into a test run.
export default function setup(project: TestProject) {
  let raw: string;
  try {
    raw = execSync("supabase status -o json", { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] });
  } catch {
    throw new Error("The local Supabase stack isn't running. Start it with `npm run db:start`.");
  }
  const status = JSON.parse(raw) as Record<string, string>;
  if (!/^http:\/\/(127\.0\.0\.1|localhost):/.test(status.API_URL)) {
    throw new Error(`Refusing to run tests against a non-local Supabase: ${status.API_URL}`);
  }
  project.provide("localStack", {
    url: status.API_URL,
    anonKey: status.ANON_KEY,
    serviceRoleKey: status.SERVICE_ROLE_KEY,
  });

  // Remove the test sessions afterwards (their signups, alerts and members go
  // with them), so the background retry job doesn't keep working on them.
  const startedAt = new Date().toISOString();
  return async function teardown() {
    const operator = createClient(status.API_URL, status.SERVICE_ROLE_KEY, { auth: { persistSession: false } });
    const { data: testUsers, error: usersError } = await operator.auth.admin.listUsers({ perPage: 1000 });
    if (usersError) throw usersError;
    const ids = testUsers.users
      .filter((user) => user.is_anonymous && user.created_at >= startedAt)
      .map((user) => user.id);
    for (const id of ids) {
      const { error } = await operator.auth.admin.deleteUser(id);
      if (error) throw error;
    }
  };
}
