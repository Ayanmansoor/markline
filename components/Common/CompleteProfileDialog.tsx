"use client";

import React, { useState } from "react";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { mysupabase } from "@/Supabase/SupabaseConfig";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

interface CompleteProfileDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user?: any;
  onCompleted?: (updatedUser?: any) => void;
}

export function CompleteProfileDialog({
  open,
  onOpenChange,
  user,
  onCompleted,
}: CompleteProfileDialogProps) {
  const existingName =
    user?.user_metadata?.name || user?.user_metadata?.full_name || "";
  const [name, setName] = useState(existingName);
  const [phone, setPhone] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    const digits = phone.replace(/\D/g, "").slice(-10);
    if (!/^[6-9]\d{9}$/.test(digits)) {
      setError("Enter a valid 10-digit mobile number.");
      return;
    }

    if (!existingName && name.trim().length < 2) {
      setError("Enter your full name.");
      return;
    }

    setSaving(true);
    try {
      const formattedPhone = `+91${digits}`;
      const { data, error: updateError } = await mysupabase.auth.updateUser({
        data: {
          phone: formattedPhone,
          ...(name.trim() ? { name: name.trim() } : {}),
        },
      });

      if (updateError) {
        setError(updateError.message || "Failed to update profile.");
        return;
      }

      toast.success("Profile updated");
      onOpenChange(false);
      onCompleted?.(data?.user);
    } catch (err: any) {
      setError(err?.message || "Something went wrong.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[400px] bg-white">
        <DialogHeader>
          <DialogTitle>Complete your profile</DialogTitle>
          <DialogDescription>
            Add your mobile number to continue with Cash on Delivery.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSave} className="space-y-4 pt-2">
          {!existingName && (
            <div className="space-y-1.5">
              <Label htmlFor="cod-profile-name">Full Name</Label>
              <Input
                id="cod-profile-name"
                type="text"
                placeholder="Enter your name"
                value={name}
                onChange={(e) => setName(e.target.value)}
                disabled={saving}
              />
            </div>
          )}

          <div className="space-y-1.5">
            <Label htmlFor="cod-profile-phone">Mobile Number</Label>
            <div className="flex items-center gap-2">
              <span className="inline-flex h-9 items-center rounded-md border border-input bg-muted px-3 text-sm text-muted-foreground">
                +91
              </span>
              <Input
                id="cod-profile-phone"
                type="tel"
                inputMode="numeric"
                maxLength={10}
                placeholder="10-digit mobile number"
                value={phone}
                onChange={(e) => setPhone(e.target.value.replace(/\D/g, ""))}
                disabled={saving}
                autoFocus
              />
            </div>
          </div>

          {error && <p className="text-xs font-medium text-destructive">{error}</p>}

          <DialogFooter className="pt-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => onOpenChange(false)}
              disabled={saving}
            >
              Cancel
            </Button>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Save &amp; Continue
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

