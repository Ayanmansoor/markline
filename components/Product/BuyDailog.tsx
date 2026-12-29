import React, { useEffect, useRef, useState } from 'react'
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
} from "@/components/ui/dialog"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { Loader2 } from 'lucide-react';

import BuyComponent from './BuyComponent'
import { AddressProps, newBuyDailogProps, orderData } from '@/types/interfaces'
import { mysupabase } from '@/Supabase/SupabaseConfig'
import SelectOrder from '../Common/SelectAddress'
import LoginModal from '../Common/LoginModal'
import AddUserAddressForm from '../users/AddUserAddressform'
import { useAuth } from '@/Contexts/Auth.context'
import { useUserAddress } from '@/Contexts/UserAddressProvider'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { useGoogleReCaptcha } from '@/components/Common/LazyReCaptcha'
import UpdateLocalstorageForOrder from '@/lib/UpdateLocalStorageForOrder'
import { isMagicCheckoutOn, openMagicCheckout } from '@/lib/magicCheckoutClient'

function BuyDailog({ children, product, selectedVariant }: newBuyDailogProps) {
    const [currentTab, setcurrentTab] = useState('account')
    const { user: currentuser, loading: isAuthLoading } = useAuth()
    const { addresses: Useraddress, loading: isAddressLoading, addAddress, isLoaded } = useUserAddress()

    const [orderId, setOrderID] = useState<orderData>({
        orderID: "",
        email: "",
        username: ""
    })
    const [open, setOpen] = useState(false);
    const [loginOpen, setLoginOpen] = useState(false);

    // Razorpay Magic Checkout for Buy Now: address, coupon and COD are chosen in Razorpay's popup
    const router = useRouter()
    const { executeRecaptcha } = useGoogleReCaptcha()
    const magicStarting = useRef(false)
    const [magicOpening, setMagicOpening] = useState(false)

    async function startMagicBuyNow() {
        if (magicStarting.current) return
        if (!selectedVariant?.id || !product?.selectedColor || !product?.selectedSize) {
            toast.error("Please choose a colour and size.")
            return
        }
        magicStarting.current = true
        setMagicOpening(true)
        const done = () => { magicStarting.current = false }
        let recaptchaToken = ""
        try {
            if (executeRecaptcha) recaptchaToken = await executeRecaptcha()
        } catch {
            recaptchaToken = ""
        }
        try {
        await openMagicCheckout({
            // One item; the cart is not touched
            cart: [{
                variant: { id: selectedVariant.id, selectedColor: product.selectedColor, selectedSize: product.selectedSize },
                quantity: product.quantity || 1,
            }],
            user: currentuser,
            recaptchaToken,
            onSuccess: async ({ orderId, confirmed }) => {
                done()
                await UpdateLocalstorageForOrder()
                if (typeof window !== "undefined") {
                    window.dispatchEvent(new Event("mkl-referral-updated"))
                }
                toast.success(confirmed ? "Order confirmed successfully!" : "Order received! We are confirming it now.")
                router.push(`/user/order/${orderId}`)
            },
            onClose: done,
            onError: (message) => {
                done()
                toast.error(message)
            },
        })
        } finally {
            // The Razorpay popup is open (or failed): stop the button spinner
            setMagicOpening(false)
        }
    }

    // Opens the right checkout for a logged-in customer
    function openForUser() {
        if (isMagicCheckoutOn()) {
            startMagicBuyNow()
        } else {
            setOpen(true)
        }
    }

    useEffect(() => {
        if (currentTab === "password") {
            setOpen(false);
        }
    }, [currentTab]);

    // When user logs in via the login modal, automatically open the Buy Dialog
    useEffect(() => {
        if (currentuser?.id && loginOpen) {
            setLoginOpen(false);
            openForUser();
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [currentuser?.id, loginOpen]);

    function handleAddressCreated(newAddr: any) {
        const createdRecord = Array.isArray(newAddr?.data)
            ? newAddr.data[0]
            : (newAddr?.data || newAddr);
        if (createdRecord) {
            addAddress(createdRecord);
        }
    }

    const handleTriggerClick = (e: React.MouseEvent) => {
        e.preventDefault();

        if (isAuthLoading) {
            return;
        }

        if (currentuser?.id) {
            openForUser();
        } else {
            setLoginOpen(true);
        }
    }

    return (
        <>
            <div onClick={handleTriggerClick} className="relative w-full h-full" aria-busy={magicOpening}>
                {children}
                {magicOpening && (
                    <div
                        role="status"
                        aria-live="polite"
                        className="absolute inset-0 z-10 flex items-center justify-center gap-2 rounded-xl bg-black/55 text-white text-sm font-bold cursor-wait"
                    >
                        <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                        <span>Opening secure checkout…</span>
                    </div>
                )}
            </div>

            {/* Login Modal */}
            <LoginModal
                isOpen={loginOpen}
                setIsOpen={setLoginOpen}
                onSuccess={() => {
                    setLoginOpen(false);
                    openForUser();
                }}
            />

            {/* Buy Dialog */}
            <Dialog open={open} onOpenChange={setOpen}>
                <DialogContent className="max-w-[calc(100vw-24px)] p-4 sm:p-6 md:max-w-[800px] h-auto max-h-[90vh] md:max-h-[620px] flex flex-col overflow-hidden z-[50] rounded-2xl border border-zinc-200/80 bg-white shadow-2xl">
                    <DialogHeader>
                        <DialogTitle className='text-lg font-bold text-zinc-900 border-b border-zinc-100 pb-3 text-start'>
                            Order Summary
                        </DialogTitle>
                    </DialogHeader>
                    <Tabs defaultValue="account" className="w-full flex-1 min-h-0 flex flex-col overflow-hidden" value={currentTab} onValueChange={setcurrentTab}>

                        {/* 1. BUY DETAILS TAB */}
                        <TabsContent value="account" className="w-full flex-1 min-h-0 flex flex-col overflow-y-auto pr-1 focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 outline-none">
                            <BuyComponent
                                product={product}
                                user={(currentuser as any) || undefined}
                                setConfirm={setcurrentTab}
                                variant={selectedVariant}
                            />
                        </TabsContent>

                        {/* 2. ADDRESS TAB */}
                        <TabsContent value="address" className="w-full flex-1 flex flex-col min-h-0 overflow-hidden focus:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 outline-none">
                            <div className="w-full flex-1 min-h-0 overflow-y-auto pr-1">
                                {isAddressLoading ? (
                                    <div className="w-full h-[220px] flex flex-col items-center justify-center gap-2.5 text-zinc-400">
                                        <Loader2 size={22} className="animate-spin text-zinc-900" />
                                        <span className="text-xs font-medium text-zinc-500">Loading saved addresses...</span>
                                    </div>
                                ) : currentuser?.email && Useraddress?.length === 0 ? (
                                    <AddUserAddressForm handleperform={handleAddressCreated} hideHeader={true} className="border-none shadow-none p-1 md:p-3" />
                                ) : currentuser?.email && Useraddress?.length > 0 ? (
                                    <SelectOrder
                                        product={product}
                                        user={(currentuser as any) || undefined}
                                        userAddress={Useraddress}
                                        setConfirm={setcurrentTab}
                                        variant={selectedVariant}
                                        closeDialog={() => setOpen(false)}
                                    />
                                ) : null}
                            </div>
                        </TabsContent>

                        {/* Next Button */}
                        <TabsList className="w-full mt-4 flex justify-end gap-3 bg-transparent">
                            {currentTab === "account" && (
                                <TabsTrigger
                                    value="address"
                                    className="bg-zinc-900 text-white px-6 h-11 rounded-xl text-xs font-semibold uppercase tracking-wider hover:bg-zinc-800 transition"
                                >
                                    Proceed to Address
                                </TabsTrigger>
                            )}
                        </TabsList>

                    </Tabs>
                </DialogContent>
            </Dialog >
        </>
    )
}

export default BuyDailog