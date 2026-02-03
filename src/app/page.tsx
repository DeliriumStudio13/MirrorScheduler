
"use client";

import { useEffect, useState, useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { useUser, useFirestore, useCollection, useDoc, useMemoFirebase, errorEmitter } from '@/firebase';
import { collection, doc, query, orderBy, setDoc, updateDoc, arrayUnion, arrayRemove } from 'firebase/firestore';
import type { Machine, Personnel, Schedule, Requirement, Assignment } from '@/lib/types';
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
      return query(collection(firestore, 'personnel'));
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
    // remoteSchedule is the source of truth from Firestore.
    // localSchedule is for optimistic UI updates.
    // This syncs local state when remote data changes (e.g., initial load, or remote update).
    // The `useDoc` hook is configured to ignore local-cache-based snapshots while a write is in-flight,
    // which prevents our optimistic UI state from being overwritten by a stale cache.
    if (remoteSchedule) {
      setLocalSchedule(remoteSchedule);
    } else if (!isLoadingSchedule) {
      // If no remote schedule exists and we're not loading, initialize a fresh local schedule.
      setLocalSchedule({ id: scheduleId, assignments: {}, isPublished: false });
    }
  }, [remoteSchedule, isLoadingSchedule, scheduleId]);
  
  const handleAssignmentChange = async (
    action: 'assign' | 'unassign',
    payload: {
        personnelId: string;
        machineId: string;
        dayIndex: number;
        shiftIndex: 1 | 2;
    }
  ) => {
    if (!scheduleDocRef || !localSchedule) return;

    const { personnelId, machineId, dayIndex, shiftIndex } = payload;
    const assignmentKey = `${machineId}-${dayIndex}`;
    const assignmentValue = { personnelId, shiftIndex };

    // --- Optimistic UI Update ---
    const previousSchedule = localSchedule;
    const newAssignments = JSON.parse(JSON.stringify(localSchedule.assignments));
    
    if (action === 'assign') {
        if (!newAssignments[assignmentKey]) newAssignments[assignmentKey] = [];
        newAssignments[assignmentKey].push(assignmentValue);
    } else { // unassign
        if (newAssignments[assignmentKey]) {
            newAssignments[assignmentKey] = newAssignments[assignmentKey].filter(
                (a: Assignment) => !(a.personnelId === personnelId && a.shiftIndex === shiftIndex)
            );
            if (newAssignments[assignmentKey].length === 0) {
                delete newAssignments[assignmentKey];
            }
        }
    }
    setLocalSchedule({ ...localSchedule, assignments: newAssignments });
    // --- End Optimistic UI Update ---


    // --- Persistence ---
    const firestoreOperation = action === 'assign' ? arrayUnion(assignmentValue) : arrayRemove(assignmentValue);

    // If the doc doesn't exist, we must create it before updating an array in it.
    if (!remoteSchedule && action === 'assign') {
        await setDoc(scheduleDocRef, { 
            id: scheduleId, 
            assignments: { [assignmentKey]: [assignmentValue] } 
        }).catch(err => {
            toast({ variant: 'destructive', title: 'Save Failed', description: 'Could not create schedule.' });
            setLocalSchedule(previousSchedule); // Revert on failure
        });
    } else {
        // If the doc exists, or we are removing (which implies it must exist), update the array.
        updateDoc(scheduleDocRef, {
            [`assignments.${assignmentKey}`]: firestoreOperation
        }).catch(serverError => {
            console.error("Failed to save assignment change:", serverError);
            toast({ variant: 'destructive', title: 'Save Failed', description: 'Your schedule change could not be saved.' });
            setLocalSchedule(previousSchedule); // Revert on failure
            
            const permissionError = new FirestorePermissionError({
                path: scheduleDocRef.path,
                operation: 'update',
                requestResourceData: { [`assignments.${assignmentKey}`]: '...' }
            });
            errorEmitter.emit('permission-error', permissionError);
        });
    }
  };

  const handleClearSchedule = () => {
    if (!scheduleDocRef || !localSchedule) return;

    const previousSchedule = localSchedule;
    setLocalSchedule({ ...localSchedule, assignments: {} });

    // Using setDoc with merge will either create the doc or overwrite the assignments field.
    setDoc(scheduleDocRef, { id: scheduleId, assignments: {} }, { merge: true })
      .then(() => {
        toast({ title: 'Schedule Cleared', description: 'All assignments have been removed.' });
      })
      .catch((serverError) => {
        toast({ variant: 'destructive', title: 'Clear Failed', description: 'Could not clear the schedule.' });
        setLocalSchedule(previousSchedule); // Revert on failure
        const permissionError = new FirestorePermissionError({ path: scheduleDocRef.path, operation: 'update' });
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
        onAssignmentChange={handleAssignmentChange}
        onClearSchedule={handleClearSchedule}
        requirements={requirements}
        selectedDate={selectedDate}
        setSelectedDate={setSelectedDate}
      />
    </div>
  );
}
