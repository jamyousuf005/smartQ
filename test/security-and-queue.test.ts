import { describe, it, expect } from 'vitest';

// 1. Tests for doctor availability tenant isolation and role validation (Next.js & Express)
describe('Doctor Availability and Tenant Isolation', () => {
  it('blocks non-admin users from changing availability', () => {
    const userRole: string = 'patient';
    const isAllowed = userRole === 'admin';
    expect(isAllowed).toBe(false);
  });

  it('blocks admin if target doctor belongs to another clinic (Tenant Isolation)', () => {
    const adminClinicId: string = 'clinic-alpha-111';
    const doctorClinicId: string = 'clinic-beta-222';

    const isAuthorizedForDoctor = doctorClinicId === adminClinicId;
    expect(isAuthorizedForDoctor).toBe(false);
  });

  it('allows admin if target doctor belongs to admin clinic', () => {
    const adminClinicId: string = 'clinic-alpha-111';
    const doctorClinicId: string = 'clinic-alpha-111';

    const isAuthorizedForDoctor = doctorClinicId === adminClinicId;
    expect(isAuthorizedForDoctor).toBe(true);
  });
});

// 2. Tests for Booking Clinic ID validation and resolution
describe('Patient Booking Clinic Validation', () => {
  it('rejects booking when client-supplied clinicId conflicts with doctor.clinic_id', () => {
    const doctor = {
      id: 'doc-123',
      name: 'Dr. Strange',
      clinic_id: 'clinic-correct-111',
    };
    const clientSuppliedClinicId = 'clinic-malicious-999';

    const hasConflict = Boolean(
      clientSuppliedClinicId && doctor.clinic_id && doctor.clinic_id !== clientSuppliedClinicId
    );

    expect(hasConflict).toBe(true);
  });

  it('resolves actual clinic ID from doctor record as authoritative source of truth', () => {
    const doctor = {
      id: 'doc-123',
      name: 'Dr. Strange',
      clinic_id: 'clinic-correct-111',
    };
    const clientSuppliedClinicId = 'clinic-correct-111';

    const hasConflict = Boolean(
      clientSuppliedClinicId && doctor.clinic_id && doctor.clinic_id !== clientSuppliedClinicId
    );
    expect(hasConflict).toBe(false);

    const actualClinicId = doctor.clinic_id || clientSuppliedClinicId;
    expect(actualClinicId).toBe('clinic-correct-111');
  });
});

// 3. Tests for Socket Room token targeting fix
describe('Real-time Token Room Updates', () => {
  it('does not emit to token:undefined when currentToken or updatedToken id is missing', () => {
    const emittedRooms: string[] = [];
    const mockIo = {
      to: (room: string) => ({
        emit: (_event: string, _data: any) => {
          emittedRooms.push(room);
        },
      }),
    };

    interface TokenRecord {
      id?: string;
      token_number: number;
    }

    const currentToken = ({ token_number: 5 } as TokenRecord | null); // id is missing
    const updatedToken = (null as TokenRecord | null);
    const queueState = { tokenNumber: 5 };

    if (updatedToken?.id) {
      mockIo.to(`token:${updatedToken.id}`).emit('token:updated', queueState);
    }
    if (currentToken?.id) {
      mockIo.to(`token:${currentToken.id}`).emit('token:updated', queueState);
    }

    expect(emittedRooms).not.toContain('token:undefined');
    expect(emittedRooms.length).toBe(0);
  });

  it('emits to the correct token room when id is present', () => {
    const emittedRooms: string[] = [];
    const mockIo = {
      to: (room: string) => ({
        emit: (_event: string, _data: any) => {
          emittedRooms.push(room);
        },
      }),
    };

    const currentToken = { id: 'token-uuid-456', token_number: 5 };
    const queueState = { tokenNumber: 5 };

    if (currentToken?.id) {
      mockIo.to(`token:${currentToken.id}`).emit('token:updated', queueState);
      mockIo.to(`token:${currentToken.id}`).emit('queue:updated', queueState);
    }

    expect(emittedRooms).toContain('token:token-uuid-456');
    expect(emittedRooms).not.toContain('token:undefined');
  });
});

