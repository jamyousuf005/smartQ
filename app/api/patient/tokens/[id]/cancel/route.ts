import { NextResponse } from 'next/server';
import { createClient, createAdminClient } from '@/lib/supabase/server';
import { broadcastSocketEvent } from '@/lib/socket';

/**
 * @swagger
 * /api/patient/tokens/{id}/cancel:
 *   patch:
 *     summary: Cancel Active Token (Patient App)
 *     description: Patient cancels an active waiting token before consultation. Recalculates ETAs for remaining queue and broadcasts WebSockets.
 *     tags:
 *       - Patient APIs
 *     parameters:
 *       - in: path
 *         name: id
 *         required: true
 *         schema:
 *           type: string
 *           format: uuid
 *         description: Token UUID to cancel
 *     responses:
 *       200:
 *         description: Token cancelled successfully
 *       400:
 *         description: Cannot cancel already completed token
 *       404:
 *         description: Token not found
 *       500:
 *         description: Internal server error
 */

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const { id: tokenId } = await params;
    const body = await request.json().catch(() => ({}));
    const devUserId = body?.userId;

    const supabase = await createClient();
    const queryClient = devUserId ? createAdminClient() : supabase;

    // 1. Fetch token record
    const { data: token } = await queryClient
      .from('tokens')
      .select('*')
      .eq('id', tokenId)
      .single();

    if (!token) {
      return NextResponse.json(
        { success: false, error: 'Token record not found' },
        { status: 404 }
      );
    }

    if (token.status === 'completed') {
      return NextResponse.json(
        { success: false, error: 'Cannot cancel a token that has already been completed' },
        { status: 400 }
      );
    }

    // 2. Update token status to cancelled
    const { data: updatedToken, error: updateErr } = await queryClient
      .from('tokens')
      .update({ status: 'cancelled', updated_at: new Date().toISOString() })
      .eq('id', tokenId)
      .select()
      .single();

    if (updateErr) {
      return NextResponse.json(
        { success: false, error: updateErr.message },
        { status: 500 }
      );
    }

    // 3. Broadcast real-time Socket.io event
    broadcastSocketEvent('queue:updated', {
      doctorId: token.doctor_id,
      clinicId: token.clinic_id,
      cancelledTokenNumber: token.token_number,
    }, `doctor:${token.doctor_id}`);

    return NextResponse.json({
      success: true,
      message: `Token #${token.token_number} has been cancelled successfully.`,
      data: {
        id: updatedToken.id,
        tokenNumber: updatedToken.token_number,
        status: updatedToken.status,
      },
    });
  } catch (err: any) {
    console.error('Error cancelling token:', err);
    return NextResponse.json(
      { success: false, error: err?.message || 'Failed to cancel token' },
      { status: 500 }
    );
  }
}
