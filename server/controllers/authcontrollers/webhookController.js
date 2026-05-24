import { Webhook } from 'svix';
import userModel from '../../models/userModel.js';

export const handleClerkWebhook = async (req, res) => {
  try {
    const payloadString = req.body.toString();
    const svixHeaders = req.headers;

    const wh = new Webhook(process.env.CLERK_WEBHOOK_SECRET);
    const evt = wh.verify(payloadString, svixHeaders);
    
    const { id, ...attributes } = evt.data;
    const eventType = evt.type;

    console.log(`[WEBHOOK] Received event: ${eventType} for user: ${id}`);

    if (eventType === 'user.created') {
      const email = attributes.email_addresses?.[0]?.email_address;
      const firstName = attributes.first_name || '';
      const lastName = attributes.last_name || '';
      const name = `${firstName} ${lastName}`.trim() || 'User';
      
      try {
        // Check if user already exists (sync API might have created it first)
        const existingUser = await userModel.findOne({ clerkId: id });
        
        if (existingUser) {
          console.log(`[WEBHOOK] User already exists (created by sync API): ${id}`);
          // Update verification status if needed
          if (!existingUser.isAccountVerified) {
            existingUser.isAccountVerified = true;
            await existingUser.save();
            console.log(`[WEBHOOK] Updated user verification status: ${id}`);
          }
        } else {
          // Create user with default patient role
          // Note: Role will be updated by sync API if user is signing up as admin/receptionist
          const user = await userModel.create({
            clerkId: id,
            name: name,
            email: email,
            role: 'patient',
            isAccountVerified: true // Webhook confirms email is verified
          });
          
          console.log(`[WEBHOOK] User created with default role 'patient': ${user._id}, clerkId: ${id}`);
        }
      } catch (err) {
        if (err.code === 11000) {
          // Duplicate key error - user was created by sync API between our check and create
          console.log(`[WEBHOOK] Duplicate key error - user created by sync API: ${id}`);
        } else {
          throw err;
        }
      }
    }

    if (eventType === 'user.updated') {
      const email = attributes.email_addresses?.[0]?.email_address;
      const firstName = attributes.first_name || '';
      const lastName = attributes.last_name || '';
      
      const updatedUser = await userModel.findOneAndUpdate(
        { clerkId: id },
        { 
          name: `${firstName} ${lastName}`.trim(),
          email: email
        },
        { new: true }
      );
      
      if (updatedUser) {
        console.log(`[WEBHOOK] User updated: ${id}`);
      } else {
        console.log(`[WEBHOOK] User not found for update: ${id}`);
      }
    }

    if (eventType === 'user.deleted') {
      const deletedUser = await userModel.findOneAndDelete({ clerkId: id });
      if (deletedUser) {
        console.log(`[WEBHOOK] User deleted: ${id}`);
      } else {
        console.log(`[WEBHOOK] User not found for deletion: ${id}`);
      }
    }

    res.status(200).json({ success: true, message: 'Webhook received' });
  } catch (err) {
    console.error('[WEBHOOK] Error:', err.message);
    res.status(400).json({ success: false, message: err.message });
  }
};
