import { useState, useEffect } from 'react';
import { motion, AnimatePresence } from 'motion/react';
import {
  Building2,
  MapPin,
  Phone,
  Mail,
  Clock,
  Users,
  CheckCircle2,
  ArrowRight,
  ArrowLeft,
  LogOut
} from 'lucide-react';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Textarea } from '../ui/textarea';
import { toast } from 'sonner';
import { clinicSchema } from '@/lib/schemas/clinic';

interface ClinicSetupFormProps {
  onComplete: (clinicData: ClinicData) => void;
  onLogout?: () => void;
}

export interface ClinicData {
  // Basic Information
  clinicName: string;
  tagline: string;
  description: string;

  // Location
  address: string;
  city: string;
  state: string;
  zipCode: string;

  // Contact
  phone: string;
  email: string;
  website: string;

  // Operating Hours
  openTime: string;
  closeTime: string;
  workingDays: string[];

  // Additional Info
  specialties: string;
  facilities: string;
  emergencyServices: boolean;
}

const steps = [
  {
    id: 1,
    title: 'Basic Information',
    description: 'Tell us about your clinic',
    icon: Building2,
  },
  {
    id: 2,
    title: 'Location Details',
    description: 'Where is your clinic located',
    icon: MapPin,
  },
  {
    id: 3,
    title: 'Contact Information',
    description: 'How can patients reach you',
    icon: Phone,
  },
  {
    id: 4,
    title: 'Operating Hours',
    description: 'When are you available',
    icon: Clock,
  },
  {
    id: 5,
    title: 'Services & Facilities',
    description: 'What do you offer',
    icon: Users,
  },
];

const STORAGE_KEY = 'smart_clinic_setup_draft';

const defaultClinicData: ClinicData = {
  clinicName: '',
  tagline: '',
  description: '',
  address: '',
  city: '',
  state: '',
  zipCode: '',
  phone: '',
  email: '',
  website: '',
  openTime: '09:00',
  closeTime: '17:00',
  workingDays: [],
  specialties: '',
  facilities: '',
  emergencyServices: false,
};

