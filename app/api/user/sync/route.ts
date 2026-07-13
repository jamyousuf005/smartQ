import { NextResponse } from 'next/server';
import connectDB from '@/lib/mongodb';
import userModel from '@/lib/models/userModel';

/**
 * @swagger
 * /api/user/sync:
 *   post:
 *     summary: (MANUAL) Synchronize User Role
 *     description: >
 *       **MOBILE DEVELOPERS MUST CALL THIS ONCE AFTER LOGIN/SIGNUP.**
 *       After the user successfully authenticates using the Clerk Mobile SDK, the mobile app should call this endpoint. 
 *       It ensures that the user's specific role (e.g., "patient" or "admin") is properly recorded and synchronized in the MongoDB database.
 *     tags:
 *       - User
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - clerkId
 *               - name
 *               - email
 *               - role
 *             properties:
 *               clerkId:
 *                 type: string
 *                 description: Clerk User ID
 *               name:
 *                 type: string
 *                 description: Full name of the user
 *               email:
 *                 type: string
 *                 description: User email address
 *               role:
 *                 type: string
 *                 description: User role (e.g., patient, admin)
 *     responses:
 *       200:
 *         description: User synchronized successfully
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 user:
 *                   type: object
 *                   description: The synchronized user record
 *       400:
 *         description: Missing required fields
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 error:
 *                   type: string
 *       403:
 *         description: Role mismatch (e.g. existing patient attempting to access as admin)
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 success:
 *                   type: boolean
 *                 error:
 *                   type: string
 *                 message:
 *                   type: string
 *       500:
 *         description: Internal Server Error
 *         content:
 *           application/json:
 *             schema:
 *               type: object
 *               properties:
 *                 error:
 *                   type: string
 *                 details:
 *                   type: string
 */
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { clerkId, name, email, role } = body;

    console.log('[SYNC] Received request:', { clerkId, name, email, role });

    if (!clerkId || !name || !role) {
      console.error('[SYNC] Missing required fields');
      return NextResponse.json(
        { error: 'Missing required fields (clerkId, name, role)' },
        { status: 400 }
      );
    }

    if (!email) {
      console.error('[SYNC] Missing email');
      return NextResponse.json(
        { error: 'Email is required' },
        { status: 400 }
      );
    }

    await connectDB();

    // Check if user exists
    let user = await userModel.findOne({ clerkId });
    let isNewUser = false;
    let wasCreatedByWebhook = false;

    if (!user) {
      try {
        // Create new user with the selected role
        console.log('[SYNC] Creating new user with role:', role);
        user = await userModel.create({
          clerkId,
          name,
          ...(email && { email }),
          role: role,
          isAccountVerified: true,
        });
        isNewUser = true;
        console.log('[SYNC] User created successfully:', user._id);
      } catch (err: any) {
        if (err.code === 11000) {
          // Webhook beat us to it, fetch the user created by the webhook
          console.log('[SYNC] Duplicate key error - webhook created user first, fetching...');
          user = await userModel.findOne({ clerkId });
          if (!user) {
            console.error('[SYNC] User not found after duplicate key error');
            throw new Error('User not found after duplicate key error');
          }
          wasCreatedByWebhook = true;
          console.log('[SYNC] Fetched user created by webhook:', { role: user.role, createdAt: user.createdAt });
        } else {
          console.error('[SYNC] Error creating user:', err);
          throw err;
        }
      }
    } else {
      console.log('[SYNC] Existing user found:', { role: user.role, createdAt: user.createdAt });
    }

    if (user) {
      let needsSave = false;
      
      if (user.name !== name && name) {
        user.name = name;
        needsSave = true;
      }
      if (email && user.email !== email) {
        user.email = email;
        needsSave = true;
      }
      if (!user.isAccountVerified) {
        user.isAccountVerified = true;
        needsSave = true;
      }
      
      // Handle role upgrade from patient to admin
      // This happens when:
      // 1. Webhook created user as 'patient' but user is signing up as 'admin'
      // 2. Existing patient account trying to access as admin (blocked)
      if (user.role === 'patient' && role === 'admin') {
        const fiveMinsAgo = new Date(Date.now() - 5 * 60 * 1000);
        const userCreatedAt = new Date(user.createdAt);
        const isRecentlyCreated = userCreatedAt > fiveMinsAgo;
        
        console.log('[SYNC] Role upgrade check:', { 
          isNewUser, 
          wasCreatedByWebhook, 
          userCreatedAt, 
          fiveMinsAgo, 
          isRecentlyCreated 
        });
        
        // Allow upgrade if:
        // - We just created the user (isNewUser)
        // - Webhook just created the user (wasCreatedByWebhook + recently created)
        // - User was created very recently (within 5 minutes)
        if (isNewUser || (wasCreatedByWebhook && isRecentlyCreated) || isRecentlyCreated) {
          console.log('[SYNC] Upgrading role from patient to admin');
          user.role = 'admin';
          needsSave = true;
        } else {
          // Existing patient account trying to access as admin — block it
          console.log('[SYNC] ROLE_MISMATCH: Existing patient trying to access as admin');
          return NextResponse.json(
            { 
              success: false, 
              error: 'ROLE_MISMATCH',
              message: 'This account is registered as a patient. Please use a different account for admin access, or contact an administrator to upgrade your role.',
              user 
            },
            { status: 403 }
          );
        }
      }
      
      if (needsSave) {
        console.log('[SYNC] Saving user changes...');
        await user.save();
        console.log('[SYNC] User saved successfully');
      }
    }

    console.log('[SYNC] Sync completed successfully:', { role: user.role });
    return NextResponse.json(
      { success: true, user },
      { status: 200 }
    );
  } catch (error: any) {
    console.error('[SYNC] Error syncing user:', error);
    return NextResponse.json(
      { error: 'Internal Server Error', details: error.message },
      { status: 500 }
    );
  }
}
