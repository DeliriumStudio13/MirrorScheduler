"use client";

import { useState, useMemo, useCallback, DragEvent } from 'react';
import type { Machine, Personnel, Schedule, Day } from '@/lib/types';
import { autoAssign, updateAssignment } from '@/lib/actions';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Loader2, Wand2, Wrench, HardHat, CircuitBoard, CheckCircle, XCircle } from 'lucide-react';
import AppHeader from '@/components/header';
import PersonnelPool from './personnel-pool';
import WeeklyGrid from './weekly-grid';

const days: Day[] = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'];

interface SchedulerProps {
  initialMachines: Machine[];
  initialPersonnel: Personnel[];
  initialSchedule: Schedule | null;
}

const skillIcons: { [key: string]: React.ElementType } = {
  milling: Wrench,
  safety: HardHat,
  'laser-op': CircuitBoard,
  assembly: Wrench,
  default: Wrench,
};

export default function Scheduler({ initialMachines, initialPersonnel, initialSchedule }: SchedulerProps) {
  const [personnel] = useState<Personnel[]>(initialPersonnel);
  const [machines] = useState<Machine[]>(initialMachines);
  const [schedule, setSchedule] = useState<Schedule>(
    initialSchedule || { id: `week-${new Date().getFullYear()}-${new Date().getWeek()}`, assignments: {} }
  );
  const [isAutoAssigning, setIsAutoAssigning] = useState(false);
  const { toast } = useToast();

  const personnelMap = useMemo(() => {
    return personnel.reduce((acc, p) => {
      acc[p.id] = p;
      return acc;
    }, {} as Record<string, Personnel>);
  }, [personnel]);

  const assignedPersonnelIds = useMemo(() => {
    const assignedIds = new Set<string>();
    Object.values(schedule.assignments).forEach(personnelList => {
      personnelList.forEach(id => assignedIds.add(id));
    });
    return assignedIds;
  }, [schedule]);

  const unassignedPersonnel = useMemo(() => {
    const dailyAssigned = new Set();
    Object.entries(schedule.assignments).forEach(([key, pIds]) => {
      pIds.forEach(pId => dailyAssigned.add(`${pId}-${key.split('-')[1]}`));
    });

    return personnel.filter(p => {
        for(let i=0; i<days.length; i++) {
            if(!dailyAssigned.has(`${p.id}-${i}`)) return true;
        }
        return false;
    }).filter(p => p.isActive);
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

    const newAssignments = { ...schedule.assignments };
    const sourceKey = `${source.machineId}-${source.dayIndex}`;
    
    // Remove from source
    if (source.machineId && source.dayIndex !== null && newAssignments[sourceKey]) {
      newAssignments[sourceKey] = newAssignments[sourceKey].filter(id => id !== personId);
    }
    
    // Add to target
    if (machineId && dayIndex !== null) {
      const targetKey = `${machineId}-${dayIndex}`;
      const machine = machines.find(m => m.id === machineId);
      if (!machine) return;

      const hasRequiredSkills = machine.requiredSkills.every(skill => person.skills.includes(skill));
      if (!hasRequiredSkills) {
        toast({ variant: 'destructive', title: 'Assignment Error', description: `${person.name} does not have the required skills for ${machine.name}.` });
        return;
      }

      const alreadyAssignedOnDay = Object.entries(newAssignments).some(([key, pIds]) => {
        const keyDay = key.split('-')[2];
        return keyDay === String(dayIndex) && pIds.includes(personId);
      });
      if (alreadyAssignedOnDay) {
        toast({ variant: 'destructive', title: 'Assignment Error', description: `${person.name} is already assigned on ${days[dayIndex]}.` });
        return;
      }
      
      if (!newAssignments[targetKey]) newAssignments[targetKey] = [];
      if (newAssignments[targetKey].length >= machine.headcount) {
        toast({ variant: 'destructive', title: 'Assignment Error', description: `${machine.name} is already at full capacity for ${days[dayIndex]}.` });
        return;
      }

      newAssignments[targetKey].push(personId);
    }

    const newSchedule = { ...schedule, assignments: newAssignments };
    setSchedule(newSchedule);

    try {
      await updateAssignment(newSchedule);
      toast({ title: 'Schedule Updated', description: 'Changes have been saved.' });
    } catch (error) {
      toast({ variant: 'destructive', title: 'Save Error', description: 'Failed to save changes.' });
      // Revert UI change
      setSchedule(schedule);
    }
  }, [schedule, personnelMap, machines, toast]);

  const handleAutoAssign = async () => {
    setIsAutoAssigning(true);
    try {
      const newSchedule = await autoAssign(machines, personnel, schedule);
      if (newSchedule) {
        setSchedule(newSchedule);
        toast({ title: 'Auto-Assign Complete', description: 'Schedule has been filled automatically.' });
      }
    } catch (error) {
      toast({ variant: 'destructive', title: 'Auto-Assign Failed', description: 'Could not complete auto-assignment.' });
    } finally {
      setIsAutoAssigning(false);
    }
  };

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
            <Button onClick={handleAutoAssign} disabled={isAutoAssigning}>
              {isAutoAssigning ? (
                <Loader2 className="mr-2 h-4 w-4 animate-spin" />
              ) : (
                <Wand2 className="mr-2 h-4 w-4" />
              )}
              Auto-Assign
            </Button>
          </div>
          <WeeklyGrid
            machines={machines}
            days={days}
            schedule={schedule}
            personnelMap={personnelMap}
            skillIcons={skillIcons}
            onDrop={handleDrop}
          />
        </div>
      </main>
    </div>
  );
}

// Helper to get week number
Date.prototype.getWeek = function () {
  const date = new Date(this.getTime());
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + 3 - (date.getDay() + 6) % 7);
  const week1 = new Date(date.getFullYear(), 0, 4);
  return 1 + Math.round(((date.getTime() - week1.getTime()) / 86400000 - 3 + (week1.getDay() + 6) % 7) / 7);
};