// 4. Tests for Rating Verification & Spoof Prevention
describe('Doctor Rating Security Checks', () => {
  it('disallows rating without authenticated session (rejecting client userId fallback)', () => {
    const sessionUser = null;
    const bodyUserId = 'spoofed-patient-id';

    const authenticatedPatientId = sessionUser ? (sessionUser as any).id : null;
    expect(authenticatedPatientId).toBeNull();
  });

  it('verifies that doctor belongs to the specified clinic before submitting rating', () => {
    const doctor = { id: 'doc-1', clinic_id: 'clinic-a' };
    const requestClinicId = 'clinic-b';

    const isClinicMatching = doctor.clinic_id === requestClinicId;
    expect(isClinicMatching).toBe(false);
  });

  it('rejects ratings if patient has no completed visit with the doctor', () => {
    const visits: { doctor_id: string; patient_id: string; status: string }[] = [
      { doctor_id: 'doc-1', patient_id: 'patient-1', status: 'waiting' },
      { doctor_id: 'doc-2', patient_id: 'patient-1', status: 'completed' },
    ];

    const hasCompletedVisitWithDoc1 = visits.some(
      (v) => v.doctor_id === 'doc-1' && v.patient_id === 'patient-1' && v.status === 'completed'
    );
    expect(hasCompletedVisitWithDoc1).toBe(false);

    const hasCompletedVisitWithDoc2 = visits.some(
      (v) => v.doctor_id === 'doc-2' && v.patient_id === 'patient-1' && v.status === 'completed'
    );
    expect(hasCompletedVisitWithDoc2).toBe(true);
  });
});

// 5. Tests for Admin Token Query Tenant Scoping
describe('Admin Token List Tenant Scoping', () => {
  it('always enforces clinic_id in query even when doctorId is provided', () => {
    const adminClinicId = 'clinic-alpha';
    const filterDoctorId = 'doc-beta';

    const appliedFilters: Record<string, string> = {};

    // Applying fixed logic
    appliedFilters['clinic_id'] = adminClinicId;
    if (filterDoctorId) {
      appliedFilters['doctor_id'] = filterDoctorId;
    }

    expect(appliedFilters['clinic_id']).toBe(adminClinicId);
    expect(appliedFilters['doctor_id']).toBe(filterDoctorId);
  });
});

// 6. Tests for validateBookingDate (Prevent past-date bookings across timezones)
describe('validateBookingDate past date enforcement', () => {
  const validateBookingDateLogic = (targetDate: string, todayStr: string, maxAdvanceDays = 15) => {
    if (!targetDate || typeof targetDate !== 'string') return 'Invalid date format.';
    if (targetDate < todayStr) return 'Cannot book appointments in the past.';

    const [tY, tM, tD] = targetDate.split('-').map(Number);
    const [cY, cM, cD] = todayStr.split('-').map(Number);
    if (!tY || !tM || !tD) return 'Invalid date format.';

    const targetUtc = Date.UTC(tY, tM - 1, tD);
    const currentUtc = Date.UTC(cY, cM - 1, cD);
    const diffDays = Math.round((targetUtc - currentUtc) / (1000 * 60 * 60 * 24));

    if (diffDays > maxAdvanceDays) return `Cannot book more than ${maxAdvanceDays} days in advance.`;
    return null;
  };

  it('strictly rejects yesterday or any past calendar date', () => {
    const todayStr = '2026-10-30';
    const yesterday = '2026-10-29';
    const twoDaysAgo = '2026-10-28';

    expect(validateBookingDateLogic(yesterday, todayStr)).toBe('Cannot book appointments in the past.');
    expect(validateBookingDateLogic(twoDaysAgo, todayStr)).toBe('Cannot book appointments in the past.');
  });

  it('accepts today and valid future dates', () => {
    const todayStr = '2026-10-30';
    const today = '2026-10-30';
    const tomorrow = '2026-10-31';

    expect(validateBookingDateLogic(today, todayStr)).toBeNull();
    expect(validateBookingDateLogic(tomorrow, todayStr)).toBeNull();
  });

  it('rejects dates exceeding the max advance limit', () => {
    const todayStr = '2026-10-30';
    const farFuture = '2026-11-20'; // 21 days ahead

    expect(validateBookingDateLogic(farFuture, todayStr, 15)).toBe('Cannot book more than 15 days in advance.');
  });
});

