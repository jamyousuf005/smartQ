import mongoose from 'mongoose';

const doctorSchema = new mongoose.Schema({
  clinicId: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'clinic', 
    required: true 
  },
  name: { type: String, required: true },
  qualification: { type: String, required: true },
  experience: { type: Number, required: true, default: 0 },
  specialization: { type: String, required: true },
  consultationFee: { type: Number, required: true, default: 0 },
  avgServiceDuration: { type: Number, required: true, default: 15 },
  workingDays: [{ type: String, required: true }],
  startTime: { type: String, required: true },
  endTime: { type: String, required: true },
  maxTokensPerDay: { type: Number, required: true, default: 30 },
  rating: { type: Number, default: 0 },
  image: { type: String }
}, { timestamps: true });

const doctorModel = mongoose.models.doctor || mongoose.model('doctor', doctorSchema);

export default doctorModel;
