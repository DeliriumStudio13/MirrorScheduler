"use client";

import { useEffect, useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useUser, useFirestore, useCollection, useDoc, useMemoFirebase } from '@/firebase';
import { collection, doc, query, orderBy } from 'firebase/firestore';
import { seedDatabase } from '@/lib/seed';
import type { Machine, Personnel, Schedule, Requirement } from '@/lib/types';
import Scheduler from '@/components/scheduler';
import { Loader2 } from 'lucide-react';
import AppHeader from '@/components/header';
import { getWeekNumber } from '@/lib/utils';

export default function Home() {
  const { user, isUserLoading } = useUser();
  const router = useRouter();
  const firestore = useFirestore();

  const [selectedDate, setSelectedDate] = useState(new Date());

  // Seed database in the background. It will check if data exists before writing.
  // This no longer blocks the initial page render.
  useEffect(() => {
    // Only run seeding when auth state is resolved and user is logged in.
    if (user && firestore && !isUserLoading) {
        seedDatabase(firestore);
    }
  }, [user, firestore, isUserLoading]);

  const machinesQuery = useMemoFirebase(() => {
      if (!firestore || !user) return null;
      return query(collection(firestore, 'machines'), orderBy('order'));
  }, [firestore, user]);
  const { data: machines, isLoading: isLoadingMachines } = useCollection<Machine>(machinesQuery);

  const personnelQuery = useMemoFirebase(() => {
      if (!firestore || !user) return null;
      return collection(firestore, 'personnel');
  }, [firestore, user]);
  const { data: personnel, isLoading: isLoadingPersonnel } = useCollection<Personnel>(personnelQuery);

  const requirementsQuery = useMemoFirebase(() => {
    if (!firestore || !user) return null;
    return collection(firestore, 'requirements');
  }, [firestore, user]);
  const { data: requirements, isLoading: isLoadingRequirements } = useCollection<Requirement>(requirementsQuery);

  const scheduleId = useMemo(() => `week-${selectedDate.getFullYear()}-${getWeekNumber(selectedDate)}`, [selectedDate]);
  const scheduleDocRef = useMemoFirebase(() => {
      if (!firestore || !user) return null;
      return doc(firestore, 'schedules', scheduleId);
  }, [firestore, user, scheduleId]);
  const { data: schedule, isLoading: isLoadingSchedule } = useDoc<Schedule>(scheduleDocRef);

  useEffect(() => {
    if (!isUserLoading && !user) {
      router.push('/login');
    }
  }, [user, isUserLoading, router]);

  const isLoading = isUserLoading || isLoadingMachines || isLoadingPersonnel || isLoadingSchedule || isLoadingRequirements;

  if (isLoading || !user || !machines || !personnel || !requirements) {
    return (
      <div className="flex h-screen w-full flex-col">
        <AppHeader />
        <div className="flex flex-1 items-center justify-center">
          <Loader2 className="h-12 w-12 animate-spin text-primary" />
        </div>
      </div>
    );
  }

  // The schedule can be null if it doesn't exist yet, create a default one.
  const initialSchedule = schedule ?? { id: scheduleId, assignments: {}, isPublished: false };

  return (
    <div className="flex h-screen w-full flex-col">
      <Scheduler
        initialMachines={machines}
        initialPersonnel={personnel}
        initialSchedule={initialSchedule}
        initialRequirements={requirements}
        selectedDate={selectedDate}
        setSelectedDate={setSelectedDate}
      />
    </div>
  );
}