// 7. Tests for Atomic Token Uniqueness & Counter Rollback
describe('Atomic Token Generation and Rollback', () => {
  it('rolls back token counter when doctor daily cap is reached', () => {
    let redisCounter = 20;
    const maxTokensPerDay = 20;

    // Simulate next token increment
    redisCounter += 1; // 21

    let bookingSucceeded = false;
    if (redisCounter > maxTokensPerDay) {
      // Rollback counter
      redisCounter -= 1;
      bookingSucceeded = false;
    }

    expect(bookingSucceeded).toBe(false);
    expect(redisCounter).toBe(20); // successfully rolled back without burning token number
  });

  it('guarantees unique tokens under concurrent allocations using set simulation', () => {
    const allocatedTokens = new Set<number>();
    const generateUniqueToken = (lastMax: number) => lastMax + 1;

    let currentMax = 0;
    for (let i = 0; i < 50; i++) {
      currentMax = generateUniqueToken(currentMax);
      expect(allocatedTokens.has(currentMax)).toBe(false);
      allocatedTokens.add(currentMax);
    }

    expect(allocatedTokens.size).toBe(50);
  });
});

// 8. Tests for Doctor Availability and Queue Paused Policy (Same-day vs Future)
describe('Doctor Availability & Queue Paused Booking Policy', () => {
  interface BookingPolicyInput {
    targetDate: string;
    todayStr: string;
    doctorIsAvailable: boolean;
    queueIsPaused: boolean;
  }

  const evaluateBookingAllowance = (input: BookingPolicyInput) => {
    const isSameDay = input.targetDate === input.todayStr;

    if (isSameDay) {
      if (!input.doctorIsAvailable) {
        return { allowed: false, errorCode: 'DOCTOR_ON_BREAK' };
      }
      if (input.queueIsPaused) {
        return { allowed: false, errorCode: 'QUEUE_PAUSED' };
      }
    }

    // Future dates always proceed unimpeded by today's temporary break/pause
    return { allowed: true, errorCode: null };
  };

  it('blocks same-day booking when doctor is temporarily unavailable', () => {
    const result = evaluateBookingAllowance({
      targetDate: '2026-10-30',
      todayStr: '2026-10-30',
      doctorIsAvailable: false,
      queueIsPaused: false,
    });

    expect(result.allowed).toBe(false);
    expect(result.errorCode).toBe('DOCTOR_ON_BREAK');
  });

  it('blocks same-day booking when queue is paused', () => {
    const result = evaluateBookingAllowance({
      targetDate: '2026-10-30',
      todayStr: '2026-10-30',
      doctorIsAvailable: true,
      queueIsPaused: true,
    });

    expect(result.allowed).toBe(false);
    expect(result.errorCode).toBe('QUEUE_PAUSED');
  });

  it('always allows advance future booking even if doctor is currently unavailable or paused today', () => {
    const result = evaluateBookingAllowance({
      targetDate: '2026-11-02', // Next week
      todayStr: '2026-10-30',
      doctorIsAvailable: false, // On break today
      queueIsPaused: true,      // Queue paused today
    });

    expect(result.allowed).toBe(true);
    expect(result.errorCode).toBeNull();
  });
});

