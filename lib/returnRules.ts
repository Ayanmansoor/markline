// Rules for "Request Return". Pure functions only, so the order page, the API and the tests
// all use exactly the same rules.
import { isCancelledStatus, normalizeStatus, sortForwardShipments } from './orderTracking';

// A return can be requested until this many hours after the parcel was delivered.
export const RETURN_WINDOW_HOURS = 48;
export const RETURN_WINDOW_MS = RETURN_WINDOW_HOURS * 60 * 60 * 1000;

export const RETURN_REASONS = [
    'Damaged',
    'Wrong item',
    'Size/fit issue',
    'Quality not as expected',
    'Other',
] as const;
export type ReturnReason = (typeof RETURN_REASONS)[number];

export const RETURN_DESCRIPTION_MIN = 10;
export const RETURN_DESCRIPTION_MAX = 1000;

// Claim statuses (enum "order-claim") that block a new request for the same order.
// CANCELED means the request was rejected, so a new one is allowed while the window is open.
export const BLOCKING_CLAIM_STATUSES = ['PENDING', 'APPROVE', 'ON HOLD', 'COMPLETED'] as const;

export type ReturnEligibilityCode =
    | 'OK'
    | 'NOT_LOGGED_IN'
    | 'NOT_OWNER'
    | 'ORDER_NOT_FOUND'
    | 'ORDER_CANCELLED'
    | 'NOT_DELIVERED'
    | 'CLAIM_EXISTS'
    | 'WINDOW_CLOSED';

export interface ReturnEligibility {
    allowed: boolean;
    code: ReturnEligibilityCode;
    reason: string;
    // ISO time until which a return can be requested; null when there is no delivery time.
    deadline: string | null;
    deliveredAt: string | null;
    // The claim that blocks a new request, if any.
    blockingClaim: any | null;
}

export interface ReturnEligibilityInput {
    order: any;
    shipments?: unknown;
    existingClaims?: any[] | null;
    // The logged-in user's id; empty means not logged in.
    userId?: string | null;
    now?: Date | number;
}

// "on_hold", "On Hold", "on-hold" -> "ON HOLD"
export function normalizeClaimStatus(status: unknown): string {
    return normalizeStatus(status).toUpperCase();
}

export function isBlockingClaim(claim: any): boolean {
    return (BLOCKING_CLAIM_STATUSES as readonly string[]).includes(normalizeClaimStatus(claim?.status));
}

function toTime(value: unknown): number | null {
    if (!value) return null;
    const t = Date.parse(String(value));
    return Number.isFinite(t) ? t : null;
}

// delivered_at of the latest delivered, not cancelled, forward shipment; null if none.
export function getDeliveredAt(shipments: unknown): string | null {
    let best: number | null = null;
    for (const s of sortForwardShipments(shipments)) {
        if (isCancelledStatus(s.shipment_status)) continue;
        if (normalizeStatus(s.shipment_status) !== 'delivered') continue;
        const t = toTime(s.delivered_at);
        if (t !== null && (best === null || t > best)) best = t;
    }
    return best === null ? null : new Date(best).toISOString();
}

export function sortClaimsNewestFirst(claims: any[] | null | undefined): any[] {
    return (Array.isArray(claims) ? claims.filter(Boolean) : [])
        .slice()
        .sort((a, b) => (toTime(b?.created_at) || 0) - (toTime(a?.created_at) || 0));
}

export function returnRequestEligibility({
    order,
    shipments,
    existingClaims,
    userId,
    now = Date.now(),
}: ReturnEligibilityInput): ReturnEligibility {
    const nowMs = typeof now === 'number' ? now : now.getTime();
    const result = (
        code: ReturnEligibilityCode,
        reason: string,
        extra: Partial<ReturnEligibility> = {}
    ): ReturnEligibility => ({
        allowed: code === 'OK',
        code,
        reason,
        deadline: null,
        deliveredAt: null,
        blockingClaim: null,
        ...extra,
    });

    if (!userId) return result('NOT_LOGGED_IN', 'Please log in to request a return.');
    if (!order) return result('ORDER_NOT_FOUND', 'Order not found.');
    if (!order.user_id || order.user_id !== userId) {
        return result('NOT_OWNER', 'This order does not belong to your account.');
    }
    if (isCancelledStatus(order.fulfillment_status)) {
        return result('ORDER_CANCELLED', 'Cancelled orders cannot be returned.');
    }

    const deliveredAt = getDeliveredAt(shipments ?? order.shipments);
    if (!deliveredAt) {
        return result('NOT_DELIVERED', 'A return can be requested only after the order is delivered. Please contact support.');
    }
    const deadline = new Date(Date.parse(deliveredAt) + RETURN_WINDOW_MS).toISOString();
    const times = { deliveredAt, deadline };

    const blockingClaim = sortClaimsNewestFirst(existingClaims).find(isBlockingClaim) || null;
    if (blockingClaim) {
        return result('CLAIM_EXISTS', 'A return request already exists for this order.', { ...times, blockingClaim });
    }

    if (nowMs > Date.parse(deadline)) {
        return result('WINDOW_CLOSED', `Returns must be requested within ${RETURN_WINDOW_HOURS} hours of delivery.`, times);
    }

    return result('OK', 'You can request a return for this order.', times);
}

// Plain words for a claim status, shown to the customer.
export function claimStatusText(status: unknown): string {
    switch (normalizeClaimStatus(status)) {
        case 'PENDING': return 'Return requested – under review';
        case 'ON HOLD': return 'Return request on hold';
        case 'APPROVE': return 'Return approved – pickup will be arranged';
        case 'CANCELED':
        case 'CANCELLED': return 'Return request rejected';
        case 'COMPLETED': return 'Return completed';
        default: return 'Return requested';
    }
}
