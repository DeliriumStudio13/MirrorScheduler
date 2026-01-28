
import type { Personnel, Machine, Requirement, Schedule, AutoAssignProfile, Crew } from './types';

export function runAutoAssigner(
    personnel: Personnel[],
    machines: Machine[],
    requirements: Requirement[],
    profile: AutoAssignProfile,
    crews: Crew[]
): Schedule['assignments'] {

    const assignments: Schedule['assignments'] = {};
    const personnelShiftsUsed: Record<string, number> = {};
    personnel.forEach(p => {
        personnelShiftsUsed[p.id] = 0;
    });

    const personnelAssignedOnDay: Record<number, Set<string>> = {
        0: new Set(), 1: new Set(), 2: new Set(), 3: new Set(), 4: new Set(),
    };

    const applyNoClopening = profile.restrictions.includes('no-clopening');
    const applyEvenDistribution = profile.restrictions.includes('distribute-shifts-evenly');
    const applyPreferCrews = profile.restrictions.includes('prefer-crews');

    const crewMap: Record<string, Crew> = {};
    if (applyPreferCrews) {
        crews.forEach(c => c.personnelIds.forEach(pId => crewMap[pId] = c));
    }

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

                let assignedInThisSlot = assignments[assignmentKey].filter(a => a.shiftIndex === shiftIndex).length;

                while (assignedInThisSlot < requiredCount) {
                    const candidates = personnel
                        .filter(p => {
                            // Basic checks
                            if (!p.isActive) return false;
                            if ((personnelShiftsUsed[p.id] || 0) >= p.shifts) return false;
                            
                            // A person can only work one shift per day.
                            if (personnelAssignedOnDay[dayIndex].has(p.id)) {
                                return false;
                            }
                            
                            // Skill check
                            const machineSkills = machine.requiredSkills || [];
                            const personSkills = p.skills || [];
                            const hasRequiredSkills = machineSkills.length === 0 || machineSkills.some(skill => personSkills.includes(skill));
                            if (!hasRequiredSkills) return false;
                            
                            // "No clopening" restriction check
                            if (applyNoClopening && dayIndex > 0 && shiftIndex === 1) {
                                // Check all machines for previous day's shift 2
                                const workedPrevNight = machines.some(m => {
                                    const prevDayAssignmentKey = `${m.id}-${dayIndex - 1}`;
                                    const prevDayAssignments = assignments[prevDayAssignmentKey] || [];
                                    return prevDayAssignments.some(a => a.personnelId === p.id && a.shiftIndex === 2);
                                });
                                if (workedPrevNight) return false;
                            }
                            return true; // Candidate is valid
                        })
                        .sort((a, b) => {
                             // New historical shift balancing logic
                            const balanceA = ((a.shiftCounts?.second || 0) + 1) / ((a.shiftCounts?.first || 0) + 1);
                            const balanceB = ((b.shiftCounts?.second || 0) + 1) / ((b.shiftCounts?.first || 0) + 1);

                            if (shiftIndex === 1) { // Assigning to a first shift
                                if (balanceA !== balanceB) {
                                    return balanceB - balanceA; // Prioritize person with higher ratio of second shifts
                                }
                            } else { // Assigning to a second shift
                                if (balanceA !== balanceB) {
                                    return balanceA - balanceB; // Prioritize person with lower ratio of second shifts
                                }
                            }

                            // Crew preference logic
                            if (applyPreferCrews) {
                                const crewA = crewMap[a.id];
                                const crewB = crewMap[b.id];

                                // Prioritize preferred machine
                                if (crewA?.preferredMachineId === machine.id && crewB?.preferredMachineId !== machine.id) return -1;
                                if (crewA?.preferredMachineId !== machine.id && crewB?.preferredMachineId === machine.id) return 1;

                                // Prioritize working with same crew members
                                const assignmentsInSlot = assignments[assignmentKey]?.filter(as => as.shiftIndex === shiftIndex) || [];
                                const isCrewAPresent = assignmentsInSlot.some(as => crewA?.personnelIds.includes(as.personnelId));
                                const isCrewBPresent = assignmentsInSlot.some(as => crewB?.personnelIds.includes(as.personnelId));
                                if (isCrewAPresent && !isCrewBPresent) return -1;
                                if (!isCrewAPresent && isCrewBPresent) return 1;
                            }
                            
                            // Even distribution logic
                            if (applyEvenDistribution) {
                                const shiftsA = personnelShiftsUsed[a.id] || 0;
                                const shiftsB = personnelShiftsUsed[b.id] || 0;
                                if (shiftsA !== shiftsB) {
                                    return shiftsA - shiftsB; // Prioritize person with fewer shifts
                                }
                            }
                            // Tie-breaker: prioritize person with more skills
                            return b.skills.length - a.skills.length;
                        });

                    const bestCandidate = candidates[0];
                    if (!bestCandidate) {
                        break; // No more available personnel for this slot
                    }
                    
                    // All checks passed, assign person
                    assignments[assignmentKey].push({ personnelId: bestCandidate.id, shiftIndex });
                    personnelShiftsUsed[bestCandidate.id]++;
                    personnelAssignedOnDay[dayIndex].add(bestCandidate.id);
                    assignedInThisSlot++;
                }
            };
            
            processShift(1, requirement.requiredHeadcounts.shift1);
            if (machine.hasTwoShifts) {
                processShift(2, requirement.requiredHeadcounts.shift2);
            }
        }
    }
    return assignments;
}
