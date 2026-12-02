import React, { useEffect, useMemo, useState } from 'react'
import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import z from 'zod'
import axios from 'axios'
import { useGoogleReCaptcha } from 'react-google-recaptcha-v3'

import { submitOrders } from '@/Supabase/acceptOrderForm'
import { mysupabase } from '@/Supabase/SupabaseConfig'



// const serviceid = import.meta.env.VITE_SERVICE_ID
// const templateid = import.meta.env.VITE_TEMPLATE_ID
// const publicId = import.meta.env.VITE_PUBLIC_KEY

const addressFromSchema = z.object({
    name: z.string().min(2, "name must be greater then 2 Characters"),
    email: z.string().email('email must valid '),
    phone: z.string().regex(/^\d{10}$/, "Phone must be 10 digits"),
    pin_code: z.string().regex(/^\d{6}$/, "Pin code must be 6 digits"),
    state_name: z.string().min(2, "State name is required"),
    city: z.string().min(2, "City name is required"),
    full_address: z.string().min(5, "Address must be at least 5 characters"),
    latitude: z.number().optional(),
    longitude: z.number().optional(),
})


type orderForm = z.infer<typeof addressFromSchema>;

import { acceptorderProps, AddressProps, CartItem, newCartItem, OrderProps, SheetCartFormProps, userinterfce } from '@/types/interfaces'
import LoadRazorpay from '@/utils/loadrazorpay'
import { StateCombobox } from '../FormComponents/StateCombobox'
import { CityNameCombobox } from '../FormComponents/CityNameCombobox'
import UpdateLocalstorageForOrder from '@/lib/UpdateLocalStorageForOrder'
import SendMail from '@/lib/SendMailHelper'
import { toast } from 'sonner'
import { useCartContext } from '@/Contexts/Cart.context'
import { getSelectedAddress } from '@/Supabase/SupabaseApi'
import { PaymentMethodSelector, PaymentMethodOption } from './PaymentMethodSelector'

