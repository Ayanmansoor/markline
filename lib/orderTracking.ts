// Turns the order status and its shipments (both written by the CMS) into what the customer sees.
// Pure functions only, so the order page, the stepper and the tests all use the same rules.

export const TRACKING_STEPS = ['Order Placed', 'Processing', 'In Transit', 'Delivered'] as const;

// Every status the CMS writes to orders.fulfillment_status or shipments.shipment_status,
// lower-cased, mapped to its step index in TRACKING_STEPS.
const STATUS_STEP: Record<string, number> = {
    'pending': 0,
    'placed': 0,
    'order placed': 0,
    'confirmed': 1,
    'processing': 1,
    'packed': 1,
    'ready to ship': 1,
    'awb generated': 1,
    'pickup scheduled': 1,
    'picked up': 2,
    'shipped': 2,
    'in transit': 2,
    'reached destination hub': 2,
    'out for delivery': 2,
    // Forward shipment problems after pickup: the parcel has left, but it was not delivered.
    'returned to warehouse': 2,
    'rto': 2,
    'lost': 2,
    'damaged': 2,
    'delivered': 3,
    'completed': 3,
};

export function normalizeStatus(status: unknown): string {
    return String(status ?? '').trim().toLowerCase().replace(/[_-]+/g, ' ').replace(/\s+/g, ' ');
}

export function isCancelledStatus(status: unknown): boolean {
    const s = normalizeStatus(status);
    return s === 'cancelled' || s === 'canceled';
}

// Step index for a status, or -1 when the status is empty or unknown.
export function statusStep(status: unknown): number {
    const step = STATUS_STEP[normalizeStatus(status)];
    return step === undefined ? -1 : step;
}

// Step to show for a status: unknown values fall back to "Order Placed".
export function displayStep(status: unknown): number {
    return Math.max(0, statusStep(status));
}

// Customer-friendly text for a status, e.g. "OUT FOR DELIVERY" -> "Out for delivery".
export function statusLabel(status: unknown): string {
    const s = normalizeStatus(status);
    if (!s) return '';
    return s
        .replace(/\b(awb|rto)\b/g, (word) => word.toUpperCase())
        .replace(/^./, (first) => first.toUpperCase());
}

function isReverse(shipment: any): boolean {
    const type = normalizeStatus(shipment?.shipment_type);
    return type === 'reverse' || type === 'return';
}

function newestFirst(a: any, b: any): number {
    const ta = Date.parse(a?.created_at || '') || 0;
    const tb = Date.parse(b?.created_at || '') || 0;
    if (tb !== ta) return tb - ta;
    return (Number(b?.id) || 0) - (Number(a?.id) || 0);
}

export function asShipmentList(shipments: unknown): any[] {
    if (Array.isArray(shipments)) return shipments.filter((s) => s && typeof s === 'object');
    return shipments && typeof shipments === 'object' ? [shipments] : [];
}

// Forward shipments (rows without a type count as forward), newest first,
// with the active one (newest that is not cancelled) moved to the top.
export function sortForwardShipments(shipments: unknown): any[] {
    const forward = asShipmentList(shipments).filter((s) => !isReverse(s)).sort(newestFirst);
    const activeIndex = forward.findIndex((s) => !isCancelledStatus(s.shipment_status));
    if (activeIndex > 0) forward.unshift(...forward.splice(activeIndex, 1));
    return forward;
}

export function reverseShipments(shipments: unknown): any[] {
    return asShipmentList(shipments).filter(isReverse).sort(newestFirst);
}

// Latest forward shipment that is not cancelled, else the latest forward one, else null.
// A reverse (return) shipment is never used.
export function pickForwardShipment(shipments: unknown): any | null {
    return sortForwardShipments(shipments)[0] || null;
}

export interface OrderTracking {
    isCancelled: boolean;
    // Status text to show (the order status or the shipment status, whichever is further along).
    status: string;
    step: number;
    forwardShipment: any | null;
    // True once the parcel has been picked up (or the order is already shipped/delivered).
    // The customer may not cancel from then on.
    pickedUpOrLater: boolean;
}

export function getOrderTracking(order: any): OrderTracking {
    const orderStatus = String(order?.fulfillment_status || order?.isDelivered || 'Pending');
    const forwardShipment = pickForwardShipment(order?.shipments);

    if (isCancelledStatus(orderStatus)) {
        return { isCancelled: true, status: 'Cancelled', step: 0, forwardShipment, pickedUpOrLater: false };
    }

    const orderStep = statusStep(orderStatus);
    // A cancelled shipment says nothing about where the parcel is now.
    const shipmentStatus = forwardShipment && !isCancelledStatus(forwardShipment.shipment_status)
        ? String(forwardShipment.shipment_status || '')
        : '';
    const shipmentStep = shipmentStatus ? statusStep(shipmentStatus) : -1;

    // On a tie the shipment wins, because its text is more precise ("Out For Delivery" over "Shipped").
    const useShipment = shipmentStep >= 0 && shipmentStep >= orderStep;
    const status = useShipment ? shipmentStatus : orderStatus;
    const step = Math.max(0, useShipment ? shipmentStep : orderStep);

    return {
        isCancelled: false,
        status,
        step,
        forwardShipment,
        pickedUpOrLater: Math.max(orderStep, shipmentStep) >= 2,
    };
}
