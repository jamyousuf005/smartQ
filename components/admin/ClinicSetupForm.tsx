import { useState, useEffect, useRef } from 'react';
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
  LogOut,
  ChevronDown,
  Search,
  X
} from 'lucide-react';
import { State, City } from 'country-state-city';
import { useRouter } from 'next/navigation';
import { createClient } from '@/lib/supabase/client';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Label } from '../ui/label';
import { Textarea } from '../ui/textarea';
import { toast } from 'sonner';
import { clinicSchema, baseClinicSchema } from '@/lib/schemas/clinic';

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
    icon: Building2,
  },
  {
    id: 2,
    title: 'Location Details',
    icon: MapPin,
  },
  {
    id: 3,
    title: 'Contact Information',
    icon: Phone,
  },
  {
    id: 4,
    title: 'Operating Hours',
    icon: Clock,
  },
  {
    id: 5,
    title: 'Medical Services',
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
  const [citySearch, setCitySearch] = useState('');
  const [openDropdown, setOpenDropdown] = useState<'province' | 'city' | 'openTime' | 'closeTime' | 'specialties' | null>(null);

  const provinceContainerRef = useRef<HTMLDivElement>(null);
  const cityContainerRef = useRef<HTMLDivElement>(null);
  const openTimeContainerRef = useRef<HTMLDivElement>(null);
  const closeTimeContainerRef = useRef<HTMLDivElement>(null);
  const specialtiesContainerRef = useRef<HTMLDivElement>(null);

  // Close dropdown on outside click
  useEffect(() => {
    function handleClickOutside(event: MouseEvent) {
      const target = event.target as Node;
      if (
        openDropdown === 'province' &&
        provinceContainerRef.current &&
        !provinceContainerRef.current.contains(target)
      ) {
        setOpenDropdown(null);
      }
      if (
        openDropdown === 'city' &&
        cityContainerRef.current &&
        !cityContainerRef.current.contains(target)
      ) {
        setOpenDropdown(null);
      }
      if (
        openDropdown === 'openTime' &&
        openTimeContainerRef.current &&
        !openTimeContainerRef.current.contains(target)
      ) {
        setOpenDropdown(null);
      }
      if (
        openDropdown === 'closeTime' &&
        closeTimeContainerRef.current &&
        !closeTimeContainerRef.current.contains(target)
      ) {
        setOpenDropdown(null);
      }
      if (
        openDropdown === 'specialties' &&
        specialtiesContainerRef.current &&
        !specialtiesContainerRef.current.contains(target)
      ) {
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

  // Provinces list for Pakistan
  const pakistanProvinces = State.getStatesOfCountry('PK');
  const selectedProvince = pakistanProvinces.find(
    p => p.name.toLowerCase() === formData.state.toLowerCase() || p.isoCode === formData.state
  );

  // Filtered cities list for selected province
  const availableCities = selectedProvince
    ? City.getCitiesOfState('PK', selectedProvince.isoCode)
    : [];

  const filteredCities = availableCities.filter(c =>
    c.name.toLowerCase().includes(citySearch.toLowerCase())
  );

  // Generate 30-minute time slots (00:00 to 23:30)
  // Clinic operating hours:
  // - Opening time: strictly starts from 06:00 AM (06:00 to 23:30)
  // - Closing time: must be after opening time and not exceed 01:00 AM (next day/early morning limit)
  const timeSlots = Array.from({ length: 48 }, (_, i) => {
    const hours = Math.floor(i / 2).toString().padStart(2, '0');
    const minutes = i % 2 === 0 ? '00' : '30';
    const value = `${hours}:${minutes}`;
    // Format 12-hour label for user clarity (e.g. 09:00 AM)
    const hNum = Math.floor(i / 2);
    const period = hNum >= 12 ? 'PM' : 'AM';
    const displayH = hNum === 0 ? 12 : hNum > 12 ? hNum - 12 : hNum;
    const label = `${displayH.toString().padStart(2, '0')}:${minutes} ${period}`;
    return { value, label };
  });

  // Opening time options strictly start from 06:00 AM onwards
  const openingTimeSlots = timeSlots.filter(slot => slot.value >= '06:00');

  // Allowed closing time options based on selected opening time:
  // Closing time cannot be greater than 01:00 AM (values > '01:00' in early morning like 01:30 AM, 02:00 AM ... 05:00 AM are excluded).
  // In same-day operating hours, closing time is after openTime up to 23:30, plus midnight (00:00, 00:30, 01:00).
  const getAvailableClosingSlots = (openTime: string) => {
    if (!openTime) return [];
    const sameDayLater = timeSlots.filter((slot) => slot.value > openTime);
    const overnightUpTo1AM = timeSlots.filter(
      (slot) => slot.value === '00:00' || slot.value === '00:30' || slot.value === '01:00'
    );
    return [...sameDayLater, ...overnightUpTo1AM];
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

  // Predefined medical specialties & services
  const availableSpecialtiesList = [
    'General Medicine',
    'Pediatrics',
    'Cardiology',
    'Dermatology',
    'Orthopedics',
    'Gynecology & Obstetrics',
    'ENT',
    'Ophthalmology (Eye)',
    'Dentistry',
    'Neurology',
    'Psychiatry',
    'Urology',
    'Gastroenterology',
    'Pulmonology',
    'Endocrinology',
    'Physiotherapy',
    'General Surgery',
  ];

  // Parse comma-separated strings into arrays for easy toggle
  const selectedSpecialties = formData.specialties
    ? formData.specialties.split(',').map(s => s.trim()).filter(Boolean)
    : [];

  const toggleSpecialty = (specialty: string) => {
    const current = selectedSpecialties;
    const updated = current.includes(specialty)
      ? current.filter(s => s !== specialty)
      : [...current, specialty];
    updateField('specialties', updated.join(', '));
  };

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

  const handlePhoneChange = (inputVal: string) => {
    // If user cleared it completely or only '+92' remains, reset
    if (!inputVal.trim() || inputVal.trim() === '+92' || inputVal.trim() === '+') {
      updateField('phone', '');
      return;
    }

    // Extract digits, ignoring any leading 92/0092 if entered
    let cleaned = inputVal.replace(/[^\d+]/g, '');
    if (cleaned.startsWith('+92')) {
      cleaned = cleaned.slice(3);
    } else if (cleaned.startsWith('0092')) {
      cleaned = cleaned.slice(4);
    } else if (cleaned.startsWith('92')) {
      cleaned = cleaned.slice(2);
    }

    // Strip any leading 0s (since +92 replaces the local 0, e.g. 0300 -> 300)
    cleaned = cleaned.replace(/\D/g, '').replace(/^0+/, '');

    // Take at most 10 digits (e.g. 3001234567 or landline 512345678)
    const digits = cleaned.slice(0, 10);
    const formatted = digits ? `+92 ${digits}` : '+92 ';
    updateField('phone', formatted);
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
    4: ['openTime', 'closeTime', 'workingDays'],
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

    const stepSchema = baseClinicSchema.pick(
      fieldsToValidate.reduce((acc, field) => ({ ...acc, [field]: true }), {})
    );

    const result = stepSchema.safeParse(currentStepData);
    const newErrors: Partial<Record<keyof ClinicData, string>> = {};

    if (!result.success) {
      result.error.issues.forEach(issue => {
        const path = issue.path[0] as keyof ClinicData;
        if (fieldsToValidate.includes(path)) {
          newErrors[path] = issue.message;
        }
      });
    }

    // Step 4 custom validation: opening time from 06:00 AM, closing time after opening time up to 01:00 AM
    if (step === 4) {
      if (formData.openTime && formData.openTime < '06:00') {
        newErrors.openTime = 'Opening time must be 06:00 AM or later';
      }
      if (formData.openTime && formData.closeTime) {
        const allowedSlots = getAvailableClosingSlots(formData.openTime);
        const isValidSlot = allowedSlots.some(s => s.value === formData.closeTime);
        if (!isValidSlot) {
          newErrors.closeTime = 'Closing time must be after opening time and cannot exceed 01:00 AM';
        }
      }
    }

    if (Object.keys(newErrors).length === 0) {
      // Clear errors for current step fields
      setErrors(prev => {
        const updated = { ...prev };
        fieldsToValidate.forEach(f => delete updated[f]);
        return updated;
      });
      return true;
    }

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
        } catch { }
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
        <div className="bg-teal-600 text-white p-8 rounded-t-3xl flex items-center justify-between">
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
              } catch { }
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
          <div className="flex items-start justify-between">
            {steps.map((step, index) => (
              <div key={step.id} className="flex items-center flex-1 last:flex-none">
                {/* Step Item (fixed width container so labels wrap symmetrically and don't distort circle alignment) */}
                <div className="flex flex-col items-center w-28 shrink-0">
                  {/* Step Circle */}
                  <div className="w-12 h-12 flex items-center justify-center">
                    <motion.div
                      initial={{ scale: 0.8 }}
                      animate={{ scale: currentStep === step.id ? 1.08 : 1 }}
                      className={`w-11 h-11 rounded-full flex items-center justify-center transition-all ${currentStep > step.id
                          ? 'bg-green-500 text-white'
                          : currentStep === step.id
                            ? 'bg-teal-600 text-white ring-4 ring-teal-200'
                            : 'bg-gray-200 text-gray-400'
                        }`}
                    >
                      {currentStep > step.id ? (
                        <CheckCircle2 className="w-5 h-5" />
                      ) : (
                        <step.icon className="w-5 h-5" />
                      )}
                    </motion.div>
                  </div>

                  {/* Step Label */}
                  <div className="text-center mt-2 w-full px-1">
                    <div
                      className={`text-xs font-medium leading-tight line-clamp-2 h-7 flex items-start justify-center ${currentStep >= step.id ? 'text-gray-900' : 'text-gray-400'
                        }`}
                    >
                      {step.title}
                    </div>
                  </div>
                </div>

                {/* Connector Line (vertically centered with the 48px circle area: top-6 -translate-y-1/2) */}
                {index < steps.length - 1 && (
                  <div className="flex-1 -mx-2 h-12 flex items-center">
                    <div
                      className={`h-0.5 w-full rounded transition-colors ${currentStep > step.id ? 'bg-green-500' : 'bg-gray-200'
                        }`}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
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
                  {/* 1. Province / State Custom Dropdown */}
                  <div className="space-y-2 relative" ref={provinceContainerRef}>
                    <Label htmlFor="state">Province / State *</Label>
                    <div className="relative">
                      <button
                        type="button"
                        id="state"
                        onClick={() => setOpenDropdown(openDropdown === 'province' ? null : 'province')}
                        className={`w-full h-12 pl-3.5 pr-10 rounded-xl border bg-white text-left text-sm flex items-center justify-between transition-all ${openDropdown === 'province'
                          ? 'border-teal-500 ring-2 ring-teal-500/20 shadow-sm'
                          : 'border-gray-200 hover:border-gray-300'
                          }`}
                      >
                        <span className={selectedProvince ? 'text-gray-900 font-medium' : 'text-gray-400'}>
                          {selectedProvince ? selectedProvince.name : 'Select Province / Territory'}
                        </span>
                      </button>
                      <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none flex items-center justify-center">
                        <ChevronDown
                          className={`w-4 h-4 text-gray-400 transition-transform duration-200 ${openDropdown === 'province' ? 'rotate-180 text-teal-600' : ''
                            }`}
                        />
                      </div>
                    </div>

                    {/* Province Menu */}
                    {openDropdown === 'province' && (
                      <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white rounded-2xl shadow-xl border border-gray-100 max-h-60 overflow-y-auto p-1.5 space-y-0.5">
                        {pakistanProvinces.map((province) => (
                          <button
                            key={province.isoCode}
                            type="button"
                            onClick={() => {
                              updateField('state', province.name);
                              updateField('city', ''); // Reset city on province switch
                              setCitySearch('');
                              setOpenDropdown(null);
                            }}
                            className={`w-full text-left px-3.5 py-2.5 rounded-xl text-sm transition-colors flex items-center justify-between ${selectedProvince?.isoCode === province.isoCode
                              ? 'bg-teal-50 text-teal-700 font-semibold'
                              : 'text-gray-700 hover:bg-gray-50'
                              }`}
                          >
                            <span>{province.name}</span>
                            {selectedProvince?.isoCode === province.isoCode && (
                              <span className="text-xs text-teal-600 font-medium">Selected</span>
                            )}
                          </button>
                        ))}
                      </div>
                    )}
                  </div>

                  {/* 2. Searchable City Combobox */}
                  <div className="space-y-2 relative" ref={cityContainerRef}>
                    <Label htmlFor="city">City *</Label>
                    <div className="relative">
                      <Input
                        id="city"
                        value={openDropdown === 'city' ? citySearch : formData.city}
                        onFocus={() => {
                          if (selectedProvince) {
                            setCitySearch(formData.city || '');
                            setOpenDropdown('city');
                          }
                        }}
                        onChange={(e) => {
                          setCitySearch(e.target.value);
                          if (openDropdown !== 'city') setOpenDropdown('city');
                          updateField('city', e.target.value);
                        }}
                        placeholder={
                          selectedProvince
                            ? "Type to search or select city..."
                            : "First select a Province above"
                        }
                        disabled={!selectedProvince}
                        className={`h-12 pl-10 pr-10 bg-white ${openDropdown === 'city'
                          ? 'border-teal-500 ring-2 ring-teal-500/20'
                          : errors.city
                            ? 'border-red-500'
                            : 'border-gray-200'
                          }`}
                      />
                      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-gray-400 pointer-events-none" />

                      {formData.city && openDropdown !== 'city' ? (
                        <button
                          type="button"
                          onClick={() => {
                            updateField('city', '');
                            setCitySearch('');
                            setOpenDropdown('city');
                          }}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 flex items-center justify-center"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={!selectedProvince}
                          onClick={() => setOpenDropdown(openDropdown === 'city' ? null : 'city')}
                          className="absolute right-3.5 top-1/2 -translate-y-1/2 text-gray-400 hover:text-gray-600 flex items-center justify-center"
                        >
                          <ChevronDown
                            className={`w-4 h-4 transition-transform duration-200 ${openDropdown === 'city' ? 'rotate-180 text-teal-600' : ''
                              }`}
                          />
                        </button>
                      )}
                    </div>

                    {/* Filtered Cities Dropdown Menu */}
                    {openDropdown === 'city' && selectedProvince && (
                      <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white rounded-2xl shadow-xl border border-gray-100 max-h-60 overflow-y-auto p-1.5 space-y-0.5">
                        {filteredCities.length > 0 ? (
                          filteredCities.map((city) => (
                            <button
                              key={city.name}
                              type="button"
                              onClick={() => {
                                updateField('city', city.name);
                                setCitySearch(city.name);
                                setOpenDropdown(null);
                              }}
                              className={`w-full text-left px-3.5 py-2.5 rounded-xl text-sm transition-colors flex items-center justify-between ${formData.city.toLowerCase() === city.name.toLowerCase()
                                ? 'bg-teal-50 text-teal-700 font-semibold'
                                : 'text-gray-700 hover:bg-gray-50'
                                }`}
                            >
                              <span>{city.name}</span>
                              {formData.city.toLowerCase() === city.name.toLowerCase() && (
                                <span className="text-xs text-teal-600 font-medium">Selected</span>
                              )}
                            </button>
                          ))
                        ) : (
                          <div className="p-3 text-center text-xs text-gray-400">
                            No cities matching &quot;{citySearch}&quot;. You can still keep typing your custom city name.
                          </div>
                        )}
                      </div>
                    )}

                    {errors.city && <p className="text-red-500 text-xs mt-1">{errors.city}</p>}
                  </div>

                  {/* 3. Street Address */}
                  <div className="space-y-2">
                    <Label htmlFor="address">Street Address *</Label>
                    <Input
                      id="address"
                      value={formData.address}
                      onChange={(e) => updateField('address', e.target.value)}
                      placeholder="123 Main Street, Sector F-8"
                      className={`h-12 ${errors.address ? 'border-red-500' : ''}`}
                    />
                    {errors.address && <p className="text-red-500 text-xs mt-1">{errors.address}</p>}
                  </div>

                  {/* 4. Zip/Postal Code */}
                  <div className="space-y-2">
                    <Label htmlFor="zipCode">Zip / Postal Code</Label>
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
                      onChange={(e) => handlePhoneChange(e.target.value)}
                      placeholder="+92 3001234567"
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
                    {/* Opening Time Custom Dropdown */}
                    <div className="space-y-2 relative" ref={openTimeContainerRef}>
                      <Label htmlFor="openTime">Opening Time *</Label>
                      <div className="relative">
                        <button
                          type="button"
                          id="openTime"
                          onClick={() => setOpenDropdown(openDropdown === 'openTime' ? null : 'openTime')}
                          className={`w-full h-12 pl-3.5 pr-10 rounded-xl border bg-white text-left text-sm flex items-center justify-between transition-all ${openDropdown === 'openTime'
                            ? 'border-teal-500 ring-2 ring-teal-500/20 shadow-sm'
                            : errors.openTime
                              ? 'border-red-500'
                              : 'border-gray-200 hover:border-gray-300'
                            }`}
                        >
                          <span className={formData.openTime ? 'text-gray-900 font-medium' : 'text-gray-400'}>
                            {formData.openTime ? formatTimeDisplay(formData.openTime) : 'Select Opening Time'}
                          </span>
                        </button>
                        <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none flex items-center justify-center">
                          <ChevronDown
                            className={`w-4 h-4 text-gray-400 transition-transform duration-200 ${openDropdown === 'openTime' ? 'rotate-180 text-teal-600' : ''
                              }`}
                          />
                        </div>
                      </div>

                      {/* Opening Time Menu (starts from 06:00 AM) */}
                      {openDropdown === 'openTime' && (
                        <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white rounded-2xl shadow-xl border border-gray-100 max-h-60 overflow-y-auto p-1.5 space-y-0.5">
                          {openingTimeSlots.map((slot) => (
                            <button
                              key={slot.value}
                              type="button"
                              onClick={() => {
                                updateField('openTime', slot.value);
                                // If current closeTime is earlier or equal to newly chosen openTime, reset it
                                if (formData.closeTime && formData.closeTime <= slot.value) {
                                  updateField('closeTime', '');
                                }
                                setOpenDropdown(null);
                              }}
                              className={`w-full text-left px-3.5 py-2.5 rounded-xl text-sm transition-colors flex items-center justify-between ${formData.openTime === slot.value
                                ? 'bg-teal-50 text-teal-700 font-semibold'
                                : 'text-gray-700 hover:bg-gray-50'
                                }`}
                            >
                              <span>{slot.label}</span>
                              {formData.openTime === slot.value && (
                                <span className="text-xs text-teal-600 font-medium">Selected</span>
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                      {errors.openTime && <p className="text-red-500 text-xs mt-1">{errors.openTime}</p>}
                    </div>

                    {/* Closing Time Custom Dropdown */}
                    <div className="space-y-2 relative" ref={closeTimeContainerRef}>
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
                          className={`w-full h-12 pl-3.5 pr-10 rounded-xl border text-left text-sm flex items-center justify-between transition-all ${!formData.openTime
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
                        </button>
                        <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none flex items-center justify-center">
                          <ChevronDown
                            className={`w-4 h-4 text-gray-400 transition-transform duration-200 ${openDropdown === 'closeTime' ? 'rotate-180 text-teal-600' : ''
                              }`}
                          />
                        </div>
                      </div>

                      {/* Closing Time Menu (strictly filtered to times AFTER openTime and not greater than 1:00 AM) */}
                      {openDropdown === 'closeTime' && formData.openTime && (
                        <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white rounded-2xl shadow-xl border border-gray-100 max-h-60 overflow-y-auto p-1.5 space-y-0.5">
                          {getAvailableClosingSlots(formData.openTime).map((slot) => (
                            <button
                              key={slot.value}
                              type="button"
                              onClick={() => {
                                updateField('closeTime', slot.value);
                                setOpenDropdown(null);
                              }}
                              className={`w-full text-left px-3.5 py-2.5 rounded-xl text-sm transition-colors flex items-center justify-between ${formData.closeTime === slot.value
                                ? 'bg-teal-50 text-teal-700 font-semibold'
                                : 'text-gray-700 hover:bg-gray-50'
                                }`}
                            >
                              <span>{slot.label}</span>
                              {formData.closeTime === slot.value && (
                                <span className="text-xs text-teal-600 font-medium">Selected</span>
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                      {errors.closeTime && <p className="text-red-500 text-xs mt-1">{errors.closeTime}</p>}
                      {!formData.openTime && (
                        <p className="text-xs text-amber-600">Please select an opening time first</p>
                      )}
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
                          className={`h-12 rounded-xl text-sm font-medium transition-all ${formData.workingDays.includes(day)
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
                <div className="space-y-6">
                  {/* Medical Services & Specialties Dropdown */}
                  <div className="space-y-2 relative" ref={specialtiesContainerRef}>
                    <Label htmlFor="specialties">Medical Services & Specialties *</Label>
                    <div className="relative">
                      <button
                        type="button"
                        id="specialties"
                        onClick={() => setOpenDropdown(openDropdown === 'specialties' ? null : 'specialties')}
                        className={`w-full h-12 pl-3.5 pr-10 rounded-xl border bg-white text-left text-sm flex items-center justify-between transition-all ${openDropdown === 'specialties'
                            ? 'border-teal-500 ring-2 ring-teal-500/20 shadow-sm'
                            : errors.specialties
                              ? 'border-red-500'
                              : 'border-gray-200 hover:border-gray-300'
                          }`}
                      >
                        <span className={selectedSpecialties.length > 0 ? 'text-gray-900 font-medium' : 'text-gray-400'}>
                          {selectedSpecialties.length > 0
                            ? `${selectedSpecialties.length} ${selectedSpecialties.length === 1 ? 'specialty' : 'specialties'} selected`
                            : 'Select medical services / specialties...'}
                        </span>
                      </button>
                      <div className="absolute right-3.5 top-1/2 -translate-y-1/2 pointer-events-none flex items-center justify-center">
                        <ChevronDown
                          className={`w-4 h-4 text-gray-400 transition-transform duration-200 ${openDropdown === 'specialties' ? 'rotate-180 text-teal-600' : ''
                            }`}
                        />
                      </div>
                    </div>

                    {/* Selected Specialties Badges (if any selected) */}
                    {selectedSpecialties.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 pt-1">
                        {selectedSpecialties.map((s, idx) => (
                          <span
                            key={`${s}-${idx}`}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-medium bg-teal-50 text-teal-700 border border-teal-200/60"
                          >
                            <span>{s}</span>
                            <button
                              type="button"
                              aria-label={`Remove ${s}`}
                              onClick={() => toggleSpecialty(s)}
                              className="text-teal-500 hover:text-teal-800 p-0.5 rounded-full"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ))}
                        <button
                          type="button"
                          onClick={() => updateField('specialties', '')}
                          className="text-xs text-slate-400 hover:text-rose-600 px-1.5 py-0.5 transition-colors"
                        >
                          Clear all
                        </button>
                      </div>
                    )}

                    {/* Specialties Multi-Select Dropdown Menu */}
                    {openDropdown === 'specialties' && (
                      <div className="absolute left-0 right-0 top-full mt-1.5 z-50 bg-white rounded-2xl shadow-xl border border-gray-100 max-h-60 overflow-y-auto p-1.5 space-y-0.5">
                        {availableSpecialtiesList.map((spec) => {
                          const isSelected = selectedSpecialties.includes(spec);
                          return (
                            <button
                              key={spec}
                              type="button"
                              aria-pressed={isSelected}
                              onClick={() => toggleSpecialty(spec)}
                              className={`w-full text-left px-3.5 py-2.5 rounded-xl text-sm transition-colors flex items-center justify-between ${
                                isSelected
                                  ? 'bg-teal-50 text-teal-700 font-semibold'
                                  : 'text-gray-700 hover:bg-gray-50'
                              }`}
                            >
                              <span>{spec}</span>
                              <input
                                type="checkbox"
                                checked={isSelected}
                                readOnly
                                tabIndex={-1}
                                className="w-4 h-4 rounded border-gray-300 text-teal-600 accent-teal-600 pointer-events-none"
                              />
                            </button>
                          );
                        })}
                      </div>
                    )}
                    {errors.specialties && <p className="text-red-500 text-xs mt-1">{errors.specialties}</p>}
                  </div>

                  {/* 24/7 Emergency Service Checkbox */}
                  <div className="flex items-center gap-3 p-4 bg-teal-50/50 border border-teal-200/60 rounded-2xl">
                    <input
                      type="checkbox"
                      id="emergencyServices"
                      checked={formData.emergencyServices}
                      onChange={(e) => updateField('emergencyServices', e.target.checked)}
                      className="w-5 h-5 rounded border-gray-300 text-teal-600 focus:ring-teal-500 accent-teal-600"
                    />
                    <div>
                      <Label htmlFor="emergencyServices" className="cursor-pointer font-medium text-gray-900">
                        24/7 Emergency Services
                      </Label>
                      <p className="text-xs text-gray-500">Enable this if your clinic accepts round-the-clock emergency cases</p>
                    </div>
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
                className="bg-teal-600 hover:bg-teal-700 text-white flex items-center gap-2 px-8"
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
              className="h-full bg-teal-600 w-full origin-left"
            />
          </div>
        </div>
      </motion.div>
    </div>
  );
}
