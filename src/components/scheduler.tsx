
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
import { doc, setDoc, runTransaction, updateDoc } from 'firebase/firestore';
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
    
    // Prevent dragging from one schedule slot directly to another to simplify logic.
    // User must drag back to pool first.
    if (source.machineId !== null && targetMachineId !== null) {
      toast({ variant: 'destructive', title: 'Invalid Move', description: 'Please drag the person to the personnel pool first before re-assigning.' });
      return;
    }
    
    const person = personnelMap[personId];
    if (!person) {
        console.error("Person not found");
        return;
    }

    const isMovingFromSchedule = source.machineId !== null;

    // UNASSIGN: Dragging from a schedule slot to the personnel pool
    if (isMovingFromSchedule && targetMachineId === null) {
      onAssignmentChange('unassign', {
        personnelId: personId,
        machineId: source.machineId!,
        dayIndex: source.dayIndex!,
        shiftIndex: source.shiftIndex!
      });
    } 
    // ASSIGN: Dragging from the personnel pool to a schedule slot
    else if (!isMovingFromSchedule && targetMachineId !== null && targetDayIndex !== null && targetShiftIndex !== null) {
        // --- Start Validation ---
        let isAlreadyAssignedToThisShiftOnAnotherMachine = false;
        for (const key in schedule.assignments) {
            if (key.endsWith(`-${targetDayIndex}`)) { // Check all machines for the target day
                if (schedule.assignments[key]?.some(a => a.personnelId === personId && a.shiftIndex === targetShiftIndex)) {
                    isAlreadyAssignedToThisShiftOnAnotherMachine = true;
                    break;
                }
            }
        }
        if (isAlreadyAssignedToThisShiftOnAnotherMachine) {
            toast({ variant: 'destructive', title: 'Assignment Error', description: `${person.name} is already assigned to shift ${targetShiftIndex} on ${days[targetDayIndex]}.` });
            return;
        }

        // A person CAN be assigned to the same machine for a different shift on the same day.
        const isAlreadyAssignedToThisMachineThisDay = schedule.assignments[`${targetMachineId}-${targetDayIndex}`]?.some(a => a.personnelId === personId);
        if (isAlreadyAssignedToThisMachineThisDay) {
            const isAssignedToThisShift = schedule.assignments[`${targetMachineId}-${targetDayIndex}`]?.some(a => a.personnelId === personId && a.shiftIndex === targetShiftIndex);
            if (isAssignedToThisShift) {
                 toast({ variant: 'destructive', title: 'Assignment Error', description: `${person.name} is already assigned to this exact shift.` });
                 return;
            }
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
        if (usedShifts >= person.shifts) {
            toast({ variant: 'destructive', title: 'Assignment Error', description: `${person.name} has no available shifts left.` });
            return;
        }

        const requirement = requirementsMap[`${targetMachineId}-${targetDayIndex}`];
        if (!requirement) return;
        const targetKey = `${targetMachineId}-${targetDayIndex}`;
        const assignmentsInSlot = schedule.assignments[targetKey] || [];
        const requiredCount = targetShiftIndex === 1 ? requirement.requiredHeadcounts.shift1 : requirement.requiredHeadcounts.shift2;
        const currentCountInShift = assignmentsInSlot.filter(a => a.shiftIndex === targetShiftIndex).length;
        
        if (currentCountInShift >= requiredCount) {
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
    else {
        // Dragging from pool to pool, or an invalid move. Do nothing.
        return;
    }

  }, [schedule, onAssignmentChange, personnelMap, machines, requirementsMap, personnelWithShiftCounts, toast, days]);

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
        const year = schedule.id.split('-')[1]; // Schedule ID is "week-YYYY-WW"
        
        // --- 1. READ PHASE ---
  
        // Read the schedule as it currently exists in the database.
        const persistedScheduleDoc = await transaction.get(scheduleRef);
        const persistedSchedule = persistedScheduleDoc.data() as Schedule | undefined;
  
        // Calculate shift counts from the OLD schedule state.
        const oldWeeklyCounts: Record<string, { first: number; second: number }> = {};
        if (persistedSchedule?.assignments) {
          Object.values(persistedSchedule.assignments).flat().forEach(assignment => {
            const personId = assignment.personnelId;
            if (!oldWeeklyCounts[personId]) oldWeeklyCounts[personId] = { first: 0, second: 0 };
            if (assignment.shiftIndex === 1) oldWeeklyCounts[personId].first++;
            else oldWeeklyCounts[personId].second++;
          });
        }
        
        // Calculate shift counts from the NEW schedule state from the UI.
        const newWeeklyCounts: Record<string, { first: number; second: number }> = {};
        if (schedule.assignments) {
          Object.values(schedule.assignments).flat().forEach(assignment => {
            const personId = assignment.personnelId;
            if (!newWeeklyCounts[personId]) newWeeklyCounts[personId] = { first: 0, second: 0 };
            if (assignment.shiftIndex === 1) newWeeklyCounts[personId].first++;
            else newWeeklyCounts[personId].second++;
          });
        }

        // Get a unique list of all personnel IDs who have changes.
        const allInvolvedIds = Array.from(new Set([...Object.keys(oldWeeklyCounts), ...Object.keys(newWeeklyCounts)]));

        if (allInvolvedIds.length === 0) {
            // If no assignments in old or new schedule, just set the schedule as published and we are done.
            transaction.set(scheduleRef, { ...schedule, isPublished: true }, { merge: true });
            return;
        }

        // Read all personnel documents involved in this transaction.
        const personnelRefs = allInvolvedIds.map(id => doc(firestore, 'personnel', id));
        const personnelDocs = await Promise.all(personnelRefs.map(ref => transaction.get(ref)));
        
        // --- 2. WRITE PHASE ---

        personnelDocs.forEach((personDoc) => {
            if (!personDoc.exists()) return;

            const personData = personDoc.data() as Personnel;
            const personId = personData.id;
            
            // Get current yearly counts, or initialize if they don't exist.
            const currentYearCounts = personData.shiftCounts?.[year] || { first: 0, second: 0 };
            
            const oldFirst = oldWeeklyCounts[personId]?.first || 0;
            const oldSecond = oldWeeklyCounts[personId]?.second || 0;
            
            const newFirst = newWeeklyCounts[personId]?.first || 0;
            const newSecond = newWeeklyCounts[personId]?.second || 0;

            // The idempotent calculation: current total - old contribution + new contribution
            const finalFirst = (currentYearCounts.first - oldFirst) + newFirst;
            const finalSecond = (currentYearCounts.second - oldSecond) + newSecond;
  
            // Update the personnel document.
            transaction.update(personDoc.ref, {
              [`shiftCounts.${year}.first`]: Math.max(0, finalFirst),
              [`shiftCounts.${year}.second`]: Math.max(0, finalSecond),
            });
        });
  
        // Finally, update the schedule document itself. Using set with merge is robust.
        // It will create the document if it doesn't exist, or update it if it does.
        transaction.set(scheduleRef, { assignments: schedule.assignments, isPublished: true }, { merge: true });
      });
  
      toast({ title: 'Schedule Published', description: 'Personnel history has been updated correctly.' });
  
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
    setSelectedDate(weekStart);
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
