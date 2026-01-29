'use client';

import { useCollection, useFirestore, useUser, useMemoFirebase } from '@/firebase';
import { collection } from 'firebase/firestore';
import type { Skill } from '@/lib/types';
import { Loader2 } from 'lucide-react';
import AppHeader from '@/components/header';
import { SkillsClientPage } from '@/components/skills-client-page';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export default function SkillsPage() {
  const { user, isUserLoading } = useUser();
  const firestore = useFirestore();
  const router = useRouter();

  useEffect(() => {
    if (!isUserLoading && !user) {
      router.push('/login');
    }
  }, [user, isUserLoading, router]);

  const skillsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'skills');
  }, [firestore, user]);
  const { data: skills, isLoading: isLoadingSkills } = useCollection<Skill>(skillsQuery);

  if (isUserLoading || isLoadingSkills || !skills || !user) {
    return (
      <div className="flex h-screen w-full flex-col">
        <AppHeader />
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="h-12 w-12 animate-spin text-primary" />
        </div>
      </div>
    );
  }

  return <SkillsClientPage initialSkills={skills} />;
}
