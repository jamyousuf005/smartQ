import { NextResponse } from 'next/server';
import connectDB from '@/lib/mongodb';
import userModel from '@/lib/models/userModel';

export async function POST(req: Request) {
  try {
    const body = await req.json();
    const { clerkId, name, email, role } = body;

    if (!clerkId || !name || !email || !role) {
      return NextResponse.json(
        { error: 'Missing required fields' },
        { status: 400 }
      );
    }

    await connectDB();

    // Check if user exists
    let user = await userModel.findOne({ clerkId });

    if (!user) {
      try {
        // Create new user with the selected role
        user = await userModel.create({
          clerkId,
          name,
          email,
          role: role, // Use the role requested from the frontend (e.g. 'admin' or 'patient')
          isAccountVerified: true,
        });
      } catch (err: any) {
        if (err.code === 11000) {
          // Webhook beat us to it, fetch the user created by the webhook
          user = await userModel.findOne({ clerkId });
          if (!user) throw new Error('User not found after duplicate key error');
        } else {
          throw err;
        }
      }
    }

    if (user) {
      let needsSave = false;
      
      if (user.name !== name && name) {
        user.name = name;
        needsSave = true;
      }
      if (user.email !== email && email) {
        user.email = email;
        needsSave = true;
      }
      if (!user.isAccountVerified) {
        user.isAccountVerified = true;
        needsSave = true;
      }
      
      // If the webhook created the user as 'patient', but they selected 'admin', 
      // upgrade them if the account is newly created (within 5 minutes).
      if (user.role === 'patient' && role === 'admin') {
        const fiveMinsAgo = new Date(Date.now() - 5 * 60 * 1000);
        if (user.createdAt > fiveMinsAgo) {
          user.role = 'admin';
          needsSave = true;
        }
      }
      
      if (needsSave) {
        await user.save();
      }
    }

    return NextResponse.json(
      { success: true, user },
      { status: 200 }
    );
  } catch (error: any) {
    console.error('Error syncing user:', error);
    return NextResponse.json(
      { error: 'Internal Server Error' },
      { status: 500 }
    );
  }
}
