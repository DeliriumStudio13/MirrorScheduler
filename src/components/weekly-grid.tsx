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

    if (requirementsMap) {
        Object.values(requirementsMap).forEach(req => {
            if (req && typeof req.dayIndex === 'number' && req.dayIndex >= 0 && req.dayIndex < days.length) {
                totals[req.dayIndex].required += req.requiredHeadcount || 0;
            }
        });
    }

    if (schedule && schedule.assignments) {
        Object.entries(schedule.assignments).forEach(([assignmentKey, assignedIds]) => {
            const dayIndex = parseInt(assignmentKey.split('-').pop() || '-1', 10);

            if (!isNaN(dayIndex) && dayIndex >= 0 && dayIndex < days.length && Array.isArray(assignedIds)) {
                totals[dayIndex].assigned += assignedIds.length;
            }
        });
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
                 <div className='text-xs text-muted-foreground truncate'>{machine.description}</div>
                <div className='flex flex-wrap gap-1 mt-1'>
                    {(machine.requiredSkills || []).map(skill => {
                        const Icon = skillIcons[skill] || skillIcons.default;
                        return (
                        <Badge variant="secondary" key={skill} className="flex items-center gap-1">
                            <Icon className="h-3 w-3" />
                            {skill}
                        </Badge>
                        );
                    })}
                </div>
              </TableCell>
              {days.map((day, dayIndex) => {
                const assignmentKey = `${machine.id}-${dayIndex}`;
                const assignedIds = schedule.assignments[assignmentKey] || [];
                const requirement = requirementsMap[assignmentKey];
                const usedShiftsMap = new Map<string, number>();
                 if (schedule && schedule.assignments) {
                    Object.values(schedule.assignments).forEach(personnelList => {
                        personnelList.forEach(id => {
                        usedShiftsMap.set(id, (usedShiftsMap.get(id) || 0) + 1);
                        });
                    });
                }

                return (
                  <TableCell
                    key={`${machine.id}-${day}`}
                    className="align-top p-2"
                    onDrop={(e) => onDrop(e, machine.id, dayIndex)}
                    onDragOver={handleDragOver}
                  >
                    {requirement && (
                        <div className="text-muted-foreground flex items-center justify-start gap-2 mb-2 text-xs">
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
                    )}
                    <div className="space-y-1 min-h-[60px]">
                      {assignedIds.map(personId => {
                        const person = personnelMap[personId];
                        return person ? (
                          <PersonnelCard
                            key={personId}
                            person={person}
                            usedShifts={usedShiftsMap.get(personId) || 0}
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
