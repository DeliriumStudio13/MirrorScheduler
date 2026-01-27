'use server';

import { collection, doc, getDocs, writeBatch } from 'firebase/firestore';
import { initializeFirebase } from '@/firebase/init';
import { Machine, Personnel } from './types';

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
