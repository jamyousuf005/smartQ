import { motion } from 'motion/react';
import { Building2, MapPin, Phone, Mail, Clock, Save } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Card } from '../ui/card';
import { Textarea } from '../ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '../ui/select';
import { toast } from 'sonner';

interface ClinicSettingsProps {
  clinicData?: any;
}

export function ClinicSettings({ clinicData }: ClinicSettingsProps) {
  const handleSave = () => {
    toast.success('Settings saved successfully!');
  };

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
              defaultValue={clinicData?.clinicName || "HealthCare Plus Clinic"}
              className="h-12"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="clinic-type">Clinic Type</Label>
            <Select defaultValue="general">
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
              defaultValue="HC-2026-1234"
              className="h-12"
            />
          </div>

          <div className="space-y-2 md:col-span-2">
            <Label htmlFor="address">Address</Label>
            <Textarea
              id="address"
              defaultValue={`${clinicData?.address || 'Blue Area'}, ${clinicData?.city || 'Islamabad'}${clinicData?.state ? `, ${clinicData.state}` : ''}`}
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
              defaultValue={clinicData?.phone || "+92-51-1234567"}
              className="h-12"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="email">Email Address</Label>
            <Input
              id="email"
              type="email"
              defaultValue={clinicData?.email || "info@healthcareplus.pk"}
              className="h-12"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="emergency">Emergency Contact</Label>
            <Input
              id="emergency"
              defaultValue="+92-51-9876543"
              className="h-12"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="website">Website</Label>
            <Input
              id="website"
              defaultValue={clinicData?.website || "www.healthcareplus.pk"}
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
            { day: 'Monday - Friday', start: '08:00', end: '20:00' },
            { day: 'Saturday', start: '09:00', end: '18:00' },
            { day: 'Sunday', start: '10:00', end: '16:00' }
          ].map((schedule) => (
            <div key={schedule.day} className="grid grid-cols-1 md:grid-cols-3 gap-4 items-center p-4 bg-gray-50 rounded-xl">
              <div className="text-gray-900">{schedule.day}</div>
              <div className="space-y-2">
                <Label className="text-xs">Start Time</Label>
                <Input
                  type="time"
                  defaultValue={clinicData?.openTime || schedule.start}
                  className="h-10"
                />
              </div>
              <div className="space-y-2">
                <Label className="text-xs">End Time</Label>
                <Input
                  type="time"
                  defaultValue={clinicData?.closeTime || schedule.end}
                  className="h-10"
                />
              </div>
            </div>
          ))}
        </div>
      </Card>

      {/* Appointment Settings */}
      <Card className="p-6">
        <h3 className="text-lg text-gray-900 mb-6">Appointment Settings</h3>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <div className="space-y-2">
            <Label htmlFor="avg-duration">Average Visit Duration (minutes)</Label>
            <Input
              id="avg-duration"
              type="number"
              defaultValue="15"
              className="h-12"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="buffer-time">Buffer Time Between Appointments (minutes)</Label>
            <Input
              id="buffer-time"
              type="number"
              defaultValue="5"
              className="h-12"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="grace-period">No-Show Grace Period (minutes)</Label>
            <Input
              id="grace-period"
              type="number"
              defaultValue="10"
              className="h-12"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="advance-booking">Advance Booking (days)</Label>
            <Input
              id="advance-booking"
              type="number"
              defaultValue="30"
              className="h-12"
            />
          </div>
        </div>
      </Card>

      {/* Notification Settings */}
      <Card className="p-6">
        <h3 className="text-lg text-gray-900 mb-6">Notification Settings</h3>

        <div className="space-y-4">
          {[
            { id: 'booking', label: 'Send booking confirmation', checked: true },
            { id: 'reminder', label: 'Send appointment reminders', checked: true },
            { id: 'turn', label: 'Notify when it\'s patient\'s turn', checked: true },
            { id: 'delay', label: 'Send delay notifications', checked: true },
            { id: 'feedback', label: 'Request feedback after visit', checked: false }
          ].map((setting) => (
            <label key={setting.id} className="flex items-center gap-3 p-3 hover:bg-gray-50 rounded-xl cursor-pointer">
              <input
                type="checkbox"
                defaultChecked={setting.checked}
                className="w-5 h-5 rounded border-gray-300"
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
          className="h-12 px-6 bg-gradient-to-r from-teal-500 to-teal-600 hover:from-teal-600 hover:to-teal-700 text-white"
        >
          <Save className="w-5 h-5 mr-2" />
          Save Changes
        </Button>
      </div>
    </div>
  );
}
