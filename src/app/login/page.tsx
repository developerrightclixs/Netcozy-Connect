import { AuthForm } from "@/components/auth-form";
export default async function Login({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <AuthForm
      linkedin={process.env.LINKEDIN_SIGN_IN_ENABLED === "true"}
      linkedinError={(await searchParams).error === "linkedin"}
    />
  );
}
