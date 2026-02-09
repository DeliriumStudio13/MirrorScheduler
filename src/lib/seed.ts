
'use client';

import { collection, doc, getDocs, setDoc, Firestore, query, where, writeBatch, getDoc, deleteField } from 'firebase/firestore';
import { Machine, Personnel, Skill, Requirement, AutoAssignProfile } from './types';
import { errorEmitter } from '@/firebase/error-emitter';
import { FirestorePermissionError } from '@/firebase/errors';

const MACHINES: Omit<Machine, 'id' | 'requiredSkills' | 'hasTwoShifts' | 'order'>[] = [
    { name: 'CNC Mill', description: 'Precision milling machine' },
    { name: 'Laser Cutter', description: 'High-power laser for cutting materials' },
    { name: 'Assembly Line 1', description: 'Main assembly line for product finishing' },
];

const REQUIREMENT_DEFAULTS: { [key: string]: { requiredSkills: string[], headcounts: { shift1: number, shift2: number }, hasTwoShifts: boolean } } = {
    'CNC Mill':        { requiredSkills: ['milling', 'safety'], headcounts: { shift1: 2, shift2: 0 }, hasTwoShifts: false },
    'Laser Cutter':    { requiredSkills: ['laser-op', 'safety'], headcounts: { shift1: 1, shift2: 0 }, hasTwoShifts: false },
    'Assembly Line 1': { requiredSkills: ['assembly'],          headcounts: { shift1: 2, shift2: 1 }, hasTwoShifts: true },
};


const PERSONNEL: Omit<Personnel, 'id' | 'shiftCounts'>[] = [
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

const AUTO_ASSIGN_PROFILES: Omit<AutoAssignProfile, 'id'>[] = [
    { 
        name: 'Standard Workload', 
        description: 'Prioritizes skilled workers, includes "no-clopening" rule.',
        restrictions: ['no-clopening'] 
    },
    { 
        name: 'Balanced Workload', 
        description: 'Distributes shifts evenly and prevents "clopening".',
        restrictions: ['no-clopening', 'distribute-shifts-evenly'] 
    },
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
                let docData = { ...item, id };
                 if (collectionName === 'personnel') {
                    docData = { ...docData, shiftCounts: {} }; // Initialize with empty object
                }
                batch.set(newDocRef, docData);
            });
            await batch.commit();
        } else {
             if (collectionName === 'personnel') {
                const batch = writeBatch(firestore);
                let needsUpdate = false;
                const currentYear = new Date().getFullYear().toString();

                for (const docSnap of snapshot.docs) {
                    const person = docSnap.data() as any; // Use any to inspect old structure
                    const updateData: {[key: string]: any} = {};
                    
                    // Check for old structure: shiftCounts is an object with 'first' property
                    if (person.shiftCounts && person.shiftCounts.first !== undefined && !person.shiftCounts[currentYear]) {
                        console.log(`Migrating shiftCounts for ${person.name}...`);
                        const oldCounts = person.shiftCounts as { first: number, second: number };
                        updateData.shiftCounts = {
                            [currentYear]: oldCounts
                        };
                        needsUpdate = true;
                    } else if (person.shiftCounts === undefined) {
                        updateData.shiftCounts = {}; // Initialize if missing
                        needsUpdate = true;
                    }

                    if (person.shifts === undefined) {
                        updateData.shifts = 5;
                        needsUpdate = true;
                    }

                    if (Object.keys(updateData).length > 0) {
                        batch.update(docSnap.ref, updateData);
                    }
                }
                if (needsUpdate) {
                    console.log('Updating/migrating existing personnel...');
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
    await seedCollection(firestore, 'auto-assign-profiles', AUTO_ASSIGN_PROFILES, 'profile');


    try {
        const machinesRef = collection(firestore, 'machines');
        const machinesSnapshot = await getDocs(machinesRef);
        const batch = writeBatch(firestore);
        let batchHasWrites = false;

        if (machinesSnapshot.empty) {
            console.log('Seeding machines and requirements...');
            MACHINES.forEach((machine, index) => {
                const machineId = `machine-${machine.name.replace(/ /g, '-').toLowerCase()}`;
                const defaults = REQUIREMENT_DEFAULTS[machine.name] || { requiredSkills: [], headcounts: { shift1: 1, shift2: 0 }, hasTwoShifts: false };
                
                const machineRef = doc(machinesRef, machineId);
                const machineData: Machine = { 
                    ...machine, 
                    id: machineId, 
                    requiredSkills: defaults.requiredSkills,
                    hasTwoShifts: defaults.hasTwoShifts,
                    order: index,
                };
                batch.set(machineRef, machineData);
                
                for (let dayIdx = 0; dayIdx < 5; dayIdx++) {
                    const reqId = `req-${machineId}-${dayIdx}`;
                    const reqRef = doc(firestore, 'requirements', reqId);
                    const reqData: Requirement = {
                        id: reqId, machineId: machineId, dayIndex: dayIdx,
                        requiredHeadcounts: defaults.headcounts,
                    };
                    batch.set(reqRef, reqData);
                }
                batchHasWrites = true;
            });
        } else {
            console.log('Checking for missing requirements for existing machines...');
            for (const [index, machineDoc] of machinesSnapshot.docs.entries()) {
                const machine = machineDoc.data() as Machine;
                const defaults = REQUIREMENT_DEFAULTS[machine.name] || { requiredSkills: [], headcounts: { shift1: 1, shift2: 0 }, hasTwoShifts: false };
                
                if (machine.order === undefined) {
                    batch.update(machineDoc.ref, { order: index });
                    batchHasWrites = true;
                }

                if (machine.hasTwoShifts === undefined) {
                    batch.update(machineDoc.ref, { hasTwoShifts: defaults.hasTwoShifts });
                    batchHasWrites = true;
                }
                if (!machine.requiredSkills) {
                    batch.update(machineDoc.ref, { requiredSkills: defaults.requiredSkills });
                    batchHasWrites = true;
                }

                for (let dayIdx = 0; dayIdx < 5; dayIdx++) {
                    const reqId = `req-${machine.id}-${dayIdx}`;
                    const reqRef = doc(firestore, 'requirements', reqId);
                    const reqDoc = await getDoc(reqRef);

                    if (!reqDoc.exists()) {
                         console.log(`Seeding missing requirement for: ${machine.name} on day ${dayIdx}`);
                         const reqData: Requirement = {
                            id: reqId, machineId: machine.id, dayIndex: dayIdx,
                            requiredHeadcounts: defaults.headcounts,
                        };
                        batch.set(reqRef, reqData);
                        batchHasWrites = true;
                    } else {
                        const reqData = reqDoc.data() as any;
                        if (reqData.requiredHeadcount !== undefined) {
                            console.log(`Migrating requirement for: ${machine.name} on day ${dayIdx}`);
                            batch.update(reqRef, {
                                requiredHeadcounts: { shift1: reqData.requiredHeadcount, shift2: 0 },
                                requiredHeadcount: deleteField()
                            });
                            batchHasWrites = true;
                        }
                    }
                }
            }
        }
        if (batchHasWrites) {
            await batch.commit();
        }

    } catch (e) {
        const permissionError = new FirestorePermissionError({
            path: 'machines',
            operation: 'list',
        });
        errorEmitter.emit('permission-error', permissionError);
        console.error('Error seeding machines/requirements:', e);
    }
}
