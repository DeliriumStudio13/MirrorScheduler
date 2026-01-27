export interface Machine {
  id: string;
  name: string;
  description?: string;
  requiredSkills: string[];
}

export interface Personnel {
  id: string;
  name: string;
  skills: string[];
  isActive: boolean;
  shifts: number;
  avatarUrl?: string;
}

export interface Skill {
  id: string;
  name: string;
}

export interface Requirement {
  id: string;
  machineId: string;
  dayIndex: number;
  requiredHeadcount: number;
}

export type Schedule = {
  id: string; // e.g., "2024-W28"
  assignments: {
    [key: string]: string[]; // key: "machineId-dayIndex", value: array of personnelIds
  };
};

export type Day = 'Mon' | 'Tue' | 'Wed' | 'Thu' | 'Fri' | 'Sat' | 'Sun';

    