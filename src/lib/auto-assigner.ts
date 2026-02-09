
import type { Personnel, Machine, Requirement, Schedule, AutoAssignProfile, Crew, Restriction } from './types';

// Define a type for the sorting context to make it cleaner
type SortContext = {
    machine: Machine;
    shiftIndex: 1 | 2;
    dayIndex: number;
    assignments: Schedule['assignments'];
    personnelShiftsUsed: Record<string, number>;
    crewMap: Record<string, Crew>;
    uncoveredSkills?: Set<string>;
};

function getCrewScore(person: Personnel, context: SortContext): number {
    const crew = context.crewMap[person.id];
    if (!crew) {
        return 0; // Not in a crew
    }

    // Highest priority: a crewmate is already on this shift. This encourages grouping.
    const assignmentKey = `${context.machine.id}-${context.dayIndex}`;
    const assignmentsInSlot = context.assignments[assignmentKey]?.filter(as => as.shiftIndex === context.shiftIndex) || [];
    if (assignmentsInSlot.some(as => crew.personnelIds.includes(as.personnelId))) {
        return 200; // Very high score for joining a crewmate
    }

    // Check for machine preference
    if (crew.preferredMachineId) {
        if (crew.preferredMachineId === context.machine.id) {
            return 100; // High score for being on the preferred machine
        } else {
            // This person is in a crew, but their preference is for a different machine.
            // Give them a negative score to deprioritize them for this slot.
            return -100; 
        }
    }

    // If in a crew but with no specific preferred machine, give a small bonus.
    return 10;
}


function sortCandidates(
    candidates: Personnel[],
    prioritizedRestrictions: Restriction[],
    context: SortContext
): Personnel[] {
    return candidates.sort((a, b) => {
        for (const restriction of prioritizedRestrictions) {
            let sortValue = 0;

            switch (restriction) {
                case 'prefer-crews':
                    const scoreA = getCrewScore(a, context);
                    const scoreB = getCrewScore(b, context);
                    if (scoreA !== scoreB) {
                        sortValue = scoreB - scoreA; // Higher score comes first
                    }
                    break;

                case 'maximize-skill-coverage':
                    if (context.uncoveredSkills) {
                        const aCovers = (a.skills || []).filter(s => context.uncoveredSkills!.has(s)).length;
                        const bCovers = (b.skills || []).filter(s => context.uncoveredSkills!.has(s)).length;
                        if (aCovers !== bCovers) sortValue = bCovers - aCovers;
                    }
                    break;

                case 'balance-shift-types':
                    const year = new Date().getFullYear().toString();
                    const yearCountsA = a.shiftCounts?.[year] || { first: 0, second: 0 };
                    const yearCountsB = b.shiftCounts?.[year] || { first: 0, second: 0 };

                    const balanceA = (yearCountsA.second + 1) / (yearCountsA.first + 1);
                    const balanceB = (yearCountsB.second + 1) / (yearCountsB.first + 1);
                    if (context.shiftIndex === 1 && balanceA !== balanceB) sortValue = balanceB - balanceA; // Prioritize those who worked more 2nd shifts
                    if (context.shiftIndex === 2 && balanceA !== balanceB) sortValue = balanceA - balanceB; // Prioritize those who worked more 1st shifts
                    break;
                
                case 'distribute-shifts-evenly':
                    const shiftsA = context.personnelShiftsUsed[a.id] || 0;
                    const shiftsB = context.personnelShiftsUsed[b.id] || 0;
                    if (shiftsA !== shiftsB) sortValue = shiftsA - shiftsB;
                    break;
            }

            if (sortValue !== 0) return sortValue;
        }

        // Fallback sort: more skilled people first
        return (b.skills.length) - (a.skills.length);
    });
}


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

    const crewMap: Record<string, Crew> = {};
    crews.forEach(c => c.personnelIds.forEach(pId => crewMap[pId] = c));
    
    // Extract filtering restrictions vs sorting restrictions
    const filterRestrictions = profile.restrictions.filter(r => r === 'no-clopening');
    const sortRestrictions = profile.restrictions.filter(r => r !== 'no-clopening');


    for (let dayIndex = 0; dayIndex < 5; dayIndex++) {
        // Sort machines to prioritize those preferred by crews if the restriction is active.
        const crewPreferredMachineIds = new Set(crews.map(c => c.preferredMachineId).filter(Boolean));
        
        const sortedMachines = [...machines].sort((a, b) => {
            if (sortRestrictions.includes('prefer-crews')) {
                const aIsPreferred = crewPreferredMachineIds.has(a.id);
                const bIsPreferred = crewPreferredMachineIds.has(b.id);
                if (aIsPreferred && !bIsPreferred) return -1; // a comes first
                if (!aIsPreferred && bIsPreferred) return 1;  // b comes first
            }
        
            // As a tie-breaker, or if 'prefer-crews' is not active, sort by skill count (hardest to fill first)
            return (b.requiredSkills?.length || 0) - (a.requiredSkills?.length || 0);
        });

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

                const uncoveredSkills = new Set(machineSkills);
                assignments[assignmentKey]
                    .filter(a => a.shiftIndex === shiftIndex)
                    .forEach(a => {
                        const p = personnel.find(p => p.id === a.personnelId);
                        (p?.skills || []).forEach(s => uncoveredSkills.delete(s));
                    });

                while (assignedInThisSlot < requiredCount) {
                    let candidates = personnel.filter(p => {
                        // Hard constraints
                        if (!p.isActive) return false;
                        if ((personnelShiftsUsed[p.id] || 0) >= p.shifts) return false;
                        if (personnelAssignedOnDay[dayIndex].has(p.id)) return false;
                        if (machineSkills.length > 0 && !machineSkills.some(skill => (p.skills || []).includes(skill))) return false;

                        // "no-clopening" filter
                        if (filterRestrictions.includes('no-clopening') && dayIndex > 0 && shiftIndex === 1) {
                            const workedPrevNight = machines.some(m => (assignments[`${m.id}-${dayIndex - 1}`] || []).some(a => a.personnelId === p.id && a.shiftIndex === 2));
                            if (workedPrevNight) return false;
                        }
                        return true;
                    });
                    
                    const sortContext: SortContext = {
                        machine,
                        shiftIndex,
                        dayIndex,
                        assignments,
                        personnelShiftsUsed,
                        crewMap,
                        uncoveredSkills: machineSkills.length > 1 ? uncoveredSkills : undefined,
                    };

                    const sortedCandidates = sortCandidates(candidates, sortRestrictions, sortContext);

                    const bestCandidate = sortedCandidates[0];
                    if (!bestCandidate) break; // No one else can be assigned

                    assignments[assignmentKey].push({ personnelId: bestCandidate.id, shiftIndex });
                    personnelShiftsUsed[bestCandidate.id]++;
                    personnelAssignedOnDay[dayIndex].add(bestCandidate.id);
                    (bestCandidate.skills || []).forEach(s => uncoveredSkills.delete(s));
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
