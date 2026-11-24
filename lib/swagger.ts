import { createSwaggerSpec } from 'next-swagger-doc';

export const getApiDocs = async () => {
  const spec = createSwaggerSpec({
    apiFolder: 'app/api',
      definition: {
        openapi: '3.0.0',
        info: {
          title: 'ClinicQ Healthcare API Documentation',
          version: '1.0.0',
          description: 'REST API documentation separated into Patient Mobile App APIs and Admin / Receptionist Web Dashboard APIs.',
        },
        tags: [
          { name: '0. Dev Testing & User Session', description: '🧪 Developer Helper: Test user profiles, tokens, clinics & doctors by Supabase User UUID' },
          { name: 'Patient APIs', description: 'Endpoints for Flutter Mobile App (Browse registered clinics, doctors, search, and book tokens)' },
          { name: 'Admin / Receptionist APIs', description: 'Endpoints for Web Dashboard (Clinic onboarding, doctor management, queue operations)' },
        ],
      components: {
        securitySchemes: {
          bearerAuth: {
            type: 'http',
            scheme: 'bearer',
            bearerFormat: 'JWT',
          },
        },
        schemas: {
          Profile: {
            type: 'object',
            description: 'User profile schema (table: profiles)',
            properties: {
              id: { type: 'string', format: 'uuid', example: 'u1234567-e89b-12d3-a456-426614174000' },
              name: { type: 'string', example: 'Dr. John Doe' },
              role: { type: 'string', enum: ['patient', 'admin'], example: 'admin' },
              email: { type: 'string', format: 'email', example: 'admin@clinic.com' },
              phone: { type: 'string', example: '+92 300 1234567' },
              gender: { type: 'string', enum: ['male', 'female', 'other'], nullable: true, example: 'female' },
              dob: { type: 'string', format: 'date', nullable: true, example: '1990-05-15' },
              isAccountVerified: { type: 'boolean', example: true },
              clinicId: { type: 'string', format: 'uuid', nullable: true, example: 'c1010101-0000-0000-0000-000000000001' },
              createdAt: { type: 'string', format: 'date-time' },
              updatedAt: { type: 'string', format: 'date-time' },
            },
          },
          Clinic: {
            type: 'object',
            description: 'Registered healthcare clinic schema (table: clinics)',
            properties: {
              id: { type: 'string', format: 'uuid', example: 'c1010101-0000-0000-0000-000000000001' },
              ownerId: { type: 'string', format: 'uuid', example: 'u1234567-e89b-12d3-a456-426614174000' },
              clinicName: { type: 'string', example: 'CarePlus Medical Center' },
              tagline: { type: 'string', example: 'Your trusted neighborhood healthcare partner' },
              description: { type: 'string', example: 'Multi-specialty outpatient healthcare facility.' },
              address: { type: 'string', example: '14-C Main Boulevard, Gulberg III' },
              city: { type: 'string', example: 'Lahore' },
              state: { type: 'string', example: 'Punjab' },
              zipCode: { type: 'string', example: '54000' },
              phone: { type: 'string', example: '+92 300 1234567' },
              email: { type: 'string', format: 'email', example: 'contact@careplus.com' },
              website: { type: 'string', format: 'uri', example: 'https://careplus.pk' },
              openTime: { type: 'string', example: '09:00' },
              closeTime: { type: 'string', example: '21:00' },
              workingDays: {
                type: 'array',
                items: { type: 'string' },
                example: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
              },
              specialties: {
                type: 'array',
                items: { type: 'string' },
                example: ['Cardiology', 'Dermatology', 'Pediatrics', 'General Medicine'],
              },
              facilities: {
                type: 'array',
                items: { type: 'string' },
                example: ['Pharmacy', 'Diagnostic Lab', 'ECG Room'],
              },
              emergencyServices: { type: 'boolean', example: true },
              createdAt: { type: 'string', format: 'date-time' },
              updatedAt: { type: 'string', format: 'date-time' },
            },
          },
          Doctor: {
            type: 'object',
            description: 'Clinic doctor profile schema (table: doctors)',
            properties: {
              id: { type: 'string', format: 'uuid', example: 'd3030303-0000-0000-0000-000000000003' },
              clinicId: { type: 'string', format: 'uuid', example: 'c1010101-0000-0000-0000-000000000001' },
              name: { type: 'string', example: 'Dr. Sarah Ahmed' },
              qualification: { type: 'string', example: 'MBBS, FCPS (Cardiology)' },
              experience: { type: 'integer', example: 12, description: 'Years of experience' },
              specialization: { type: 'string', example: 'Cardiologist' },
              consultationFee: { type: 'integer', example: 2500, description: 'Fee in PKR' },
              avgServiceDuration: { type: 'integer', example: 20, description: 'Doctor-specific estimated minutes per patient, used for queue ETA and checkout capacity' },
              workingDays: {
                type: 'array',
                items: { type: 'string' },
                example: ['Mon', 'Wed', 'Fri'],
              },
              startTime: { type: 'string', example: '09:00' },
              endTime: { type: 'string', example: '14:00' },
              maxTokensPerDay: { type: 'integer', example: 30 },
              rating: { type: 'number', example: 4.9 },
              image: { type: 'string', format: 'uri', example: 'https://example.com/doctor-image.jpg' },
              createdAt: { type: 'string', format: 'date-time' },
              updatedAt: { type: 'string', format: 'date-time' },
            },
          },
          Token: {
            type: 'object',
            description: 'Queue token schema (table: tokens)',
            properties: {
              id: { type: 'string', format: 'uuid', example: 't4040404-0000-0000-0000-000000000004' },
              tokenNumber: { type: 'integer', example: 5 },
              clinicId: { type: 'string', format: 'uuid', example: 'c1010101-0000-0000-0000-000000000001' },
              doctorId: { type: 'string', format: 'uuid', example: 'd3030303-0000-0000-0000-000000000003' },
              patientId: { type: 'string', format: 'uuid', example: 'u1234567-e89b-12d3-a456-426614174000' },
              patientName: { type: 'string', example: 'Ali Khan' },
              patientPhone: { type: 'string', example: '+92 300 9998877' },
              status: {
                type: 'string',
                example: 'waiting',
              },
              estimatedTime: { type: 'string', example: '10:40 AM' },
              createdAt: { type: 'string', format: 'date-time' },
            },
          },
          Queue: {
            type: 'object',
            description: 'Live doctor queue status (table: queues)',
            properties: {
              id: { type: 'string', format: 'uuid' },
              clinicId: { type: 'string', format: 'uuid' },
              doctorId: { type: 'string', format: 'uuid' },
              currentTokenNumber: { type: 'integer', example: 4 },
              totalTokensIssued: { type: 'integer', example: 25 },
              status: { type: 'string', enum: ['active', 'paused', 'closed'], example: 'active' },
              updatedAt: { type: 'string', format: 'date-time' },
            },
          },
          Appointment: {
            type: 'object',
            description: 'Patient appointment booking (table: appointments)',
            properties: {
              id: { type: 'string', format: 'uuid' },
              clinicId: { type: 'string', format: 'uuid' },
              doctorId: { type: 'string', format: 'uuid' },
              patientId: { type: 'string', format: 'uuid' },
              appointmentDate: { type: 'string', format: 'date', example: '2026-08-15' },
              timeSlot: { type: 'string', example: '11:00 AM' },
              status: { type: 'string', enum: ['booked', 'completed', 'cancelled'], example: 'booked' },
              notes: { type: 'string', example: 'Routine checkup' },
              createdAt: { type: 'string', format: 'date-time' },
            },
          },
          ErrorResponse: {
            type: 'object',
            description: 'Standard error response payload',
            properties: {
              success: { type: 'boolean', example: false },
              error: { type: 'string', example: 'Resource not found' },
            },
          },
        },
      },
    },
  });
  return spec;
};
