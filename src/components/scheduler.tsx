
'use client';

import { useState, useMemo, useCallback, DragEvent, useEffect } from 'react';
import type { Machine, Personnel, Schedule, Day, Requirement } from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Trash2, Save, Calendar as CalendarIcon, ChevronLeft, ChevronRight, Loader2 } from 'lucide-react';
import AppHeader from '@/components/header';
import PersonnelPool from './personnel-pool';
import WeeklyGrid from './weekly-grid';
import { useFirestore, errorEmitter, FirestorePermissionError } from '@/firebase';
import { doc, setDoc, writeBatch, getDocs, query, where, collection } from 'firebase/firestore';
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
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { getWeekNumber } from '@/lib/utils';


const days: Day[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

interface SchedulerProps {
  initialMachines: Machine[];
  initialPersonnel: Personnel[];
  initialSchedule: Schedule;
  initialRequirements: Requirement[];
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

export default function Scheduler({ initialMachines, initialPersonnel, initialSchedule, initialRequirements, selectedDate, setSelectedDate }: SchedulerProps) {
  const [schedule, setSchedule] = useState<Schedule>(initialSchedule);
  const [requirements, setRequirements] = useState<Requirement[]>(initialRequirements);
  const [isDropping, setIsDropping] = useState(false);
  const [isPublishing, setIsPublishing] = useState(false);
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
    e.stopPropagation();

    if (isDropping) return;

    const personId = e.dataTransfer.getData('personId');
    const sourceStr = e.dataTransfer.getData('source');
    if (!personId || !sourceStr) return;

    const source: { machineId: string | null; dayIndex: number | null; shiftIndex: 1 | 2 | null } = JSON.parse(sourceStr);
    
    // Prevent dragging from one schedule cell to another
    if (source.machineId !== null && targetMachineId !== null) {
      return;
    }
    
    setIsDropping(true);

    try {
        const person = personnelMap[personId];
        if (!person) {
            console.error("Person not found");
            return;
        }

        const isMovingWithinSchedule = source.machineId !== null;
        
        // --- START MUTATION ---
        const newAssignments = JSON.parse(JSON.stringify(schedule.assignments));

        // Case 1: Removing from schedule (drag from schedule to sidebar)
        if (isMovingWithinSchedule && targetMachineId === null) {
          const sourceKey = `${source.machineId}-${source.dayIndex}`;
          if (newAssignments[sourceKey]) {
            newAssignments[sourceKey] = newAssignments[sourceKey].filter(
              (a: any) => !(a.personnelId === personId && a.shiftIndex === source.shiftIndex)
            );
            if (newAssignments[sourceKey].length === 0) {
              delete newAssignments[sourceKey];
            }
          }
        }
        
        // Case 2: Adding to schedule (drag from sidebar to schedule)
        if (!isMovingWithinSchedule && targetMachineId !== null && targetDayIndex !== null && targetShiftIndex !== null) {
            let isAlreadyAssignedOnDay = false;
            for (const key in schedule.assignments) {
                if (key.endsWith(`-${targetDayIndex}`)) {
                    if (schedule.assignments[key]?.some(a => a.personnelId === personId)) {
                        isAlreadyAssignedOnDay = true;
                        break;
                    }
                }
            }
            if (isAlreadyAssignedOnDay) {
                toast({ variant: 'destructive', title: 'Assignment Error', description: `${person.name} is already assigned a shift on ${days[targetDayIndex]}.` });
                return;
            }
            
            const machine = initialMachines.find(m => m.id === targetMachineId);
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
            
            const targetKeyToAdd = `${targetMachineId}-${targetDayIndex}`;
            if (!newAssignments[targetKeyToAdd]) {
              newAssignments[targetKeyToAdd] = [];
            }
            newAssignments[targetKeyToAdd].push({ personnelId: personId, shiftIndex: targetShiftIndex });
        }
        
        if (JSON.stringify(schedule.assignments) === JSON.stringify(newAssignments)) {
            return;
        }

        const newSchedule = { ...schedule, assignments: newAssignments };
        setSchedule(newSchedule);

        const originalSchedule = schedule;
        const scheduleRef = doc(firestore, 'schedules', newSchedule.id);
        const writeData = { id: newSchedule.id, assignments: newSchedule.assignments };
        
        setDoc(scheduleRef, writeData, { merge: true })
          .catch((serverError) => {
            setSchedule(originalSchedule);
            toast({ variant: 'destructive', title: 'Database Error', description: 'Could not save the schedule change.' });
            const permissionError = new FirestorePermissionError({ path: scheduleRef.path, operation: 'update', requestResourceData: writeData });
            errorEmitter.emit('permission-error', permissionError);
          });
    } finally {
        setIsDropping(false);
    }
  }, [schedule, personnelMap, initialMachines, requirementsMap, personnelWithShiftCounts, toast, firestore, isDropping, days]);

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
            const permissionError = new FirestorePermissionError({ path: reqRef.path, operation: 'update', requestResourceData: { requiredHeadcounts: newHeadcounts } });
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
        const permissionError = new FirestorePermissionError({ path: scheduleRef.path, operation: 'update', requestResourceData: writeData });
        errorEmitter.emit('permission-error', permissionError);
      });
  };

  const handlePublishSchedule = () => {
    if (!firestore || !schedule || !initialPersonnel) {
      toast({ variant: 'destructive', title: 'Error', description: 'Data not loaded.' });
      return;
    }

    setIsPublishing(true);

    const currentScheduleRef = doc(firestore, 'schedules', schedule.id);
    const scheduleUpdateData = { isPublished: true };

    setDoc(currentScheduleRef, scheduleUpdateData, { merge: true })
      .then(async () => {
        // Optimistically update local UI state
        setSchedule(prev => ({ ...prev, isPublished: true }));

        try {
          const schedulesQuery = query(collection(firestore, 'schedules'), where('isPublished', '==', true));
          const schedulesSnapshot = await getDocs(schedulesQuery);

          const personnelShiftTotals: Record<string, { first: number, second: number }> = {};
          initialPersonnel.forEach(p => {
            personnelShiftTotals[p.id] = { first: 0, second: 0 };
          });

          schedulesSnapshot.forEach(scheduleDoc => {
            const publishedSchedule = scheduleDoc.data() as Schedule;
            if (publishedSchedule.assignments) {
              Object.values(publishedSchedule.assignments).flat().forEach(assignment => {
                if (personnelShiftTotals[assignment.personnelId]) {
                  if (assignment.shiftIndex === 1) {
                    personnelShiftTotals[assignment.personnelId].first++;
                  } else {
                    personnelShiftTotals[assignment.personnelId].second++;
                  }
                }
              });
            }
          });

          const batch = writeBatch(firestore);
          initialPersonnel.forEach(person => {
            const personRef = doc(firestore, 'personnel', person.id);
            const shiftCountsData = { shiftCounts: personnelShiftTotals[person.id] };
            batch.update(personRef, shiftCountsData);
          });

          return batch.commit().then(() => {
            toast({
              title: 'History Updated',
              description: 'Personnel shift history has been successfully recalculated.',
            });
          }).catch(() => {
            // Emitting a specific error for the batch write failure
            const permissionError = new FirestorePermissionError({
              path: 'personnel (batch update)',
              operation: 'write',
            });
            errorEmitter.emit('permission-error', permissionError);
          });

        } catch (readError) {
          console.error("Failed to read schedules for history update: ", readError);
          toast({ variant: 'destructive', title: 'Update Failed', description: 'Could not read schedules to update history.' });
        }
      })
      .catch(() => {
        // Emitting a specific error for the initial schedule update failure
        const permissionError = new FirestorePermissionError({ 
            path: currentScheduleRef.path, 
            operation: 'update', 
            requestResourceData: scheduleUpdateData 
        });
        errorEmitter.emit('permission-error', permissionError);
      })
      .finally(() => {
        setIsPublishing(false);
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
              <div className="flex items-center gap-2 mt-1">
                  <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setSelectedDate(subDays(selectedDate, 7))}>
                      <ChevronLeft className="h-4 w-4" />
                  </Button>
                  <Popover>
                      <PopoverTrigger asChild>
                          <Button variant="outline" className="w-[200px] justify-start text-left font-normal h-8">
                              <CalendarIcon className="mr-2 h-4 w-4" />
                              {`Week ${getWeekNumber(selectedDate)}`}
                          </Button>
                      </PopoverTrigger>
                      <PopoverContent className="w-auto p-0">
                          <Calendar
                              mode="single"
                              selected={selectedDate}
                              onSelect={(date) => date && setSelectedDate(date)}
                              initialFocus
                          />
                      </PopoverContent>
                  </Popover>
                  <Button variant="outline" size="icon" className="h-8 w-8" onClick={() => setSelectedDate(addDays(selectedDate, 7))}>
                      <ChevronRight className="h-4 w-4" />
                  </Button>
              </div>
            </div>
            <div className='flex items-center gap-2'>
              <Button onClick={handlePublishSchedule} disabled={isPublishing}>
                  {isPublishing ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                  {isPublishing ? 'Updating...' : 'Publish & Update History'}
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
