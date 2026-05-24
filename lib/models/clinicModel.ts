import mongoose from 'mongoose';

const clinicSchema = new mongoose.Schema({
  ownerId: { 
    type: mongoose.Schema.Types.ObjectId, 
    ref: 'user', 
    required: true 
  },
  clinicName: { type: String, required: true },
  tagline: { type: String },
  description: { type: String },
  
  address: { type: String, required: true },
  city: { type: String, required: true },
  state: { type: String },
  zipCode: { type: String },
  
  phone: { type: String, required: true },
  email: { type: String, required: true },
  website: { type: String },
  
  openTime: { type: String },
  closeTime: { type: String },
  workingDays: [{ type: String }],
  
  specialties: { type: String, required: true },
  facilities: { type: String },
  emergencyServices: { type: Boolean, default: false }
}, { timestamps: true });

const clinicModel = mongoose.models.clinic || mongoose.model('clinic', clinicSchema);

export default clinicModel;
