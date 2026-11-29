'use client';

import { useState, useEffect, useMemo } from 'react';
import {
  Plus,
  Search,
  Pencil,
  Trash2,
  Star,
  Clock,
  Banknote,
  CalendarCheck,
  Stethoscope,
  Timer,
  MoreHorizontal,
} from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Skeleton } from '../ui/skeleton';
import { Popover, PopoverContent, PopoverTrigger } from '../ui/popover';
import { AddDoctorDialog } from './AddDoctorDialog';
import { ImageWithFallback } from '../figma/ImageWithFallback';
import { toast } from 'sonner';
import * as Sentry from '@sentry/nextjs';
import { createClient } from '@/lib/supabase/client';
import { format12HourTime as formatTime12h, isDoctorWorkingOnDate } from '@/lib/utils/time';

const DAYS_OF_WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

const getDoctorId = (doc: any): string => String(doc?.id || doc?._id || '');

const getInitials = (name: string): string =>
  (name || 'DR')
    .replace(/^Dr\.?\s+/i, '')
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join('')
    .toUpperCase();

export function DoctorManagement() {
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState<any | null>(null);
  const [doctors, setDoctors] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);
  const [selectedDoctorId, setSelectedDoctorId] = useState<string>('');
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);

  useEffect(() => {
    fetchDoctors();
  }, []);

  const fetchDoctors = async () => {
    setIsLoading(true);
    try {
      const res = await fetch('/api/admin/doctors');
      const response = await res.json();
      if (response.success && Array.isArray(response.data)) {
        setDoctors(response.data);
      }
    } catch (error) {
      console.error('Failed to fetch doctors:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const filteredDoctors = useMemo(
    () =>
      doctors.filter(
        (doctor) =>
          (doctor.name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
          (doctor.specialization || '').toLowerCase().includes(searchQuery.toLowerCase())
      ),
    [doctors, searchQuery]
  );

  // Keep selectedDoctorId synchronized with filteredDoctors
  useEffect(() => {
    if (filteredDoctors.length === 0) {
      if (selectedDoctorId !== '') setSelectedDoctorId('');
      return;
    }
    const stillExists = filteredDoctors.some((d) => getDoctorId(d) === selectedDoctorId);
    if (!stillExists) {
      setSelectedDoctorId(getDoctorId(filteredDoctors[0]));
    }
  }, [filteredDoctors, selectedDoctorId]);

  const selectedDoctor = useMemo(
    () => filteredDoctors.find((d) => getDoctorId(d) === selectedDoctorId) || null,
    [filteredDoctors, selectedDoctorId]
  );

  const ratedDoctors = doctors.filter((d) => Number(d.rating) > 0);
  const avgRating =
    ratedDoctors.length > 0
      ? (ratedDoctors.reduce((sum, d) => sum + Number(d.rating), 0) / ratedDoctors.length).toFixed(1)
      : '0.0';

  const activeTodayCount = doctors.filter((d) => {
    const isWorkingDay = isDoctorWorkingOnDate(d.workingDays || d.working_days);
    return isWorkingDay && d.is_available !== false;
  }).length;

  const handleDelete = async (doctorId: string) => {
    setActionsMenuOpen(false);
    if (confirm('Are you sure you want to delete this doctor?')) {
      try {
        const res = await fetch(`/api/admin/doctors/${doctorId}`, { method: 'DELETE' });
        const response = await res.json();
        if (response.success) {
          setDoctors((prev) => prev.filter((d) => getDoctorId(d) !== doctorId));
          toast.success('Doctor deleted successfully');
        } else {
          toast.error(response.error || 'Failed to delete doctor');
        }
      } catch (error) {
        toast.error('An error occurred while deleting');
      }
    }
  };

  const handleSaveDoctor = (savedDoctor: any) => {
    const savedId = getDoctorId(savedDoctor);
    if (editingDoctor) {
      setDoctors((prev) => prev.map((d) => (getDoctorId(d) === savedId ? savedDoctor : d)));
    } else {
      setDoctors((prev) => [savedDoctor, ...prev]);
      if (savedId) setSelectedDoctorId(savedId);
    }
    setShowAddDialog(false);
    setEditingDoctor(null);
  };

  const handleAvailabilityToggle = async (
    doctorId: string,
    currentStatus: boolean,
    isWorkingDay: boolean = true
  ) => {
    if (!isWorkingDay) {
      toast.error('Doctor is not scheduled to work today (Off Day). Shifts cannot be toggled on off days.');
      return;
    }

    const newStatus = !currentStatus;

    // Optimistic update
    setDoctors((prev) =>
      prev.map((d) => (getDoctorId(d) === doctorId ? { ...d, is_available: newStatus } : d))
    );

    try {
      const res = await fetch(`/api/admin/doctors/${doctorId}/availability`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_available: newStatus }),
      });
      const response = await res.json();

      if (response.success) {
        toast.success(
          newStatus ? 'Doctor marked as Available for today' : 'Doctor marked as Unavailable for today'
        );

        // Also sync the queue state
        try {
          const supabase = createClient();
          const {
            data: { session },
          } = await supabase.auth.getSession();

          const queueAction = newStatus ? 'resume-queue' : 'pause-queue';
          const queueResponse = await fetch('/api/admin/queue/control', {
            method: 'PATCH',
            headers: {
              'Content-Type': 'application/json',
              Authorization: `Bearer ${session?.access_token}`,
            },
            body: JSON.stringify({ doctorId, action: queueAction }),
          });
          if (!queueResponse.ok) {
            const errBody = await queueResponse.json().catch(() => ({}));
            if (queueResponse.status >= 500) {
              throw new Error(errBody?.error || `Queue state sync failed with status ${queueResponse.status}`);
            }
            console.warn('Queue state sync skipped:', errBody?.error || queueResponse.status);
          }
        } catch (qErr) {
          console.warn('Queue state sync error:', qErr);
          Sentry.captureException(qErr, {
            tags: { area: 'doctor-management', action: 'sync-queue-state' },
          });
        }
      } else {
        // Revert on failure
        toast.error(
          response.error ||
          `Failed to update availability for Dr. ${doctors.find((d) => getDoctorId(d) === doctorId)?.name || 'Doctor'
          }.`
        );
        setDoctors((prev) =>
          prev.map((d) => (getDoctorId(d) === doctorId ? { ...d, is_available: currentStatus } : d))
        );
      }
    } catch (error: any) {
      toast.error(
        error?.message || 'Network error: Failed to update availability. Please check your connection.'
      );
      setDoctors((prev) =>
        prev.map((d) => (getDoctorId(d) === doctorId ? { ...d, is_available: currentStatus } : d))
      );
    }
  };

  return (
    <div className="space-y-3.5 -mt-2">
      {/* Page Header */}
      <div className="flex flex-col sm:flex-row gap-3 items-start sm:items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-[#183b37]">Doctor Management</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Manage your clinic&apos;s doctors and their schedules
          </p>
        </div>
        <Button
          onClick={() => {
            setEditingDoctor(null);
            setShowAddDialog(true);
          }}
          className="bg-[#0d9488] hover:bg-[#0f766e] text-white rounded-full px-5 h-9 shadow-sm font-semibold text-sm"
        >
          <Plus className="w-4 h-4 mr-1.5" />
          Add Doctor
        </Button>
      </div>

      {/* Summary Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
        <Card className="p-3.5 rounded-2xl border border-slate-200/80 shadow-[0_2px_10px_rgba(15,45,42,0.04)] bg-white flex flex-row items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#e6f6f2] text-[#0d9488] flex items-center justify-center shrink-0">
            <Stethoscope className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Total doctors</p>
            {isLoading ? (
              <Skeleton className="h-6 w-10 mt-0.5" />
            ) : (
              <p className="text-xl font-bold text-[#183b37] leading-tight">{doctors.length}</p>
            )}
          </div>
        </Card>

        <Card className="p-3.5 rounded-2xl border border-slate-200/80 shadow-[0_2px_10px_rgba(15,45,42,0.04)] bg-white flex flex-row items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-[#e6f6f2] text-[#0d9488] flex items-center justify-center shrink-0">
            <CalendarCheck className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Active today</p>
            {isLoading ? (
              <Skeleton className="h-6 w-10 mt-0.5" />
            ) : (
              <p className="text-xl font-bold text-[#183b37] leading-tight">{activeTodayCount}</p>
            )}
          </div>
        </Card>

        <Card className="p-3.5 rounded-2xl border border-slate-200/80 shadow-[0_2px_10px_rgba(15,45,42,0.04)] bg-white flex flex-row items-center gap-3">
          <div className="w-10 h-10 rounded-xl bg-amber-50 text-amber-500 flex items-center justify-center shrink-0">
            <Star className="w-5 h-5" />
          </div>
          <div>
            <p className="text-xs font-medium text-slate-500">Average rating</p>
            {isLoading ? (
              <Skeleton className="h-6 w-12 mt-0.5" />
            ) : (
              <p className="text-xl font-bold text-[#183b37] leading-tight">{avgRating}</p>
            )}
          </div>
        </Card>
      </div>

      {/* Main Split Workspace */}
      <Card className="rounded-2xl border border-slate-200/80 shadow-[0_2px_14px_rgba(15,45,42,0.05)] bg-white overflow-hidden">
        {isLoading ? (
          <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] xl:grid-cols-[360px_1fr]">
            <div className="p-5 border-b lg:border-b-0 lg:border-r border-slate-100 space-y-3">
              <Skeleton className="h-6 w-32" />
              <Skeleton className="h-10 w-full rounded-xl" />
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-16 w-full rounded-xl" />
              ))}
            </div>
            <div className="p-6 space-y-5">
              <div className="flex items-center gap-4">
                <Skeleton className="w-16 h-16 rounded-full" />
                <div className="space-y-2">
                  <Skeleton className="h-6 w-48" />
                  <Skeleton className="h-4 w-32" />
                </div>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <Skeleton className="h-20 w-full rounded-xl" />
                <Skeleton className="h-20 w-full rounded-xl" />
              </div>
              <Skeleton className="h-12 w-full rounded-xl" />
              <Skeleton className="h-20 w-full rounded-xl" />
            </div>
          </div>
        ) : doctors.length === 0 ? (
          <div className="p-12 text-center">
            <Stethoscope className="w-12 h-12 text-slate-300 mx-auto mb-3" />
            <h3 className="text-lg font-bold text-[#183b37]">No doctors registered yet</h3>
            <p className="text-sm text-slate-500 mt-1 mb-5">
              Add your clinic&apos;s first doctor to manage schedules and availability.
            </p>
            <Button
              onClick={() => {
                setEditingDoctor(null);
                setShowAddDialog(true);
              }}
              className="bg-[#0d9488] hover:bg-[#0f766e] text-white rounded-full px-5"
            >
              <Plus className="w-4 h-4 mr-1.5" />
              Add Doctor
            </Button>
          </div>
        ) : (
          <div className="grid grid-cols-1 lg:grid-cols-[320px_1fr] xl:grid-cols-[360px_1fr]">
            {/* Left Pane — Doctor Directory */}
            <div className="p-4 border-b lg:border-b-0 lg:border-r border-slate-100 flex flex-col gap-3">
              <h2 className="text-base font-bold text-[#183b37]">Your doctors</h2>

              <div className="relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <Input
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Search by name or specialization..."
                  aria-label="Search doctors by name or specialization"
                  className="pl-9 h-9 rounded-xl border-slate-200 bg-slate-50/60 focus-visible:bg-white text-sm"
                />
              </div>

              {filteredDoctors.length === 0 ? (
                <div className="py-8 text-center text-sm text-slate-500">
                  No doctors match &ldquo;{searchQuery}&rdquo;.
                </div>
              ) : (
                <div className="space-y-2 max-h-[340px] overflow-y-auto pr-0.5">
                  {filteredDoctors.map((doc) => {
                    const docId = getDoctorId(doc);
                    const isSelected = docId === selectedDoctorId;
                    const isWorkingToday = isDoctorWorkingOnDate(doc.workingDays || doc.working_days);
                    const isAvailable = isWorkingToday && doc.is_available !== false;

                    return (
                      <button
                        key={docId}
                        type="button"
                        aria-pressed={isSelected}
                        onClick={() => setSelectedDoctorId(docId)}
                        className={`w-full text-left p-3 rounded-xl border transition-all flex items-center justify-between gap-2.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0d9488] ${isSelected
                          ? 'bg-[#eaf7f4] border-[#0d9488] border-l-4 shadow-xs'
                          : 'bg-white border-slate-200 hover:bg-slate-50/80'
                          }`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <div className="w-10 h-10 rounded-full overflow-hidden shrink-0 bg-[#e6f6f2] text-[#0d9488] flex items-center justify-center font-semibold text-sm">
                            {doc.image ? (
                              <ImageWithFallback
                                src={doc.image}
                                alt={doc.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              getInitials(doc.name)
                            )}
                          </div>
                          <div className="min-w-0">
                            <p className="text-sm font-bold text-[#183b37] leading-snug break-words">
                              {doc.name}
                            </p>
                            <p className="text-xs text-slate-500 truncate">{doc.specialization}</p>
                          </div>
                        </div>

                        <Badge
                          className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold border-0 shrink-0 ${!isWorkingToday
                            ? 'bg-slate-100 text-slate-500'
                            : isAvailable
                              ? 'bg-[#e6f6f2] text-[#0d9488]'
                              : 'bg-rose-50 text-rose-600'
                            }`}
                        >
                          {!isWorkingToday ? 'Off Today' : isAvailable ? 'Available' : 'Unavailable'}
                        </Badge>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Right Pane — Selected Doctor Details */}
            <div className="p-5">
              {!selectedDoctor ? (
                <div className="h-full min-h-[320px] flex flex-col items-center justify-center text-center text-slate-500">
                  <Search className="w-10 h-10 text-slate-300 mb-2" />
                  <p className="text-sm font-medium text-[#183b37]">No doctor selected</p>
                  <p className="text-xs text-slate-400 mt-1">
                    {filteredDoctors.length === 0
                      ? 'Try clearing or adjusting your search query.'
                      : 'Select a doctor from the directory to view details.'}
                  </p>
                </div>
              ) : (
                (() => {
                  const docId = getDoctorId(selectedDoctor);
                  const workingDays: string[] =
                    selectedDoctor.workingDays || selectedDoctor.working_days || [];
                  const isWorkingToday = isDoctorWorkingOnDate(workingDays);
                  const isAvailable = isWorkingToday && selectedDoctor.is_available !== false;
                  const fee = selectedDoctor.consultationFee ?? selectedDoctor.consultation_fee ?? 0;
                  const duration =
                    selectedDoctor.avgServiceDuration ?? selectedDoctor.avg_service_duration ?? 15;
                  const startTime = selectedDoctor.startTime || selectedDoctor.start_time || '09:00';
                  const endTime = selectedDoctor.endTime || selectedDoctor.end_time || '17:00';
                  const ratingVal = Number(selectedDoctor.rating);
                  const hasRating = ratingVal > 0;

                  return (
                    <div className="space-y-4">
                      {/* Profile Header & Controls */}
                      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
                        <div className="flex items-start gap-4 min-w-0">
                          <div className="w-16 h-16 rounded-full overflow-hidden shrink-0 bg-[#e6f6f2] text-[#0d9488] flex items-center justify-center font-bold text-xl border border-slate-100">
                            {selectedDoctor.image ? (
                              <ImageWithFallback
                                src={selectedDoctor.image}
                                alt={selectedDoctor.name}
                                className="w-full h-full object-cover"
                              />
                            ) : (
                              getInitials(selectedDoctor.name)
                            )}
                          </div>
                          <div className="min-w-0">
                            <h2 className="text-xl font-bold text-[#183b37] leading-tight">
                              {selectedDoctor.name}
                            </h2>
                            {selectedDoctor.qualification && (
                              <p className="text-sm text-slate-500 mt-0.5">
                                {selectedDoctor.qualification}
                              </p>
                            )}
                            <div className="flex flex-wrap items-center gap-2 mt-2">
                              <Badge className="bg-[#e6f6f2] text-[#0d9488] hover:bg-[#e6f6f2] border-0 rounded-full px-2.5 py-0.5 text-xs font-semibold">
                                {selectedDoctor.specialization}
                              </Badge>
                              <Badge className="bg-amber-50 text-amber-700 hover:bg-amber-50 border-0 rounded-full px-2.5 py-0.5 text-xs font-semibold inline-flex items-center gap-1">
                                <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
                                {hasRating ? ratingVal.toFixed(1) : 'New'}
                              </Badge>
                              {selectedDoctor.experience !== undefined && selectedDoctor.experience !== null && (
                                <span className="text-xs text-slate-500">
                                  · {selectedDoctor.experience === 0 ? 'Fresh' : `${selectedDoctor.experience} years experience`}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        {/* Availability Switch + Actions Menu */}
                        <div className="flex items-center gap-2.5 shrink-0 self-start">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-semibold text-[#183b37]">
                              {!isWorkingToday
                                ? 'Off Today'
                                : isAvailable
                                  ? 'Available'
                                  : 'Unavailable'}
                            </span>
                            <button
                              type="button"
                              role="switch"
                              aria-checked={isAvailable}
                              aria-label={`Toggle availability for ${selectedDoctor.name}`}
                              disabled={!isWorkingToday}
                              onClick={() =>
                                handleAvailabilityToggle(
                                  docId,
                                  selectedDoctor.is_available !== false,
                                  isWorkingToday
                                )
                              }
                              className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0d9488] focus-visible:ring-offset-2 ${!isWorkingToday
                                ? 'bg-slate-200 cursor-not-allowed opacity-60'
                                : isAvailable
                                  ? 'bg-[#0d9488] cursor-pointer'
                                  : 'bg-slate-300 cursor-pointer'
                                }`}
                            >
                              <span
                                className={`inline-block h-4 w-4 transform rounded-full bg-white shadow-xs transition-transform ${isAvailable ? 'translate-x-6' : 'translate-x-1'
                                  }`}
                              />
                            </button>
                          </div>

                          <Popover open={actionsMenuOpen} onOpenChange={setActionsMenuOpen}>
                            <PopoverTrigger asChild>
                              <Button
                                type="button"
                                variant="outline"
                                size="icon"
                                aria-label="Doctor actions"
                                className="h-8 w-8 rounded-lg border-slate-200 text-slate-600 hover:bg-slate-50"
                              >
                                <MoreHorizontal className="w-4 h-4" />
                              </Button>
                            </PopoverTrigger>
                            <PopoverContent align="end" className="w-44 p-1.5 rounded-xl">
                              <button
                                type="button"
                                onClick={() => {
                                  setActionsMenuOpen(false);
                                  setEditingDoctor(selectedDoctor);
                                  setShowAddDialog(true);
                                }}
                                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-[#183b37] hover:bg-slate-100 rounded-lg transition-colors text-left"
                              >
                                <Pencil className="w-3.5 h-3.5 text-slate-500" />
                                Edit doctor
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDelete(docId)}
                                className="w-full flex items-center gap-2 px-3 py-2 text-sm text-rose-600 hover:bg-rose-50 rounded-lg transition-colors text-left"
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                Delete doctor
                              </button>
                            </PopoverContent>
                          </Popover>
                        </div>
                      </div>

                      {/* Fee & Duration Info Cards */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                        <div className="p-4 rounded-xl border border-slate-200/80 bg-white flex items-center gap-3.5">
                          <div className="w-10 h-10 rounded-xl bg-[#e6f6f2] text-[#0d9488] flex items-center justify-center shrink-0">
                            <Banknote className="w-5 h-5" />
                          </div>
                          <div>
                            <p className="text-base font-bold text-[#183b37]">
                              PKR {Number(fee).toLocaleString()}
                            </p>
                            <p className="text-xs text-slate-500">Consultation fee</p>
                          </div>
                        </div>

                        <div className="p-4 rounded-xl border border-slate-200/80 bg-white flex items-center gap-3.5">
                          <div className="w-10 h-10 rounded-xl bg-[#e6f6f2] text-[#0d9488] flex items-center justify-center shrink-0">
                            <Timer className="w-5 h-5" />
                          </div>
                          <div>
                            <p className="text-base font-bold text-[#183b37]">{duration} min</p>
                            <p className="text-xs text-slate-500">Per patient</p>
                          </div>
                        </div>
                      </div>

                      {/* Weekly Schedule */}
                      <div className="space-y-3">
                        <h3 className="text-sm font-bold text-[#183b37]">Weekly schedule</h3>
                        <div className="grid grid-cols-10 gap-2">
                          {DAYS_OF_WEEK.map((day) => {
                            const isActiveDay = workingDays.some(
                              (wd) => wd.toLowerCase().slice(0, 3) === day.toLowerCase()
                            );
                            return (
                              <div
                                key={day}
                                className={`h-10 rounded-xl text-xs font-semibold flex items-center justify-center ${isActiveDay
                                  ? 'bg-[#0d9488] text-white'
                                  : 'bg-slate-100 text-slate-400'
                                  }`}
                              >
                                {day}
                              </div>
                            );
                          })}
                        </div>
                        {workingDays.length > 0 && (
                          <p className="text-xs text-slate-500">
                            {workingDays.join(', ')}
                          </p>
                        )}
                      </div>

                      {/* Consultation Hours Panel */}
                      <div className="p-4 rounded-lg bg-[#eaf7f4] flex items-center gap-3.5">
                        <div className="w-9 h-9 rounded-full bg-white/80 text-[#0d9488] flex items-center justify-center shrink-0">
                          <Clock className="w-4 h-4" />
                        </div>
                        <div>
                          <p className="text-xs text-slate-600 font-medium">Consultation hours</p>
                          <p className="text-sm font-bold text-[#183b37] mt-0.5">
                            {formatTime12h(startTime)} – {formatTime12h(endTime)}
                          </p>
                        </div>
                      </div>
                    </div>
                  );
                })()
              )}
            </div>
          </div>
        )}
      </Card>

      {/* Add / Edit Doctor Dialog */}
      {showAddDialog && (
        <AddDoctorDialog
          onClose={() => {
            setShowAddDialog(false);
            setEditingDoctor(null);
          }}
          initialData={editingDoctor}
          onSave={handleSaveDoctor}
        />
      )}
    </div>
  );
}
