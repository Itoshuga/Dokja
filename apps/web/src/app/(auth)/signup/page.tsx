import { Suspense } from "react";

import { AuthForm } from "@/components/auth-form";

export default function SignupPage() {
  return (
    <>
      <div className="mt-10">
        <p className="text-sm font-semibold text-primary">Créer un compte</p>
        <h1 className="mt-2 text-3xl font-bold tracking-[-0.035em]">
          Gardez le fil, chapitre après chapitre.
        </h1>
        <p className="mt-3 leading-7 text-muted-foreground">
          Une adresse email suffit pour commencer.
        </p>
      </div>
      <Suspense fallback={null}>
        <AuthForm mode="signup" />
      </Suspense>
    </>
  );
}