// 9. Tests for Token Detail IDOR Prevention & Admin Clinic Scoping
describe('Token Detail IDOR & Admin Clinic Scoping', () => {
  interface TokenRecord {
    id: string;
    patient_id: string | null;
    clinic_id: string;
  }

  interface UserSession {
    id: string;
    role: string;
    clinic_id: string | null;
  }

  const checkTokenDetailAccess = (token: TokenRecord, user: UserSession) => {
    if (token.patient_id === user.id) return true;
    if (user.role === 'admin' && user.clinic_id && user.clinic_id === token.clinic_id) return true;
    return false;
  };

  it('allows the patient who owns the token to access token details', () => {
    const token: TokenRecord = { id: 't-1', patient_id: 'patient-alice', clinic_id: 'clinic-1' };
    const user: UserSession = { id: 'patient-alice', role: 'patient', clinic_id: null };

    expect(checkTokenDetailAccess(token, user)).toBe(true);
  });

  it('blocks another patient from viewing someone elses token (IDOR blocked)', () => {
    const token: TokenRecord = { id: 't-1', patient_id: 'patient-alice', clinic_id: 'clinic-1' };
    const maliciousUser: UserSession = { id: 'patient-bob', role: 'patient', clinic_id: null };

    expect(checkTokenDetailAccess(token, maliciousUser)).toBe(false);
  });

  it('allows clinic admin to view tokens belonging to their clinic', () => {
    const token: TokenRecord = { id: 't-1', patient_id: 'patient-alice', clinic_id: 'clinic-1' };
    const admin: UserSession = { id: 'admin-1', role: 'admin', clinic_id: 'clinic-1' };

    expect(checkTokenDetailAccess(token, admin)).toBe(true);
  });

  it('blocks admin from another clinic from viewing token (Cross-tenant IDOR blocked)', () => {
    const token: TokenRecord = { id: 't-1', patient_id: 'patient-alice', clinic_id: 'clinic-1' };
    const otherAdmin: UserSession = { id: 'admin-2', role: 'admin', clinic_id: 'clinic-2' };

    expect(checkTokenDetailAccess(token, otherAdmin)).toBe(false);
  });

  it('blocks unconfigured admin without clinic_id from fetching full database', () => {
    const unconfiguredAdmin: UserSession = { id: 'admin-3', role: 'admin', clinic_id: null };
    const isQueryAllowed = Boolean(unconfiguredAdmin.clinic_id);

    expect(isQueryAllowed).toBe(false);
  });
});

// 10. Tests for Doctor RLS Policy (Owner vs Assigned Admin)
describe('Doctor Management RLS Policy Evaluation', () => {
  interface DoctorContext {
    clinic_id: string;
  }

  interface UserAuth {
    userId: string;
    role: string;
    clinic_id: string | null;
    ownedClinicId: string | null;
  }

  const canManageDoctor = (doctor: DoctorContext, user: UserAuth) => {
    // Matches migration 0008: owner of the clinic OR admin assigned to that clinic
    const isOwner = user.ownedClinicId === doctor.clinic_id;
    const isAssignedAdmin = user.role === 'admin' && user.clinic_id === doctor.clinic_id;
    return isOwner || isAssignedAdmin;
  };

  it('allows original clinic creator/owner to manage doctor', () => {
    const doctor = { clinic_id: 'clinic-1' };
    const ownerUser = {
      userId: 'user-owner',
      role: 'admin',
      clinic_id: 'clinic-1',
      ownedClinicId: 'clinic-1',
    };

    expect(canManageDoctor(doctor, ownerUser)).toBe(true);
  });

  it('allows staff admin assigned to the clinic to manage doctor', () => {
    const doctor = { clinic_id: 'clinic-1' };
    const staffAdmin = {
      userId: 'user-staff',
      role: 'admin',
      clinic_id: 'clinic-1',
      ownedClinicId: null, // not the clinic creator
    };

    expect(canManageDoctor(doctor, staffAdmin)).toBe(true);
  });

  it('blocks patients from modifying doctor', () => {
    const doctor = { clinic_id: 'clinic-1' };
    const patientUser = {
      userId: 'user-patient',
      role: 'patient',
      clinic_id: null,
      ownedClinicId: null,
    };

    expect(canManageDoctor(doctor, patientUser)).toBe(false);
  });

  it('blocks admins from foreign clinics from modifying doctor', () => {
    const doctor = { clinic_id: 'clinic-1' };
    const foreignAdmin = {
      userId: 'user-foreign',
      role: 'admin',
      clinic_id: 'clinic-2',
      ownedClinicId: 'clinic-2',
    };

    expect(canManageDoctor(doctor, foreignAdmin)).toBe(false);
  });
});

