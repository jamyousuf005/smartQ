'use client';

import { useState, useEffect, useRef } from 'react';
import { Building2, Phone, Clock, Save, ChevronDown, Check } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Card } from '../ui/card';
import { Textarea } from '../ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Skeleton } from '../ui/skeleton';
import { toast } from 'sonner';

const DAYS_OF_WEEK = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

export function ClinicSettings(_props: { clinicData?: unknown }) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [openDropdown, setOpenDropdown] = useState<'openTime' | 'closeTime' | null>(null);

  const openTimeRef = useRef<HTMLDivElement>(null);
  const closeTimeRef = useRef<HTMLDivElement>(null);

  // Form state preserving original settings plus Start Page operating days & times
  const [formData, setFormData] = useState({
    clinicName: '',
    clinicType: 'general',
    license: 'HC-2026-1234',
    address: '',
    phone: '',
    email: '',
    emergencyPhone: '+92-51-9876543',
    website: '',
    openTime: '08:00',
    closeTime: '20:00',
    workingDays: ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as string[],
    avgDuration: '15',
    bufferTime: '5',
    gracePeriod: '10',
    advanceBooking: '30',
    notifyBooking: true,
    notifyReminder: true,
    notifyTurn: true,
    notifyDelay: true,
    requestFeedback: false,
    onlinePaymentRequired: false,
  });
  const [savedData, setSavedData] = useState(formData);
  const [errors, setErrors] = useState<Record<string, string>>({});

  // Close custom dropdowns on click outside
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (openDropdown === 'openTime' && openTimeRef.current && !openTimeRef.current.contains(target)) {
        setOpenDropdown(null);
      }
      if (openDropdown === 'closeTime' && closeTimeRef.current && !closeTimeRef.current.contains(target)) {
        setOpenDropdown(null);
      }
    }
    if (openDropdown) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [openDropdown]);

  // Generate 30-minute time slots (00:00 to 23:30)
  const timeSlots = Array.from({ length: 48 }, (_, i) => {
    const hours = Math.floor(i / 2).toString().padStart(2, '0');
    const minutes = i % 2 === 0 ? '00' : '30';
    const value = `${hours}:${minutes}`;
    const hNum = Math.floor(i / 2);
    const period = hNum >= 12 ? 'PM' : 'AM';
    const displayH = hNum === 0 ? 12 : hNum > 12 ? hNum - 12 : hNum;
    const label = `${displayH.toString().padStart(2, '0')}:${minutes} ${period}`;
    return { value, label };
  });

  // Opening time options strictly start from 06:00 AM onwards (matching ClinicSetupForm)
  const openingTimeSlots = timeSlots.filter(slot => slot.value >= '06:00');

  // Allowed closing time options based on selected opening time
  const getAvailableClosingSlots = (openTime: string) => {
    if (!openTime) return [];
    return timeSlots.filter((slot) => {
      const isLaterSameDay = slot.value > openTime;
      const isOvernightUpTo1AM = slot.value === '00:00' || slot.value === '00:30' || slot.value === '01:00';
      return isLaterSameDay || isOvernightUpTo1AM;
    });
  };

  const formatTimeDisplay = (timeVal: string) => {
    if (!timeVal) return '';
    const found = timeSlots.find(t => t.value === timeVal);
    if (found) return found.label;
    const [hStr, mStr] = timeVal.split(':');
    const h = parseInt(hStr, 10);
    if (isNaN(h)) return timeVal;
    const period = h >= 12 ? 'PM' : 'AM';
    const displayH = h === 0 ? 12 : h > 12 ? h - 12 : h;
    return `${displayH.toString().padStart(2, '0')}:${mStr || '00'} ${period}`;
  };

  const toggleDay = (day: string) => {
    setFormData((prev) => {
      const current = prev.workingDays || [];
      const updated = current.includes(day)
        ? current.filter((d) => d !== day)
        : [...current, day];
      if (updated.length > 0) {
        setErrors((errs) => {
          const next = { ...errs };
          delete next.workingDays;
          return next;
        });
      }
      return { ...prev, workingDays: updated };
    });
  };

  // Fetch real clinic settings on mount
  useEffect(() => {
    async function fetchClinicSettings() {
      try {
        const res = await fetch('/api/admin/clinics');
        const json = await res.json();
        if (!res.ok || !json.success) throw new Error(json.error || 'Could not load clinic settings');
        if (json.data) {
          const c = json.data;
          const nextFormData = {
            clinicName: c.clinicName || '',
            clinicType: c.clinicType || 'general',
            license: c.license || '',
            address: c.address || '',
            phone: c.phone || '',
            email: c.email || '',
            emergencyPhone: c.emergencyPhone || '',
            website: c.website || '',
            openTime: c.openTime || '08:00',
            closeTime: c.closeTime || '20:00',
            workingDays: Array.isArray(c.workingDays) && c.workingDays.length > 0 ? c.workingDays : ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
            avgDuration: String(c.avgDuration ?? 15),
            bufferTime: String(c.bufferTime ?? 5),
            gracePeriod: String(c.gracePeriod ?? 10),
            advanceBooking: String(c.advanceBookingDays ?? 15),
            notifyBooking: c.notificationSettings?.notifyBooking ?? true,
            notifyReminder: c.notificationSettings?.notifyReminder ?? true,
            notifyTurn: c.notificationSettings?.notifyTurn ?? true,
            notifyDelay: c.notificationSettings?.notifyDelay ?? true,
            requestFeedback: c.notificationSettings?.requestFeedback ?? false,
            onlinePaymentRequired: c.onlinePaymentRequired ?? false,
          };
          setFormData(nextFormData);
          setSavedData(nextFormData);
        }
      } catch (err) {
        console.error('Error fetching clinic settings:', err);
        toast.error(err instanceof Error ? err.message : 'Failed to load clinic settings');
      } finally {
        setLoading(false);
      }
    }
    fetchClinicSettings();
  }, []);

  const handleChange = (field: string, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
    setErrors((prev) => {
      const next = { ...prev };
      delete next[field];
      return next;
    });
  };

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!formData.clinicName?.trim()) errs.clinicName = 'Clinic name is required';
    if (!formData.address?.trim()) errs.address = 'Address is required';
    if (!formData.phone?.trim()) errs.phone = 'Phone number is required';
    if (!formData.email?.trim()) errs.email = 'Email address is required';

    if (!formData.openTime) errs.openTime = 'Opening time is required';
    else if (formData.openTime < '06:00') errs.openTime = 'Opening time must be 06:00 AM or later';

    if (!formData.closeTime) {
      errs.closeTime = 'Closing time is required';
    } else if (formData.openTime) {
      const allowedSlots = getAvailableClosingSlots(formData.openTime);
      const isValid = allowedSlots.some(s => s.value === formData.closeTime);
      if (!isValid) {
        errs.closeTime = 'Closing time must be after opening time and cannot exceed 01:00 AM';
      }
    }

    if (!formData.workingDays || formData.workingDays.length === 0) {
      errs.workingDays = 'Please select at least one active working day';
    }

    setErrors(errs);
    if (Object.keys(errs).length > 0) {
      toast.error('Please fix the errors before saving');
      return false;
    }
    return true;
  };

  const handleSave = async () => {
    if (!validate()) return;
    setSaving(true);
    try {
      const parsedAdvanceBooking = Number.parseInt(formData.advanceBooking, 10);
      const advanceBookingDays = Number.isNaN(parsedAdvanceBooking)
        ? 15
        : Math.max(0, Math.min(90, parsedAdvanceBooking));

      const res = await fetch('/api/admin/clinics', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clinicName: formData.clinicName,
          address: formData.address,
          phone: formData.phone,
          email: formData.email,
          website: formData.website,
          clinicType: formData.clinicType,
          license: formData.license,
          emergencyPhone: formData.emergencyPhone,
          openTime: formData.openTime,
          closeTime: formData.closeTime,
          workingDays: formData.workingDays,
          avgDuration: Number(formData.avgDuration),
          bufferTime: Number(formData.bufferTime),
          gracePeriod: Number(formData.gracePeriod),
          notificationSettings: {
            notifyBooking: formData.notifyBooking,
            notifyReminder: formData.notifyReminder,
            notifyTurn: formData.notifyTurn,
            notifyDelay: formData.notifyDelay,
            requestFeedback: formData.requestFeedback,
          },
          advanceBookingDays,
          onlinePaymentRequired: formData.onlinePaymentRequired,
        }),
      });

      const json = await res.json();
      if (res.ok && json.success) {
        const persistedFormData = { ...formData, advanceBooking: String(advanceBookingDays) };
        setFormData(persistedFormData);
        setSavedData(persistedFormData);
        toast.success('Clinic settings saved successfully!');
      } else {
        toast.error(json.error || 'Failed to update clinic settings');
      }
    } catch (err: any) {
      console.error('Error saving clinic settings:', err);
      toast.error('Failed to save settings. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-6 max-w-4xl">
        <div>
          <Skeleton className="h-8 w-64 mb-2" />
          <Skeleton className="h-4 w-96" />
        </div>
        <Card className="p-6 space-y-4">
          <Skeleton className="h-6 w-48 mb-4" />
          <div className="grid grid-cols-2 gap-4">
            <Skeleton className="h-12 w-full" />
            <Skeleton className="h-12 w-full" />
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl pb-10">
      <div>
        <h2 className="text-2xl text-gray-900 font-bold">Clinic Settings</h2>
        <p className="text-sm text-gray-500 mt-1">Manage your clinic profile, operating schedule, and appointment rules</p>
      </div>

      {/* Basic Information */}
      <Card className="p-6">
        <h3 className="text-lg text-gray-900 mb-6 flex items-center gap-2 font-semibold">
          <Building2 className="w-5 h-5 text-teal-600" />
          Basic Information
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="clinic-name">Clinic Name *</Label>
            <Input
              id="clinic-name"
              value={formData.clinicName}
              onChange={(e) => handleChange('clinicName', e.target.value)}
              className={`h-12 ${errors.clinicName ? 'border-red-500' : ''}`}
            />
            {errors.clinicName && <p className="text-red-500 text-xs mt-1">{errors.clinicName}</p>}
          </div>

          <div className="space-y-2">
            <Label htmlFor="clinic-type">Clinic Type</Label>
            <Select value={formData.clinicType} onValueChange={(val) => handleChange('clinicType', val)}>
              <SelectTrigger className="h-12 w-full bg-white">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="z-[100]" position="popper">
                <SelectItem value="general">General Clinic</SelectItem>
                <SelectItem value="specialist">Specialist Hospital</SelectItem>
                <SelectItem value="dental">Dental Practice</SelectItem>
                <SelectItem value="diagnostic">Diagnostic Lab</SelectItem>
                <SelectItem value="physiotherapy">Physiotherapy Center</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <div className="space-y-2">
            <Label htmlFor="license">License Number</Label>
            <Input
              id="license"
              value={formData.license}
              onChange={(e) => handleChange('license', e.target.value)}
              className="h-12"
            />
          </div>

          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="address">Address *</Label>
            <Textarea
              id="address"
              value={formData.address}
              onChange={(e) => handleChange('address', e.target.value)}
              rows={3}
              className={errors.address ? 'border-red-500' : ''}
            />
            {errors.address && <p className="text-red-500 text-xs mt-1">{errors.address}</p>}
          </div>
        </div>
      </Card>

      {/* Contact Information */}
      <Card className="p-6">
        <h3 className="text-lg text-gray-900 mb-6 flex items-center gap-2 font-semibold">
          <Phone className="w-5 h-5 text-teal-600" />
          Contact Information
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2">
            <Label htmlFor="phone">Phone Number *</Label>
            <Input
              id="phone"
              value={formData.phone}
              onChange={(e) => handleChange('phone', e.target.value)}
              className={`h-12 ${errors.phone ? 'border-red-500' : ''}`}
            />
            {errors.phone && <p className="text-red-500 text-xs mt-1">{errors.phone}</p>}
          </div>

          <div className="space-y-2">
            <Label htmlFor="email">Email Address *</Label>
            <Input
              id="email"
              type="email"
              value={formData.email}
              onChange={(e) => handleChange('email', e.target.value)}
              className={`h-12 ${errors.email ? 'border-red-500' : ''}`}
            />
            {errors.email && <p className="text-red-500 text-xs mt-1">{errors.email}</p>}
          </div>

          <div className="space-y-2">
            <Label htmlFor="emergency">Emergency Contact</Label>
            <Input
              id="emergency"
              value={formData.emergencyPhone}
              onChange={(e) => handleChange('emergencyPhone', e.target.value)}
              className="h-12"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="website">Website</Label>
            <Input
              id="website"
              value={formData.website}
              onChange={(e) => handleChange('website', e.target.value)}
              className="h-12"
            />
          </div>
        </div>
      </Card>

      {/* Operating Schedule & Active Days (Same validated UI from Start Setup) */}
      <Card className="p-6 space-y-6">
        <div>
          <h3 className="text-lg text-gray-900 mb-1 flex items-center gap-2 font-semibold">
            <Clock className="w-5 h-5 text-teal-600" />
            Operating Schedule & Active Days
          </h3>
          <p className="text-xs text-gray-500">Configure clinic daily operating hours and weekly active days for patient queueing</p>
        </div>

        {/* Operating Hours Dropdowns */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Opening Time */}
          <div className="space-y-2 relative" ref={openTimeRef}>
            <Label htmlFor="openTime">Opening Time *</Label>
            <div className="relative">
              <button
                type="button"
                id="openTime"
                onClick={() => setOpenDropdown(openDropdown === 'openTime' ? null : 'openTime')}
                className={`w-full h-12 pl-3.5 pr-10 rounded-xl border bg-white text-left text-sm flex items-center justify-between transition-all ${
                  openDropdown === 'openTime'
                    ? 'border-teal-500 ring-2 ring-teal-500/20 shadow-sm'
                    : errors.openTime
                    ? 'border-red-500'
                    : 'border-gray-200 hover:border-gray-300'
                }`}
              >
                <span className={formData.openTime ? 'text-gray-900 font-medium' : 'text-gray-400'}>
                  {formData.openTime ? formatTimeDisplay(formData.openTime) : 'Select Opening Time'}
                </span>
                <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform ${openDropdown === 'openTime' ? 'rotate-180 text-teal-600' : ''}`} />
              </button>
            </div>

            {openDropdown === 'openTime' && (
              <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white rounded-2xl shadow-xl border border-gray-100 max-h-60 overflow-y-auto p-1.5 space-y-0.5">
                {openingTimeSlots.map((slot) => (
                  <button
                    key={slot.value}
                    type="button"
                    onClick={() => {
                      handleChange('openTime', slot.value);
                      if (formData.closeTime && formData.closeTime <= slot.value) {
                        handleChange('closeTime', '');
                      }
                      setOpenDropdown(null);
                    }}
                    className={`w-full text-left px-3.5 py-2.5 rounded-xl text-sm transition-colors flex items-center justify-between ${
                      formData.openTime === slot.value
                        ? 'bg-teal-50 text-teal-700 font-semibold'
                        : 'text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    <span>{slot.label}</span>
                    {formData.openTime === slot.value && <Check className="w-4 h-4 text-teal-600" />}
                  </button>
                ))}
              </div>
            )}
            {errors.openTime && <p className="text-red-500 text-xs mt-1">{errors.openTime}</p>}
          </div>

          {/* Closing Time */}
          <div className="space-y-2 relative" ref={closeTimeRef}>
            <Label htmlFor="closeTime">Closing Time *</Label>
            <div className="relative">
              <button
                type="button"
                id="closeTime"
                disabled={!formData.openTime}
                onClick={() => {
                  if (formData.openTime) {
                    setOpenDropdown(openDropdown === 'closeTime' ? null : 'closeTime');
                  }
                }}
                className={`w-full h-12 pl-3.5 pr-10 rounded-xl border text-left text-sm flex items-center justify-between transition-all ${
                  !formData.openTime
                    ? 'bg-gray-100 border-gray-200 text-gray-400 cursor-not-allowed'
                    : openDropdown === 'closeTime'
                    ? 'bg-white border-teal-500 ring-2 ring-teal-500/20 shadow-sm'
                    : errors.closeTime
                    ? 'bg-white border-red-500'
                    : 'bg-white border-gray-200 hover:border-gray-300'
                }`}
              >
                <span className={formData.closeTime ? 'text-gray-900 font-medium' : 'text-gray-400'}>
                  {!formData.openTime
                    ? 'Select opening time first'
                    : formData.closeTime
                    ? formatTimeDisplay(formData.closeTime)
                    : 'Select Closing Time'}
                </span>
                <ChevronDown className={`w-4 h-4 text-gray-400 transition-transform ${openDropdown === 'closeTime' ? 'rotate-180 text-teal-600' : ''}`} />
              </button>
            </div>

            {openDropdown === 'closeTime' && formData.openTime && (
              <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white rounded-2xl shadow-xl border border-gray-100 max-h-60 overflow-y-auto p-1.5 space-y-0.5">
                {getAvailableClosingSlots(formData.openTime).map((slot) => (
                  <button
                    key={slot.value}
                    type="button"
                    onClick={() => {
                      handleChange('closeTime', slot.value);
                      setOpenDropdown(null);
                    }}
                    className={`w-full text-left px-3.5 py-2.5 rounded-xl text-sm transition-colors flex items-center justify-between ${
                      formData.closeTime === slot.value
                        ? 'bg-teal-50 text-teal-700 font-semibold'
                        : 'text-gray-700 hover:bg-gray-50'
                    }`}
                  >
                    <span>{slot.label}</span>
                    {formData.closeTime === slot.value && <Check className="w-4 h-4 text-teal-600" />}
                  </button>
                ))}
              </div>
            )}
            {errors.closeTime && <p className="text-red-500 text-xs mt-1">{errors.closeTime}</p>}
          </div>
        </div>

        {/* Working Days Pill Selector */}
        <div className="space-y-3 pt-2">
          <div className="flex items-center justify-between">
            <Label className="text-sm font-medium text-gray-700">Active Working Days *</Label>
            <span className="text-xs text-gray-400">Selected days: {formData.workingDays.length}</span>
          </div>
          <div className="grid grid-cols-7 gap-2">
            {DAYS_OF_WEEK.map((day) => {
              const isSelected = formData.workingDays.includes(day);
              return (
                <button
                  key={day}
                  type="button"
                  onClick={() => toggleDay(day)}
                  className={`h-12 rounded-xl text-sm font-semibold transition-all flex items-center justify-center ${
                    isSelected
                      ? 'bg-teal-600 text-white shadow-sm ring-2 ring-teal-600/30'
                      : 'bg-gray-100 text-gray-600 hover:bg-gray-200'
                  }`}
                >
                  {day}
                </button>
              );
            })}
          </div>
          {errors.workingDays && <p className="text-red-500 text-xs mt-1">{errors.workingDays}</p>}
        </div>
      </Card>

      {/* Appointment Settings */}
      <Card className="p-6">
        <h3 className="text-lg text-gray-900 mb-6 font-semibold">Appointment Settings</h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2">
            <Label htmlFor="avg-duration">Average Visit Duration (minutes)</Label>
            <Input
              id="avg-duration"
              type="number"
              value={formData.avgDuration}
              onChange={(e) => handleChange('avgDuration', e.target.value)}
              className="h-12"
              min="1"
              max="240"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="buffer-time">Buffer Time Between Appointments (minutes)</Label>
            <Input
              id="buffer-time"
              type="number"
              value={formData.bufferTime}
              onChange={(e) => handleChange('bufferTime', e.target.value)}
              className="h-12"
              min="0"
              max="60"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="grace-period">No-Show Grace Period (minutes)</Label>
            <Input
              id="grace-period"
              type="number"
              value={formData.gracePeriod}
              onChange={(e) => handleChange('gracePeriod', e.target.value)}
              className="h-12"
              min="0"
              max="60"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="advance-booking">Advance Booking Limit (days)</Label>
            <Input
              id="advance-booking"
              type="number"
              value={formData.advanceBooking}
              onChange={(e) => handleChange('advanceBooking', e.target.value)}
              className="h-12"
              min="1"
              max="90"
            />
          </div>
        </div>
      </Card>

      {/* Notification Settings */}
      <Card className="p-6">
        <label className="flex items-start gap-3">
          <input type="checkbox" role="switch" className="mt-1 size-5 accent-teal-600" checked={formData.onlinePaymentRequired} onChange={(event) => handleChange('onlinePaymentRequired', event.target.checked)} />
          <span><span className="block font-semibold">Online payment required</span><span className="mt-1 block text-sm text-slate-500">App patients pay the full consultation fee online before a token is confirmed. Walk-ins still pay at the desk.</span></span>
        </label>
      </Card>
      <Card className="p-6">
        <h3 className="text-lg text-gray-900 mb-6 font-semibold">Notification Settings</h3>

        <div className="space-y-3">
          {[
            { id: 'notifyBooking', label: 'Send booking confirmation' },
            { id: 'notifyReminder', label: 'Send appointment reminders' },
            { id: 'notifyTurn', label: 'Notify when it\'s patient\'s turn' },
            { id: 'notifyDelay', label: 'Send delay notifications' },
            { id: 'requestFeedback', label: 'Request feedback after visit' }
          ].map((setting) => (
            <label key={setting.id} className="flex items-center gap-3 p-3 hover:bg-gray-50 rounded-xl cursor-pointer transition-colors border border-transparent hover:border-gray-100">
              <input
                type="checkbox"
                checked={(formData as any)[setting.id]}
                onChange={(e) => handleChange(setting.id, e.target.checked)}
                className="w-5 h-5 rounded border-gray-300 text-teal-600 focus:ring-teal-500 accent-teal-600"
              />
              <span className="text-gray-900 text-sm font-medium">{setting.label}</span>
            </label>
          ))}
        </div>
      </Card>

      {/* Save Button */}
      <div className="flex justify-end gap-3 pt-2">
        <Button variant="outline" className="h-12 px-6" onClick={() => setFormData(savedData)} disabled={saving}>
          Cancel
        </Button>
        <Button
          onClick={handleSave}
          disabled={saving}
          className="h-12 px-6 bg-gradient-to-r from-teal-500 to-teal-600 hover:from-teal-600 hover:to-teal-700 text-white shadow-sm"
        >
          {saving ? 'Saving...' : (
            <>
              <Save className="w-5 h-5 mr-2" />
              Save Changes
            </>
          )}
        </Button>
      </div>
    </div>
  );
}
