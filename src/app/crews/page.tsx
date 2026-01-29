'use client';

import { useCollection, useFirestore, useUser, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy } from 'firebase/firestore';
import type { Crew, Machine, Personnel } from '@/lib/types';
import { Loader2 } from 'lucide-react';
import AppHeader from '@/components/header';
import { CrewsClientPage } from '@/components/crews-client-page';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export default function CrewsPage() {
  const { user, isUserLoading } = useUser();
  const firestore = useFirestore();
  const router = useRouter();

  useEffect(() => {
    if (!isUserLoading && !user) {
      router.push('/login');
    }
  }, [user, isUserLoading, router]);

  const crewsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'crews');
  }, [firestore, user]);
  const { data: crews, isLoading: isLoadingCrews } = useCollection<Crew>(crewsQuery);

  const personnelQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'personnel');
  }, [firestore, user]);
  const { data: personnel, isLoading: isLoadingPersonnel } = useCollection<Personnel>(personnelQuery);
  
  const machinesQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'machines'), orderBy('name'));
  }, [firestore, user]);
  const { data: machines, isLoading: isLoadingMachines } = useCollection<Machine>(machinesQuery);

  const isLoading = isLoadingCrews || isLoadingPersonnel || isLoadingMachines;

  if (isUserLoading || isLoading || !user) {
    return (
      <div className="flex h-screen w-full flex-col">
        <AppHeader />
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="h-12 w-12 animate-spin text-primary" />
        </div>
      </div>
    );
  }

  return <CrewsClientPage 
    initialCrews={crews || []} 
    allPersonnel={personnel || []} 
    allMachines={machines || []} 
    />;
}
