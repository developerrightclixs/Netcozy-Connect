import { AuthForm } from "@/components/auth-form";
import { purposeKey } from "@/features/credits/purposes";
import { referralCode } from "@/features/credits/domain";
export const dynamic = "force-dynamic";
export default async function Signup({
  searchParams,
}: {
  searchParams: Promise<{
    ref?: string | string[];
    for?: string | string[];
  }>;
}) {
  const query = await searchParams,
    referral = referralCode.safeParse(query.ref);
  return (
    <AuthForm
      signup
      referral={referral.data}
      purpose={referral.success ? purposeKey(query.for) : undefined}
      linkedin={process.env.LINKEDIN_SIGN_IN_ENABLED === "true"}
    />
  );
}
