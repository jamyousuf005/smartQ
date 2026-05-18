import mongoose from "mongoose";

const userSchema = new mongoose.Schema({
    clerkId: { type: String, unique: true, required: true },
    name: { type: String, required: true },
    role: {
        type: String,
        enum: ["patient", "admin"],
        required: true
    },
    email: { type: String, required: true, unique: true },
    isAccountVerified: { type: Boolean, default: false }
}, { timestamps: true });

const userModel = mongoose.models.user || mongoose.model('user', userSchema);

export default userModel;
