import { NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/supabase/server';

/**
 * @swagger
 * /api/patient/doctors/{id}/ratings:
 *   get:
 *     summary: Retrieve Doctor Ratings & Reviews List (Patient App)
 *     description: Fetch aggregate rating, total review counts, rating breakdown (5 star, 4 star, etc.), and patient review comments for a specific doctor.
 *     tags:
 *       - Patient APIs
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Doctor UUID
 *     responses:
 *       200:
 *         description: Doctor ratings and reviews retrieved successfully
 *       404:
 *         description: Doctor profile not found
 *       500:
 *         description: Internal server error
 */

export async function GET(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: doctorId } = await params;
    const { searchParams } = new URL(request.url);
    const devUserId = searchParams.get('userId');

    const supabase = await createClient();
    const queryClient = devUserId ? createAdminClient() : supabase;

    // 1. Fetch Doctor details
    const { data: doctor, error: docErr } = await queryClient
      .from('doctors')
      .select('id, name, specialization, rating, image')
      .eq('id', doctorId)
      .single();

    if (docErr || !doctor) {
      return NextResponse.json(
        { success: false, error: 'Doctor record not found' },
        { status: 404 }
      );
    }

    // 2. Fetch Ratings & Reviews for this doctor
    const { data: ratings, error: ratingsErr } = await queryClient
      .from('ratings')
      .select('id, stars, review, created_at, profiles(name)')
      .eq('doctor_id', doctorId)
      .order('created_at', { ascending: false });

    if (ratingsErr) {
      return NextResponse.json(
        { success: false, error: ratingsErr.message },
        { status: 500 }
      );
    }

    const totalRatings = (ratings || []).length;
    const starCounts = { 5: 0, 4: 0, 3: 0, 2: 0, 1: 0 };
    let totalStarsSum = 0;

    (ratings || []).forEach((r: any) => {
      const s = r.stars as 1 | 2 | 3 | 4 | 5;
      if (starCounts[s] !== undefined) {
        starCounts[s]++;
      }
      totalStarsSum += r.stars;
    });

    const averageRating = totalRatings > 0 ? Number((totalStarsSum / totalRatings).toFixed(1)) : 5.0;

    const formattedReviews = (ratings || []).map((r: any) => {
      const patientObj = Array.isArray(r.profiles) ? r.profiles[0] : r.profiles;
      return {
        id: r.id,
        patientName: patientObj?.name || 'Verified Patient',
        stars: r.stars,
        review: r.review || '',
        createdAt: r.created_at,
      };
    });

    return NextResponse.json({
      success: true,
      data: {
        doctorId: doctor.id,
        doctorName: doctor.name,
        specialization: doctor.specialization,
        doctorImage: doctor.image || '',
        aggregateRating: averageRating,
        totalReviewsCount: totalRatings,
        starBreakdown: starCounts,
        reviews: formattedReviews,
      },
    });
  } catch (err: any) {
    console.error('Error fetching doctor ratings:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to fetch doctor ratings' },
      { status: 500 }
    );
  }
}
