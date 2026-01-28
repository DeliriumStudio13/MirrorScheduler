
'use client';

import { useState, useMemo, useCallback, DragEvent, useEffect } from 'react';
import type { Machine, Personnel, Schedule, Day, Requirement, Assignment } from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Loader2, Wand2, Trash2 } from 'lucide-react';
import AppHeader from '@/components/header';
import PersonnelPool from './personnel-pool';
import WeeklyGrid from './weekly-grid';
import { useFirestore, errorEmitter, FirestorePermissionError } from '@/firebase';
import { doc, setDoc } from 'firebase/firestore';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from '@/components/ui/alert-dialog';


const days: Day[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

interface SchedulerProps {
  initialMachines: Machine[];
  initialPersonnel: Personnel[];
  initialSchedule: Schedule;
  initialRequirements: Requirement[];
}

const skillIcons: { [key: string]: React.ElementType } = {
  milling: Wand2,
  safety: Wand2,
  'laser-op': Wand2,
  assembly: Wand2,
  default: Wand2,
};

export default function Scheduler({ initialMachines, initialPersonnel, initialSchedule, initialRequirements }: SchedulerProps) {
  const [schedule, setSchedule] = useState<Schedule>(initialSchedule);
  const [requirements, setRequirements] = useState<Requirement[]>(initialRequirements);
  const { toast } = useToast();
  const firestore = useFirestore();

  useEffect(() => {
    setSchedule(initialSchedule);
  }, [initialSchedule]);

  useEffect(() => {
    setRequirements(initialRequirements);
  }, [initialRequirements]);

  const personnelMap = useMemo(() => {
    return (initialPersonnel || []).reduce((acc, p) => {
      acc[p.id] = p;
      return acc;
    }, {} as Record<string, Personnel>);
  }, [initialPersonnel]);
  
  const requirementsMap = useMemo(() => {
    if (!requirements) return {};
    return requirements.reduce((acc, req) => {
        acc[`${req.machineId}-${req.dayIndex}`] = req;
        return acc;
    }, {} as Record<string, Requirement>);
    }, [requirements]);

  const personnelWithShiftCounts = useMemo(() => {
    const usedShiftsMap = new Map<string, number>();
    if (schedule && schedule.assignments) {
      Object.values(schedule.assignments).forEach(assignmentList => {
        assignmentList.forEach(assignment => {
          const personId = assignment.personnelId;
          usedShiftsMap.set(personId, (usedShiftsMap.get(personId) || 0) + 1);
        });
      });
    }
    return (initialPersonnel || []).map(p => ({
      ...p,
      usedShifts: usedShiftsMap.get(p.id) || 0,
    })).filter(p => p.isActive);
  }, [initialPersonnel, schedule]);


  const handleDrop = useCallback(async (
    e: DragEvent<HTMLDivElement>,
    machineId: string | null,
    dayIndex: number | null,
    shiftIndex: 1 | 2 | null
  ) => {
    e.preventDefault();
    e.stopPropagation();
    const personId = e.dataTransfer.getData('personId');
    const source = JSON.parse(e.dataTransfer.getData('source'));
    
    if (!personId) return;

    const person = personnelMap[personId];
    if (!person || !person.isActive) {
      toast({ variant: 'destructive', title: 'Error', description: 'This person is inactive.' });
      return;
    }

    // If dropping into a valid shift slot, perform validation.
    if (machineId !== null && dayIndex !== null && shiftIndex !== null) {
      // Find all existing assignments for the person on the target day.
      const existingAssignmentsOnDay: Assignment[] = [];
      Object.entries(schedule.assignments).forEach(([key, assignmentList]) => {
          const keyDayIndex = parseInt(key.split('-').pop() || '-1', 10);
          if (keyDayIndex === dayIndex) {
              assignmentList.forEach(assignment => {
                  if (assignment.personnelId === personId) {
                      existingAssignmentsOnDay.push(assignment);
                  }
              });
          }
      });

      const isMovingWithinDay = source.dayIndex === dayIndex;

      // This is the core rule: A person can only have one shift per day.
      // If we are moving from another day (or the pool) and there's already an assignment, it's an error.
      if (!isMovingWithinDay && existingAssignmentsOnDay.length > 0) {
        toast({
            variant: 'destructive',
            title: 'Assignment Error',
            description: `${person.name} is already assigned a shift on ${days[dayIndex]}.`,
        });
        return;
      }
      
      // If we are moving within the day, we expect to find exactly one assignment (the one we are moving).
      // If we find more than one, it means the data is already inconsistent, so we block the move.
      if (isMovingWithinDay && existingAssignmentsOnDay.length > 1) {
         toast({
            variant: 'destructive',
            title: 'Assignment Error',
            description: `${person.name} is already assigned to multiple shifts on ${days[dayIndex]}.`,
        });
        return;
      }
    }


    const newAssignments = JSON.parse(JSON.stringify(schedule.assignments));
    const sourceKey = `${source.machineId}-${source.dayIndex}`;
    
    // Remove from old slot
    if (source.machineId !== null && source.dayIndex !== null && newAssignments[sourceKey]) {
      const oldList: Assignment[] = newAssignments[sourceKey];
      newAssignments[sourceKey] = oldList.filter(a => !(a.personnelId === personId && a.shiftIndex === source.shiftIndex));
      if (newAssignments[sourceKey].length === 0) {
        delete newAssignments[sourceKey];
      }
    }
    
    // Add to new slot
    if (machineId !== null && dayIndex !== null && shiftIndex !== null) {
      const targetKey = `${machineId}-${dayIndex}`;
      const machine = initialMachines.find(m => m.id === machineId);
      const requirement = requirementsMap[targetKey];

      if (!machine || !requirement) return;

      const machineSkills = machine.requiredSkills || [];
      const personSkills = person.skills || [];
      const hasRequiredSkills = machineSkills.length === 0 || machineSkills.some(skill => personSkills.includes(skill));

      if (!hasRequiredSkills) {
        toast({ variant: 'destructive', title: 'Assignment Error', description: `${person.name} does not have at least one of the required skills for ${machine.name}.` });
        return;
      }
      
      const usedShifts = personnelWithShiftCounts.find(p => p.id === personId)?.usedShifts || 0;
      const isMovingFromPool = source.machineId === null;
      // Only check shift limit if adding from pool. Moving an existing shift doesn't consume a new one.
      if (isMovingFromPool && usedShifts >= person.shifts) {
          toast({ variant: 'destructive', title: 'Assignment Error', description: `${person.name} has no available shifts left.` });
          return;
      }
      
      if (!newAssignments[targetKey]) {
        newAssignments[targetKey] = [];
      }

      const assignmentsInSlot: Assignment[] = newAssignments[targetKey] || [];
      const requiredCount = shiftIndex === 1 ? requirement.requiredHeadcounts.shift1 : requirement.requiredHeadcounts.shift2;
      const currentCountInShift = assignmentsInSlot.filter(a => a.shiftIndex === shiftIndex).length;

      if (currentCountInShift >= requiredCount) {
        toast({ variant: 'destructive', title: 'Assignment Error', description: `${machine.name} is already at full capacity for this shift.` });
        return;
      }

      newAssignments[targetKey].push({ personnelId: personId, shiftIndex });
    }

    const newSchedule = { ...schedule, assignments: newAssignments };
    setSchedule(newSchedule);

    const originalSchedule = schedule;
    const scheduleRef = doc(firestore, 'schedules', newSchedule.id);
    const writeData = { id: newSchedule.id, assignments: newSchedule.assignments };
    
    setDoc(scheduleRef, writeData, { merge: true })
      .then(() => {
        toast({ title: 'Schedule Updated', description: 'Changes have been saved.' });
      })
      .catch((serverError) => {
        setSchedule(originalSchedule);

        const permissionError = new FirestorePermissionError({
            path: scheduleRef.path,
            operation: 'update',
            requestResourceData: writeData,
        });
        errorEmitter.emit('permission-error', permissionError);
      });

  }, [schedule, personnelMap, initialMachines, toast, firestore, requirementsMap, personnelWithShiftCounts]);

  const handleRequirementChange = useCallback((requirement: Requirement, newHeadcount: number, shiftIndex: 1 | 2) => {
    if (isNaN(newHeadcount) || newHeadcount < 0) return;
    
    const newHeadcounts = { ...requirement.requiredHeadcounts };
    if(shiftIndex === 1) {
        newHeadcounts.shift1 = newHeadcount;
    } else {
        newHeadcounts.shift2 = newHeadcount;
    }
    const updatedRequirement = { ...requirement, requiredHeadcounts: newHeadcounts };
    
    setRequirements(prev => prev.map(r => r.id === requirement.id ? updatedRequirement : r));

    const reqRef = doc(firestore, 'requirements', requirement.id);
    setDoc(reqRef, { requiredHeadcounts: newHeadcounts }, { merge: true })
        .catch(serverError => {
            setRequirements(prev => prev.map(r => r.id === requirement.id ? requirement : r)); // revert
            const permissionError = new FirestorePermissionError({
                path: reqRef.path,
                operation: 'update',
                requestResourceData: { requiredHeadcounts: newHeadcounts },
            });
            errorEmitter.emit('permission-error', permissionError);
        });

  }, [firestore]);


  const handleClearSchedule = async () => {
    const clearedSchedule = { ...schedule, assignments: {} };
    const originalSchedule = schedule; // Save for potential revert

    setSchedule(clearedSchedule); // Optimistic UI update

    const scheduleRef = doc(firestore, 'schedules', clearedSchedule.id);
    const writeData = { id: clearedSchedule.id, assignments: {} };

    setDoc(scheduleRef, writeData, { merge: true })
      .then(() => {
        toast({ title: 'Schedule Cleared', description: 'All assignments have been removed.' });
      })
      .catch((serverError) => {
        setSchedule(originalSchedule); // Revert on error
        const permissionError = new FirestorePermissionError({
            path: scheduleRef.path,
            operation: 'update',
            requestResourceData: writeData,
        });
        errorEmitter.emit('permission-error', permissionError);
      });
  };


  if (!initialPersonnel || !initialMachines || !requirements) {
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
    <div className="flex h-screen w-full">
      <PersonnelPool
        personnelData={personnelWithShiftCounts}
        skillIcons={skillIcons}
        onDrop={handleDrop}
      />
      <main className="flex flex-1 flex-col overflow-hidden">
        <AppHeader />
        <div className="flex-1 overflow-auto p-4 sm:p-6 lg:p-8">
          <div className="mb-6 flex items-center justify-between">
            <div>
              <h1 className="text-3xl font-bold font-headline">Weekly Schedule</h1>
              <p className="text-muted-foreground">Drag & drop personnel to assign them to machines.</p>
            </div>
            <div className='flex items-center gap-2'>
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="destructive">
                      <Trash2 className="mr-2 h-4 w-4" />
                      Clear Schedule
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                    <AlertDialogHeader>
                        <AlertDialogTitle>Are you absolutely sure?</AlertDialogTitle>
                        <AlertDialogDescription>
                            This action cannot be undone. This will remove all personnel from the schedule and return them to the unassigned pool.
                        </AlertDialogDescription>
                    </AlertDialogHeader>
                    <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction onClick={handleClearSchedule}>Continue</AlertDialogAction>
                    </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </div>
          <WeeklyGrid
            machines={initialMachines}
            days={days}
            schedule={schedule}
            personnelMap={personnelMap}
            skillIcons={skillIcons}
            onDrop={handleDrop}
            requirementsMap={requirementsMap}
            onRequirementChange={handleRequirementChange}
          />
        </div>
      </main>
    </div>
  );
}
