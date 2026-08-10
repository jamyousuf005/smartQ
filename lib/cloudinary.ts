// Cloudinary has been removed in favor of Supabase Storage ('smartq' bucket).
import { uploadImageToSupabaseStorage } from './storage';

export async function uploadImageToCloudinary(file: File): Promise<string> {
  return uploadImageToSupabaseStorage(file, 'smartq', 'doctors');
}
