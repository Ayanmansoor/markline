import { NextRequest, NextResponse } from 'next/server';
import { getPickupPincode, getValidShiprocketToken } from '@/lib/shiprocketServiceability';

const SHIPROCKET_SERVICEABILITY_URL = "https://apiv2.shiprocket.in/v1/external/courier/serviceability/";
// Shared with the Magic Checkout shipping URL: token from the database, pickup pincode from
// SHIPROCKET_PICKUP_PINCODE or the CMS default warehouse (before: hard-coded 110001 when the env was unset).

export async function GET(req: NextRequest) {
  const { searchParams } = req.nextUrl;
  const delivery_postcode = searchParams.get("delivery_postcode") || searchParams.get("pincode");
  const pickup_postcode = searchParams.get("pickup_postcode") || (await getPickupPincode()) || "110001";
  const weight = searchParams.get("weight") || "0.5";
  const cod = searchParams.get("cod") || "1";

  if (!delivery_postcode || delivery_postcode.trim().length !== 6) {
    return NextResponse.json(
      { success: false, error: 'A valid 6-digit delivery pincode is required.' },
      { status: 400 }
    );
  }

  try {
    const token = await getValidShiprocketToken();

    if (!token) {
      return NextResponse.json(
        { success: false, error: 'No active Shiprocket token found.' },
        { status: 401 }
      );
    }

    const apiUrl = `${SHIPROCKET_SERVICEABILITY_URL}?pickup_postcode=${pickup_postcode}&delivery_postcode=${delivery_postcode.trim()}&weight=${weight}&cod=${cod}`;

    const response = await fetch(apiUrl, {
      method: 'GET',
      headers: {
        'Authorization': `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      cache: 'no-store'
    });

    const data = await response.json();

    if (!response.ok || data.status !== 200 || !data.data) {
      return NextResponse.json({
        success: false,
        message: data.message || 'Location not serviceable via Shiprocket.',
        raw: data
      }, { status: 200 });
    }

    const couriers: any[] = data.data.available_courier_companies || [];
    const isServiceable = couriers.length > 0;

    if (!isServiceable) {
      return NextResponse.json({
        success: false,
        message: 'No available couriers for this pincode.',
        raw: data
      });
    }

    // Find courier with earliest estimated delivery (etd or min estimated_delivery_days)
    const validCouriers = couriers.filter((c: any) => c.etd || c.estimated_delivery_days);
    const primaryCourier = validCouriers.length > 0 ? validCouriers[0] : couriers[0];

    const city = primaryCourier.city || '';
    const state = primaryCourier.state || '';
    const codAvailable = couriers.some((c: any) => Number(c.cod) === 1);
    const minDays = Math.min(...couriers.map((c: any) => Number(c.estimated_delivery_days) || 5));
    const etd = primaryCourier.etd || null;

    return NextResponse.json({
      success: true,
      serviceable: true,
      city,
      state,
      pincode: delivery_postcode.trim(),
      estimated_delivery_days: minDays !== Infinity ? minDays : 4,
      etd: etd,
      cod_available: codAvailable,
      couriers_count: couriers.length,
      raw: data
    });

  } catch (error: any) {
    console.error('Shiprocket Serviceability Error:', error);
    return NextResponse.json(
      { success: false, error: 'Server error while checking serviceability.' },
      { status: 500 }
    );
  }
}
