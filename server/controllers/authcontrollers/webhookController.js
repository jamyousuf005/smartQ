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

    if (eventType === 'user.created') {
      const email = attributes.email_addresses?.[0]?.email_address;
      const firstName = attributes.first_name || '';
      const lastName = attributes.last_name || '';
      
      const user = await userModel.create({
        clerkId: id,
        name: `${firstName} ${lastName}`.trim(),
        email: email,
        role: 'patient',
        isAccountVerified: false
      });
      
      console.log('User created:', user);
    }

    if (eventType === 'user.updated') {
      const email = attributes.email_addresses?.[0]?.email_address;
      const firstName = attributes.first_name || '';
      const lastName = attributes.last_name || '';
      
      await userModel.findOneAndUpdate(
        { clerkId: id },
        { 
          name: `${firstName} ${lastName}`.trim(),
          email: email
        }
      );
    }

    if (eventType === 'user.deleted') {
      await userModel.findOneAndDelete({ clerkId: id });
    }

    res.status(200).json({ success: true, message: 'Webhook received' });
  } catch (err) {
    console.error('Error verifying webhook:', err.message);
    res.status(400).json({ success: false, message: err.message });
  }
};
