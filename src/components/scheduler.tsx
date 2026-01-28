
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
  const [isDropping, setIsDropping] = useState(false); // State to prevent race conditions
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
    targetMachineId: string | null,
    targetDayIndex: number | null,
    targetShiftIndex: 1 | 2 | null
  ) => {
    e.preventDefault();
    e.stopPropagation();

    if (isDropping) return; // Prevent concurrent drops

    const personId = e.dataTransfer.getData('personId');
    const source = JSON.parse(e.dataTransfer.getData('source'));
    
    if (!personId) return;

    const person = personnelMap[personId];
    if (!person || !person.isActive) {
        toast({ variant: 'destructive', title: 'Error', description: 'This person is inactive.' });
        return;
    }
    
    setIsDropping(true);

    // --- Validation Logic ---
    if (targetMachineId !== null && targetDayIndex !== null && targetShiftIndex !== null) {
      // Check 1: Is this person already working somewhere else on the target day?
      for (const key in schedule.assignments) {
        const dayIdxFromKey = parseInt(key.split('-').pop() || '-1', 10);
        if (dayIdxFromKey === targetDayIndex) {
          const machineIdFromKey = key.substring(0, key.lastIndexOf('-'));
          for (const assignment of schedule.assignments[key]) {
            if (assignment.personnelId === personId) {
              const isTheSourceAssignment =
                source.machineId === machineIdFromKey &&
                source.dayIndex === dayIdxFromKey &&
                source.shiftIndex === assignment.shiftIndex;
              if (!isTheSourceAssignment) {
                toast({
                  variant: 'destructive',
                  title: 'Assignment Error',
                  description: `${person.name} is already assigned a shift on ${days[targetDayIndex]}.`,
                });
                setIsDropping(false);
                return;
              }
            }
          }
        }
      }

      const machine = initialMachines.find(m => m.id === targetMachineId);
      const requirement = requirementsMap[`${targetMachineId}-${targetDayIndex}`];
      if (!machine || !requirement) {
          setIsDropping(false);
          return;
      }

      // Check 2: Skills
      const machineSkills = machine.requiredSkills || [];
      const personSkills = person.skills || [];
      const hasRequiredSkills = machineSkills.length === 0 || machineSkills.some(skill => personSkills.includes(skill));
      if (!hasRequiredSkills) {
        toast({ variant: 'destructive', title: 'Assignment Error', description: `${person.name} does not have at least one of the required skills for ${machine.name}.` });
        setIsDropping(false);
        return;
      }

      // Check 3: Weekly shift limit
      const usedShifts = personnelWithShiftCounts.find(p => p.id === personId)?.usedShifts || 0;
      if (source.machineId === null && usedShifts >= person.shifts) {
        toast({ variant: 'destructive', title: 'Assignment Error', description: `${person.name} has no available shifts left.` });
        setIsDropping(false);
        return;
      }

      // Check 4: Slot capacity
      const targetKey = `${targetMachineId}-${targetDayIndex}`;
      const assignmentsInSlot: Assignment[] = schedule.assignments[targetKey] || [];
      const requiredCount = targetShiftIndex === 1 ? requirement.requiredHeadcounts.shift1 : requirement.requiredHeadcounts.shift2;
      const isMovingWithinSameSlot = source.machineId === targetMachineId && source.dayIndex === targetDayIndex && source.shiftIndex === targetShiftIndex;
      const currentCountInShift = assignmentsInSlot.filter(a => a.shiftIndex === targetShiftIndex).length;
      
      if (currentCountInShift >= requiredCount && !isMovingWithinSameSlot) {
        toast({ variant: 'destructive', title: 'Assignment Error', description: `${machine.name} is already at full capacity for this shift.` });
        setIsDropping(false);
        return;
      }
    }
    
    // --- Mutation Logic ---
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
    if (targetMachineId !== null && targetDayIndex !== null && targetShiftIndex !== null) {
      const targetKey = `${targetMachineId}-${targetDayIndex}`;
      if (!newAssignments[targetKey]) {
        newAssignments[targetKey] = [];
      }
      newAssignments[targetKey].push({ personnelId: personId, shiftIndex: targetShiftIndex });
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
      }).finally(() => {
        setIsDropping(false);
      });

  }, [schedule, personnelMap, initialMachines, toast, firestore, requirementsMap, personnelWithShiftCounts, isDropping]);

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
