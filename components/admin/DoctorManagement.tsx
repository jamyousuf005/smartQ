import { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { 
  Plus, 
  Search, 
  Edit2, 
  Trash2, 
  Star, 
  Clock,
  Banknote,
  Calendar
} from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { Skeleton } from '../ui/skeleton';
import { AddDoctorDialog } from './AddDoctorDialog';
import { ImageWithFallback } from '../figma/ImageWithFallback';
import { toast } from 'sonner';
import * as Sentry from '@sentry/nextjs';
import { createClient } from '@/lib/supabase/client';
import { format12HourTime as formatTime12h, isDoctorWorkingOnDate } from '@/lib/utils/time';

export function DoctorManagement() {
  const [searchQuery, setSearchQuery] = useState('');
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [editingDoctor, setEditingDoctor] = useState<any | null>(null);
  const [doctors, setDoctors] = useState<any[]>([]);
  const [isLoading, setIsLoading] = useState(true);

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

  const filteredDoctors = doctors.filter(doctor =>
    (doctor.name || '').toLowerCase().includes(searchQuery.toLowerCase()) ||
    (doctor.specialization || '').toLowerCase().includes(searchQuery.toLowerCase())
  );

  const ratedDoctors = doctors.filter(d => Number(d.rating) > 0);
  const avgRating = ratedDoctors.length > 0
    ? (ratedDoctors.reduce((sum, d) => sum + Number(d.rating), 0) / ratedDoctors.length).toFixed(1)
    : '0.0';
  const activeTodayCount = doctors.filter(d => {
    const isWorkingDay = isDoctorWorkingOnDate(d.workingDays || d.working_days);
    return isWorkingDay && d.is_available !== false;
  }).length;

  const handleDelete = async (doctorId: string) => {
    if (confirm('Are you sure you want to delete this doctor?')) {
      try {
        const res = await fetch(`/api/admin/doctors/${doctorId}`, { method: 'DELETE' });
        const response = await res.json();
        if (response.success) {
          setDoctors(doctors.filter(d => (d.id || d._id) !== doctorId));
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
    if (editingDoctor) {
      setDoctors(doctors.map(d => (d.id || d._id) === (savedDoctor.id || savedDoctor._id) ? savedDoctor : d));
    } else {
      setDoctors([savedDoctor, ...doctors]);
    }
    setShowAddDialog(false);
    setEditingDoctor(null);
  };

  const handleAvailabilityToggle = async (doctorId: string, currentStatus: boolean, isWorkingDay: boolean = true) => {
    if (!isWorkingDay) {
      toast.error('Doctor is not scheduled to work today (Off Day). Shifts cannot be toggled on off days.');
      return;
    }

    const newStatus = !currentStatus;
    
    // Optimistic update
    setDoctors(doctors.map(d => (d.id || d._id) === doctorId ? { ...d, is_available: newStatus } : d));
    
    try {
      const res = await fetch(`/api/admin/doctors/${doctorId}/availability`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ is_available: newStatus }),
      });
      const response = await res.json();
      
      if (response.success) {
        toast.success(newStatus ? 'Doctor marked as Available for today' : 'Doctor marked as Unavailable for today');
        
        // Also sync the queue state
        try {
          const supabase = createClient();
          const { data: { session } } = await supabase.auth.getSession();
          
          const queueAction = newStatus ? 'resume-queue' : 'pause-queue';
          const queueResponse = await fetch('/api/admin/queue/control', {
            method: 'PATCH',
            headers: { 
              'Content-Type': 'application/json',
              'Authorization': `Bearer ${session?.access_token}`
            },
            body: JSON.stringify({ doctorId, action: queueAction }),
          });
          if (!queueResponse.ok) {
            throw new Error(`Queue state sync failed with status ${queueResponse.status}`);
          }
        } catch (qErr) {
          console.error('Queue state error:', qErr);
          Sentry.captureException(qErr, { tags: { area: 'doctor-management', action: 'sync-queue-state' } });
        }

      } else {
        // Revert on failure
        toast.error(response.error || `Failed to update availability for Dr. ${doctors.find(d => (d.id || d._id) === doctorId)?.name || 'Doctor'}.`);
        setDoctors(doctors.map(d => (d.id || d._id) === doctorId ? { ...d, is_available: currentStatus } : d));
      }
    } catch (error: any) {
      toast.error(error?.message || 'Network error: Failed to update availability. Please check your connection.');
      setDoctors(doctors.map(d => (d.id || d._id) === doctorId ? { ...d, is_available: currentStatus } : d));
    }
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div>
          <h2 className="text-2xl text-gray-900 font-bold">Doctor Management</h2>
          <p className="text-gray-500 mt-1">Manage your clinic's doctors and their schedules</p>
        </div>
        <Button
          onClick={() => {
            setEditingDoctor(null);
            setShowAddDialog(true);
          }}
          className="bg-gradient-to-r from-teal-500 to-teal-600 hover:from-teal-600 hover:to-teal-700 text-white"
        >
          <Plus className="w-5 h-5 mr-2" />
          Add Doctor
        </Button>
      </div>

      {/* Stats Cards */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card className="p-4 bg-gradient-to-br from-blue-50 to-blue-100 border-blue-200">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-blue-700 mb-1">Total Doctors</p>
              {isLoading ? (
                <Skeleton className="h-8 w-12 bg-blue-200/60" />
              ) : (
                <p className="text-3xl text-blue-900 font-bold">{doctors.length}</p>
              )}
            </div>
            <div className="w-12 h-12 bg-blue-500 rounded-2xl flex items-center justify-center">
              <Calendar className="w-6 h-6 text-white" />
            </div>
          </div>
        </Card>

        <Card className="p-4 bg-gradient-to-br from-green-50 to-green-100 border-green-200">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-green-700 mb-1">Active Today</p>
              {isLoading ? (
                <Skeleton className="h-8 w-12 bg-green-200/60" />
              ) : (
                <p className="text-3xl text-green-900 font-bold">{activeTodayCount}</p>
              )}
            </div>
            <div className="w-12 h-12 bg-green-500 rounded-2xl flex items-center justify-center">
              <Star className="w-6 h-6 text-white" />
            </div>
          </div>
        </Card>

        <Card className="p-4 bg-gradient-to-br from-purple-50 to-purple-100 border-purple-200">
          <div className="flex items-center justify-between">
            <div>
              <p className="text-sm text-purple-700 mb-1">Avg Rating</p>
              {isLoading ? (
                <Skeleton className="h-8 w-12 bg-purple-200/60" />
              ) : (
                <p className="text-3xl text-purple-900 font-bold">{avgRating}</p>
              )}
            </div>
            <div className="w-12 h-12 bg-purple-500 rounded-2xl flex items-center justify-center">
              <Star className="w-6 h-6 text-white fill-white" />
            </div>
          </div>
        </Card>
      </div>

      {/* Search */}
      <div className="relative">
        <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-5 h-5 text-gray-400" />
        <Input
          type="text"
          placeholder="Search doctors by name or specialization..."
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="pl-10 h-12"
        />
      </div>

      {/* Doctors Grid Skeleton, Empty State, or Content */}
      {isLoading ? (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          {[1, 2].map((n) => (
            <Card key={n} className="p-6 space-y-4">
              {/* Header: Avatar + Info */}
              <div className="flex gap-4 mb-2">
                <Skeleton className="w-20 h-20 rounded-2xl flex-shrink-0" />
                <div className="flex-1 space-y-2">
                  <Skeleton className="h-6 w-36" />
                  <Skeleton className="h-4 w-20" />
                  <Skeleton className="h-4 w-32" />
                </div>
              </div>

              {/* Specialization Badge */}
              <Skeleton className="h-6 w-28 rounded-full mb-4" />

              {/* Fee & Duration */}
              <div className="grid grid-cols-2 gap-3 mb-4">
                <Skeleton className="h-5 w-24" />
                <Skeleton className="h-5 w-32" />
              </div>

              {/* Working Days */}
              <div className="mb-4">
                <Skeleton className="h-3 w-20 mb-2" />
                <div className="flex gap-1">
                  {[1, 2, 3, 4, 5, 6, 7].map((d) => (
                    <Skeleton key={d} className="flex-1 h-8 rounded-lg" />
                  ))}
                </div>
              </div>

              {/* Timing Bar */}
              <Skeleton className="h-11 w-full rounded-xl mb-4" />

              {/* Action Buttons */}
              <div className="flex gap-2">
                <Skeleton className="h-10 flex-1 rounded-xl" />
                <Skeleton className="h-10 flex-1 rounded-xl" />
              </div>
            </Card>
          ))}
        </div>
      ) : filteredDoctors.length === 0 ? (
        <Card className="p-12 text-center border-dashed border-2 border-gray-200">
          <p className="text-lg font-semibold text-gray-900">No doctors found</p>
        </Card>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {filteredDoctors.map((doctor, index) => {
          const isWorkingDay = isDoctorWorkingOnDate(doctor.workingDays || doctor.working_days);
          const effectiveAvailable = isWorkingDay && doctor.is_available !== false;

          return (
          <motion.div
            key={doctor.id || doctor._id || index}
            initial={{ opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ delay: index * 0.05 }}
          >
            <Card className="p-6 hover:shadow-lg transition-shadow">
              <div className="flex gap-4 mb-4">
                <div className="w-20 h-20 rounded-2xl bg-gradient-to-br from-teal-100 to-blue-100 overflow-hidden flex-shrink-0">
                  <ImageWithFallback
                    src={doctor.image}
                    alt={doctor.name}
                    className="w-full h-full object-cover"
                  />
                </div>
                
                <div className="flex-1 min-w-0">
                  <div className="flex justify-between items-start mb-1">
                    <h3 className="text-lg text-gray-900 font-bold">{doctor.name}</h3>
                    <Button
                      variant={!effectiveAvailable && isWorkingDay ? "destructive" : "outline"}
                      size="sm"
                      disabled={!isWorkingDay}
                      className={`h-7 px-3 text-xs font-semibold rounded-full ${
                        !isWorkingDay 
                          ? "bg-slate-200 text-slate-700 border border-slate-300 cursor-not-allowed" 
                          : effectiveAvailable 
                            ? "border-green-500 text-green-700 bg-green-50 hover:bg-green-100" 
                            : "bg-red-50 text-red-700 border-red-300 hover:bg-red-100"
                      }`}
                      onClick={() => handleAvailabilityToggle(doctor.id || doctor._id, doctor.is_available !== false, isWorkingDay)}
                      title={!isWorkingDay ? "Doctor is not scheduled to work today" : undefined}
                    >
                      {!isWorkingDay ? 'Off Today' : (doctor.is_available === false ? 'Unavailable' : 'Available')}
                    </Button>
                  </div>
                  <p className="text-sm text-gray-600 mb-2">{doctor.qualification}</p>
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1">
                      <Star className="w-4 h-4 fill-yellow-400 text-yellow-400" />
                      <span className="text-sm font-semibold">
                        {Number(doctor.rating) > 0 ? Number(doctor.rating).toFixed(1) : 'New'}
                      </span>
                    </div>
                    <span className="text-gray-300">•</span>
                    <span className="text-sm text-gray-600">{doctor.experience} years exp</span>
                  </div>
                </div>
              </div>

              <Badge className="bg-teal-100 text-teal-700 mb-4">
                {doctor.specialization}
              </Badge>

              <div className="grid grid-cols-2 gap-3 mb-4 text-sm">
                <div className="flex items-center gap-2 text-gray-600">
                  <Banknote className="w-4 h-4 text-teal-600" />
                  <span className="font-medium">PKR {doctor.consultationFee}</span>
                </div>
                <div className="flex items-center gap-2 text-gray-600">
                  <Clock className="w-4 h-4 text-teal-600" />
                  <span>ETA: {doctor.avgServiceDuration} min / patient</span>
                </div>
              </div>

              <div className="mb-4">
                <p className="text-xs text-gray-500 mb-2 font-medium">Working Days</p>
                <div className="flex gap-1">
                  {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => (
                    <div
                      key={day}
                      className={`flex-1 h-8 rounded-lg flex items-center justify-center text-xs font-medium ${
                        (doctor.workingDays || []).includes(day)
                          ? 'bg-teal-600 text-white'
                          : 'bg-gray-100 text-gray-400'
                      }`}
                    >
                      {day[0]}
                    </div>
                  ))}
                </div>
              </div>

              <div className="flex items-center gap-2 text-sm text-gray-600 bg-blue-50 p-3 rounded-xl mb-4">
                <Clock className="w-4 h-4 text-blue-600" />
                <span>Timing: {formatTime12h(doctor.startTime)} - {formatTime12h(doctor.endTime)}</span>
              </div>

              <div className="flex gap-2">
                <Button
                  variant="outline"
                  className="flex-1 border-teal-600 text-teal-600 hover:bg-teal-50"
                  onClick={() => {
                    setEditingDoctor(doctor);
                    setShowAddDialog(true);
                  }}
                >
                  <Edit2 className="w-4 h-4 mr-2" />
                  Edit
                </Button>
                <Button
                  variant="outline"
                  className="flex-1 border-red-600 text-red-600 hover:bg-red-50"
                  onClick={() => handleDelete(doctor.id || doctor._id)}
                >
                  <Trash2 className="w-4 h-4 mr-2" />
                  Delete
                </Button>
              </div>
            </Card>
          </motion.div>
          );
        })}
      </div>
      )}

      {/* Add/Edit Doctor Dialog */}
      {showAddDialog && (
        <AddDoctorDialog
          initialData={editingDoctor}
          onClose={() => {
            setShowAddDialog(false);
            setEditingDoctor(null);
          }}
          onSave={handleSaveDoctor}
        />
      )}
    </div>
  );
}
