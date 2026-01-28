
'use client';

import { useState, useMemo, useCallback, DragEvent, useEffect } from 'react';
import type { Machine, Personnel, Schedule, Day, Requirement, Assignment } from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Trash2 } from 'lucide-react';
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
import { Wand2 } from 'lucide-react'; // Default icon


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
  const [isDropping, setIsDropping] = useState(false);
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
      Object.values(schedule.assignments).flat().forEach(assignment => {
          const personId = assignment.personnelId;
          usedShiftsMap.set(personId, (usedShiftsMap.get(personId) || 0) + 1);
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
    e.stopPropagation(); // CRUCIAL: Prevents the event from bubbling up and causing duplicates.

    if (isDropping) {
        return; // Prevent race conditions from multiple quick drops
    }

    const personId = e.dataTransfer.getData('personId');
    const sourceStr = e.dataTransfer.getData('source');
    if (!personId || !sourceStr) return;

    const source = JSON.parse(sourceStr);
    
    setIsDropping(true);

    try {
        const person = personnelMap[personId];
        if (!person) {
            return;
        }

        // --- START VALIDATION ---
        if (targetMachineId !== null && targetDayIndex !== null && targetShiftIndex !== null) {

            // 1. One Shift Per Day Rule (Rewritten)
            const assignmentsOnTargetDay: { machineId: string, dayIndex: number, shiftIndex: 1|2 }[] = [];
            initialMachines.forEach(m => {
                const key = `${m.id}-${targetDayIndex}`;
                const dayAssignments = schedule.assignments[key] || [];
                dayAssignments.forEach(a => {
                    if (a.personnelId === personId) {
                        assignmentsOnTargetDay.push({ machineId: m.id, dayIndex: targetDayIndex, shiftIndex: a.shiftIndex });
                    }
                });
            });

            if (assignmentsOnTargetDay.length > 0) {
                // A person can only have one assignment per day.
                // If they already have one, we only allow the drop if we are moving that *exact* assignment.
                const isMovingTheSameShift = 
                    assignmentsOnTargetDay.length === 1 &&
                    source.machineId === assignmentsOnTargetDay[0].machineId &&
                    source.dayIndex === assignmentsOnTargetDay[0].dayIndex &&
                    source.shiftIndex === assignmentsOnTargetDay[0].shiftIndex;
                
                if (!isMovingTheSameShift) {
                    toast({
                        variant: 'destructive',
                        title: 'Assignment Error',
                        description: `${person.name} is already assigned a shift on ${days[targetDayIndex]}.`
                    });
                    return;
                }
            }
            
            const machine = initialMachines.find(m => m.id === targetMachineId);
            const requirement = requirementsMap[`${targetMachineId}-${targetDayIndex}`];
            if (!machine || !requirement) {
                return;
            }

            // 2. Skills Check
            const machineSkills = machine.requiredSkills || [];
            const personSkills = person.skills || [];
            const hasRequiredSkills = machineSkills.length === 0 || machineSkills.some(skill => personSkills.includes(skill));
            if (!hasRequiredSkills) {
                toast({ variant: 'destructive', title: 'Assignment Error', description: `${person.name} does not have a required skill for ${machine.name}.` });
                return;
            }

            // 3. Weekly Shift Limit Check (only if adding from pool)
            const isNewAssignment = source.machineId === null;
            if (isNewAssignment) {
                const usedShifts = personnelWithShiftCounts.find(p => p.id === personId)?.usedShifts || 0;
                if (usedShifts >= person.shifts) {
                    toast({ variant: 'destructive', title: 'Assignment Error', description: `${person.name} has no available shifts left.` });
                    return;
                }
            }

            // 4. Slot Capacity Check
            const targetKey = `${targetMachineId}-${targetDayIndex}`;
            const assignmentsInSlot = schedule.assignments[targetKey] || [];
            const requiredCount = targetShiftIndex === 1 ? requirement.requiredHeadcounts.shift1 : requirement.requiredHeadcounts.shift2;
            const currentCountInShift = assignmentsInSlot.filter(a => a.shiftIndex === targetShiftIndex).length;
            const isMovingWithinSameSlot = source.machineId === targetMachineId && source.dayIndex === targetDayIndex && source.shiftIndex === targetShiftIndex;
            
            if (currentCountInShift >= requiredCount && !isMovingWithinSameSlot) {
                toast({ variant: 'destructive', title: 'Assignment Error', description: `${machine.name} is already at full capacity for this shift.` });
                return;
            }
        }
        
        // --- END VALIDATION ---

        // --- START MUTATION ---
        const newAssignments = JSON.parse(JSON.stringify(schedule.assignments));
        
        // Remove from old slot (if it exists)
        if (source.machineId !== null && source.dayIndex !== null) {
          const sourceKey = `${source.machineId}-${source.dayIndex}`;
          if (newAssignments[sourceKey]) {
            newAssignments[sourceKey] = (newAssignments[sourceKey] as Assignment[]).filter(
              a => !(a.personnelId === personId && a.shiftIndex === source.shiftIndex)
            );
            if (newAssignments[sourceKey].length === 0) {
              delete newAssignments[sourceKey];
            }
          }
        }
        
        // Add to new slot (if it's on the grid)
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
          .catch((serverError) => {
            setSchedule(originalSchedule); // Revert on error
            const permissionError = new FirestorePermissionError({
                path: scheduleRef.path,
                operation: 'update',
                requestResourceData: writeData,
            });
            errorEmitter.emit('permission-error', permissionError);
          });
    } finally {
        setIsDropping(false);
    }
  }, [schedule, personnelMap, initialMachines, requirementsMap, personnelWithShiftCounts, toast, firestore, isDropping]);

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
    const originalSchedule = schedule; 

    setSchedule(clearedSchedule); 

    const scheduleRef = doc(firestore, 'schedules', clearedSchedule.id);
    const writeData = { id: clearedSchedule.id, assignments: {} };

    setDoc(scheduleRef, writeData, { merge: true })
      .then(() => {
        toast({ title: 'Schedule Cleared', description: 'All assignments have been removed.' });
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
  };


  if (!initialPersonnel || !initialMachines || !requirements) {
    return null; // Or a loading spinner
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
