import "server-only";
import { createHmac } from "node:crypto";
import { ServiceError, Supabase } from "./server";
function serviceKey() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key)
    throw new ServiceError(
      503,
      "Job applications are not available yet. Please try again later.",
    );
  return key;
}
// For visitors without an account. This client skips row-level security, so use
// it only for the job application functions and files.
export function serviceClient() {
  const key = serviceKey();
  return new Supabase(key, key);
}
// Recognises repeated requests without keeping the visitor's address.
export function visitorHash(address: string) {
  return createHmac("sha256", serviceKey()).update(address).digest("hex");
}
