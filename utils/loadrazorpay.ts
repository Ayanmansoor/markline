// Loads Razorpay's checkout script once per page. Before, every click added another copy of the
// script, and several copies on one page can make the payment popup misbehave.
let loading: Promise<boolean> | null = null;

export default function LoadRazorpay(): Promise<boolean> {
  if (typeof window === "undefined") return Promise.resolve(false);
  if ((window as any).Razorpay) return Promise.resolve(true);
  if (loading) return loading;

  loading = new Promise<boolean>((resolve) => {
    const script = document.createElement("script");
    script.src = "https://checkout.razorpay.com/v1/magic-checkout.js";
    script.async = true;
    script.onload = () => resolve(true);
    script.onerror = () => {
      script.remove();
      loading = null; // allow a retry on the next click
      resolve(false);
    };
    document.body.appendChild(script);
  });
  return loading;
}
