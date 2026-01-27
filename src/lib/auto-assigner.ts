import type { Personnel, Machine, Requirement, Schedule, AutoAssignProfile, Assignment } from './types';

export function runAutoAssigner(
    personnel: Personnel[],
    machines: Machine[],
    requirements: Requirement[],
    profile: AutoAssignProfile
): Schedule['assignments'] {

    const assignments: Schedule['assignments'] = {};
    const personnelShiftsUsed: Record<string, number> = {};
    personnel.forEach(p => {
        personnelShiftsUsed[p.id] = 0;
    });

    const personnelAssignedOnDay: Record<number, Set<string>> = {
        0: new Set(),
        1: new Set(),
        2: new Set(),
        3: new Set(),
        4: new Set(),
    };

    const applyNoClopening = profile.restrictions.includes('no-clopening');

    // Sort personnel to prioritize those with more skills, could be a simple tie-breaker
    const sortedPersonnel = [...personnel].sort((a, b) => b.skills.length - a.skills.length);

    for (let dayIndex = 0; dayIndex < 5; dayIndex++) {
        for (const machine of machines) {
            const reqKey = `${machine.id}-${dayIndex}`;
            const requirement = requirements.find(r => r.id === reqKey);
            if (!requirement) continue;

            const processShift = (shiftIndex: 1 | 2, requiredCount: number) => {
                if (requiredCount === 0) return;

                const assignmentKey = `${machine.id}-${dayIndex}`;
                if (!assignments[assignmentKey]) {
                    assignments[assignmentKey] = [];
                }

                let assignedCount = assignments[assignmentKey].filter(a => a.shiftIndex === shiftIndex).length;

                for (const person of sortedPersonnel) {
                    if (assignedCount >= requiredCount) break;

                    // Basic checks
                    if (!person.isActive) continue;
                    if ((personnelShiftsUsed[person.id] || 0) >= person.shifts) continue;
                    if (personnelAssignedOnDay[dayIndex].has(person.id)) continue;
                    
                    // Skill check
                    const hasRequiredSkills = (machine.requiredSkills || []).every(skill => person.skills.includes(skill));
                    if (!hasRequiredSkills) continue;

                    // "No clopening" restriction check
                    if (applyNoClopening && dayIndex > 0 && shiftIndex === 1) {
                        const prevDayAssignmentKey = `${machine.id}-${dayIndex - 1}`;
                        const prevDayAssignments = assignments[prevDayAssignmentKey] || [];
                        const workedPrevNight = prevDayAssignments.some(a => a.personnelId === person.id && a.shiftIndex === 2);
                        if (workedPrevNight) continue; // Skip this person
                    }
                    
                    // All checks passed, assign person
                    assignments[assignmentKey].push({ personnelId: person.id, shiftIndex });
                    personnelShiftsUsed[person.id]++;
                    personnelAssignedOnDay[dayIndex].add(person.id);
                    assignedCount++;
                }
            };
            
            // Process shifts, respecting machine's shift model
            processShift(1, requirement.requiredHeadcounts.shift1);
            if (machine.hasTwoShifts) {
                processShift(2, requirement.requiredHeadcounts.shift2);
            }
        }
    }

    return assignments;
}
