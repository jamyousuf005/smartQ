export interface Doctor {
  id: string;
  name: string;
  specialization: string;
  qualification: string;
  experience: number;
  rating?: number;
  consultationFee: number;
  avgServiceDuration: number; // Doctor-specific ETA minutes per patient.
  workingDays: string[];
  startTime: string;
  endTime: string;
  maxTokensPerDay?: number;
  clinicId?: string;
  image?: string;
}
