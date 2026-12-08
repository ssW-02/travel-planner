"use client";

import { Suspense } from "react";
import { AuthAside, AuthForm } from "@/components/auth-form";

export default function RegisterPage() {
  return (
    <main className="flex min-h-screen bg-paper">
      <AuthAside />
      <section className="flex flex-1 items-center justify-center px-6 py-12">
        <Suspense fallback={null}>
          <AuthForm mode="register" />
        </Suspense>
      </section>
    </main>
  );
}
