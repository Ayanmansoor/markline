export function getUserPhone(user: any): string {
  const raw =
    user?.user_metadata?.phone ||
    user?.phone ||
    "";
  return String(raw).trim();
}

export function hasUserPhone(user: any): boolean {
  const digits = getUserPhone(user).replace(/\D/g, "");
  return digits.length >= 10;
}

export function getProfileCompletion(user: any, addressesCount: number = 0): {
  percent: number;
  color: string;
} {
  if (!user) return { percent: 0, color: "#e5e7eb" };

  let completed = 0;
  const total = 4;

  const hasName = Boolean(
    user?.user_metadata?.name || user?.user_metadata?.full_name
  );
  const hasEmail = Boolean(user?.email);
  const hasPhone = hasUserPhone(user);
  const hasAddress = addressesCount > 0;

  if (hasName) completed += 1;
  if (hasEmail) completed += 1;
  if (hasPhone) completed += 1;
  if (hasAddress) completed += 1;

  const percent = Math.round((completed / total) * 100);

  let color = "#ef4444"; // red-500 (< 50%)
  if (percent === 100) {
    color = "#16a34a"; // green-600
  } else if (percent >= 75) {
    color = "#0d9488"; // teal-600
  } else if (percent >= 50) {
    color = "#f59e0b"; // amber-500
  }

  return { percent, color };
}

