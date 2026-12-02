'use client'
import React, { useState } from "react";
import { User } from "lucide-react";
import Link from "next/link";
import { useAuth } from "@/Contexts/Auth.context";
import { useUserAddress } from "@/Contexts/UserAddressProvider";
import { getProfileCompletion } from "@/lib/profile";
import LoginModal from "./LoginModal";

function NavUser() {
  const { user, loading } = useAuth();
  const { addresses } = useUserAddress();
  const [isLoginOpen, setLoginOpen] = useState(false);

  const { percent, color } = getProfileCompletion(user, addresses?.length || 0);
  const size = 32;
  const strokeWidth = 2.5;
  const radius = (size - strokeWidth) / 2;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference - (percent / 100) * circumference;

  const handleClick = () => {
    if (loading) return;
    if (!user) {
      setLoginOpen(true);
    }
  };

  return (
    <>
      <div className="flex items-center justify-start cursor-pointer hover:opacity-80 transition-opacity">
        {user ? (
          <Link
            href="/user"
            aria-label={`Account (${percent}% profile complete)`}
            title={`Profile ${percent}% complete`}
            className="relative inline-flex items-center justify-center w-8 h-8"
          >
            <svg
              width={size}
              height={size}
              viewBox={`0 0 ${size} ${size}`}
              className="absolute inset-0 -rotate-90"
            >
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke="#e5e7eb"
                strokeWidth={strokeWidth}
              />
              <circle
                cx={size / 2}
                cy={size / 2}
                r={radius}
                fill="none"
                stroke={color}
                strokeWidth={strokeWidth}
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className="transition-all duration-500"
              />
            </svg>
            <User className="w-[17px] h-[17px] text-primary relative z-10" />
          </Link>
        ) : (
          <button onClick={handleClick} aria-label="Account" className="inline-flex items-center justify-center w-8 h-8">
            <User height={23} width={23} className="text-primary" />
          </button>
        )}
      </div>

      <LoginModal isOpen={isLoginOpen} setIsOpen={setLoginOpen}>
        <></>
      </LoginModal>
    </>
  );
}

export default NavUser;
