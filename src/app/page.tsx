"use client";

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { useUser } from '@/firebase';
import { getMachines, getPersonnel, getSchedule, seedDatabase } from '@/lib/actions';
import type { Machine, Personnel, Schedule } from '@/lib/types';
import Scheduler from '@/components/scheduler';
import { Loader2 } from 'lucide-react';
import AppHeader from '@/components/header';

export default function Home() {
  const { user, isUserLoading: loading } = useUser();
  const router = useRouter();
  const [data, setData] = useState<{
    machines: Machine[];
    personnel: Personnel[];
    schedule: Schedule | null;
  } | null>(null);
  const [isLoadingData, setIsLoadingData] = useState(true);

  useEffect(() => {
    if (!loading && !user) {
      router.push('/login');
    }
  }, [user, loading, router]);

  useEffect(() => {
    async function fetchData() {
      if (user) {
        try {
          setIsLoadingData(true);
          await seedDatabase();
          const [machines, personnel, schedule] = await Promise.all([
            getMachines(),
            getPersonnel(),
            getSchedule(),
          ]);
          setData({ machines, personnel, schedule });
        } catch (error) {
          console.error("Failed to fetch data:", error);
        } finally {
          setIsLoadingData(false);
        }
      }
    }
    fetchData();
  }, [user]);

  if (loading || isLoadingData || !user || !data) {
    return (
      <div className="flex h-screen w-full flex-col">
        <AppHeader />
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="h-12 w-12 animate-spin text-primary" />
        </div>
      </div>
    );
  }

  return (
    <div className="flex h-screen w-full flex-col">
      <Scheduler
        initialMachines={data.machines}
        initialPersonnel={data.personnel}
        initialSchedule={data.schedule}
      />
    </div>
  );
}
