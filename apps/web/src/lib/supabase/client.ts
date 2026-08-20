import { createBrowserClient } from "@supabase/ssr";

import { getSupabaseConfig } from "./config";

let browserClient: ReturnType<typeof createBrowserClient> | undefined;

export function createClient() {
  const { key, url } = getSupabaseConfig();
  browserClient ??= createBrowserClient(url, key);
  return browserClient;
}
