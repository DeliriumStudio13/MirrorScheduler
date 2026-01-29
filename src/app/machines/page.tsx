'use client';

import { useCollection, useFirestore, useUser, useMemoFirebase } from '@/firebase';
import { collection, query, orderBy } from 'firebase/firestore';
import type { Machine } from '@/lib/types';
import { Loader2 } from 'lucide-react';
import AppHeader from '@/components/header';
import { MachinesClientPage } from '@/components/machines-client-page';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';

export default function MachinesPage() {
  const { user, isUserLoading } = useUser();
  const firestore = useFirestore();
  const router = useRouter();

  useEffect(() => {
    if (!isUserLoading && !user) {
      router.push('/login');
    }
  }, [user, isUserLoading, router]);

  const machinesQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return query(collection(firestore, 'machines'), orderBy('order'));
  }, [firestore, user]);
  const { data: machines, isLoading: isLoadingMachines } = useCollection<Machine>(machinesQuery);

  if (isUserLoading || isLoadingMachines || !machines || !user) {
    return (
      <div className="flex h-screen w-full flex-col">
        <AppHeader />
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="h-12 w-12 animate-spin text-primary" />
        </div>
      </div>
    );
  }

  return <MachinesClientPage initialMachines={machines} />;
}
