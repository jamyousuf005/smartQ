import { useState, useEffect } from 'react';
import { motion } from 'motion/react';
import { 
  Plus, 
  Search, 
  Edit2, 
  Trash2, 
  Star, 
  Clock,
  DollarSign,
  Calendar
} from 'lucide-react';
import { Button } from '../ui/button';
import { Input } from '../ui/input';
import { Card } from '../ui/card';
import { Badge } from '../ui/badge';
import { AddDoctorDialog } from './AddDoctorDialog';
import { ImageWithFallback } from '../figma/ImageWithFallback';
import { toast } from 'sonner';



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
      const { getClinicDoctors } = await import('@/lib/actions/doctor.actions');
      const response = await getClinicDoctors();
      if (response.success) {
        setDoctors(response.data);
      }
    } catch (error) {
      console.error('Failed to fetch doctors:', error);
    } finally {
      setIsLoading(false);
    }
  };

  const filteredDoctors = doctors.filter(doctor =>
    doctor.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    doctor.specialization.toLowerCase().includes(searchQuery.toLowerCase())
  );

  const handleDelete = async (doctorId: string) => {
    if (confirm('Are you sure you want to delete this doctor?')) {
      try {
        const { deleteDoctor } = await import('@/lib/actions/doctor.actions');
        const response = await deleteDoctor(doctorId);
        if (response.success) {
          setDoctors(doctors.filter(d => d._id !== doctorId));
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
      setDoctors(doctors.map(d => d._id === savedDoctor._id ? savedDoctor : d));
    } else {
      setDoctors([savedDoctor, ...doctors]);
    }
    setShowAddDialog(false);
    setEditingDoctor(null);
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col sm:flex-row gap-4 items-start sm:items-center justify-between">
        <div>
          <h2 className="text-2xl text-gray-900">Doctor Management</h2>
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
              <p className="text-3xl text-blue-900">{doctors.length}</p>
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
              <p className="text-3xl text-green-900">4</p>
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
              <p className="text-3xl text-purple-900">4.7</p>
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

      {/* Doctors Grid */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {filteredDoctors.map((doctor, index) => (
          <motion.div
            key={doctor._id}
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
                  <h3 className="text-lg text-gray-900 mb-1">{doctor.name}</h3>
                  <p className="text-sm text-gray-600 mb-2">{doctor.qualification}</p>
                  <div className="flex items-center gap-2">
                    <div className="flex items-center gap-1">
                      <Star className="w-4 h-4 fill-yellow-400 text-yellow-400" />
                      <span className="text-sm">{doctor.rating}</span>
                    </div>
                    <span className="text-gray-300">•</span>
                    <span className="text-sm text-gray-600">{doctor.experience} years</span>
                  </div>
                </div>
              </div>

              <Badge className="bg-teal-100 text-teal-700 mb-4">
                {doctor.specialization}
              </Badge>

              <div className="grid grid-cols-2 gap-3 mb-4 text-sm">
                <div className="flex items-center gap-2 text-gray-600">
                  <DollarSign className="w-4 h-4" />
                  <span>PKR {doctor.consultationFee}</span>
                </div>
                <div className="flex items-center gap-2 text-gray-600">
                  <Clock className="w-4 h-4" />
                  <span>{doctor.avgServiceDuration} mins</span>
                </div>
              </div>

              <div className="mb-4">
                <p className="text-xs text-gray-500 mb-2">Working Days</p>
                <div className="flex gap-1">
                  {['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((day) => (
                    <div
                      key={day}
                      className={`flex-1 h-8 rounded-lg flex items-center justify-center text-xs ${
                        doctor.workingDays.includes(day)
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
                <span>{doctor.startTime} - {doctor.endTime}</span>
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
                  onClick={() => handleDelete(doctor._id)}
                >
                  <Trash2 className="w-4 h-4 mr-2" />
                  Delete
                </Button>
              </div>
            </Card>
          </motion.div>
        ))}
      </div>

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
