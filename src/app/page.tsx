
"use client";

import { useEffect, useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useUser, useFirestore, useCollection, useDoc, useMemoFirebase, errorEmitter } from '@/firebase';
import { collection, doc, query, orderBy, setDoc } from 'firebase/firestore';
import type { Machine, Personnel, Schedule, Requirement } from '@/lib/types';
import Scheduler from '@/components/scheduler';
import { Loader2 } from 'lucide-react';
import AppHeader from '@/components/header';
import { getWeekNumber } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { FirestorePermissionError } from '@/firebase/errors';

export default function Home() {
  const { user, isUserLoading } = useUser();
  const router = useRouter();
  const firestore = useFirestore();
  const { toast } = useToast();

  const [selectedDate, setSelectedDate] = useState(new Date());
  const [localSchedule, setLocalSchedule] = useState<Schedule | null>(null);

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

  const { data: remoteSchedule, isLoading: isLoadingSchedule } = useDoc<Schedule>(scheduleDocRef);

  useEffect(() => {
    if (remoteSchedule) {
      setLocalSchedule(remoteSchedule);
    } else if (!isLoadingSchedule) {
      setLocalSchedule({ id: scheduleId, assignments: {}, isPublished: false });
    }
  }, [remoteSchedule, isLoadingSchedule, scheduleId]);
  
  const handleScheduleChange = (newSchedule: Schedule) => {
    if (!scheduleDocRef) return;
    
    // Optimistic update
    setLocalSchedule(newSchedule);

    // Persist to Firestore
    setDoc(scheduleDocRef, newSchedule, { merge: true })
      .catch((serverError) => {
        console.error("Failed to save schedule:", serverError);
        toast({
          variant: 'destructive',
          title: 'Save Failed',
          description: 'Your schedule changes could not be saved. Please try again.',
        });
        // Revert to remote state on failure
        setLocalSchedule(remoteSchedule);

        const permissionError = new FirestorePermissionError({ path: scheduleDocRef.path, operation: 'update', requestResourceData: newSchedule });
        errorEmitter.emit('permission-error', permissionError);
      });
  };

  useEffect(() => {
    if (!isUserLoading && !user) {
      router.push('/login');
    }
  }, [user, isUserLoading, router]);

  const isLoading = isUserLoading || isLoadingMachines || isLoadingPersonnel || isLoadingSchedule || isLoadingRequirements || !localSchedule;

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

  return (
    <div className="flex h-screen w-full flex-col">
      <Scheduler
        machines={machines}
        personnel={personnel}
        schedule={localSchedule}
        onScheduleChange={handleScheduleChange}
        requirements={requirements}
        selectedDate={selectedDate}
        setSelectedDate={setSelectedDate}
      />
    </div>
  );
}
