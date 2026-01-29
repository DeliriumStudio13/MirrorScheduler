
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
    const applySkillCoverage = profile.restrictions.includes('maximize-skill-coverage');
    const applyShiftBalancing = profile.restrictions.includes('balance-shift-types');

    const crewMap: Record<string, Crew> = {};
    if (applyPreferCrews) {
        crews.forEach(c => c.personnelIds.forEach(pId => crewMap[pId] = c));
    }

    for (let dayIndex = 0; dayIndex < 5; dayIndex++) {
        const sortedMachines = [...machines].sort((a, b) => (b.requiredSkills?.length || 0) - (a.requiredSkills?.length || 0));

        for (const machine of sortedMachines) {
            const requirement = requirements.find(r => r.machineId === machine.id && r.dayIndex === dayIndex);
            if (!requirement) continue;

            const processShift = (shiftIndex: 1 | 2, requiredCount: number) => {
                if (requiredCount === 0) return;

                const assignmentKey = `${machine.id}-${dayIndex}`;
                if (!assignments[assignmentKey]) {
                    assignments[assignmentKey] = [];
                }

                let assignedInThisSlot = assignments[assignmentKey].filter(a => a.shiftIndex === shiftIndex).length;
                const machineSkills = machine.requiredSkills || [];

                // Logic for multi-skill machines: ensure all skills are covered
                if (machineSkills.length > 1) {
                    const uncoveredSkills = new Set(machineSkills);
                    
                    // Account for skills from anyone already in the slot (e.g. from a previous run)
                     assignments[assignmentKey]
                        .filter(a => a.shiftIndex === shiftIndex)
                        .forEach(a => {
                            const p = personnel.find(p => p.id === a.personnelId);
                            (p?.skills || []).forEach(s => uncoveredSkills.delete(s));
                        });


                    while (assignedInThisSlot < requiredCount) {
                        const candidates = personnel
                            .filter(p => {
                                if (!p.isActive) return false;
                                if ((personnelShiftsUsed[p.id] || 0) >= p.shifts) return false;
                                if (personnelAssignedOnDay[dayIndex].has(p.id)) return false;
                                const personSkills = p.skills || [];
                                const hasAnyRequiredSkill = machineSkills.some(skill => personSkills.includes(skill));
                                if (!hasAnyRequiredSkill) return false;
                                
                                if (applyNoClopening && dayIndex > 0 && shiftIndex === 1) {
                                    const workedPrevNight = machines.some(m => (assignments[`${m.id}-${dayIndex - 1}`] || []).some(a => a.personnelId === p.id && a.shiftIndex === 2));
                                    if (workedPrevNight) return false;
                                }
                                return true;
                            })
                            .sort((a, b) => {
                                if (applySkillCoverage) {
                                    const aCovers = (a.skills || []).filter(s => uncoveredSkills.has(s)).length;
                                    const bCovers = (b.skills || []).filter(s => uncoveredSkills.has(s)).length;
                                    if (aCovers !== bCovers) return bCovers - aCovers;
                                }

                                if (applyShiftBalancing) {
                                    const balanceA = ((a.shiftCounts?.second || 0) + 1) / ((a.shiftCounts?.first || 0) + 1);
                                    const balanceB = ((b.shiftCounts?.second || 0) + 1) / ((b.shiftCounts?.first || 0) + 1);
                                    if (shiftIndex === 1 && balanceA !== balanceB) return balanceB - balanceA;
                                    if (shiftIndex === 2 && balanceA !== balanceB) return balanceA - balanceB;
                                }

                                if (applyPreferCrews) {
                                    const crewA = crewMap[a.id];
                                    const crewB = crewMap[b.id];
                                    if (crewA?.preferredMachineId === machine.id && crewB?.preferredMachineId !== machine.id) return -1;
                                    if (crewA?.preferredMachineId !== machine.id && crewB?.preferredMachineId === machine.id) return 1;
                                    const assignmentsInSlot = assignments[assignmentKey]?.filter(as => as.shiftIndex === shiftIndex) || [];
                                    const isCrewAPresent = assignmentsInSlot.some(as => crewA?.personnelIds.includes(as.personnelId));
                                    const isCrewBPresent = assignmentsInSlot.some(as => crewB?.personnelIds.includes(as.personnelId));
                                    if (isCrewAPresent && !isCrewBPresent) return -1;
                                    if (!isCrewAPresent && isCrewBPresent) return 1;
                                }

                                if (applyEvenDistribution) {
                                    const shiftsA = personnelShiftsUsed[a.id] || 0;
                                    const shiftsB = personnelShiftsUsed[b.id] || 0;
                                    if (shiftsA !== shiftsB) return shiftsA - shiftsB;
                                }
                                return (b.skills.length) - (a.skills.length);
                            });

                        const bestCandidate = candidates[0];
                        if (!bestCandidate) break;

                        assignments[assignmentKey].push({ personnelId: bestCandidate.id, shiftIndex });
                        personnelShiftsUsed[bestCandidate.id]++;
                        personnelAssignedOnDay[dayIndex].add(bestCandidate.id);
                        (bestCandidate.skills || []).forEach(s => uncoveredSkills.delete(s));
                        assignedInThisSlot++;
                    }
                } else {
                    // Logic for single or no skill requirement
                    while (assignedInThisSlot < requiredCount) {
                         const candidates = personnel
                            .filter(p => {
                                if (!p.isActive) return false;
                                if ((personnelShiftsUsed[p.id] || 0) >= p.shifts) return false;
                                if (personnelAssignedOnDay[dayIndex].has(p.id)) return false;
                                
                                const personSkills = p.skills || [];
                                const hasRequiredSkill = machineSkills.length === 0 || personSkills.includes(machineSkills[0]);
                                if (!hasRequiredSkill) return false;
                                
                                if (applyNoClopening && dayIndex > 0 && shiftIndex === 1) {
                                     const workedPrevNight = machines.some(m => (assignments[`${m.id}-${dayIndex - 1}`] || []).some(a => a.personnelId === p.id && a.shiftIndex === 2));
                                    if (workedPrevNight) return false;
                                }
                                return true;
                            })
                            .sort((a, b) => {
                                if (applyShiftBalancing) {
                                    const balanceA = ((a.shiftCounts?.second || 0) + 1) / ((a.shiftCounts?.first || 0) + 1);
                                    const balanceB = ((b.shiftCounts?.second || 0) + 1) / ((b.shiftCounts?.first || 0) + 1);
                                    if (shiftIndex === 1 && balanceA !== balanceB) return balanceB - balanceA;
                                    if (shiftIndex === 2 && balanceA !== balanceB) return balanceA - balanceB;
                                }

                                if (applyPreferCrews) {
                                    const crewA = crewMap[a.id];
                                    const crewB = crewMap[b.id];
                                    if (crewA?.preferredMachineId === machine.id && crewB?.preferredMachineId !== machine.id) return -1;
                                    if (crewA?.preferredMachineId !== machine.id && crewB?.preferredMachineId === machine.id) return 1;
                                    const assignmentsInSlot = assignments[assignmentKey]?.filter(as => as.shiftIndex === shiftIndex) || [];
                                    const isCrewAPresent = assignmentsInSlot.some(as => crewA?.personnelIds.includes(as.personnelId));
                                    const isCrewBPresent = assignmentsInSlot.some(as => crewB?.personnelIds.includes(as.personnelId));
                                    if (isCrewAPresent && !isCrewBPresent) return -1;
                                    if (!isCrewAPresent && isCrewBPresent) return 1;
                                }

                                if (applyEvenDistribution) {
                                    const shiftsA = personnelShiftsUsed[a.id] || 0;
                                    const shiftsB = personnelShiftsUsed[b.id] || 0;
                                    if (shiftsA !== shiftsB) return shiftsA - shiftsB;
                                }
                                return b.skills.length - a.skills.length;
                            });
                        
                        const bestCandidate = candidates[0];
                        if (!bestCandidate) break;

                        assignments[assignmentKey].push({ personnelId: bestCandidate.id, shiftIndex });
                        personnelShiftsUsed[bestCandidate.id]++;
                        personnelAssignedOnDay[dayIndex].add(bestCandidate.id);
                        assignedInThisSlot++;
                    }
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
