import type { Machine, Personnel, Schedule, Day, Requirement } from '@/lib/types';
import { DragEvent, useMemo } from 'react';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import PersonnelCard from './personnel-card';
import { Input } from './ui/input';

interface WeeklyGridProps {
  machines: Machine[];
  days: Day[];
  schedule: Schedule;
  personnelMap: Record<string, Personnel>;
  skillIcons: { [key: string]: React.ElementType };
  personnel: Personnel[];
  onDrop: (e: DragEvent<HTMLDivElement>, machineId: string | null, dayIndex: number | null) => void;
  requirementsMap: Record<string, Requirement>;
  onRequirementChange: (requirement: Requirement, newHeadcount: number) => void;
}

const handleDragOver = (e: DragEvent<HTMLDivElement>) => {
  e.preventDefault();
  e.dataTransfer.dropEffect = 'move';
};

export default function WeeklyGrid({ machines, days, schedule, personnelMap, skillIcons, onDrop, requirementsMap, onRequirementChange }: WeeklyGridProps) {
  
  const dailyTotals = useMemo(() => {
    const totals = Array.from({ length: days.length }, () => ({ assigned: 0, required: 0 }));

    // Calculate required totals from the requirementsMap
    if (requirementsMap) {
        Object.values(requirementsMap).forEach(req => {
            if (req && typeof req.dayIndex === 'number' && req.dayIndex >= 0 && req.dayIndex < days.length) {
                totals[req.dayIndex].required += req.requiredHeadcount || 0;
            }
        });
    }

    // Calculate assigned totals from the schedule's actual assignments
    if (schedule && schedule.assignments) {
        for (const assignmentKey in schedule.assignments) {
            // Ensure the key belongs to the object itself
            if (Object.prototype.hasOwnProperty.call(schedule.assignments, assignmentKey)) {
                const assignedIds = schedule.assignments[assignmentKey];
                const parts = assignmentKey.split('-');
                const dayIndexStr = parts.pop();
                
                if (dayIndexStr) {
                    const dayIndex = parseInt(dayIndexStr, 10);
                    // Check if dayIndex is valid and we have an array of assignments
                    if (!isNaN(dayIndex) && dayIndex >= 0 && dayIndex < days.length && Array.isArray(assignedIds)) {
                        totals[dayIndex].assigned += assignedIds.length;
                    }
                }
            }
        }
    }

    return totals;
  }, [schedule, requirementsMap, days]);


  return (
    <div className="rounded-lg border overflow-hidden">
      <Table className="w-full table-fixed">
        <TableHeader>
          <TableRow>
            <TableHead className="w-[250px]">Machine</TableHead>
            {days.map((day, dayIndex) => {
                const total = dailyTotals[dayIndex] || { assigned: 0, required: 0 };
                return (
                    <TableHead key={day} className="text-center">
                        <div>{day}</div>
                        <div className="text-xs font-normal text-muted-foreground">
                            {total.assigned} / {total.required}
                        </div>
                    </TableHead>
                );
            })}
          </TableRow>
        </TableHeader>
        <TableBody>
          {machines.map(machine => (
            <TableRow key={machine.id}>
              <TableCell className="font-medium align-top p-2 space-y-2">
                <div className="font-bold truncate">{machine.name}</div>
                <div className='space-y-1 text-xs'>
                {days.map((day, dayIndex) => {
                    const requirement = requirementsMap[`${machine.id}-${dayIndex}`];
                    if (requirement) {
                      return (
                        <div key={dayIndex} className="text-muted-foreground flex items-center justify-between gap-2">
                            <span className='font-semibold'>{day}:</span>
                            <div className='flex items-center gap-2'>
                              <span>Required:</span>
                              <Input
                                  type="number"
                                  defaultValue={requirement.requiredHeadcount}
                                  onBlur={(e) => {
                                      const val = parseInt(e.target.value, 10);
                                      if(requirement.requiredHeadcount !== val && !isNaN(val)) {
                                        onRequirementChange(requirement, val);
                                      }
                                  }}
                                  min={0}
                                  className="w-12 h-6 text-xs p-1"
                              />
                            </div>
                        </div>
                      )
                    }
                    return null;
                })}
                </div>
              </TableCell>
              {days.map((day, dayIndex) => {
                const assignmentKey = `${machine.id}-${dayIndex}`;
                const assignedIds = schedule.assignments[assignmentKey] || [];
                const requirement = requirementsMap[assignmentKey];
                return (
                  <TableCell
                    key={`${machine.id}-${day}`}
                    className="align-top p-2"
                    onDrop={(e) => onDrop(e, machine.id, dayIndex)}
                    onDragOver={handleDragOver}
                  >
                    {requirement && (
                        <div className='flex items-center gap-2 mb-2'>
                           <div className="flex flex-wrap gap-1">
                                {requirement.requiredSkills.map(skill => {
                                    const Icon = skillIcons[skill] || skillIcons.default;
                                    return (
                                    <Badge variant="secondary" key={skill} className="flex items-center gap-1">
                                        <Icon className="h-3 w-3" />
                                        {skill}
                                    </Badge>
                                    );
                                })}
                            </div>
                        </div>
                    )}
                    <div className="space-y-1 min-h-[60px]">
                      {assignedIds.map(personId => {
                        const person = personnelMap[personId];
                        return person ? (
                          <PersonnelCard
                            key={personId}
                            person={person}
                            skillIcons={skillIcons}
                            source={{ machineId: machine.id, dayIndex }}
                            size="small"
                          />
                        ) : null;
                      })}
                    </div>
                  </TableCell>
                );
              })}
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </div>
  );
}
