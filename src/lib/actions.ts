'use server';

import { collection, doc, getDoc, getDocs, writeBatch, setDoc } from 'firebase/firestore';
import { getFirebaseInstances } from './firebase-config';
import { Machine, Personnel, Schedule } from './types';

// Seed Data
const MACHINES: Omit<Machine, 'id'>[] = [
    { name: 'CNC Mill', requiredSkills: ['milling', 'safety'], headcount: 2 },
    { name: 'Laser Cutter', requiredSkills: ['laser-op', 'safety'], headcount: 1 },
    { name: 'Assembly Line 1', requiredSkills: ['assembly'], headcount: 3 },
];

const PERSONNEL: Omit<Personnel, 'id'>[] = [
    { name: 'John Doe', skills: ['milling', 'safety', 'assembly'], isActive: true },
    { name: 'Jane Smith', skills: ['laser-op', 'safety'], isActive: true },
    { name: 'Peter Jones', skills: ['assembly'], isActive: true },
    { name: 'Mary Williams', skills: ['milling', 'assembly'], isActive: false },
    { name: 'David Brown', skills: ['safety'], isActive: true },
    { name: 'Sarah Miller', skills: ['milling', 'laser-op', 'safety', 'assembly'], isActive: true },
];

export async function seedDatabase() {
    const { db } = getFirebaseInstances();
    const machinesRef = collection(db, 'machines');
    const machinesSnapshot = await getDocs(machinesRef);
    if (machinesSnapshot.empty) {
        const batch = writeBatch(db);
        MACHINES.forEach((machine, i) => {
            const newDocRef = doc(db, 'machines', `machine-${i + 1}`);
            batch.set(newDocRef, machine);
        });
        const personnelRef = collection(db, 'personnel');
        PERSONNEL.forEach((person, i) => {
            const newDocRef = doc(db, 'personnel', `personnel-${i + 1}`);
            batch.set(newDocRef, person);
        });
        await batch.commit();
        console.log('Database seeded successfully.');
    }
}

export async function getMachines(): Promise<Machine[]> {
    const { db } = getFirebaseInstances();
    const machinesRef = collection(db, 'machines');
    const snapshot = await getDocs(machinesRef);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Machine));
}

export async function getPersonnel(): Promise<Personnel[]> {
    const { db } = getFirebaseInstances();
    const personnelRef = collection(db, 'personnel');
    const snapshot = await getDocs(personnelRef);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Personnel));
}

export async function getSchedule(weekId?: string): Promise<Schedule | null> {
    const { db } = getFirebaseInstances();
    const id = weekId || `week-${new Date().getFullYear()}-${new Date().getWeek()}`;
    const scheduleRef = doc(db, 'schedules', id);
    const docSnap = await getDoc(scheduleRef);

    if (docSnap.exists()) {
        return { id: docSnap.id, ...docSnap.data() } as Schedule;
    } else {
        return { id, assignments: {} };
    }
}

export async function updateAssignment(schedule: Schedule) {
    const { db } = getFirebaseInstances();
    const scheduleRef = doc(db, 'schedules', schedule.id);
    await setDoc(scheduleRef, { assignments: schedule.assignments }, { merge: true });
}

export async function autoAssign(machines: Machine[], allPersonnel: Personnel[], currentSchedule: Schedule): Promise<Schedule> {
    const { db } = getFirebaseInstances();
    const days = [0, 1, 2, 3, 4]; // Mon-Fri
    const newAssignments = JSON.parse(JSON.stringify(currentSchedule.assignments));
    const activePersonnel = allPersonnel.filter(p => p.isActive);

    days.forEach(dayIndex => {
        let availablePersonnelIds = new Set(activePersonnel.map(p => p.id));

        // Remove personnel already assigned on this day
        Object.keys(newAssignments).forEach(key => {
            if (key.endsWith(`-${dayIndex}`)) {
                newAssignments[key].forEach((personId: string) => {
                    availablePersonnelIds.delete(personId);
                });
            }
        });

        machines.forEach(machine => {
            const assignmentKey = `${machine.id}-${dayIndex}`;
            if (!newAssignments[assignmentKey]) {
                newAssignments[assignmentKey] = [];
            }

            const needed = machine.headcount - newAssignments[assignmentKey].length;
            if (needed <= 0) return;

            const eligiblePersonnel = Array.from(availablePersonnelIds)
                .map(id => allPersonnel.find(p => p.id === id)!)
                .filter(p => machine.requiredSkills.every(skill => p.skills.includes(skill)));

            for (let i = 0; i < needed && eligiblePersonnel.length > 0; i++) {
                const personToAssign = eligiblePersonnel.shift();
                if (personToAssign) {
                    newAssignments[assignmentKey].push(personToAssign.id);
                    availablePersonnelIds.delete(personToAssign.id);
                }
            }
        });
    });

    const newSchedule = { ...currentSchedule, assignments: newAssignments };
    await updateAssignment(newSchedule);
    return newSchedule;
}

// Helper on server
declare global {
    interface Date {
        getWeek(): number;
    }
}

Date.prototype.getWeek = function () {
  const date = new Date(this.getTime());
  date.setHours(0, 0, 0, 0);
  date.setDate(date.getDate() + 3 - (date.getDay() + 6) % 7);
  const week1 = new Date(date.getFullYear(), 0, 4);
  return 1 + Math.round(((date.getTime() - week1.getTime()) / 86400000 - 3 + (week1.getDay() + 6) % 7) / 7);
};
