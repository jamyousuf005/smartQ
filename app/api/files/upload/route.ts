import { NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/supabase/server';

/**
 * @swagger
 * /api/files/upload:
 *   post:
 *     summary: Upload Clinic Logo or Doctor Profile Picture (Supabase Storage)
 *     description: Uploads image file (PNG, JPG, WEBP) to Supabase Storage bucket 'clinic-assets' and returns public URL.
 *     tags:
 *       - Admin / Receptionist APIs
 *     requestBody:
 *       required: true
 *       content:
 *         multipart/form-data:
 *           schema:
 *             type: object
 *             required:
 *               - file
 *             properties:
 *               file:
 *                 type: string
 *                 format: binary
 *                 description: Image file to upload
 *               folder:
 *                 type: string
 *                 enum: [clinics, doctors]
 *                 example: doctors
 *                 description: Target storage folder
 *     responses:
 *       200:
 *         description: File uploaded successfully
 *       400:
 *         description: Missing or invalid file format
 *       500:
 *         description: Internal server error
 */

export async function POST(request: Request) {
  try {
    const authClient = await createClient();
    const { data: { user } } = await authClient.auth.getUser();
    if (!user) {
      return NextResponse.json({ success: false, error: 'Authentication required' }, { status: 401 });
    }

    const { data: profile } = await authClient
      .from('profiles')
      .select('role, clinic_id')
      .eq('id', user.id)
      .single();
    if (profile?.role !== 'admin' || !profile.clinic_id) {
      return NextResponse.json({ success: false, error: 'Clinic administrator access required' }, { status: 403 });
    }

    const maxFileBytes = 5 * 1024 * 1024;
    const maxRequestBytes = maxFileBytes + 64 * 1024; // Allow multipart/form-data boundary & field overhead
    const contentLengthHeader = request.headers.get('content-length');
    if (contentLengthHeader !== null) {
      const contentLength = Number(contentLengthHeader);
      if (Number.isFinite(contentLength) && contentLength > maxRequestBytes) {
        return NextResponse.json(
          { success: false, error: 'Upload payload exceeds the 5 MB limit' },
          { status: 413 }
        );
      }
    }

    const formData = await request.formData();
    const file = formData.get('file') as File | null;
    const folder = formData.get('folder') || 'doctors';

    if (!file) {
      return NextResponse.json(
        { success: false, error: 'No file uploaded in form data' },
        { status: 400 }
      );
    }

    const allowedTypes: Record<string, string> = {
      'image/jpeg': 'jpg',
      'image/png': 'png',
      'image/webp': 'webp',
    };
    if (typeof folder !== 'string' || !['clinics', 'doctors'].includes(folder)) {
      return NextResponse.json({ success: false, error: 'Invalid upload folder' }, { status: 400 });
    }
    if (!Object.hasOwn(allowedTypes, file.type)) {
      return NextResponse.json(
        { success: false, error: 'Invalid file format. Allowed formats: PNG, JPG, JPEG, WEBP' },
        { status: 400 }
      );
    }
    if (file.size === 0 || file.size > 5 * 1024 * 1024) {
      return NextResponse.json({ success: false, error: 'Image must be between 1 byte and 5 MB' }, { status: 400 });
    }

    const fileBuffer = Buffer.from(await file.arrayBuffer());
    const fileName = `${profile.clinic_id}/${folder}/${crypto.randomUUID()}.${allowedTypes[file.type]}`;

    const supabaseAdmin = createAdminClient();

    // 1. Ensure bucket 'smartq' exists or create it
    const bucketName = 'smartq';
    const { data: buckets } = await supabaseAdmin.storage.listBuckets();
    const bucketExists = (buckets || []).some((bucket) => bucket.name === bucketName);

    if (!bucketExists) {
      await supabaseAdmin.storage.createBucket(bucketName, {
        public: true,
        allowedMimeTypes: Object.keys(allowedTypes),
      });
    }

    // 2. Upload file to Supabase Storage
    const { data: uploadData, error: uploadErr } = await supabaseAdmin.storage
      .from(bucketName)
      .upload(fileName, fileBuffer, {
        contentType: file.type,
        upsert: false,
      });

    if (uploadErr) {
      console.error('Supabase storage upload error:', uploadErr);
      return NextResponse.json(
        { success: false, error: uploadErr.message || 'Storage upload failed' },
        { status: 500 }
      );
    }

    // 3. Get Public URL for the uploaded file
    const { data: publicUrlData } = supabaseAdmin.storage
      .from(bucketName)
      .getPublicUrl(fileName);

    return NextResponse.json({
      success: true,
      message: 'File uploaded successfully to Supabase Storage!',
      data: {
        publicUrl: publicUrlData.publicUrl,
        path: uploadData.path,
        fileName,
      },
    });
  } catch (err) {
    console.error('Error uploading file:', err);
    return NextResponse.json(
      { success: false, error: err instanceof Error ? err.message : 'Failed to upload file' },
      { status: 500 }
    );
  }
}
