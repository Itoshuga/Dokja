import { Suspense } from "react";

import { AuthForm } from "@/components/auth-form";

export default function LoginPage() {
  return (
    <>
      <div className="mt-10">
        <p className="text-sm font-semibold text-primary">Bon retour</p>
        <h1 className="mt-2 text-3xl font-bold tracking-[-0.035em]">
          Reprenez votre lecture.
        </h1>
        <p className="mt-3 leading-7 text-muted-foreground">
          Votre bibliothèque et votre progression vous attendent.
        </p>
      </div>
      <Suspense fallback={null}>
        <AuthForm mode="login" />
      </Suspense>
    </>
  );
}
