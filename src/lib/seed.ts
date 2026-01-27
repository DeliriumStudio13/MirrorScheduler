'use client';

import { collection, doc, getDocs, setDoc, Firestore } from 'firebase/firestore';
import { Machine, Personnel, Skill } from './types';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';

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

const SKILLS: Omit<Skill, 'id'>[] = [
    { name: 'milling' },
    { name: 'safety' },
    { name: 'laser-op' },
    { name: 'assembly' },
];

export async function seedDatabase(firestore: Firestore) {
    const machinesRef = collection(firestore, 'machines');
    
    try {
        const machinesSnapshot = await getDocs(machinesRef);
        if (machinesSnapshot.empty) {
            console.log('Seeding database...');

            SKILLS.forEach((skill) => {
                const skillId = `skill-${skill.name.replace(/ /g, '-').toLowerCase()}`;
                const newDocRef = doc(firestore, 'skills', skillId);
                const data = { ...skill, id: skillId };
                setDoc(newDocRef, data)
                    .catch(serverError => {
                        const permissionError = new FirestorePermissionError({
                            path: newDocRef.path,
                            operation: 'create',
                            requestResourceData: data,
                        });
                        errorEmitter.emit('permission-error', permissionError);
                    });
            });
            
            MACHINES.forEach((machine, i) => {
                const machineId = `machine-${i + 1}`;
                const newDocRef = doc(firestore, 'machines', machineId);
                const data = { ...machine, id: machineId };
                setDoc(newDocRef, data)
                    .catch(serverError => {
                        const permissionError = new FirestorePermissionError({
                            path: newDocRef.path,
                            operation: 'create',
                            requestResourceData: data,
                        });
                        errorEmitter.emit('permission-error', permissionError);
                    });
            });

            PERSONNEL.forEach((person, i) => {
                const personId = `personnel-${i + 1}`;
                const newDocRef = doc(firestore, 'personnel', personId);
                const data = { ...person, id: personId };
                setDoc(newDocRef, data)
                    .catch(serverError => {
                        const permissionError = new FirestorePermissionError({
                            path: newDocRef.path,
                            operation: 'create',
                            requestResourceData: data,
                        });
                        errorEmitter.emit('permission-error', permissionError);
                    });
            });
            console.log('Database seeding initiated.');
        }
    } catch (serverError: any) {
        const permissionError = new FirestorePermissionError({
            path: machinesRef.path,
            operation: 'list',
        });
        errorEmitter.emit('permission-error', permissionError);
    }
}
