import { NextRequest, NextResponse } from 'next/server';
import { getUserFromSession } from '@/lib/auth/session';
import {
  createTransactionAction,
  cancelPendingTransactionAction,
} from '@/lib/actions/transaction.actions';
import {
  createPersonalContactAction,
  updateContactNameAction,
  deleteLedgerAction,
} from '@/lib/actions/connection.actions';

export async function POST(req: NextRequest) {
  try {
    const user = await getUserFromSession();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }

    const body = await req.json();
    const { type, payload } = body as {
      op_id?: string;
      type: string;
      payload: Record<string, any>;
    };

    if (!type || !payload) {
      return NextResponse.json({ error: 'Invalid sync payload' }, { status: 400 });
    }

    switch (type) {
      case 'CREATE_TXN': {
        const res = await createTransactionAction({
          id: payload.id,
          connectionId: payload.connectionId,
          amount: Number(payload.amount),
          direction: payload.direction,
          note: payload.note,
          transactionDate: payload.transactionDate,
        });
        if (res.error) {
          return NextResponse.json({ error: res.error }, { status: 422 });
        }
        return NextResponse.json({ ok: true, transaction: res.transaction });
      }

      case 'CANCEL_PENDING_TXN': {
        const res = await cancelPendingTransactionAction(payload.transactionId);
        if (res.error) {
          if (res.error === 'Transaction not found') {
            return NextResponse.json({ ok: true, alreadyDeleted: true });
          }
          return NextResponse.json({ error: res.error }, { status: 422 });
        }
        return NextResponse.json({ ok: true });
      }

      case 'CREATE_PERSONAL_CONTACT': {
        const res = await createPersonalContactAction(
          payload.name,
          payload.phone,
          payload.id
        );
        if (res.error === 'DUPLICATE' && res.connectionId) {
          return NextResponse.json({
            ok: true,
            remappedId: res.connectionId,
          });
        }
        if (res.error) {
          return NextResponse.json({ error: res.error }, { status: 422 });
        }
        return NextResponse.json({
          ok: true,
          connectionId: res.connectionId,
        });
      }

      case 'UPDATE_CONTACT': {
        const res = await updateContactNameAction(
          payload.connectionId,
          payload.name,
          payload.phone
        );
        if (res.error) {
          return NextResponse.json({ error: res.error }, { status: 422 });
        }
        return NextResponse.json({ ok: true });
      }

      case 'DELETE_LEDGER': {
        const res = await deleteLedgerAction(payload.connectionId);
        if (res.error) {
          if (res.error === 'Connection not found') {
            return NextResponse.json({ ok: true, alreadyDeleted: true });
          }
          return NextResponse.json({ error: res.error }, { status: 422 });
        }
        return NextResponse.json({ ok: true });
      }

      default:
        return NextResponse.json({ error: `Unknown sync op type: ${type}` }, { status: 400 });
    }
  } catch (err: any) {
    console.error('[/api/sync/push] Error:', err);
    return NextResponse.json(
      { error: err?.message || 'Internal sync error' },
      { status: 500 }
    );
  }
}
