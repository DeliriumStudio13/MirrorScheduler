"use client";

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';
import { useUser } from '@/firebase';
import { LoginForm } from '@/components/login-form';
import { Loader2, GanttChart } from 'lucide-react';

export default function LoginPage() {
  const { user, isUserLoading: loading } = useUser();
  const router = useRouter();

  useEffect(() => {
    if (!loading && user) {
      router.push('/');
    }
  }, [user, loading, router]);

  if (loading || user) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <Loader2 className="h-12 w-12 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="relative flex min-h-screen flex-col items-center justify-center p-4">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex flex-col items-center">
          <div className="mb-4 flex h-16 w-16 items-center justify-center rounded-full bg-primary/20 text-primary">
            <GanttChart className="h-8 w-8" />
          </div>
          <h1 className="text-3xl font-bold text-foreground font-headline">Mirror Scheduler</h1>
          <p className="mt-2 text-muted-foreground">Sign in to manage your schedule</p>
        </div>
        <LoginForm />
      </div>
      <footer className="absolute bottom-4 text-sm text-muted-foreground">
        © Delirium Studio
      </footer>
    </div>
  );
}
