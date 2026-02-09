'use client';

import { useCollection, useFirestore, useUser, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy } from 'firebase/firestore';
import type { Personnel, Skill } from '@/lib/types';
import { Loader2 } from 'lucide-react';
import AppHeader from '@/components/header';
import { PersonnelClientPage } from '@/components/personnel-client-page';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export default function PersonnelPage() {
  const { user, isUserLoading } = useUser();
  const firestore = useFirestore();
  const router = useRouter();

  useEffect(() => {
    if (!isUserLoading && !user) {
      router.push('/login');
    }
  }, [user, isUserLoading, router]);

  const personnelQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'personnel'), orderBy('name'));
  }, [firestore, user]);
  const { data: personnel, isLoading: isLoadingPersonnel } = useCollection<Personnel>(personnelQuery);

  const skillsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'skills');
  }, [firestore, user]);
  const { data: skills, isLoading: isLoadingSkills } = useCollection<Skill>(skillsQuery);

  const isLoading = isUserLoading || isLoadingPersonnel || isLoadingSkills;

  if (isLoading || !personnel || !skills || !user) {
    return (
      <div className="flex h-screen w-full flex-col">
        <AppHeader />
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="h-12 w-12 animate-spin text-primary" />
        </div>
      </div>
    );
  }

  return <PersonnelClientPage initialPersonnel={personnel} initialSkills={skills} />;
}
