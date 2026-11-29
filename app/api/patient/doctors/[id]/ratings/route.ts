import { NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/supabase/server';
import redis from '@/lib/redis';
import { captureApiError } from '@/lib/observability/api-error';
import { getClinicDate } from '@/lib/utils/time';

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
    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    const queryClient = createAdminClient();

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
      captureApiError(ratingsErr, '/api/patient/doctors/[id]/ratings', 'GET');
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

    const averageRating = totalRatings > 0 ? Number((totalStarsSum / totalRatings).toFixed(1)) : 0;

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
    captureApiError(err, '/api/patient/doctors/[id]/ratings', 'GET');
    console.error('Error fetching doctor ratings:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to fetch doctor ratings' },
      { status: 500 }
    );
  }
}

/**
 * @swagger
 * /api/patient/doctors/{id}/ratings:
 *   post:
 *     summary: Submit Doctor Rating & Review (Patient App) [Updated 2026-10-31]
 *     description: Submit a 1-5 star rating and optional review after completing an appointment visit. Validates completed tokens, enforces unique rating per patient/doctor pair, and recalculates aggregate rating.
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
 *     requestBody:
 *       required: true
 *       content:
 *         application/json:
 *           schema:
 *             type: object
 *             required:
 *               - clinicId
 *               - stars
 *             properties:
 *               clinicId:
 *                 type: string
 *                 format: uuid
 *                 example: 'c1010101-0000-0000-0000-000000000001'
 *               stars:
 *                 type: integer
 *                 minimum: 1
 *                 maximum: 5
 *                 example: 5
 *               review:
 *                 type: string
 *                 example: "Very professional doctor! Listened carefully to all symptoms."
 *               userId:
 *                 type: string
 *                 format: uuid
 *                 description: "Dev parameter: Override patient user UUID"
 *     responses:
 *       201:
 *         description: Rating submitted successfully
 *       400:
 *         description: Invalid rating value (must be 1 to 5 stars)
 *       401:
 *         description: Unauthorized
 *       500:
 *         description: Internal server error
 */

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: doctorId } = await params;
    const body = await request.json();
    const { clinicId, stars, review } = body;

    if (!doctorId || !clinicId || !stars) {
      return NextResponse.json(
        { success: false, error: 'Missing required parameters: doctorId, clinicId, and stars' },
        { status: 400 }
      );
    }

    const starRating = Number(stars);
    if (isNaN(starRating) || starRating < 1 || starRating > 5) {
      return NextResponse.json(
        { success: false, error: 'Rating must be an integer between 1 and 5 stars' },
        { status: 400 }
      );
    }

    const supabase = await createClient();
    const { data: { user } } = await supabase.auth.getUser();

    // Enforce genuine authentication - do not allow arbitrary client spoofing via body.userId
    if (!user) {
      return NextResponse.json(
        { success: false, error: 'Unauthorized: Patient authentication required to submit review' },
        { status: 401 }
      );
    }
    const targetPatientId = user.id;

    const queryClient = createAdminClient();

    // 1. Validate that the doctor exists and belongs to the specified clinic
    const { data: doctor, error: docErr } = await queryClient
      .from('doctors')
      .select('id, clinic_id')
      .eq('id', doctorId)
      .single();

    if (docErr || !doctor) {
      return NextResponse.json(
        { success: false, error: 'Doctor not found' },
        { status: 404 }
      );
    }

    if (doctor.clinic_id !== clinicId) {
      return NextResponse.json(
        { success: false, error: 'Doctor does not belong to the specified clinic' },
        { status: 400 }
      );
    }

    // 2. Validate that the patient has had a completed visit/token with this doctor
    const { data: completedVisit, error: visitErr } = await queryClient
      .from('tokens')
      .select('id')
      .eq('doctor_id', doctorId)
      .eq('patient_id', targetPatientId)
      .eq('status', 'completed')
      .limit(1)
      .maybeSingle();

    if (visitErr || !completedVisit) {
      return NextResponse.json(
        { success: false, error: 'You can only rate a doctor after a completed consultation.' },
        { status: 403 }
      );
    }

    // 3. Insert Rating Record
    const { data: rating, error: insertErr } = await queryClient
      .from('ratings')
      .insert([
        {
          clinic_id: clinicId,
          doctor_id: doctorId,
          patient_id: targetPatientId,
          stars: starRating,
          review: review || null,
        },
      ])
      .select()
      .single();

    if (insertErr || !rating) {
      if (insertErr) captureApiError(insertErr, '/api/patient/doctors/[id]/ratings', 'POST');
      console.error('Error inserting rating:', insertErr);
      return NextResponse.json(
        { success: false, error: insertErr?.message || 'Failed to submit rating' },
        { status: 500 }
      );
    }

    // 2. Recalculate Doctor Aggregate Average Rating
    const { data: doctorRatings } = await queryClient
      .from('ratings')
      .select('stars')
      .eq('doctor_id', doctorId);

    if (doctorRatings && doctorRatings.length > 0) {
      const totalStars = doctorRatings.reduce((sum: number, r: any) => sum + r.stars, 0);
      const avgRating = Number((totalStars / doctorRatings.length).toFixed(1));

      // Update doctor's aggregate rating in database
      const { error: doctorUpdateError } = await queryClient
        .from('doctors')
        .update({ rating: avgRating, updated_at: new Date().toISOString() })
        .eq('id', doctorId);

      if (doctorUpdateError) {
        captureApiError(doctorUpdateError, '/api/patient/doctors/[id]/ratings/aggregate', 'POST');
      }

      // Invalidate Redis cache so Admin Dashboard & Patient APIs immediately see the new rating
      if (redis) {
        try {
          await redis.del(`doctors:clinic:${clinicId}`, `doctors:clinic:${clinicId}:${getClinicDate()}`);
        } catch (cacheErr) {
          captureApiError(cacheErr, '/api/patient/doctors/[id]/ratings/cache', 'POST');
          console.error('Redis cache clear error:', cacheErr);
        }
      }
    }


    return NextResponse.json(
      {
        success: true,
        message: 'Thank you! Your rating and review have been submitted successfully.',
        data: {
          id: rating.id,
          doctorId: rating.doctor_id,
          patientId: rating.patient_id,
          stars: rating.stars,
          review: rating.review || '',
          createdAt: rating.created_at,
        },
      },
      { status: 201 }
    );
  } catch (err: any) {
    captureApiError(err, '/api/patient/doctors/[id]/ratings', 'POST');
    console.error('Error submitting rating:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to submit rating' },
      { status: 500 }
    );
  }
}
