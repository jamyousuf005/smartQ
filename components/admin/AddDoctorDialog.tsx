import { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { X } from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { toast } from 'sonner';
import { Doctor } from '@/types/doctor';
import { doctorSchema } from '@/lib/schemas/doctor';
import { to24HourTime } from '@/lib/utils/time';

interface AddDoctorDialogProps {
  onClose: () => void;
  onSave: (doctor: any) => void;
  initialData?: any;
}

export function AddDoctorDialog({ onClose, onSave, initialData }: AddDoctorDialogProps) {
  const [formData, setFormData] = useState({
    name: initialData?.name || '',
    qualification: initialData?.qualification || '',
    experience: initialData?.experience?.toString() || '',
    specialization: initialData?.specialization || '',
    consultationFee: initialData?.consultationFee?.toString() || '',
    avgServiceDuration: initialData?.avgServiceDuration?.toString() || '',
    startTime: to24HourTime(initialData?.startTime),
    endTime: to24HourTime(initialData?.endTime),
    maxTokensPerDay: initialData?.maxTokensPerDay?.toString() || ''
  });

  const [selectedDays, setSelectedDays] = useState<string[]>(initialData?.workingDays || []);
  const [clinicWorkingDays, setClinicWorkingDays] = useState<string[] | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/admin/clinics')
      .then((res) => res.json())
      .then((json) => {
        if (!active) return;
        const daysList = json?.data?.workingDays;
        if (Array.isArray(daysList) && daysList.length > 0) {
          setClinicWorkingDays(daysList);
          setSelectedDays((prev) => prev.filter((d) => daysList.includes(d)));
        }
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  const toggleDay = (day: string) => {
    setSelectedDays(prev =>
      prev.includes(day) ? prev.filter(d => d !== day) : [...prev, day]
    );
  };

  const [errors, setErrors] = useState<Partial<Record<keyof typeof formData | 'workingDays', string>>>({});
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [imageFile, setImageFile] = useState<File | null>(null);
  const [imagePreview, setImagePreview] = useState<string | null>(initialData?.image || null);

  const handleImageChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      if (!file.type.startsWith('image/')) {
        toast.error('Please select a valid image file');
        return;
      }
      if (file.size > 10 * 1024 * 1024) {
        toast.error('Image size must be less than 10MB');
        return;
      }
      setImageFile(file);
      const reader = new FileReader();
      reader.onloadend = () => {
        setImagePreview(reader.result as string);
      };
      reader.readAsDataURL(file);
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    
    // Prepare data for validation
    const submitData = {
      ...formData,
      workingDays: selectedDays
    };

    // Client-side validation
    const result = doctorSchema.safeParse(submitData);
    if (!result.success) {
      const newErrors: Partial<Record<keyof typeof formData | 'workingDays', string>> = {};
      result.error.issues.forEach(issue => {
        const path = issue.path[0] as keyof typeof formData | 'workingDays';
        newErrors[path] = issue.message;
      });
      setErrors(newErrors);
      toast.error('Please fix the errors before proceeding');
      return;
    }

    setErrors({});
    setIsSubmitting(true);

    try {
      let finalImageUrl: string | null = imagePreview ? (initialData?.image || null) : null;

      if (imageFile) {
        const uploadFormData = new FormData();
        uploadFormData.append('file', imageFile);
        uploadFormData.append('folder', 'doctors');

        const uploadRes = await fetch('/api/files/upload', {
          method: 'POST',
          body: uploadFormData,
        });
        const uploadData = await uploadRes.json();
        if (!uploadRes.ok || !uploadData.success) {
          throw new Error(uploadData.error || 'Failed to upload doctor image');
        }
        finalImageUrl = uploadData.data?.publicUrl || null;
      }

      const payload = {
        name: result.data.name,
        qualification: result.data.qualification,
        experience: Number(result.data.experience),
        specialization: result.data.specialization,
        consultationFee: Number(result.data.consultationFee),
        avgServiceDuration: Number(result.data.avgServiceDuration),
        workingDays: result.data.workingDays,
        startTime: result.data.startTime,
        endTime: result.data.endTime,
        maxTokensPerDay: Number(result.data.maxTokensPerDay || 30),
        image: finalImageUrl,
      };

      const docId = initialData?.id || initialData?._id;

      if (docId) {
        const res = await fetch(`/api/admin/doctors/${docId}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const response = await res.json();

        if (response.success) {
          toast.success('Doctor updated successfully!');
          onSave(response.data);
        } else {
          toast.error(response.error || 'Failed to update doctor');
        }
      } else {
        const res = await fetch('/api/admin/doctors', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        });
        const response = await res.json();

        if (response.success) {
          toast.success('Doctor added successfully!');
          onSave(response.data);
        } else {
          toast.error(response.error || 'Failed to add doctor');
        }
      }
    } catch (error: any) {
      console.error(error);
      toast.error(error?.message || 'An unexpected error occurred');
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
      <motion.div
        initial={{ opacity: 0, scale: 0.95 }}
        animate={{ opacity: 1, scale: 1 }}
        className="bg-white rounded-3xl shadow-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto"
      >
        <div className="sticky top-0 bg-white border-b border-gray-200 p-6 flex items-center justify-between">
          <h2 className="text-xl text-gray-900">{initialData ? 'Edit Doctor' : 'Add New Doctor'}</h2>
          <Button
            variant="ghost"
            size="icon"
            onClick={onClose}
            className="hover:bg-gray-100 rounded-xl transition-colors"
          >
            <X className="w-5 h-5" />
          </Button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-6">
          <div className="flex flex-col items-center justify-center mb-6">
            <div className="relative w-24 h-24 rounded-full bg-gray-100 flex items-center justify-center overflow-hidden mb-2 border border-gray-200">
              {imagePreview ? (
                <img src={imagePreview} alt="Preview" className="w-full h-full object-cover" />
              ) : (
                <span className="text-gray-400 text-sm text-center">No<br/>Image</span>
              )}
            </div>
            <div className="flex items-center gap-3">
              <Label htmlFor="image" className="cursor-pointer text-teal-600 hover:text-teal-700 text-sm font-medium">
                {imagePreview ? 'Change Photo' : 'Upload Photo'}
              </Label>
              {imagePreview && (
                <button
                  type="button"
                  onClick={() => {
                    setImageFile(null);
                    setImagePreview(null);
                  }}
                  className="text-red-500 hover:text-red-700 text-sm font-medium"
                >
                  Remove
                </button>
              )}
            </div>
            <Input 
              id="image" 
              type="file" 
              accept="image/*" 
              className="hidden" 
              onChange={handleImageChange}
            />
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="name">Full Name *</Label>
              <Input
                id="name"
                value={formData.name}
                onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                placeholder="Dr. John Doe"
                className={errors.name ? 'border-red-500' : ''}
                required
              />
              {errors.name && <p className="text-red-500 text-xs mt-1">{errors.name}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="qualification">Qualification *</Label>
              <Input
                id="qualification"
                value={formData.qualification}
                onChange={(e) => setFormData({ ...formData, qualification: e.target.value })}
                placeholder="MBBS, FCPS"
                className={errors.qualification ? 'border-red-500' : ''}
                required
              />
              {errors.qualification && <p className="text-red-500 text-xs mt-1">{errors.qualification}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="specialization">Specialization *</Label>
              <Input
                id="specialization"
                value={formData.specialization}
                onChange={(e) => setFormData({ ...formData, specialization: e.target.value })}
                placeholder="Cardiologist"
                className={errors.specialization ? 'border-red-500' : ''}
                required
              />
              {errors.specialization && <p className="text-red-500 text-xs mt-1">{errors.specialization}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="experience">Experience (years)</Label>
              <Input
                id="experience"
                type="number"
                min={0}
                step={1}
                value={formData.experience}
                onKeyDown={(e) => {
                  if (e.key === '-' || e.key === 'e' || e.key === 'E') e.preventDefault();
                }}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '' || Number(val) >= 0) {
                    setFormData({ ...formData, experience: val });
                  }
                }}
                placeholder="10"
                className={errors.experience ? 'border-red-500' : ''}
              />
              {errors.experience && <p className="text-red-500 text-xs mt-1">{errors.experience}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="fee">Consultation Fee (PKR)</Label>
              <Input
                id="fee"
                type="number"
                min={0}
                step={1}
                value={formData.consultationFee}
                onKeyDown={(e) => {
                  if (e.key === '-' || e.key === 'e' || e.key === 'E') e.preventDefault();
                }}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '' || Number(val) >= 0) {
                    setFormData({ ...formData, consultationFee: val });
                  }
                }}
                placeholder="2000"
                className={errors.consultationFee ? 'border-red-500' : ''}
              />
              {errors.consultationFee && <p className="text-red-500 text-xs mt-1">{errors.consultationFee}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="duration">ETA per patient (minutes)</Label>
              <Input
                id="duration"
                type="number"
                min={1}
                step={1}
                aria-describedby="duration-help"
                value={formData.avgServiceDuration}
                onChange={(e) => setFormData({ ...formData, avgServiceDuration: e.target.value })}
                placeholder="15"
                className={errors.avgServiceDuration ? 'border-red-500' : ''}
              />
              <p id="duration-help" className="text-xs text-slate-500">Estimated consultation time for this doctor. Used to calculate queue ETA and reserve capacity during checkout.</p>
              {errors.avgServiceDuration && <p className="text-red-500 text-xs mt-1">{errors.avgServiceDuration}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="startTime">Start Time</Label>
              <Input
                id="startTime"
                type="time"
                value={formData.startTime}
                onChange={(e) => setFormData({ ...formData, startTime: e.target.value })}
                className={errors.startTime ? 'border-red-500' : ''}
              />
              {errors.startTime && <p className="text-red-500 text-xs mt-1">{errors.startTime}</p>}
            </div>

            <div className="space-y-2">
              <Label htmlFor="endTime">End Time</Label>
              <Input
                id="endTime"
                type="time"
                value={formData.endTime}
                onChange={(e) => setFormData({ ...formData, endTime: e.target.value })}
                className={errors.endTime ? 'border-red-500' : ''}
              />
              {errors.endTime && <p className="text-red-500 text-xs mt-1">{errors.endTime}</p>}
            </div>

            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="maxTokens">Max Tokens Per Day</Label>
              <Input
                id="maxTokens"
                type="number"
                min={1}
                step={1}
                value={formData.maxTokensPerDay}
                onKeyDown={(e) => {
                  if (e.key === '-' || e.key === 'e' || e.key === 'E') e.preventDefault();
                }}
                onChange={(e) => {
                  const val = e.target.value;
                  if (val === '' || Number(val) >= 1) {
                    setFormData({ ...formData, maxTokensPerDay: val });
                  }
                }}
                placeholder="30"
                className={errors.maxTokensPerDay ? 'border-red-500' : ''}
              />
              {errors.maxTokensPerDay && <p className="text-red-500 text-xs mt-1">{errors.maxTokensPerDay}</p>}
            </div>
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <Label>Working Days *</Label>
              {clinicWorkingDays && (
                <span className="text-xs text-gray-400">Only clinic operating days can be selected</span>
              )}
            </div>
            <div className="grid grid-cols-7 gap-2">
              {days.map((day) => {
                const isClinicOpen = !clinicWorkingDays || clinicWorkingDays.includes(day);
                const isSelected = selectedDays.includes(day);
                return (
                  <Button
                    key={day}
                    type="button"
                    variant="outline"
                    disabled={!isClinicOpen}
                    onClick={() => toggleDay(day)}
                    className={`h-12 rounded-xl text-sm transition-all ${
                      !isClinicOpen
                        ? 'bg-gray-50 text-gray-300 border-gray-100 cursor-not-allowed opacity-60'
                        : isSelected
                        ? 'bg-teal-600 text-white border-transparent hover:bg-teal-700 hover:text-white'
                        : 'bg-gray-100 text-gray-600 hover:bg-gray-200 border-transparent'
                    }`}
                  >
                    {day}
                  </Button>
                );
              })}
            </div>
            {errors.workingDays && <p className="text-red-500 text-xs mt-1">{errors.workingDays}</p>}
          </div>

          <div className="flex gap-3 pt-4">
            <Button
              type="button"
              variant="outline"
              onClick={onClose}
              className="flex-1"
              disabled={isSubmitting}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={isSubmitting}
              className="flex-1 bg-gradient-to-r from-teal-500 to-teal-600 hover:from-teal-600 hover:to-teal-700 text-white"
            >
              {isSubmitting ? (imageFile ? 'Uploading photo...' : 'Saving...') : initialData ? 'Save Changes' : 'Add Doctor'}
            </Button>
          </div>
        </form>
      </motion.div>
    </div>
  );
}
