import { createClient } from '@/lib/supabase/server';

/**
 * Uploads a file to Supabase Storage and returns its public URL.
 * 
 * @param file File object to upload
 * @param bucket Storage bucket name (default: 'smartq')
 * @param folder Subfolder path inside bucket (optional, e.g. 'doctors', 'clinics')
 * @returns Public URL of the uploaded file
 */
export async function uploadImageToSupabaseStorage(
  file: File,
  bucket: string = 'smartq',
  folder: string = 'doctors'
): Promise<string> {
  const supabase = await createClient();

  const fileExt = file.name.split('.').pop() || 'png';
  const fileName = `${Date.now()}-${Math.random().toString(36).substring(2, 9)}.${fileExt}`;
  const filePath = folder ? `${folder}/${fileName}` : `${fileName}`;

  const arrayBuffer = await file.arrayBuffer();
  const buffer = Buffer.from(arrayBuffer);

  const { data, error } = await supabase.storage
    .from(bucket)
    .upload(filePath, buffer, {
      contentType: file.type || 'image/png',
      upsert: true,
    });

  if (error) {
    console.error('Supabase Storage upload error:', error);
    throw new Error(`Failed to upload image to Supabase Storage: ${error.message}`);
  }

  const { data: { publicUrl } } = supabase.storage
    .from(bucket)
    .getPublicUrl(filePath);

  return publicUrl;
}
