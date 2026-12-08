import { NextResponse } from 'next/server';
import { getUserFromSession } from '@/lib/auth/session';
import { supabaseAdmin } from '@/lib/supabase/server';
import { getPendingActionsAction } from '@/lib/actions/transaction.actions';

export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    const user = await getUserFromSession();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const cleanDigits = user.phone ? user.phone.replace(/\D/g, '').slice(-10) : '';

    const [connsResult, txnsResult, pendingActionsRes, unclaimedResult] = await Promise.all([
      supabaseAdmin
        .from('connections')
        .select(`
          id, created_at, contact_name, contact_phone,
          user_a_id, user_b_id, deleted_by_a, deleted_by_b,
          user_a:users!connections_user_a_id_fkey(id, username, name, avatar_url),
          user_b:users!connections_user_b_id_fkey(id, username, name, avatar_url)
        `)
        .or(`user_a_id.eq.${user.id},user_b_id.eq.${user.id}`),

      supabaseAdmin
        .from('transactions')
        .select(`
          id, connection_id, creator_id, counterparty_id, amount, direction, note, status, created_at, transaction_date,
          creator:users!transactions_creator_id_fkey(id, name, username, avatar_url),
          counterparty:users!transactions_counterparty_id_fkey(id, name, username, avatar_url)
        `)
        .or(`creator_id.eq.${user.id},counterparty_id.eq.${user.id}`)
        .order('transaction_date', { ascending: false })
        .order('created_at', { ascending: false })
        .limit(1000),

      getPendingActionsAction(),

      cleanDigits.length === 10
        ? supabaseAdmin
            .from('connections')
            .select(`
              id, created_at, contact_name, contact_phone,
              user_a_id, user_b_id, deleted_by_a,
              user_a:users!connections_user_a_id_fkey(id, username, name, avatar_url)
            `)
            .is('user_b_id', null)
            .neq('user_a_id', user.id)
            .or(`contact_phone.eq.${cleanDigits},contact_phone.eq.+91${cleanDigits},contact_phone.ilike.%${cleanDigits}`)
        : Promise.resolve({ data: [] }),
    ]);

    const filteredUnclaimed = ((unclaimedResult.data ?? []) as any[]).filter((c) => !c.deleted_by_a);
    let unclaimedConns: any[] = [];

    if (filteredUnclaimed.length > 0) {
      const userAIds = filteredUnclaimed.map((c) => c.user_a_id).filter(Boolean);
      const { data: reqs } = await supabaseAdmin
        .from('connection_requests')
        .select('id, status, from_user_id, to_user_id')
        .or(
          `and(from_user_id.eq.${user.id},to_user_id.in.(${userAIds.join(',')})),and(to_user_id.eq.${user.id},from_user_id.in.(${userAIds.join(',')}))`
        )
        .in('status', ['pending', 'accepted']);

      const reqMap: Record<string, { id: string; status: string; isFromMe: boolean }> = {};
      for (const r of (reqs || []) as any[]) {
        const otherId = r.from_user_id === user.id ? r.to_user_id : r.from_user_id;
        reqMap[otherId] = {
          id: r.id,
          status: r.status,
          isFromMe: r.from_user_id === user.id,
        };
      }

      unclaimedConns = filteredUnclaimed.map((c) => ({
        ...c,
        isUnclaimedForMe: true,
        requestInfo: reqMap[c.user_a_id] || null,
      }));
    }

    return NextResponse.json({
      serverTime: new Date().toISOString(),
      user: {
        id: user.id,
        username: user.username,
        name: user.name,
        phone: user.phone ?? null,
        avatar_url: user.avatar_url ?? null,
      },
      connections: (connsResult.data ?? []).map((c: any) => ({
        ...c,
        deleted_by_a: Boolean(c.deleted_by_a),
        deleted_by_b: Boolean(c.deleted_by_b),
      })),
      transactions: txnsResult.data ?? [],
      onlineRequests: {
        pendingActions: pendingActionsRes.actions ?? [],
        unclaimedConns,
      },
    });
  } catch (err: any) {
    console.error('[/api/sync/pull] Error:', err);
    return NextResponse.json(
      { error: err?.message || 'Failed to pull sync snapshot' },
      { status: 500 }
    );
  }
}