export function ClinicSetupForm({ onComplete, onLogout }: ClinicSetupFormProps) {
  const router = useRouter();
  const supabase = createClient();
  const [currentStep, setCurrentStep] = useState(1);
  const [formData, setFormData] = useState<ClinicData>(defaultClinicData);
  const [isLoaded, setIsLoaded] = useState(false);

  // Restore draft from localStorage on mount
  useEffect(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (parsed.formData) {
          setFormData(prev => ({ ...prev, ...parsed.formData }));
        }
        if (parsed.currentStep && parsed.currentStep >= 1 && parsed.currentStep <= 5) {
          setCurrentStep(parsed.currentStep);
        }
      }
    } catch (e) {
      console.warn('Failed to load draft from localStorage', e);
    } finally {
      setIsLoaded(true);
    }
  }, []);

  // Save draft to localStorage whenever formData or currentStep changes (after initial mount)
  useEffect(() => {
    if (!isLoaded) return;
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ formData, currentStep }));
    } catch (e) {
      console.warn('Failed to save draft to localStorage', e);
    }
  }, [formData, currentStep, isLoaded]);

  const days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];

  const toggleDay = (day: string) => {
    setFormData(prev => ({
      ...prev,
      workingDays: prev.workingDays.includes(day)
        ? prev.workingDays.filter(d => d !== day)
        : [...prev.workingDays, day]
    }));
    if (errors.workingDays) {
      setErrors(prev => {
        const next = { ...prev };
        delete next.workingDays;
        return next;
      });
    }
  };

  const updateField = (field: keyof ClinicData, value: any) => {
    setFormData(prev => ({ ...prev, [field]: value }));
    if (errors[field]) {
      setErrors(prev => {
        const next = { ...prev };
        delete next[field];
        return next;
      });
    }
  };

  const [errors, setErrors] = useState<Partial<Record<keyof ClinicData, string>>>({});

  const stepFields: Record<number, (keyof ClinicData)[]> = {
    1: ['clinicName'],
    2: ['address', 'city'],
    3: ['phone', 'email'],
    4: ['workingDays'],
    5: ['specialties'],
  };

  const validateStep = (step: number) => {
    // Only pick the fields belonging to this step for validation
    const fieldsToValidate = stepFields[step];
    if (!fieldsToValidate) return true;

    const currentStepData: Record<string, any> = {};
    fieldsToValidate.forEach((f) => {
      currentStepData[f] = formData[f];
    });

    const stepSchema = clinicSchema.pick(
      fieldsToValidate.reduce((acc, field) => ({ ...acc, [field]: true }), {})
    );

    const result = stepSchema.safeParse(currentStepData);
    if (result.success) {
      // Clear errors for current step fields
      setErrors(prev => {
        const updated = { ...prev };
        fieldsToValidate.forEach(f => delete updated[f]);
        return updated;
      });
      return true;
    }

    const newErrors: Partial<Record<keyof ClinicData, string>> = {};
    result.error.issues.forEach(issue => {
      const path = issue.path[0] as keyof ClinicData;
      if (fieldsToValidate.includes(path)) {
        newErrors[path] = issue.message;
      }
    });

    setErrors(prev => ({ ...prev, ...newErrors }));
    toast.error('Please fill in the required fields before proceeding');
    return false;
  };

  const handleNext = () => {
    if (validateStep(currentStep)) {
      if (currentStep < 5) {
        const nextStep = currentStep + 1;
        // Ensure no lingering errors exist on the step being navigated into so inputs never start red
        const nextFields = stepFields[nextStep] || [];
        setErrors(prev => {
          const updated = { ...prev };
          nextFields.forEach(f => delete updated[f]);
          return updated;
        });
        setCurrentStep(nextStep);
      }
    }
  };

  const handleBack = () => {
    if (currentStep > 1) {
      const prevStep = currentStep - 1;
      const currentFields = stepFields[currentStep] || [];
      const prevFields = stepFields[prevStep] || [];
      // Clear errors on both current and target step when navigating back
      setErrors(prev => {
        const updated = { ...prev };
        currentFields.forEach(f => delete updated[f]);
        prevFields.forEach(f => delete updated[f]);
        return updated;
      });
      setCurrentStep(prevStep);
    }
  };

  const [isPending, startTransition] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();

    // If submit is triggered on an intermediate step (e.g. via Enter key on an input),
    // proceed to the next step rather than validating the entire form or marking future steps invalid
    if (currentStep < 5) {
      handleNext();
      return;
    }

    // Validate the current final step first
    if (!validateStep(5)) {
      return;
    }

    const fullResult = clinicSchema.safeParse(formData);
    if (!fullResult.success) {
      const newErrors: Partial<Record<keyof ClinicData, string>> = {};
      fullResult.error.issues.forEach(issue => {
        const path = issue.path[0] as keyof ClinicData;
        newErrors[path] = issue.message;
      });

      // Find first step that has error and jump to it
      for (const [stepNumStr, fields] of Object.entries(stepFields)) {
        const stepNum = Number(stepNumStr);
        if (fields.some(f => newErrors[f])) {
          setCurrentStep(stepNum);
          // Only show errors for that specific step so subsequent steps don't show red prematurely
          const stepOnlyErrors: Partial<Record<keyof ClinicData, string>> = {};
          fields.forEach(f => {
            if (newErrors[f]) stepOnlyErrors[f] = newErrors[f];
          });
          setErrors(stepOnlyErrors);
          break;
        }
      }

      toast.error('Please fix the errors before completing setup');
      return;
    }

    startTransition(true);
    try {
      const { createClinic } = await import('@/lib/actions/clinic.actions');
      const response = await createClinic(formData);
      
      if (response.success) {
        try {
          localStorage.removeItem(STORAGE_KEY);
        } catch {}
        toast.success('Clinic setup completed!');
        onComplete(formData);
      } else {
        toast.error(response.error || 'Failed to save clinic data');
      }
    } catch (error) {
      console.error(error);
      toast.error('An unexpected error occurred');
    } finally {
      startTransition(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-teal-50 via-blue-50 to-purple-50 flex items-center justify-center p-6">
      <motion.div
        initial={{ opacity: 0, y: 20 }}
        animate={{ opacity: 1, y: 0 }}
        className="bg-white rounded-3xl shadow-2xl max-w-4xl w-full"
      >
        {/* Header */}
        <div className="bg-gradient-to-r from-teal-500 to-blue-600 text-white p-8 rounded-t-3xl flex items-center justify-between">
          <div>
            <h1 className="text-3xl mb-2">Welcome to Smart Clinic!</h1>
            <p className="text-teal-100">Let's set up your clinic profile</p>
          </div>
          <Button
            type="button"
            variant="ghost"
            onClick={async () => {
              try {
                localStorage.removeItem(STORAGE_KEY);
              } catch {}
              if (onLogout) {
                onLogout();
              } else {
                await supabase.auth.signOut();
                router.push('/');
              }
            }}
            className="bg-white/10 hover:bg-white/20 text-white border border-white/20 hover:border-white/40 flex items-center gap-2 px-4 py-2 rounded-xl transition-all"
          >
            <LogOut className="w-4 h-4" />
            <span>Logout</span>
          </Button>
        </div>

        {/* Progress Tracker */}
        <div className="px-8 py-6 bg-gray-50 border-b border-gray-200">
          <div className="flex items-center justify-between mb-4">
            {steps.map((step, index) => (
              <div key={step.id} className="flex items-center flex-1">
                <div className="flex flex-col items-center flex-1">
                  {/* Step Circle */}
                  <motion.div
                    initial={{ scale: 0.8 }}
                    animate={{ scale: currentStep === step.id ? 1.1 : 1 }}
                    className={`w-12 h-12 rounded-full flex items-center justify-center transition-all ${
                      currentStep > step.id
                        ? 'bg-green-500 text-white'
                        : currentStep === step.id
                        ? 'bg-gradient-to-r from-teal-500 to-blue-600 text-white ring-4 ring-teal-200'
                        : 'bg-gray-200 text-gray-400'
                    }`}
                  >
                    {currentStep > step.id ? (
                      <CheckCircle2 className="w-6 h-6" />
                    ) : (
                      <step.icon className="w-6 h-6" />
                    )}
                  </motion.div>

                  {/* Step Label */}
                  <div className="text-center mt-2 hidden md:block">
                    <div className={`text-xs font-medium ${
                      currentStep >= step.id ? 'text-gray-900' : 'text-gray-400'
                    }`}>
                      {step.title}
                    </div>
                  </div>
                </div>

                {/* Connector Line */}
                {index < steps.length - 1 && (
                  <div className={`h-1 flex-1 mx-2 rounded ${
                    currentStep > step.id ? 'bg-green-500' : 'bg-gray-200'
                  }`} />
                )}
              </div>
            ))}
          </div>

          {/* Current Step Description */}
          <motion.div
            key={currentStep}
            initial={{ opacity: 0, y: -10 }}
            animate={{ opacity: 1, y: 0 }}
            className="text-center"
          >
            <p className="text-sm text-gray-600">{steps[currentStep - 1].description}</p>
          </motion.div>
        </div>

        {/* Form Content */}
        <form
          onSubmit={handleSubmit}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && (e.target as HTMLElement).tagName !== 'TEXTAREA') {
              e.preventDefault();
              if (currentStep < 5) {
                handleNext();
              } else {
                handleSubmit(e);
              }
            }
          }}
          noValidate
          className="p-8"
        >
          <AnimatePresence mode="wait">
            <motion.div
              key={currentStep}
              initial={{ opacity: 0, x: 20 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -20 }}
              transition={{ duration: 0.2 }}
            >
              {/* Step 1: Basic Information */}
              {currentStep === 1 && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="clinicName">Clinic Name *</Label>
                    <Input
                      id="clinicName"
                      value={formData.clinicName}
                      onChange={(e) => updateField('clinicName', e.target.value)}
                      placeholder="HealthCare Plus Clinic"
                      className={`h-12 ${errors.clinicName ? 'border-red-500' : ''}`}
                    />
                    {errors.clinicName && <p className="text-red-500 text-xs mt-1">{errors.clinicName}</p>}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="tagline">Tagline</Label>
                    <Input
                      id="tagline"
                      value={formData.tagline}
                      onChange={(e) => updateField('tagline', e.target.value)}
                      placeholder="Your health, our priority"
                      className="h-12"
                    />
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="description">Description</Label>
                    <Textarea
                      id="description"
                      value={formData.description}
                      onChange={(e) => updateField('description', e.target.value)}
                      placeholder="Describe your clinic, services, and what makes you special..."
                      rows={4}
                    />
                  </div>
                </div>
              )}

              {/* Step 2: Location Details */}
              {currentStep === 2 && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="address">Street Address *</Label>
                    <Input
                      id="address"
                      value={formData.address}
                      onChange={(e) => updateField('address', e.target.value)}
                      placeholder="123 Main Street, Blue Area"
                      className={`h-12 ${errors.address ? 'border-red-500' : ''}`}
                    />
                    {errors.address && <p className="text-red-500 text-xs mt-1">{errors.address}</p>}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="city">City *</Label>
                      <Input
                        id="city"
                        value={formData.city}
                        onChange={(e) => updateField('city', e.target.value)}
                        placeholder="Islamabad"
                        className={`h-12 ${errors.city ? 'border-red-500' : ''}`}
                      />
                      {errors.city && <p className="text-red-500 text-xs mt-1">{errors.city}</p>}
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="state">State/Province</Label>
                      <Input
                        id="state"
                        value={formData.state}
                        onChange={(e) => updateField('state', e.target.value)}
                        placeholder="ICT"
                        className="h-12"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="zipCode">Zip/Postal Code</Label>
                    <Input
                      id="zipCode"
                      value={formData.zipCode}
                      onChange={(e) => updateField('zipCode', e.target.value)}
                      placeholder="44000"
                      className="h-12"
                    />
                  </div>
                </div>
              )}

              {/* Step 3: Contact Information */}
              {currentStep === 3 && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="phone">Phone Number *</Label>
                    <Input
                      id="phone"
                      type="tel"
                      value={formData.phone}
                      onChange={(e) => updateField('phone', e.target.value)}
                      placeholder="+92-51-1234567"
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
                      onChange={(e) => updateField('email', e.target.value)}
                      placeholder="info@healthcareplus.com"
                      className={`h-12 ${errors.email ? 'border-red-500' : ''}`}
                    />
                    {errors.email && <p className="text-red-500 text-xs mt-1">{errors.email}</p>}
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="website">Website (Optional)</Label>
                    <Input
                      id="website"
                      type="url"
                      value={formData.website}
                      onChange={(e) => updateField('website', e.target.value)}
                      placeholder="https://www.healthcareplus.com"
                      className="h-12"
                    />
                  </div>
                </div>
              )}

              {/* Step 4: Operating Hours */}
              {currentStep === 4 && (
                <div className="space-y-6">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label htmlFor="openTime">Opening Time</Label>
                      <Input
                        id="openTime"
                        type="time"
                        value={formData.openTime}
                        onChange={(e) => updateField('openTime', e.target.value)}
                        className="h-12"
                      />
                    </div>

                    <div className="space-y-2">
                      <Label htmlFor="closeTime">Closing Time</Label>
                      <Input
                        id="closeTime"
                        type="time"
                        value={formData.closeTime}
                        onChange={(e) => updateField('closeTime', e.target.value)}
                        className="h-12"
                      />
                    </div>
                  </div>

                  <div className="space-y-2">
                    <Label>Working Days *</Label>
                    <div className="grid grid-cols-7 gap-2">
                      {days.map((day) => (
                        <Button
                          key={day}
                          type="button"
                          variant="outline"
                          onClick={() => toggleDay(day)}
                          className={`h-12 rounded-xl text-sm font-medium transition-all ${
                            formData.workingDays.includes(day)
                              ? 'bg-teal-600 text-white shadow-md hover:bg-teal-700 hover:text-white border-transparent'
                              : 'bg-gray-100 text-gray-600 hover:bg-gray-200 border-transparent'
                          }`}
                        >
                          {day}
                        </Button>
                      ))}
                    </div>
                    {errors.workingDays && <p className="text-red-500 text-xs mt-1">{errors.workingDays}</p>}
                  </div>
                </div>
              )}

              {/* Step 5: Services & Facilities */}
              {currentStep === 5 && (
                <div className="space-y-4">
                  <div className="space-y-2">
                    <Label htmlFor="specialties">Medical Services & Specialties *</Label>
                    <Textarea
                      id="specialties"
                      value={formData.specialties}
                      onChange={(e) => updateField('specialties', e.target.value)}
                      placeholder="e.g., Cardiology, Pediatrics, Orthopedics..."
                      rows={3}
                      className={errors.specialties ? 'border-red-500' : ''}
                    />
                    {errors.specialties && <p className="text-red-500 text-xs mt-1">{errors.specialties}</p>}
                    <p className="text-xs text-gray-500">Separate multiple specialties with commas</p>
                  </div>

                  <div className="space-y-2">
                    <Label htmlFor="facilities">Available Facilities</Label>
                    <Textarea
                      id="facilities"
                      value={formData.facilities}
                      onChange={(e) => updateField('facilities', e.target.value)}
                      placeholder="e.g., X-Ray, Lab Tests, Pharmacy, Ambulance..."
                      rows={3}
                    />
                  </div>

                  <div className="flex items-center gap-3 p-4 bg-blue-50 rounded-xl">
                    <input
                      type="checkbox"
                      id="emergencyServices"
                      checked={formData.emergencyServices}
                      onChange={(e) => updateField('emergencyServices', e.target.checked)}
                      className="w-5 h-5 rounded border-gray-300 text-teal-600 focus:ring-teal-500"
                    />
                    <Label htmlFor="emergencyServices" className="cursor-pointer">
                      We provide 24/7 Emergency Services
                    </Label>
                  </div>
                </div>
              )}
            </motion.div>
          </AnimatePresence>

          {/* Navigation Buttons */}
          <div className="flex gap-3 mt-8 pt-6 border-t border-gray-200">
            {currentStep > 1 && (
              <Button
                type="button"
                variant="outline"
                onClick={handleBack}
                className="flex items-center gap-2"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </Button>
            )}

            <div className="flex-1" />

            {currentStep < 5 ? (
              <Button
                key="btn-next-step"
                type="button"
                onClick={handleNext}
                className="bg-gradient-to-r from-teal-500 to-blue-600 hover:from-teal-600 hover:to-blue-700 text-white flex items-center gap-2 px-8"
              >
                Next
                <ArrowRight className="w-4 h-4" />
              </Button>
            ) : (
              <Button
                key="btn-submit-step"
                type="submit"
                disabled={isPending}
                className="bg-gradient-to-r from-green-500 to-green-600 hover:from-green-600 hover:to-green-700 text-white flex items-center gap-2 px-8 disabled:opacity-50"
              >
                <CheckCircle2 className="w-5 h-5" />
                {isPending ? 'Saving...' : 'Complete Setup'}
              </Button>
            )}
          </div>
        </form>

        {/* Progress Indicator */}
        <div className="px-8 pb-6">
          <div className="flex items-center justify-between text-sm text-gray-600">
            <span>Step {currentStep} of {steps.length}</span>
            <span>{Math.round((currentStep / steps.length) * 100)}% Complete</span>
          </div>
          <div className="mt-2 h-2 bg-gray-200 rounded-full overflow-hidden">
            <motion.div
              initial={{ scaleX: 0 }}
              animate={{ scaleX: currentStep / steps.length }}
              className="h-full bg-gradient-to-r from-teal-500 to-blue-600 w-full origin-left"
            />
          </div>
        </div>
      </motion.div>
    </div>
  );
}
