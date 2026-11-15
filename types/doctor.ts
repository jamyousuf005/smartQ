export interface Doctor {
  id: string;
  name: string;
  specialization: string;
  qualification: string;
  experience: number;
  rating?: number;
  consultationFee: number;
  avgServiceDuration: number;
  workingDays: string[];
  startTime: string;
  endTime: string;
  maxTokensPerDay?: number;
  clinicId?: string;
  image?: string;
}
