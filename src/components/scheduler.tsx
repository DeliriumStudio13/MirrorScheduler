'use client';

import { useState, useMemo, useCallback, DragEvent, useEffect } from 'react';
import type { Machine, Personnel, Schedule, Day, Requirement } from '@/lib/types';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Loader2, Wand2, Wrench, HardHat, CircuitBoard, Trash2 } from 'lucide-react';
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
  milling: Wrench,
  safety: HardHat,
  'laser-op': CircuitBoard,
  assembly: Wrench,
  default: Wrench,
};

export default function Scheduler({ initialMachines, initialPersonnel, initialSchedule, initialRequirements }: SchedulerProps) {
  const [schedule, setSchedule] = useState<Schedule>(initialSchedule);
  const [requirements, setRequirements] = useState<Requirement[]>(initialRequirements);
  const [isAutoAssigning, setIsAutoAssigning] = useState(false);
  const { toast } = useToast();
  const firestore = useFirestore();

  const machines = initialMachines;
  const personnel = initialPersonnel;

  useEffect(() => {
    setSchedule(initialSchedule);
  }, [initialSchedule]);

  useEffect(() => {
    setRequirements(initialRequirements);
  }, [initialRequirements]);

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

  const unassignedPersonnel = useMemo(() => {
    const allAssignedIds = new Set<string>();
    if (schedule && schedule.assignments) {
      Object.values(schedule.assignments).forEach(personnelList => {
        personnelList.forEach(id => allAssignedIds.add(id));
      });
    }
    return (personnel || []).filter(p => p.isActive && !allAssignedIds.has(p.id));
  }, [personnel, schedule]);


  const handleDrop = useCallback(async (
    e: DragEvent<HTMLDivElement>,
    machineId: string | null,
    dayIndex: number | null
  ) => {
    e.preventDefault();
    const personId = e.dataTransfer.getData('personId');
    const source = JSON.parse(e.dataTransfer.getData('source'));
    
    if (!personId) return;

    const person = personnelMap[personId];
    if (!person || !person.isActive) {
      toast({ variant: 'destructive', title: 'Error', description: 'This person is inactive.' });
      return;
    }

    const newAssignments = JSON.parse(JSON.stringify(schedule.assignments));
    const sourceKey = `${source.machineId}-${source.dayIndex}`;
    
    if (source.machineId !== null && source.dayIndex !== null && newAssignments[sourceKey]) {
      newAssignments[sourceKey] = newAssignments[sourceKey].filter(id => id !== personId);
    }
    
    if (machineId !== null && dayIndex !== null) {
      const targetKey = `${machineId}-${dayIndex}`;
      const machine = machines.find(m => m.id === machineId);
      const requirement = requirementsMap[targetKey];

      if (!machine || !requirement) return;

      const hasRequiredSkills = requirement.requiredSkills.every(skill => person.skills.includes(skill));
      if (!hasRequiredSkills) {
        toast({ variant: 'destructive', title: 'Assignment Error', description: `${person.name} does not have the required skills for ${machine.name}.` });
        return;
      }

      const alreadyAssignedOnDay = Object.entries(newAssignments).some(([key, pIds]) => {
        const keyDay = parseInt(key.split('-').pop() || '-1', 10);
        return keyDay === dayIndex && pIds.includes(personId);
      });

      if (alreadyAssignedOnDay) {
        toast({ variant: 'destructive', title: 'Assignment Error', description: `${person.name} is already assigned on ${days[dayIndex]}.` });
        return;
      }
      
      if (!newAssignments[targetKey]) {
        newAssignments[targetKey] = [];
      }
      if (newAssignments[targetKey].length >= requirement.requiredHeadcount) {
        toast({ variant: 'destructive', title: 'Assignment Error', description: `${machine.name} is already at full capacity for ${days[dayIndex]}.` });
        return;
      }

      newAssignments[targetKey].push(personId);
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

  }, [schedule, personnelMap, machines, toast, firestore, requirementsMap]);

  const handleRequirementChange = useCallback((requirement: Requirement, newHeadcount: number) => {
    if (isNaN(newHeadcount) || newHeadcount < 0) return;
    
    const updatedRequirement = { ...requirement, requiredHeadcount: newHeadcount };
    
    setRequirements(prev => prev.map(r => r.id === requirement.id ? updatedRequirement : r));

    const reqRef = doc(firestore, 'requirements', requirement.id);
    setDoc(reqRef, { requiredHeadcount: newHeadcount }, { merge: true })
        .catch(serverError => {
            setRequirements(prev => prev.map(r => r.id === requirement.id ? requirement : r)); // revert
            const permissionError = new FirestorePermissionError({
                path: reqRef.path,
                operation: 'update',
                requestResourceData: { requiredHeadcount: newHeadcount },
            });
            errorEmitter.emit('permission-error', permissionError);
        });

  }, [firestore]);


  const handleAutoAssign = async () => {
    setIsAutoAssigning(true);
    
    const newAssignments = JSON.parse(JSON.stringify(schedule.assignments));
    const activePersonnel = (personnel || []).filter(p => p.isActive);

    days.forEach((day, dayIndex) => {
        let availablePersonnelIds = new Set(activePersonnel.map(p => p.id));

        Object.keys(newAssignments).forEach(key => {
            if (key.endsWith(`-${dayIndex}`)) {
                newAssignments[key].forEach((personId: string) => {
                    availablePersonnelIds.delete(personId);
                });
            }
        });

        machines.forEach(machine => {
            const assignmentKey = `${machine.id}-${dayIndex}`;
            const requirement = requirementsMap[assignmentKey];
            if (!requirement) return;

            if (!newAssignments[assignmentKey]) {
                newAssignments[assignmentKey] = [];
            }

            const needed = requirement.requiredHeadcount - newAssignments[assignmentKey].length;
            if (needed <= 0) return;

            const eligiblePersonnel = Array.from(availablePersonnelIds)
                .map(id => (personnel || []).find(p => p.id === id)!)
                .filter(Boolean)
                .filter(p => requirement.requiredSkills.every(skill => p.skills.includes(skill)));

            for (let i = 0; i < needed && eligiblePersonnel.length > 0; i++) {
                const personToAssign = eligiblePersonnel.shift();
                if (personToAssign) {
                    newAssignments[assignmentKey].push(personToAssign.id);
                    availablePersonnelIds.delete(personToAssign.id);
                }
            }
        });
    });

    const newSchedule = { ...schedule, assignments: newAssignments };
    const scheduleRef = doc(firestore, 'schedules', newSchedule.id);
    const writeData = { id: newSchedule.id, assignments: newAssignments };

    setDoc(scheduleRef, writeData, { merge: true })
      .then(() => {
        setSchedule(newSchedule);
        toast({ title: 'Auto-Assign Complete', description: 'Schedule has been filled automatically.' });
      })
      .catch((serverError) => {
        const permissionError = new FirestorePermissionError({
            path: scheduleRef.path,
            operation: 'update',
            requestResourceData: writeData,
        });
        errorEmitter.emit('permission-error', permissionError);
      })
      .finally(() => {
        setIsAutoAssigning(false);
      });
  };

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


  if (!personnel || !machines || !requirements) {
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
        personnel={unassignedPersonnel}
        personnelMap={personnelMap}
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
              <Button onClick={handleAutoAssign} disabled={isAutoAssigning}>
                {isAutoAssigning ? (
                  <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                ) : (
                  <Wand2 className="mr-2 h-4 w-4" />
                )}
                Auto-Assign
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
            personnel={personnel}
            onDrop={handleDrop}
            requirementsMap={requirementsMap}
            onRequirementChange={handleRequirementChange}
          />
        </div>
      </main>
    </div>
  );
}