function SheetCartForm({ setConfirm, setOrderID, closeSheet }: SheetCartFormProps) {
    const { cart, clearCart } = useCartContext()
    const [isOrderSub, setOrderSub] = useState<boolean>(false)
    const [paymentMethod, setPaymentMethod] = useState<PaymentMethodOption>("Razorpay")
    const [loadingPincode, setLoadingPincode] = useState(false)

    const { executeRecaptcha } = useGoogleReCaptcha()
    const [currentuser, setUser] = useState<userinterfce>();
    const [userAddress, setUserAddress] = useState<AddressProps | null>(null);
    const {
        register,
        watch,
        handleSubmit,
        formState: { errors },
        setValue,
    } = useForm<orderForm>({
        resolver: zodResolver(addressFromSchema),
    })
    useEffect(() => {
        if (!navigator.geolocation) {
            console.log("Geolocation is not supported by this browser.");
            return;
        }

        navigator.geolocation.getCurrentPosition(
            (position) => {
                const { latitude, longitude } = position.coords;
                setValue("latitude", latitude);
                setValue("longitude", longitude);
                console.log("Captured Location:", latitude, longitude);
            },
            (error) => {
                console.warn("User denied location or error fetching location:", error);
            }
        );
    }, [setValue]);


    useEffect(() => {
        const fetchCityAndState = async () => {
            if (watch().pin_code && watch().pin_code.length === 6) {
                try {
                    setLoadingPincode(true);
                    const res = await axios.get(`https://api.postalpincode.in/pincode/${watch().pin_code}`);
                    const data = res.data[0];

                    if (data.Status === 'Success' && data.PostOffice && data.PostOffice.length > 0) {
                        const { District, State } = data.PostOffice[0];
                        setValue('city', District);
                        setValue('state_name', State);
                        toast.success(`Auto-filled city: ${District}, state: ${State}`);
                    } else {
                        toast.error('Invalid Pincode or no data found');
                    }
                } catch (err) {
                    console.error(err);
                    toast.error('Failed to fetch location from pincode');
                } finally {
                    setLoadingPincode(false);
                }
            }
        };

        fetchCityAndState();
    }, [watch().pin_code, setValue]);



    useEffect(() => {
        async function getSupabaseUser() {
            const {
                data: { user },
                error,
            } = await mysupabase.auth.getUser();

            if (user) {
                setUser(user);
            }
        }
        getSupabaseUser()
    }, [])

    useEffect(() => {
        if (currentuser?.id) return;
        const fetchAddress = async () => {
            if (currentuser?.id) {
                const address = await getSelectedAddress(currentuser.id);
                setUserAddress(address);
            };
        }
        fetchAddress();
    }, [currentuser]);




    const { total_final_amount } = useMemo(() => {
        const total_final_amount = cart.reduce((accu, product) => {
            if (!product.variant) return accu;

            const discount = product.variant.discounts?.discount_persent ?? 0;
            const discountedPrice = Math.floor(
                product.variant.price - (product.variant.price * discount) / 100
            );

            accu += product.variant.discounts ? discountedPrice : product.variant.price;
            return accu;
        }, 0);

        return { total_final_amount };
    }, [cart]);




    function setStateValue(stateName) {
        setValue("state_name", stateName)
    }
    function setCityValue(cityname) {
        setValue("city", cityname)
    }

    async function OrdersBeforePayment(formdata: orderForm) {
        try {

            setOrderSub(true)
            if (!executeRecaptcha) {
                setOrderSub(false)
                return;
            }

            const recaptchaToken = await executeRecaptcha()

            let orders: any;
            if (!currentuser) {
                orders = cart?.map((product: any) => {
                    const final_price = Math.floor(product?.variant?.price - (product?.variant.price * (product?.discounts?.discount_persent / 100)));
                    const discountPrice = product?.variant.price * (product?.discounts?.discount_persent / 100);

                    return {
                        ...formdata,
                        final_price: final_price || product.variant.price,
                        quantity: product?.quantity,
                        discount_amount: discountPrice || 0,
                        product_key: product?.productId,
                        variant_id: product.variant.id,
                        // user_id: user?.id,
                        // user_address: userAddress?.id,
                        color: JSON.stringify(product.variant.selectedColor),
                        size: JSON.stringify(product.variant.selectedSize)
                    };
                });
            }

            // orders = cart?.map((product: any) => {
            //     const final_price = Math.floor(product?.variant?.price - (product?.variant.price * (product?.discounts?.discount_persent / 100)));
            //     const discountPrice = product?.variant.price * (product?.discounts?.discount_persent / 100);

            //     return {
            //         name: userAddress?.name,
            //         pin_code: userAddress?.pin_code,
            //         state_name: userAddress?.state_name,
            //         city: userAddress?.city,
            //         full_address: userAddress?.full_address,
            //         email: currentuser?.email,
            //         phone: currentuser?.phone || currentuser?.user_metadata?.phone || "",
            //         user_id: currentuser?.id,
            //         user_address: userAddress?.id,


            //         final_price: final_price || product.variant.price,
            //         quantity: product?.quantity,
            //         discount_amount: discountPrice || 0,
            //         product_key: product?.productId,
            //         variant_id: product.variant.id,
            //         color: JSON.stringify(product.variant.selectedColor),
            //         size: JSON.stringify(product.variant.selectedSize)
            //     };
            // })


            const { data } = await axios.post("/api/bulk-place-order", {
                order_header: {
                    user_id: currentuser?.id,
                    address_id: userAddress?.id,
                    payment_method: paymentMethod,
                },
                products: orders,
                recaptchaToken
            })

            closeSheet && closeSheet()
            if (paymentMethod === "COD") {
                setOrderSub(false)
                await UpdateLocalstorageForOrder()
                toast.success("Cash on Delivery order placed successfully!")
                clearCart()
                return
            }
            await Razorpayment(data.data, formdata)

        }
        catch (error) {
            toast("something strength happend .try again later")
            console.error("Bulk order submission failed:",);
            setOrderSub(true)

        }
    }


    async function Razorpayment(orderedData: OrderProps[], formdata: orderForm) {



        const targetOrderId = Array.isArray(orderedData) ? (orderedData[0] as any)?.id : (orderedData as any)?.id;
        const response = await axios.post('/api/create-order', {
            orderId: targetOrderId,
            amount: total_final_amount * 100,
        });
        const res = await LoadRazorpay();
        if (!res) {
            alert('Failed to load Razorpay SDK');
            return;
        }
        const options = {
            key: process.env.NEXT_PUBLIC_RAZORPAY_KEY_ID,
            amount: response.data.amount,
            currency: response.data.currency,
            name: "Markline",
            description: "Order description",
            order_id: response.data.id,
            image: "https://res.cloudinary.com/demhgityh/image/upload/v1750353291/markline-checkout-logo_ukrvoi.png",
            handler: (response) => orderSubmition(response, formdata, orderedData),
            prefill: {
                name: formdata.name,
                email: formdata.email,
                contact: formdata.phone,
            },
            theme: {
                color: "#084E10",
            },
            modal: {
                ondismiss: function () {
                    console.log("Checkout closed by user");
                    setOrderSub(false);
                },
            },
        };

        const paymentObject = new window.Razorpay(options);
        setTimeout(() => {
            paymentObject.open();
        }, 100);
    }

    // async function onSubmit(data: orderForm) {
    //     try {
    //         if (!executeRecaptcha) return;

    //         const recaptchaToken = await executeRecaptcha();

    //         const orders = cart?.map((product: CartItem) => {
    //             const final_price = Math.floor(product?.price - (product?.price * (product?.discounts?.discount_persent / 100)));
    //             const discountPrice = product?.price * (product?.discounts?.discount_persent / 100);

    //             return {
    //                 ...data,
    //                 final_price: final_price || product.price,
    //                 quantity: product?.quantity,
    //                 discount_amount: discountPrice || 0,
    //                 product_key: product?.productId,
    //                 recaptchaToken
    //             };
    //         });

    //         const response = await submitOrders(orders);

    //         if (response?.isOrder && response?.data?.length === orders.length) {
    //             const orderids = response.data.map((item: any) => item.id);

    //             // console.log("All products saved:", orderids,"product response",response.data);

    //             setOrderID({
    //                 orderID: orderids,
    //                 email: data.email,
    //                 username: data.name
    //             });

    //             setConfirm("success");

    //             const emailResponse:any = await axios.post('/api/sendmail',
    //                 {
    //                     email: data.email,
    //                     name: data.name,
    //                     phone: data.phone,
    //                     orderId: orderids,
    //                     productNames: ""
    //                 }
    //             )

    //             console.log("email end")

    //             if (!emailResponse.ok) {
    //                 console.error("Failed to send confirmation emails");
    //             }

    //             reset();
    //             clearCart()

    //         } else {
    //             console.error("Some or all products were not saved.");
    //         }

    //     } catch (error: any) {
    //         console.error("Unexpected error:", error.message);
    //     }
    // }
    async function orderSubmition(razorpayresponse, fromdata: orderForm, orderedData: OrderProps[]) {

        try {
            const { data } = await axios.post('/api/bulk-update-orders', {
                OrderedProducts: orderedData,
                user_id: "",
                razorpay_payment_id: razorpayresponse.razorpay_payment_id,
                razorpay_order_id: razorpayresponse.razorpay_order_id,
                razorpay_signature: razorpayresponse.razorpay_signature,
            })
            console.log(data, "this is data i got ")
            setOrderSub(false)
            await UpdateLocalstorageForOrder()
            clearCart()
            // await SendMail({ data: data.data });


        }
        catch (error) {
            toast("We received your payment , Our Team contact you shortly, ")

            console.error("Bulk order submission failed:",);
        }
    }

    return (
        <form action='' className='w-full relative h-auto grid grid-cols-2 items-start justify-start gap-y-2 gap-x-5 '>
            <div className='w-full relative h-auto flex flex-col gap-1'>
                <label htmlFor="" className='text-sm font-medium text-gray-600'>Name *</label>
                <input type="text" className='w-full relative h-auto px-3 py-2 rounded-lg border text-sm font-normal text-gray-800  ' placeholder=' Enter Your Name ' {...register("name")} />
                {
                    errors?.name &&
                    <p className='text-xs font-medium text-red-400'>{errors.name?.message}</p>
                }
            </div>
            <div className='w-full relative h-auto flex flex-col gap-1'>
                <label htmlFor="" className='text-sm font-medium text-gray-600'>Email *</label>
                <input type="text" className='w-full relative h-auto px-3 py-2 rounded-lg border text-sm font-normal text-gray-800  ' placeholder=' Enter Your Email ' {...register("email")} />
                {
                    errors?.email &&
                    <p className='text-xs font-medium text-red-400'>{errors.email?.message}</p>
                }
            </div>
            <div className='w-full relative h-auto flex flex-col gap-1'>
                <label htmlFor="" className='text-sm font-medium text-gray-600'>Phone *</label>
                <input type="text" className='w-full relative h-auto px-3 py-2 rounded-lg border text-sm font-normal text-gray-800  ' placeholder=' Enter Your Phone ' {...register("phone")} />
                {
                    errors?.phone &&
                    <p className='text-xs font-medium text-red-400'>{errors.phone?.message}</p>
                }
            </div>
            <div className="w-full flex flex-col gap-1">
                <label className="text-sm font-medium text-gray-600">Pin code *</label>
                <input
                    type="text"
                    className="w-full px-3 py-2 rounded-lg border text-sm"
                    placeholder="Enter Your Pin Code"
                    {...register('pin_code')}
                />
                {loadingPincode && <p className="text-xs text-blue-400">Fetching location...</p>}
                {errors?.pin_code && <p className="text-xs text-red-400">{errors.pin_code?.message}</p>}
            </div>
            <StateCombobox
                setStateValue={setStateValue}
                errormessage={errors.state_name && errors.state_name.message || ""}
                selectedState={watch('state_name')}
            />
            <CityNameCombobox
                setCityName={setCityValue}
                errormessage={errors.city && errors.city.message || ""}
                statename={watch('state_name')}
                selectcity={watch('city')}
            />

            <div className='w-full relative h-auto flex flex-col gap-1 col-span-2'>
                <label htmlFor="" className='text-sm font-medium text-gray-600'>Full Address *</label>
                <textarea rows={3} className='w-full relative h-auto px-3 py-2 rounded-lg border text-sm font-normal text-gray-800 ' placeholder=' Enter Your City Name ' {...register("full_address")} ></textarea>
                {
                    errors?.full_address &&
                    <p className='text-xs font-medium text-red-400'>{errors.full_address?.message}</p>
                }
            </div>
            <div className='col-span-2'>
                <PaymentMethodSelector value={paymentMethod} onChange={setPaymentMethod} compact />
            </div>
            <button className='w-full relative h-auto rounded-lg px-4 py-2 col-start-2  text-white  bg-primary ' type="submit" disabled={isOrderSub} onClick={handleSubmit(OrdersBeforePayment)}>{isOrderSub ? "Submitting...." : (paymentMethod === "COD" ? "Place COD Order" : "Submit")}</button>

        </form>
    )
}

export default SheetCartForm