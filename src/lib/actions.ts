'use server';

import { collection, doc, getDoc, getDocs, writeBatch } from 'firebase/firestore';
import { initializeFirebase } from '@/firebase/init';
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
    const { firestore } = initializeFirebase();
    const machinesRef = collection(firestore, 'machines');
    const machinesSnapshot = await getDocs(machinesRef);
    if (machinesSnapshot.empty) {
        const batch = writeBatch(firestore);
        MACHINES.forEach((machine, i) => {
            const newDocRef = doc(firestore, 'machines', `machine-${i + 1}`);
            batch.set(newDocRef, { ...machine, id: `machine-${i + 1}` });
        });
        const personnelRef = collection(firestore, 'personnel');
        PERSONNEL.forEach((person, i) => {
            const newDocRef = doc(firestore, 'personnel', `personnel-${i + 1}`);
            batch.set(newDocRef, { ...person, id: `personnel-${i + 1}` });
        });
        await batch.commit();
        console.log('Database seeded successfully.');
    }
}

export async function getMachines(): Promise<Machine[]> {
    const { firestore } = initializeFirebase();
    const machinesRef = collection(firestore, 'machines');
    const snapshot = await getDocs(machinesRef);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Machine));
}

export async function getPersonnel(): Promise<Personnel[]> {
    const { firestore } = initializeFirebase();
    const personnelRef = collection(firestore, 'personnel');
    const snapshot = await getDocs(personnelRef);
    return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() } as Personnel));
}

export async function getSchedule(weekId?: string): Promise<Schedule | null> {
    const { firestore } = initializeFirebase();
    const id = weekId || `week-${new Date().getFullYear()}-${new Date().getWeek()}`;
    const scheduleRef = doc(firestore, 'schedules', id);
    const docSnap = await getDoc(scheduleRef);

    if (docSnap.exists()) {
        return { id: docSnap.id, ...docSnap.data() } as Schedule;
    } else {
        return { id, assignments: {} };
    }
}
