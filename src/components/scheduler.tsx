
'use client';

import { useState, useMemo, useCallback, DragEvent } from 'react';
import type { Machine, Personnel, Schedule, Day, Requirement, Assignment } from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Trash2, Save, Calendar as CalendarIcon, ChevronLeft, ChevronRight, Loader2, Printer } from 'lucide-react';
import AppHeader from '@/components/header';
import PersonnelPool from './personnel-pool';
import WeeklyGrid from './weekly-grid';
import { useFirestore, errorEmitter, FirestorePermissionError } from '@/firebase';
import { doc, runTransaction, updateDoc, DocumentReference } from 'firebase/firestore';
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
import { addDays, subDays } from 'date-fns';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { ScrollArea } from '@/components/ui/scroll-area';
import { getWeekNumber } from '@/lib/utils';


const days: Day[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

interface SchedulerProps {
  machines: Machine[];
  personnel: Personnel[];
  schedule: Schedule;
  onAssignmentChange: (action: 'assign' | 'unassign', payload: { personnelId: string; machineId: string; dayIndex: number; shiftIndex: 1 | 2; }) => void;
  onClearSchedule: () => void;
  requirements: Requirement[];
  selectedDate: Date;
  setSelectedDate: (date: Date) => void;
}

const skillIcons: { [key: string]: React.ElementType } = {
  milling: Save,
  safety: Save,
  'laser-op': Save,
  assembly: Save,
  default: Save,
};

export default function Scheduler({ machines, personnel, schedule, onAssignmentChange, onClearSchedule, requirements, selectedDate, setSelectedDate }: SchedulerProps) {
  const [isPublishing, setIsPublishing] = useState(false);
  const { toast } = useToast();
  const firestore = useFirestore();

  const personnelMap = useMemo(() => {
    return (personnel || []).reduce((acc, p) => {
      acc[p.id] = p;
      return acc;
    }, {} as Record<string, Personnel>);
  }, [personnel]);
  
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
    return (personnel || []).map(p => ({
      ...p,
      usedShifts: usedShiftsMap.get(p.id) || 0,
    })).filter(p => p.isActive);
  }, [personnel, schedule]);


  const handleDrop = useCallback((
    e: DragEvent<HTMLDivElement>,
    targetMachineId: string | null,
    targetDayIndex: number | null,
    targetShiftIndex: 1 | 2 | null
  ) => {
    e.preventDefault();
    e.stopPropagation();

    const personId = e.dataTransfer.getData('personId');
    const sourceStr = e.dataTransfer.getData('source');
    if (!personId || !sourceStr) return;

    const source: { machineId: string | null; dayIndex: number | null; shiftIndex: 1 | 2 | null } = JSON.parse(sourceStr);
    
    if (source.machineId === targetMachineId && source.dayIndex === targetDayIndex && source.shiftIndex === targetShiftIndex) {
        return; // Dropped in the same spot
    }

    const person = personnelMap[personId];
    if (!person) {
        console.error("Person not found");
        return;
    }

    const isMovingFromSchedule = source.machineId !== null;

    // UNASSIGN: Dragging from a schedule slot
    if (isMovingFromSchedule) {
      onAssignmentChange('unassign', {
        personnelId: personId,
        machineId: source.machineId!,
        dayIndex: source.dayIndex!,
        shiftIndex: source.shiftIndex!
      });
    }
    
    // ASSIGN: Dragging to a schedule slot
    if (targetMachineId !== null && targetDayIndex !== null && targetShiftIndex !== null) {
        // --- Start Validation ---
        
        // Check if person is already assigned to a different machine in the same shift on the same day.
        const isAlreadyAssignedElsewhere = machines.some(m => {
            if (m.id === targetMachineId) return false;
            const key = `${m.id}-${targetDayIndex}`;
            return schedule.assignments[key]?.some(a => a.personnelId === personId && a.shiftIndex === targetShiftIndex);
        });

        if (isAlreadyAssignedElsewhere) {
            toast({ variant: 'destructive', title: 'Assignment Error', description: `${person.name} is already assigned elsewhere during this shift.` });
            return;
        }

        const isAlreadyAssignedToThisExactShift = schedule.assignments[`${targetMachineId}-${targetDayIndex}`]?.some(a => a.personnelId === personId && a.shiftIndex === targetShiftIndex);
        if (isAlreadyAssignedToThisExactShift && !isMovingFromSchedule) {
             toast({ variant: 'destructive', title: 'Assignment Error', description: `${person.name} is already assigned to this exact shift.` });
             return;
        }
        
        const machine = machines.find(m => m.id === targetMachineId);
        if (!machine) return;
        const machineSkills = machine.requiredSkills || [];
        const personSkills = person.skills || [];
        const hasRequiredSkills = machineSkills.length === 0 || machineSkills.some(skill => personSkills.includes(skill));
        if (!hasRequiredSkills) {
            toast({ variant: 'destructive', title: 'Assignment Error', description: `${person.name} does not have the required skills for ${machine.name}.` });
            return;
        }

        const usedShifts = personnelWithShiftCounts.find(p => p.id === personId)?.usedShifts || 0;
        if (!isMovingFromSchedule && usedShifts >= person.shifts) {
            toast({ variant: 'destructive', title: 'Assignment Error', description: `${person.name} has no available shifts left.` });
            return;
        }

        const requirement = requirementsMap[`${targetMachineId}-${targetDayIndex}`];
        if (!requirement) return;
        const targetKey = `${targetMachineId}-${targetDayIndex}`;
        const assignmentsInSlot = schedule.assignments[targetKey] || [];
        const requiredCount = targetShiftIndex === 1 ? requirement.requiredHeadcounts.shift1 : requirement.requiredHeadcounts.shift2;
        const currentCountInShift = assignmentsInSlot.filter(a => a.shiftIndex === targetShiftIndex).length;
        
        if (currentCountInShift >= requiredCount && !isMovingFromSchedule) {
            toast({ variant: 'destructive', title: 'Assignment Error', description: `${machine.name} is already at full capacity for this shift.` });
            return;
        }
        // --- End Validation ---
        
        // If all validation passes, trigger the assignment change
        onAssignmentChange('assign', {
          personnelId: personId,
          machineId: targetMachineId,
          dayIndex: targetDayIndex,
          shiftIndex: targetShiftIndex
        });
    }

  }, [schedule, onAssignmentChange, personnelMap, machines, requirementsMap, personnelWithShiftCounts, toast]);

  const handleRequirementChange = useCallback((requirement: Requirement, newHeadcount: number, shiftIndex: 1 | 2) => {
    if (isNaN(newHeadcount) || newHeadcount < 0) return;

    const reqRef = doc(firestore, 'requirements', requirement.id);
    const fieldToUpdate = shiftIndex === 1 ? 'requiredHeadcounts.shift1' : 'requiredHeadcounts.shift2';
    
    updateDoc(reqRef, { [fieldToUpdate]: newHeadcount })
        .catch(serverError => {
            toast({ variant: 'destructive', title: 'Update Failed', description: 'Could not save requirement change.' });
            const permissionError = new FirestorePermissionError({ path: reqRef.path, operation: 'update', requestResourceData: { [fieldToUpdate]: newHeadcount } });
            errorEmitter.emit('permission-error', permissionError);
        });
  }, [firestore, toast]);


  const handleClearSchedule = () => {
    onClearSchedule();
  };
  
  const handlePublishSchedule = async () => {
    if (!firestore || !schedule) {
      toast({ variant: 'destructive', title: 'Error', description: 'Data not loaded.' });
      return;
    }
  
    setIsPublishing(true);
  
    try {
      await runTransaction(firestore, async (transaction) => {
        const scheduleRef = doc(firestore, 'schedules', schedule.id);
        const year = schedule.id.split('-')[1];

        // --- 1. READ PHASE ---

        // Read the previously persisted state of THIS week's schedule
        const persistedScheduleDoc = await transaction.get(scheduleRef);
        const oldScheduleData = persistedScheduleDoc.data() as Schedule | undefined;
        
        // Determine all unique personnel IDs involved in both the old and new schedule for THIS week
        const oldAssignments = oldScheduleData?.assignments || {};
        const newAssignments = schedule.assignments || {};

        const oldPersonnelIds = Object.values(oldAssignments).flat().map(a => a.personnelId);
        const newPersonnelIds = Object.values(newAssignments).flat().map(a => a.personnelId);
        const allInvolvedIds = Array.from(new Set([...oldPersonnelIds, ...newPersonnelIds]));

        if (allInvolvedIds.length === 0) {
            // No one to update, just save the schedule state and exit
            transaction.set(scheduleRef, { ...schedule, isPublished: true }, { merge: true });
            return;
        }

        // Read all involved personnel documents to get their current yearly totals
        const personnelRefs = allInvolvedIds.map(id => doc(firestore, 'personnel', id));
        const personnelDocs = await Promise.all(personnelRefs.map(ref => transaction.get(ref)));

        // --- 2. CALCULATION & WRITE PREPARATION PHASE (NO DB I/O) ---
        const personnelUpdates: { ref: DocumentReference, data: any }[] = [];

        // For each person involved, calculate their new total shift counts
        personnelDocs.forEach((personDoc) => {
            if (!personDoc.exists()) return;
            const personData = personDoc.data() as Personnel;
            const personId = personDoc.id;

            // Get their total historical counts from the document
            const currentShiftCounts = personData.shiftCounts || {};
            const currentYearCounts = currentShiftCounts[year] || { first: 0, second: 0 };
            
            // Calculate how many shifts they had in the PREVIOUSLY SAVED version of this week
            let oldFirst = 0;
            let oldSecond = 0;
            Object.values(oldAssignments).flat().forEach(a => {
                if (a.personnelId === personId) {
                    if (a.shiftIndex === 1) oldFirst++;
                    else oldSecond++;
                }
            });

            // Calculate how many shifts they have in the NEW version of this week
            let newFirst = 0;
            let newSecond = 0;
            Object.values(newAssignments).flat().forEach(a => {
                if (a.personnelId === personId) {
                    if (a.shiftIndex === 1) newFirst++;
                    else newSecond++;
                }
            });

            // Calculate the final yearly totals using the idempotent formula
            const finalFirst = currentYearCounts.first - oldFirst + newFirst;
            const finalSecond = currentYearCounts.second - oldSecond + newSecond;

            // Prepare the update payload for this person
            const newPersonShiftCounts = {
                ...currentShiftCounts,
                [year]: {
                    first: finalFirst,
                    second: finalSecond,
                }
            };
            
            personnelUpdates.push({
                ref: personDoc.ref,
                data: { shiftCounts: newPersonShiftCounts }
            });
        });

        // --- 3. WRITE PHASE ---
        
        // Stage all personnel updates
        personnelUpdates.forEach(update => {
            transaction.update(update.ref, update.data);
        });

        // Stage the update for the schedule document itself, marking it as published
        transaction.set(scheduleRef, { ...schedule, isPublished: true }, { merge: true });
      });

      toast({ title: 'Schedule Published', description: 'Personnel history has been updated.' });
  
    } catch (error: any) {
      console.error("Publishing failed:", error);
      toast({
        variant: "destructive",
        title: "Publish Failed",
        description: error.message || "An error occurred while updating history.",
      });
      const permissionError = new FirestorePermissionError({
        path: `schedules/${schedule.id}`,
        operation: 'write',
      });
      errorEmitter.emit('permission-error', permissionError);
    } finally {
      setIsPublishing(false);
    }
  };

  const handleWeekSelect = (week: number) => {
    const year = selectedDate.getFullYear();
    const simple = new Date(year, 0, 1 + (week - 1) * 7);
    const dow = simple.getDay();
    const weekStart = simple;
    if (dow <= 4) {
        weekStart.setDate(simple.getDate() - simple.getDay() + 1);
    } else {
        weekStart.setDate(simple.getDate() + 8 - simple.getDay());
    }
    setSelectedDate(new Date(weekStart));
  };
  
  const yearWeeks = Array.from({ length: 53 }, (_, i) => i + 1);


  if (!personnel || !machines || !requirements) {
    return null; // Or a loading spinner
  }

  return (
    <div className="flex h-screen w-full">
      <PersonnelPool
        className="no-print"
        personnelData={personnelWithShiftCounts}
        skillIcons={skillIcons}
        onDrop={handleDrop}
      />
      <main className="flex flex-1 flex-col overflow-hidden">
        <AppHeader className="no-print" />
        <div className="flex-1 overflow-auto p-4 sm:p-6 lg:p-8 printable-area">
          <div className="mb-6 flex items-center justify-between">
            <div className="no-print">
              <h1 className="text-3xl font-bold font-headline">Weekly Schedule</h1>
              <div className="flex items-center gap-2 mt-1">
                  <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setSelectedDate(subDays(selectedDate, 7))}>
                      <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <DropdownMenu>
                    <DropdownMenuTrigger asChild>
                      <Button variant="outline" className="w-[200px] justify-start text-left font-normal">
                          <CalendarIcon className="mr-2 h-4 w-4" />
                          <span>{`Week ${getWeekNumber(selectedDate)}`}</span>
                      </Button>
                    </DropdownMenuTrigger>
                    <DropdownMenuContent align="start" className="w-[200px]">
                      <ScrollArea className="h-72">
                        {yearWeeks.map(week => (
                          <DropdownMenuItem key={week} onClick={() => handleWeekSelect(week)}>
                            Week {week}
                          </DropdownMenuItem>
                        ))}
                      </ScrollArea>
                    </DropdownMenuContent>
                  </DropdownMenu>
                  <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setSelectedDate(addDays(selectedDate, 7))}>
                      <ChevronRight className="h-4 w-4" />
                  </Button>
              </div>
            </div>
            <div className='flex items-center gap-2 no-print'>
              <Button variant="outline" onClick={() => window.print()}>
                  <Printer className="mr-2 h-4 w-4" />
                  Print PDF
              </Button>
              <Button onClick={handlePublishSchedule} disabled={isPublishing}>
                  {isPublishing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                  Publish
              </Button>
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
            machines={machines}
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
