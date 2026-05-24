import mongoose from "mongoose";

const userSchema = new mongoose.Schema({
    clerkId: { type: String, unique: true, required: true },
    name: { type: String, required: true },
    role: {
        type: String,
        enum: ["patient", "admin"],
        required: true
    },
    email: { type: String, required: false, sparse: true },
    phone: { type: String, sparse: true },
    isAccountVerified: { type: Boolean, default: false },
    clinicId: { type: mongoose.Schema.Types.ObjectId, ref: 'clinic' }
}, { timestamps: true });

const userModel = mongoose.models.user || mongoose.model('user', userSchema);

export default userModel;