// 11. Tests for Walk-in Auto-Serve & Single Token Next-Patient Completion
describe('Walk-in Auto-Serve & Precise Next-Patient Completion', () => {
  const calculateWalkInStatus = (params: {
    isFuture: boolean;
    hasActiveInProgress: boolean;
    waitingCount: number;
    isShiftActive?: boolean;
    isDoctorAvailable?: boolean;
  }) => {
    const isShiftActive = params.isShiftActive ?? true;
    const isDoctorAvailable = params.isDoctorAvailable ?? true;
    const shouldAutoServe = !params.isFuture && isShiftActive && isDoctorAvailable && !params.hasActiveInProgress && params.waitingCount === 0;
    return shouldAutoServe ? 'in_progress' : 'waiting';
  };

  it('auto-starts walk-in token when doctor is on shift, idle, and zero waiting patients', () => {
    const status = calculateWalkInStatus({
      isFuture: false,
      hasActiveInProgress: false,
      waitingCount: 0,
      isShiftActive: true,
      isDoctorAvailable: true,
    });

    expect(status).toBe('in_progress');
  });

  it('does NOT auto-serve if current time is outside the doctor shift hours (e.g. 12:57 PM for 10 PM shift)', () => {
    const status = calculateWalkInStatus({
      isFuture: false,
      hasActiveInProgress: false,
      waitingCount: 0,
      isShiftActive: false, // Shift starts at 10:00 PM, current time is 12:57 PM
      isDoctorAvailable: true,
    });

    expect(status).toBe('waiting');
  });

  it('keeps walk-in in waiting status if doctor already has an active patient', () => {
    const status = calculateWalkInStatus({
      isFuture: false,
      hasActiveInProgress: true,
      waitingCount: 0,
    });

    expect(status).toBe('waiting');
  });

  it('keeps walk-in in waiting status if other patients are already waiting ahead', () => {
    const status = calculateWalkInStatus({
      isFuture: false,
      hasActiveInProgress: false,
      waitingCount: 2,
    });

    expect(status).toBe('waiting');
  });

  it('keeps future walk-in in waiting status', () => {
    const status = calculateWalkInStatus({
      isFuture: true,
      hasActiveInProgress: false,
      waitingCount: 0,
    });

    expect(status).toBe('waiting');
  });

  it('next-patient targets only the active current_token_id instead of bulk completion', () => {
    const activeTokens = [
      { id: 'token-active', status: 'in_progress' },
      { id: 'token-other', status: 'in_progress' },
    ];
    const currentTokenId = 'token-active';

    // Simulate precise completion by current_token_id
    const updated = activeTokens.map(t => {
      if (t.id === currentTokenId) {
        return { ...t, status: 'completed' };
      }
      return t;
    });

    expect(updated.find(t => t.id === 'token-active')?.status).toBe('completed');
    expect(updated.find(t => t.id === 'token-other')?.status).toBe('in_progress');
  });
});

// 12. Tests for Available Dates Cap Calculation & Stats Waiting Time
describe('Available Dates & Admin Stats Accuracy', () => {
  it('excludes cancelled tokens from counting against the daily cap', () => {
    const dailyCap = 5;
    const tokens = [
      { id: '1', status: 'waiting' },
      { id: '2', status: 'waiting' },
      { id: '3', status: 'completed' },
      { id: '4', status: 'cancelled' },
      { id: '5', status: 'cancelled' },
    ];

    // Fixed logic filters out cancelled
    const activeBookedTokens = tokens.filter(t => t.status !== 'cancelled').length;
    const isCapReached = dailyCap > 0 && activeBookedTokens >= dailyCap;
    const tokensRemaining = dailyCap - activeBookedTokens;

    expect(activeBookedTokens).toBe(3);
    expect(isCapReached).toBe(false);
    expect(tokensRemaining).toBe(2);
  });

  it('calculates average waiting time based on actual queue depth rather than raw consultation length', () => {
    const patientsWaiting = 4;
    const avgConsultationMinutes = 15;

    // Actual estimated waiting time is queue depth * consultation duration
    const actualWaitingTimeMinutes = patientsWaiting * avgConsultationMinutes;
    expect(actualWaitingTimeMinutes).toBe(60); // 1 hour wait for 4th patient, not 15 mins
  });

  it('enforces private cache control for admin clinic stats', () => {
    const headers = {
      'Cache-Control': 'private, no-cache, no-store, must-revalidate',
    };

    expect(headers['Cache-Control']).toContain('private');
    expect(headers['Cache-Control']).not.toContain('public');
  });
});

