import "server-only";
import { serviceClient } from "@/lib/supabase/service";
import type { PublicJob } from "./domain";
export async function publicJobs(job: string | null = null) {
  return serviceClient().rpc<PublicJob[]>("public_jobs", { job });
}
