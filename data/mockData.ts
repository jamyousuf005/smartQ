export interface Doctor {
  id: string;
  name: string;
  specialization: string;
  qualification: string;
  experience: number;
  rating: number;
  consultationFee: number;
  avgServiceDuration: number;
  workingDays: string[];
  startTime: string;
  endTime: string;
  maxTokensPerDay?: number;
  clinicId?: string;
  image?: string;
}

export const mockDoctors: Doctor[] = [
  {
    id: 'doc-1',
    name: 'Dr. Sarah Ahmed',
    specialization: 'Cardiologist',
    qualification: 'MBBS, FCPS (Cardiology)',
    experience: 12,
    rating: 4.9,
    consultationFee: 2500,
    avgServiceDuration: 20,
    workingDays: ['Mon', 'Wed', 'Fri'],
    startTime: '09:00',
    endTime: '14:00'
  },
  {
    id: 'doc-2',
    name: 'Dr. Ali Raza',
    specialization: 'Dermatologist',
    qualification: 'MBBS, MCPS (Dermatology)',
    experience: 8,
    rating: 4.7,
    consultationFee: 2000,
    avgServiceDuration: 15,
    workingDays: ['Tue', 'Thu', 'Sat'],
    startTime: '14:00',
    endTime: '19:00'
  },
  {
    id: 'doc-3',
    name: 'Dr. Fatima Hassan',
    specialization: 'Pediatrician',
    qualification: 'MBBS, DCH',
    experience: 15,
    rating: 4.8,
    consultationFee: 1500,
    avgServiceDuration: 15,
    workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri'],
    startTime: '10:00',
    endTime: '15:00'
  }
];

export const mockTokens = [
  {
    id: 't-1',
    doctorId: 'doc-1',
    tokenNumber: 101,
    patientName: 'Ahmad Khan',
    appointmentTime: '09:00 AM',
    status: 'Completed',
    eta: '0 mins'
  },
  {
    id: 't-2',
    doctorId: 'doc-1',
    tokenNumber: 102,
    patientName: 'Zainab Bibi',
    appointmentTime: '09:20 AM',
    status: 'In Progress',
    eta: '0 mins'
  },
  {
    id: 't-3',
    doctorId: 'doc-1',
    tokenNumber: 103,
    patientName: 'Usman Ali',
    appointmentTime: '09:40 AM',
    status: 'Checked-In',
    eta: '10 mins'
  },
  {
    id: 't-4',
    doctorId: 'doc-1',
    tokenNumber: 104,
    patientName: 'Ayesha Omer',
    appointmentTime: '10:00 AM',
    status: 'Pending',
    eta: '30 mins'
  }
];

export const mockAnalytics = {
  currentMonth: {
    revenue: 4500000,
    revenueGrowth: 15.2,
    patients: 1250,
    patientGrowth: 8.5,
    appointments: 1500,
    completionRate: 92
  },
  monthly: [
    { month: 'Sep', revenue: 3800000, patients: 1100 },
    { month: 'Oct', revenue: 4100000, patients: 1150 },
    { month: 'Nov', revenue: 3900000, patients: 1080 },
    { month: 'Dec', revenue: 4300000, patients: 1200 },
    { month: 'Jan', revenue: 4200000, patients: 1180 },
    { month: 'Feb', revenue: 4500000, patients: 1250 }
  ],
  weekly: [
    { day: 'Mon', revenue: 150000 },
    { day: 'Tue', revenue: 180000 },
    { day: 'Wed', revenue: 165000 },
    { day: 'Thu', revenue: 190000 },
    { day: 'Fri', revenue: 175000 },
    { day: 'Sat', revenue: 220000 },
    { day: 'Sun', revenue: 120000 }
  ],
  peakHours: [
    { hour: '09:00', count: 45 },
    { hour: '10:00', count: 65 },
    { hour: '11:00', count: 85 },
    { hour: '12:00', count: 50 },
    { hour: '13:00', count: 30 },
    { hour: '14:00', count: 40 },
    { hour: '15:00', count: 70 },
    { hour: '16:00', count: 90 },
    { hour: '17:00', count: 110 },
    { hour: '18:00', count: 80 }
  ],
  tokensByStatus: [
    { status: 'Completed', count: 145, color: '#10b981' },
    { status: 'Pending', count: 45, color: '#f59e0b' },
    { status: 'Cancelled', count: 12, color: '#ef4444' },
    { status: 'No Show', count: 8, color: '#6b7280' }
  ],
  doctorPerformance: [
    {
      doctorId: 'doc-1',
      name: 'Dr. Sarah Ahmed',
      patientsServed: 450,
      revenue: 1125000,
      avgRating: 4.9,
      completionRate: 95
    },
    {
      doctorId: 'doc-2',
      name: 'Dr. Ali Raza',
      patientsServed: 380,
      revenue: 760000,
      avgRating: 4.8,
      completionRate: 92
    },
    {
      doctorId: 'doc-3',
      name: 'Dr. Fatima Hassan',
      patientsServed: 420,
      revenue: 630000,
      avgRating: 4.7,
      completionRate: 88
    }
  ]
};
