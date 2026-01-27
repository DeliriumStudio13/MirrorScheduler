'use client';

import { collection, doc, getDocs, setDoc, Firestore } from 'firebase/firestore';
import { Machine, Personnel, Skill, Requirement } from './types';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';

const MACHINES: Omit<Machine, 'id' | 'description'>[] = [
    { name: 'CNC Mill' },
    { name: 'Laser Cutter' },
    { name: 'Assembly Line 1' },
];

const REQUIREMENT_DEFAULTS: { [key: string]: { requiredSkills: string[], headcount: number } } = {
    'CNC Mill': { requiredSkills: ['milling', 'safety'], headcount: 2 },
    'Laser Cutter': { requiredSkills: ['laser-op', 'safety'], headcount: 1 },
    'Assembly Line 1': { requiredSkills: ['assembly'], headcount: 3 },
};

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

            const seededMachines: Machine[] = [];

            // Seed Skills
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
            
            // Seed Machines
            MACHINES.forEach((machine, i) => {
                const machineId = `machine-${i + 1}`;
                const newDocRef = doc(firestore, 'machines', machineId);
                const data = { ...machine, id: machineId };
                seededMachines.push(data);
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

            // Seed Personnel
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
            
            // Seed Requirements
            seededMachines.forEach(machine => {
                const defaults = REQUIREMENT_DEFAULTS[machine.name];
                if (defaults) {
                    for (let i = 0; i < 5; i++) { // For Mon-Fri
                        const reqId = `req-${machine.id}-${i}`;
                        const reqRef = doc(firestore, 'requirements', reqId);
                        const reqData: Requirement = {
                            id: reqId,
                            machineId: machine.id,
                            dayIndex: i,
                            requiredHeadcount: defaults.headcount,
                            requiredSkills: defaults.requiredSkills
                        };
                        setDoc(reqRef, reqData).catch(serverError => {
                            const permissionError = new FirestorePermissionError({
                                path: reqRef.path,
                                operation: 'create',
                                requestResourceData: reqData,
                            });
                            errorEmitter.emit('permission-error', permissionError);
                        });
                    }
                }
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
