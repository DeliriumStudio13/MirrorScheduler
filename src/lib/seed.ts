'use client';

import { collection, doc, getDocs, setDoc, Firestore, query, where, writeBatch } from 'firebase/firestore';
import { Machine, Personnel, Skill, Requirement } from './types';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';

const MACHINES: Omit<Machine, 'id' | 'requiredSkills'>[] = [
    { name: 'CNC Mill', description: 'Precision milling machine' },
    { name: 'Laser Cutter', description: 'High-power laser for cutting materials' },
    { name: 'Assembly Line 1', description: 'Main assembly line for product finishing' },
];

const REQUIREMENT_DEFAULTS: { [key: string]: { requiredSkills: string[], headcount: number } } = {
    'CNC Mill': { requiredSkills: ['milling', 'safety'], headcount: 2 },
    'Laser Cutter': { requiredSkills: ['laser-op', 'safety'], headcount: 1 },
    'Assembly Line 1': { requiredSkills: ['assembly'], headcount: 3 },
};

const PERSONNEL: Omit<Personnel, 'id'>[] = [
    { name: 'John Doe', skills: ['milling', 'safety', 'assembly'], isActive: true, shifts: 5 },
    { name: 'Jane Smith', skills: ['laser-op', 'safety'], isActive: true, shifts: 5 },
    { name: 'Peter Jones', skills: ['assembly'], isActive: true, shifts: 5 },
    { name: 'Mary Williams', skills: ['milling', 'assembly'], isActive: false, shifts: 5 },
    { name: 'David Brown', skills: ['safety'], isActive: true, shifts: 5 },
    { name: 'Sarah Miller', skills: ['milling', 'laser-op', 'safety', 'assembly'], isActive: true, shifts: 5 },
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
            const batch = writeBatch(firestore);
            data.forEach((item, index) => {
                const id = `${idPrefix}-${(item[nameField] || String(index + 1)).replace(/ /g, '-').toLowerCase()}`;
                const newDocRef = doc(firestore, collectionName, id);
                const docData = { ...item, id };
                batch.set(newDocRef, docData);
            });
            await batch.commit();
        } else {
             // Check if existing documents have the new `shifts` property
             if (collectionName === 'personnel') {
                const batch = writeBatch(firestore);
                let needsUpdate = false;
                snapshot.docs.forEach(docSnap => {
                    const person = docSnap.data() as Personnel;
                    if (person.shifts === undefined) {
                        needsUpdate = true;
                        batch.update(docSnap.ref, { shifts: 5 });
                    }
                });
                if (needsUpdate) {
                    console.log('Updating existing personnel with default shifts...');
                    await batch.commit();
                }
            }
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
        const batch = writeBatch(firestore);

        if (machinesSnapshot.empty) {
            console.log('Seeding machines and requirements...');
            MACHINES.forEach((machine) => {
                const machineId = `machine-${machine.name.replace(/ /g, '-').toLowerCase()}`;
                const defaults = REQUIREMENT_DEFAULTS[machine.name] || { requiredSkills: [], headcount: 1 };
                
                const machineRef = doc(machinesRef, machineId);
                const machineData: Machine = { 
                    ...machine, 
                    id: machineId, 
                    requiredSkills: defaults.requiredSkills 
                };
                batch.set(machineRef, machineData);
                
                for (let dayIdx = 0; dayIdx < 5; dayIdx++) {
                    const reqId = `req-${machineId}-${dayIdx}`;
                    const reqRef = doc(firestore, 'requirements', reqId);
                    const reqData: Requirement = {
                        id: reqId, machineId: machineId, dayIndex: dayIdx,
                        requiredHeadcount: defaults.headcount,
                    };
                    batch.set(reqRef, reqData);
                }
            });
        } else {
            console.log('Checking for missing requirements for existing machines...');
            for (const machineDoc of machinesSnapshot.docs) {
                const machine = machineDoc.data() as Machine;
                
                if (!machine.requiredSkills) {
                    const defaults = REQUIREMENT_DEFAULTS[machine.name] || { requiredSkills: [], headcount: 1 };
                    batch.update(machineDoc.ref, { requiredSkills: defaults.requiredSkills });
                }

                const reqQuery = query(collection(firestore, 'requirements'), where('machineId', '==', machine.id));
                const reqSnapshot = await getDocs(reqQuery);
                
                if (reqSnapshot.docs.length < 5) { // Check if requirements are missing for any day
                    console.log(`Seeding missing requirements for: ${machine.name}`);
                    const defaults = REQUIREMENT_DEFAULTS[machine.name] || { requiredSkills: [], headcount: 1 };
                    const existingDays = new Set(reqSnapshot.docs.map(d => d.data().dayIndex));
                    for (let dayIdx = 0; dayIdx < 5; dayIdx++) {
                        if (!existingDays.has(dayIdx)) {
                            const reqId = `req-${machine.id}-${dayIdx}`;
                            const reqRef = doc(firestore, 'requirements', reqId);
                            const reqData: Requirement = {
                                id: reqId, machineId: machine.id, dayIndex: dayIdx,
                                requiredHeadcount: defaults.headcount,
                            };
                            batch.set(reqRef, reqData);
                        }
                    }
                }
            }
        }
        await batch.commit();

    } catch (e) {
        const path = (e as any)?.permissionError?.request?.path || '/machines';
        const operation = (e as any)?.permissionError?.request?.method || 'list';
        const permissionError = new FirestorePermissionError({ path, operation });
        errorEmitter.emit('permission-error', permissionError);
        console.error('Error seeding machines/requirements:', e);
    }
}
