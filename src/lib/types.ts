
export interface Machine {
  id: string;
  name: string;
  description?: string;
  requiredSkills: string[];
  hasTwoShifts?: boolean;
  order: number;
}

export interface Personnel {
  id: string;
  name: string;
  skills: string[];
  isActive: boolean;
  shifts: number;
  avatarUrl?: string;
  shiftCounts?: {
    [year: string]: {
      first: number;
      second: number;
    };
  };
}

export interface Skill {
  id:string;
  name: string;
}

export interface Requirement {
  id: string;
  machineId: string;
  dayIndex: number;
  requiredHeadcounts: {
    shift1: number;
    shift2: number;
  };
}

export interface Assignment {
  personnelId: string;
  shiftIndex: 1 | 2;
}

export type Schedule = {
  id: string; // e.g., "2024-W28"
  assignments: {
    // key: "machineId-dayIndex", value: array of Assignment objects
    [key: string]: Assignment[];
  };
  isPublished?: boolean;
  publishedAt?: number;
};

export type Day = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';

export type Restriction = 'no-clopening' | 'distribute-shifts-evenly' | 'prefer-crews' | 'maximize-skill-coverage' | 'balance-shift-types';

export interface AutoAssignProfile {
  id: string;
  name: string;
  description: string;
  restrictions: Restriction[];
}

export interface Crew {
  id: string;
  name: string;
  personnelIds: string[];
  preferredMachineId?: string;
}
