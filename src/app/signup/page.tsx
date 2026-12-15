import { AuthForm } from "@/components/auth-form";
export const dynamic = "force-dynamic";
export default function Signup() {
  return (
    <AuthForm
      signup
      linkedin={process.env.LINKEDIN_SIGN_IN_ENABLED === "true"}
    />
  );
}
