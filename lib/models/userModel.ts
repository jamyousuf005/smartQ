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

userSchema.post('findOneAndDelete', async function(doc) {
  if (doc && doc.clerkId) {
    try {
      const { createClerkClient } = await import('@clerk/nextjs/server');
      const clerkClient = createClerkClient({ secretKey: process.env.CLERK_SECRET_KEY });
      await clerkClient.users.deleteUser(doc.clerkId);
      console.log(`[SYNC] Automatically deleted user from Clerk because they were deleted from DB: ${doc.clerkId}`);
    } catch (err: any) {
      // Ignore 404s (already deleted in Clerk) to avoid webhook circular errors
      if (err.status !== 404) {
        console.error('[SYNC] Failed to delete user from Clerk:', err.message);
      }
    }
  }
});

const userModel = mongoose.models.user || mongoose.model('user', userSchema);

export default userModel;
