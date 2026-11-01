'use client';

import { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { Building2, Phone, Mail, Clock, Save } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Card } from '../ui/card';
import { Textarea } from '../ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { Skeleton } from '../ui/skeleton';
import { toast } from 'sonner';

interface ClinicSettingsProps {
  clinicData?: any;
}

export function ClinicSettings({ clinicData: initialClinicData }: ClinicSettingsProps) {
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Form state preserving exact original UI fields
  const [formData, setFormData] = useState({
    clinicName: '',
    clinicType: 'general',
    license: 'HC-2026-1234',
    address: '',
    phone: '',
    email: '',
    emergencyPhone: '+92-51-9876543',
    website: '',
    weekdayStart: '08:00',
    weekdayEnd: '20:00',
    saturdayStart: '09:00',
    saturdayEnd: '18:00',
    sundayStart: '10:00',
    sundayEnd: '16:00',
    avgDuration: '15',
    bufferTime: '5',
    gracePeriod: '10',
    advanceBooking: '30',
    notifyBooking: true,
    notifyReminder: true,
    notifyTurn: true,
    notifyDelay: true,
    requestFeedback: false,
  });

  // Fetch real clinic settings on mount
  useEffect(() => {
    async function fetchClinicSettings() {
      try {
        const res = await fetch('/api/admin/clinics');
        const json = await res.json();
        if (json.success && json.data) {
          const c = json.data;
          setFormData((prev) => ({
            ...prev,
            clinicName: c.clinicName || '',
            address: c.address || '',
            phone: c.phone || '',
            email: c.email || '',
            website: c.website || '',
            weekdayStart: c.openTime || '08:00',
            weekdayEnd: c.closeTime || '20:00',
            advanceBooking: String(c.advanceBookingDays ?? 15),
          }));
        }
      } catch (err) {
        console.error('Error fetching clinic settings:', err);
      } finally {
        setLoading(false);
      }
    }
    fetchClinicSettings();
  }, []);

  const handleChange = (field: string, value: any) => {
    setFormData((prev) => ({ ...prev, [field]: value }));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await fetch('/api/admin/clinics', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          clinicName: formData.clinicName,
          address: formData.address,
          phone: formData.phone,
          email: formData.email,
          website: formData.website,
          openTime: formData.weekdayStart,
          closeTime: formData.weekdayEnd,
          advanceBookingDays: (() => {
            const parsed = parseInt(formData.advanceBooking, 10);
            return Number.isNaN(parsed) ? 15 : Math.max(0, Math.min(90, parsed));
          })(),
        }),
      });

      const json = await res.json();
      if (json.success) {
        toast.success('Settings saved successfully!');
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
          <Skeleton className="h-12 w-full rounded-xl" />
          <div className="grid grid-cols-2 gap-4">
            <Skeleton className="h-12 w-full rounded-xl" />
            <Skeleton className="h-12 w-full rounded-xl" />
          </div>
          <Skeleton className="h-20 w-full rounded-xl" />
        </Card>
        <Card className="p-6 space-y-4">
          <Skeleton className="h-6 w-48 mb-4" />
          <div className="grid grid-cols-2 gap-4">
            <Skeleton className="h-12 w-full rounded-xl" />
            <Skeleton className="h-12 w-full rounded-xl" />
          </div>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl">
      {/* Header */}
      <div>
        <h2 className="text-2xl text-gray-900 mb-2">Clinic Settings</h2>
        <p className="text-gray-500">Manage your clinic information and preferences</p>
      </div>

      {/* Basic Information */}
      <Card className="p-6">
        <h3 className="text-lg text-gray-900 mb-6 flex items-center gap-2">
          <Building2 className="w-5 h-5" />
          Basic Information
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="clinic-name">Clinic Name</Label>
            <Input
              id="clinic-name"
              value={formData.clinicName}
              onChange={(e) => handleChange('clinicName', e.target.value)}
              className="h-12"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="clinic-type">Clinic Type</Label>
            <Select value={formData.clinicType} onValueChange={(val) => handleChange('clinicType', val)}>
              <SelectTrigger className="h-12">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="general">General</SelectItem>
                <SelectItem value="specialist">Specialist</SelectItem>
                <SelectItem value="dental">Dental</SelectItem>
                <SelectItem value="diagnostic">Diagnostic Lab</SelectItem>
                <SelectItem value="physiotherapy">Physiotherapy</SelectItem>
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
            <Label htmlFor="address">Address</Label>
            <Textarea
              id="address"
              value={formData.address}
              onChange={(e) => handleChange('address', e.target.value)}
              rows={3}
            />
          </div>
        </div>
      </Card>

      {/* Contact Information */}
      <Card className="p-6">
        <h3 className="text-lg text-gray-900 mb-6 flex items-center gap-2">
          <Phone className="w-5 h-5" />
          Contact Information
        </h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2">
            <Label htmlFor="phone">Phone Number</Label>
            <Input
              id="phone"
              value={formData.phone}
              onChange={(e) => handleChange('phone', e.target.value)}
              className="h-12"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="email">Email Address</Label>
            <Input
              id="email"
              type="email"
              value={formData.email}
              onChange={(e) => handleChange('email', e.target.value)}
              className="h-12"
            />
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

      {/* Operating Hours */}
      <Card className="p-6">
        <h3 className="text-lg text-gray-900 mb-6 flex items-center gap-2">
          <Clock className="w-5 h-5" />
          Operating Hours
        </h3>

        <div className="space-y-4">
          {[
            { day: 'Monday - Friday', startKey: 'weekdayStart', endKey: 'weekdayEnd' },
            { day: 'Saturday', startKey: 'saturdayStart', endKey: 'saturdayEnd' },
            { day: 'Sunday', startKey: 'sundayStart', endKey: 'sundayEnd' }
          ].map((schedule) => (
            <div key={schedule.day} className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center p-4 bg-gray-50 rounded-xl">
              <div className="text-gray-900 font-medium">{schedule.day}</div>
              <div className="space-y-2">
                <Label className="text-xs">Start Time</Label>
                <Input
                  type="time"
                  value={(formData as any)[schedule.startKey]}
                  onChange={(e) => handleChange(schedule.startKey, e.target.value)}
                  className="h-10"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs">End Time</Label>
                <Input
                  type="time"
                  value={(formData as any)[schedule.endKey]}
                  onChange={(e) => handleChange(schedule.endKey, e.target.value)}
                  className="h-10"
                />
              </div>
            </div>
          ))}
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
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="advance-booking">Advance Booking (days)</Label>
            <Input
              id="advance-booking"
              type="number"
              value={formData.advanceBooking}
              onChange={(e) => handleChange('advanceBooking', e.target.value)}
              className="h-12"
            />
          </div>
        </div>
      </Card>

      {/* Notification Settings */}
      <Card className="p-6">
        <h3 className="text-lg text-gray-900 mb-6 font-semibold">Notification Settings</h3>

        <div className="space-y-4">
          {[
            { id: 'notifyBooking', label: 'Send booking confirmation' },
            { id: 'notifyReminder', label: 'Send appointment reminders' },
            { id: 'notifyTurn', label: 'Notify when it\'s patient\'s turn' },
            { id: 'notifyDelay', label: 'Send delay notifications' },
            { id: 'requestFeedback', label: 'Request feedback after visit' }
          ].map((setting) => (
            <label key={setting.id} className="flex items-center gap-3 p-3 hover:bg-gray-50 rounded-xl cursor-pointer">
              <input
                type="checkbox"
                checked={(formData as any)[setting.id]}
                onChange={(e) => handleChange(setting.id, e.target.checked)}
                className="w-5 h-5 rounded border-gray-300 text-teal-600 focus:ring-teal-500"
              />
              <span className="text-gray-900">{setting.label}</span>
            </label>
          ))}
        </div>
      </Card>

      {/* Save Button */}
      <div className="flex justify-end gap-3">
        <Button variant="outline" className="h-12 px-6">
          Cancel
        </Button>
        <Button
          onClick={handleSave}
          disabled={saving}
          className="h-12 px-6 bg-gradient-to-r from-teal-500 to-teal-600 hover:from-teal-600 hover:to-teal-700 text-white"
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