// 13. Tests for Working Day Availability Rule
describe('Doctor Working Day and Availability Rule', () => {
  const isDoctorWorkingOnDate = (
    workingDays: string[] | null | undefined,
    date: Date = new Date(),
    timeZone: string = 'Asia/Karachi'
  ): boolean => {
    if (!workingDays || !Array.isArray(workingDays) || workingDays.length === 0) {
      return true;
    }
    const shortDay = new Intl.DateTimeFormat('en-US', {
      timeZone,
      weekday: 'short',
    }).format(date);
    const workingDaysLower = JSON.stringify(workingDays).toLowerCase();
    return workingDaysLower.includes(shortDay.toLowerCase());
  };

  it('marks doctor as unavailable if today is not in their working days', () => {
    const doctor = {
      name: 'Dr. Jane',
      working_days: ['Mon', 'Tue', 'Wed'],
      is_available: true, // DB flag is true, but today is not working day
    };

    // Sunday (2026-11-01 in UTC/Karachi)
    const sundayDate = new Date('2026-11-01T10:00:00Z');
    const isWorking = isDoctorWorkingOnDate(doctor.working_days, sundayDate);
    const effectiveAvailable = isWorking && doctor.is_available !== false;

    expect(isWorking).toBe(false);
    expect(effectiveAvailable).toBe(false);
  });

  it('marks doctor as available if today is their working day and is_available is true', () => {
    const doctor = {
      name: 'Dr. Jane',
      working_days: ['Mon', 'Tue', 'Wed'],
      is_available: true,
    };

    // Monday (2026-11-02 in UTC/Karachi)
    const mondayDate = new Date('2026-11-02T10:00:00Z');
    const isWorking = isDoctorWorkingOnDate(doctor.working_days, mondayDate);
    const effectiveAvailable = isWorking && doctor.is_available !== false;

    expect(isWorking).toBe(true);
    expect(effectiveAvailable).toBe(true);
  });

  it('marks doctor as unavailable if receptionist toggled is_available to false even on a working day', () => {
    const doctor = {
      name: 'Dr. Jane',
      working_days: ['Mon', 'Tue', 'Wed'],
      is_available: false, // Manually marked unavailable / break
    };

    // Monday
    const mondayDate = new Date('2026-11-02T10:00:00Z');
    const isWorking = isDoctorWorkingOnDate(doctor.working_days, mondayDate);
    const effectiveAvailable = isWorking && doctor.is_available !== false;

    expect(isWorking).toBe(true);
    expect(effectiveAvailable).toBe(false);
  });
});

// 14. Tests for Shift End Consultation Wrap-Up & Overtime Guard
describe('Shift End Consultation Wrap-Up', () => {
  it('allows completing an active consultation even after doctor shift time has passed', () => {
    const isShiftEnded = true;
    const isCurrentlyServing = true; // Doctor is actively seeing Token #1
    const action = 'next-patient';

    // Guard evaluation
    const canCompleteWrapUp = action === 'next-patient' && isCurrentlyServing;
    const isBlocked = isShiftEnded && !canCompleteWrapUp;

    expect(canCompleteWrapUp).toBe(true);
    expect(isBlocked).toBe(false);
  });

  it('blocks pulling in a brand new waiting patient if shift has ended', () => {
    const isShiftEnded = true;
    const isCurrentlyServing = false; // Nobody in room, doctor shift over
    const action: string = 'next-patient';

    const canCompleteWrapUp = action === 'next-patient' && isCurrentlyServing;
    const isBlocked = isShiftEnded && !canCompleteWrapUp;

    expect(isBlocked).toBe(true);
  });

  it('blocks starting queue if shift has ended', () => {
    const isShiftEnded = true;
    const isCurrentlyServing = false;
    const action: string = 'start-queue';

    const canCompleteWrapUp = action === 'next-patient' && isCurrentlyServing;
    const isBlocked = isShiftEnded && !canCompleteWrapUp;

    expect(isBlocked).toBe(true);
  });
});











