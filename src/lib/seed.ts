'use client';

import { collection, doc, getDocs, setDoc, Firestore, query, where } from 'firebase/firestore';
import { Machine, Personnel, Skill, Requirement } from './types';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';

const MACHINES: Omit<Machine, 'id'>[] = [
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

async function seedCollection(firestore: Firestore, collectionName: string, data: any[], idPrefix: string, nameField: string = 'name') {
    const collectionRef = collection(firestore, collectionName);
    try {
        const snapshot = await getDocs(collectionRef);
        if (snapshot.empty) {
            console.log(`Seeding ${collectionName}...`);
            const promises = data.map((item, index) => {
                const id = `${idPrefix}-${(item[nameField] || String(index + 1)).replace(/ /g, '-').toLowerCase()}`;
                const newDocRef = doc(firestore, collectionName, id);
                const docData = { ...item, id };
                return setDoc(newDocRef, docData).catch(serverError => {
                    const permissionError = new FirestorePermissionError({
                        path: newDocRef.path, operation: 'create', requestResourceData: docData,
                    });
                    errorEmitter.emit('permission-error', permissionError);
                });
            });
            await Promise.all(promises);
        }
    } catch (e) {
        console.error(`Error seeding ${collectionName}:`, e);
        const permissionError = new FirestorePermissionError({ path: collectionRef.path, operation: 'list' });
        errorEmitter.emit('permission-error', permissionError);
    }
}


export async function seedDatabase(firestore: Firestore) {
    await seedCollection(firestore, 'skills', SKILLS, 'skill');
    await seedCollection(firestore, 'personnel', PERSONNEL, 'personnel');

    try {
        const machinesRef = collection(firestore, 'machines');
        const machinesSnapshot = await getDocs(machinesRef);

        if (machinesSnapshot.empty) {
            console.log('Seeding machines and requirements...');
            const machinePromises = MACHINES.map((machine, i) => {
                const machineId = `machine-${machine.name.replace(/ /g, '-').toLowerCase()}`;
                const newDocRef = doc(machinesRef, machineId);
                const machineData = { ...machine, id: machineId };
                
                const defaults = REQUIREMENT_DEFAULTS[machine.name];
                if (defaults) {
                    for (let dayIdx = 0; dayIdx < 5; dayIdx++) {
                        const reqId = `req-${machineId}-${dayIdx}`;
                        const reqRef = doc(firestore, 'requirements', reqId);
                        const reqData: Requirement = {
                            id: reqId, machineId: machineId, dayIndex: dayIdx,
                            requiredHeadcount: defaults.headcount, requiredSkills: defaults.requiredSkills,
                        };
                        setDoc(reqRef, reqData).catch(serverError => { /* ... */ });
                    }
                }
                return setDoc(newDocRef, machineData).catch(serverError => { /* ... */ });
            });
            await Promise.all(machinePromises);
        } else {
            console.log('Checking for missing requirements for existing machines...');
            for (const machineDoc of machinesSnapshot.docs) {
                const machine = machineDoc.data() as Machine;
                const reqQuery = query(collection(firestore, 'requirements'), where('machineId', '==', machine.id));
                const reqSnapshot = await getDocs(reqQuery);
                
                if (reqSnapshot.empty) {
                    console.log(`Seeding requirements for: ${machine.name}`);
                    const defaults = REQUIREMENT_DEFAULTS[machine.name] || { requiredSkills: [], headcount: 1 };
                    const requirementPromises = [];
                    for (let dayIdx = 0; dayIdx < 5; dayIdx++) {
                        const reqId = `req-${machine.id}-${dayIdx}`;
                        const reqRef = doc(firestore, 'requirements', reqId);
                        const reqData: Requirement = {
                            id: reqId, machineId: machine.id, dayIndex: dayIdx,
                            requiredHeadcount: defaults.headcount, requiredSkills: defaults.requiredSkills,
                        };
                        requirementPromises.push(setDoc(reqRef, reqData).catch(serverError => { /* ... */ }));
                    }
                    await Promise.all(requirementPromises);
                }
            }
        }
    } catch (e) {
        const path = (e as any)?.permissionError?.request?.path || '/machines';
        const operation = (e as any)?.permissionError?.request?.method || 'list';
        const permissionError = new FirestorePermissionError({ path, operation });
        errorEmitter.emit('permission-error', permissionError);
        console.error('Error seeding machines/requirements:', e);
    }
}
