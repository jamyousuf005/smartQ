import { Webhook } from 'svix';
import { headers } from 'next/headers';
import { WebhookEvent } from '@clerk/nextjs/server';
import connectDB from '@/lib/mongodb';
import userModel from '@/lib/models/userModel';
import { NextResponse } from 'next/server';

/**
 * @swagger
 * /api/webhook/clerk:
 *   post:
 *     summary: (AUTOMATIC) Clerk Webhook Handler
 *     description: >
 *       **MOBILE DEVELOPERS DO NOT CALL THIS.**
 *       This endpoint is automatically called by Clerk's servers behind the scenes the moment a user signs up or updates their profile. 
 *       It acts as a messenger, telling the Next.js backend to save the new Clerk user into the local MongoDB database.
 *     tags:
 *       - Webhook
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             description: The Clerk webhook event payload
 *     responses:
 *       200:
 *         description: Webhook received successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 message:
 *                   type: string
 *       400:
 *         description: Bad request, missing svix headers or invalid signature
 *         content:
 *           text/plain:
 *             schema:
 *               type: string
 *               example: Error occured -- no svix headers
 */
export async function POST(req: Request) {
  // You can find this in the Clerk Dashboard -> Webhooks -> choose the webhook
  const WEBHOOK_SECRET = process.env.CLERK_WEBHOOK_SECRET;

  if (!WEBHOOK_SECRET) {
    throw new Error('Please add CLERK_WEBHOOK_SECRET from Clerk Dashboard to .env or .env.local');
  }

  // Get the headers
  const headerPayload = await headers();
  const svix_id = headerPayload.get("svix-id");
  const svix_timestamp = headerPayload.get("svix-timestamp");
  const svix_signature = headerPayload.get("svix-signature");

  // If there are no headers, error out
  if (!svix_id || !svix_timestamp || !svix_signature) {
    return new Response('Error occured -- no svix headers', {
      status: 400
    });
  }

  // Get the body
  const payload = await req.json();
  const body = JSON.stringify(payload);

  // Create a new Svix instance with your secret.
  const wh = new Webhook(WEBHOOK_SECRET);

  let evt: WebhookEvent;

  // Verify the payload with the headers
  try {
    evt = wh.verify(body, {
      "svix-id": svix_id,
      "svix-timestamp": svix_timestamp,
      "svix-signature": svix_signature,
    }) as WebhookEvent;
  } catch (err) {
    console.error('Error verifying webhook:', err);
    return new Response('Error occured', {
      status: 400
    });
  }

  const { id } = evt.data;
  const eventType = evt.type;
  
  await connectDB();

  console.log(`[WEBHOOK] Received event: ${eventType} for user: ${id}`);

  if (eventType === 'user.created') {
    const attributes = evt.data as any;
    const email = attributes.email_addresses?.[0]?.email_address;
    const firstName = attributes.first_name || '';
    const lastName = attributes.last_name || '';
    const name = `${firstName} ${lastName}`.trim() || 'User';
    
    try {
      const existingUser = await userModel.findOne({ clerkId: id });
      
      if (existingUser) {
        console.log(`[WEBHOOK] User already exists (created by sync API): ${id}`);
        if (!existingUser.isAccountVerified) {
          existingUser.isAccountVerified = true;
          await existingUser.save();
        }
      } else {
        const user = await userModel.create({
          clerkId: id,
          name: name,
          email: email,
          role: 'patient',
          isAccountVerified: true
        });
        console.log(`[WEBHOOK] User created with default role 'patient': ${user._id}`);
      }
    } catch (err: any) {
      if (err.code === 11000) {
        console.log(`[WEBHOOK] Duplicate key error - user created by sync API: ${id}`);
      } else {
        console.error(err);
      }
    }
  }

  if (eventType === 'user.updated') {
    const attributes = evt.data as any;
    const email = attributes.email_addresses?.[0]?.email_address;
    const firstName = attributes.first_name || '';
    const lastName = attributes.last_name || '';
    
    const updatedUser = await userModel.findOneAndUpdate(
      { clerkId: id },
      { 
        name: `${firstName} ${lastName}`.trim(),
        ...(email && { email })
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

  return NextResponse.json({ success: true, message: 'Webhook received' }, { status: 200 });
}
