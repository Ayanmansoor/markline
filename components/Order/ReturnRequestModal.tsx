'use client'
import React, { useEffect, useRef, useState } from 'react'
import {
    Dialog,
    DialogContent,
    DialogHeader,
    DialogTitle,
    DialogDescription,
} from "@/components/ui/dialog"
import { CheckCircle2, ImagePlus, Loader2, RotateCcw, X } from 'lucide-react'
import axios from 'axios'
import { toast } from 'sonner'
import { mysupabase } from '@/Supabase/SupabaseConfig'
import {
    RETURN_DESCRIPTION_MAX,
    RETURN_DESCRIPTION_MIN,
    RETURN_REASONS,
} from '@/lib/returnRules'
import {
    RETURN_PHOTOS_MAX,
    RETURN_PHOTOS_MIN,
    RETURN_PHOTO_TYPES,
    RETURN_REQUEST_MAX_BYTES,
    checkPhotoFile,
    checkPhotoList,
} from '@/lib/returnPhotos'
import { shrinkPhoto } from '@/lib/shrinkPhoto'

interface ReturnRequestModalProps {
    isOpen: boolean;
    onClose: () => void;
    orderId: string;
    deadline?: string | null;
    onSuccess?: () => void;
}

interface PickedPhoto {
    id: string;
    file: File;
    url: string;
}

const inputClass = "w-full px-3.5 py-2.5 bg-zinc-50 border border-zinc-200 rounded-xl text-xs font-medium text-zinc-900 focus:outline-none focus:border-zinc-900 focus:bg-white transition-colors"

function formatDateTime(iso?: string | null) {
    if (!iso) return ''
    return new Date(iso).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' })
}

export function ReturnRequestModal({ isOpen, onClose, orderId, deadline, onSuccess }: ReturnRequestModalProps) {
    const [reason, setReason] = useState<string>('')
    const [description, setDescription] = useState('')
    const [photos, setPhotos] = useState<PickedPhoto[]>([])
    const [photoErrors, setPhotoErrors] = useState<string[]>([])
    const [serverError, setServerError] = useState<string | null>(null)
    const [isDragging, setIsDragging] = useState(false)
    const [isSubmitting, setIsSubmitting] = useState(false)
    const [claimId, setClaimId] = useState<string | null>(null)
    const [touched, setTouched] = useState(false)
    const fileInputRef = useRef<HTMLInputElement>(null)
    const photosRef = useRef<PickedPhoto[]>([])
    photosRef.current = photos

    // Free preview URLs when the dialog unmounts.
    useEffect(() => () => photosRef.current.forEach((p) => URL.revokeObjectURL(p.url)), [])

    const resetAll = () => {
        photosRef.current.forEach((p) => URL.revokeObjectURL(p.url))
        setPhotos([])
        setReason('')
        setDescription('')
        setPhotoErrors([])
        setServerError(null)
        setClaimId(null)
        setTouched(false)
    }

    const handleClose = () => {
        if (isSubmitting) return
        const succeeded = !!claimId
        resetAll()
        onClose()
        if (succeeded) onSuccess?.()
    }

    const addFiles = (list: FileList | File[] | null) => {
        if (!list) return
        const incoming = Array.from(list)
        const errors: string[] = []
        const accepted: PickedPhoto[] = []
        let room = RETURN_PHOTOS_MAX - photos.length

        incoming.forEach((file, i) => {
            const problem = checkPhotoFile({ name: file.name, type: file.type, size: file.size }, i)
            if (problem) {
                errors.push(problem)
                return
            }
            if (room <= 0) {
                errors.push(`You can add up to ${RETURN_PHOTOS_MAX} photos. "${file.name}" was not added.`)
                return
            }
            room -= 1
            accepted.push({ id: `${Date.now()}_${i}_${file.name}`, file, url: URL.createObjectURL(file) })
        })

        setPhotos((prev) => [...prev, ...accepted])
        setPhotoErrors(errors)
        setServerError(null)
        if (fileInputRef.current) fileInputRef.current.value = ''
    }

    const removePhoto = (id: string) => {
        setPhotos((prev) => {
            const target = prev.find((p) => p.id === id)
            if (target) URL.revokeObjectURL(target.url)
            return prev.filter((p) => p.id !== id)
        })
        setPhotoErrors([])
    }

    const trimmedLength = description.trim().length
    const descriptionOk = trimmedLength >= RETURN_DESCRIPTION_MIN && description.length <= RETURN_DESCRIPTION_MAX
    const listCheck = checkPhotoList(photos.map((p) => ({ name: p.file.name, type: p.file.type, size: p.file.size })))
    const reasonOk = (RETURN_REASONS as readonly string[]).includes(reason)
    const isValid = reasonOk && descriptionOk && listCheck.ok

    const handleSubmit = async (e: React.FormEvent) => {
        e.preventDefault()
        setTouched(true)
        if (!isValid || isSubmitting) return

        setIsSubmitting(true)
        setServerError(null)
        try {
            const headers: Record<string, string> = {}
            try {
                const { data } = await mysupabase.auth.getSession()
                if (data?.session?.access_token) headers["Authorization"] = `Bearer ${data.session.access_token}`
            } catch {
                // the server also reads the session cookie
            }

            // Shrink photos first: the server accepts at most RETURN_REQUEST_MAX_BYTES per request.
            const ready = await Promise.all(photos.map((p) => shrinkPhoto(p.file)))
            const total = ready.reduce((sum, f) => sum + f.size, 0)
            if (total > RETURN_REQUEST_MAX_BYTES) {
                setServerError('Your photos are too large to send. Please remove a photo or choose smaller ones.')
                return
            }

            const form = new FormData()
            form.append('orderId', orderId)
            form.append('reason', reason)
            form.append('description', description.trim())
            ready.forEach((f) => form.append('photos', f, f.name))

            const res = await axios.post('/api/user/order/return', form, { headers, timeout: 120000 })
            if (res.data?.success && res.data?.claimId) {
                setClaimId(String(res.data.claimId))
                toast.success('Return request submitted')
            } else {
                setServerError(res.data?.error || 'Could not submit your request. Please try again.')
            }
        } catch (error: any) {
            const msg = error?.response?.data?.error || 'Could not submit your request. Please try again.'
            setServerError(msg)
            toast.error(msg)
        } finally {
            setIsSubmitting(false)
        }
    }

    const shortId = orderId.slice(0, 8).toUpperCase()

    return (
        <Dialog open={isOpen} onOpenChange={(open) => !open && handleClose()}>
            <DialogContent className="max-w-lg w-[calc(100%-1.5rem)] max-h-[90vh] overflow-y-auto p-5 sm:p-6 bg-white rounded-2xl border border-zinc-200/80 shadow-2xl">
                <DialogHeader className="space-y-2 text-left">
                    <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-xl bg-zinc-100 text-zinc-800 flex items-center justify-center shrink-0 border border-zinc-200/60">
                            <RotateCcw size={16} />
                        </div>
                        <div>
                            <DialogTitle className="text-lg font-bold text-zinc-900 tracking-tight">
                                Request Return
                            </DialogTitle>
                            <DialogDescription className="text-xs text-zinc-500 font-normal mt-0.5">
                                Order ID: <span className="font-mono font-semibold text-zinc-800">#Ord-{shortId}</span>
                            </DialogDescription>
                        </div>
                    </div>
                </DialogHeader>

                {claimId ? (
                    <div className="flex flex-col items-center text-center gap-3 py-6" role="status" aria-live="polite">
                        <CheckCircle2 size={40} className="text-emerald-600" />
                        <h3 className="text-base font-bold text-zinc-900">Return request submitted</h3>
                        <p className="text-xs text-zinc-600 leading-relaxed max-w-sm">
                            Request ID: <span className="font-mono font-semibold text-zinc-900 break-all">{claimId}</span>
                        </p>
                        <p className="text-xs text-zinc-600 leading-relaxed max-w-sm">
                            We will review it within 24–48 hours and email you the result.
                        </p>
                        <button
                            type="button"
                            onClick={handleClose}
                            className="mt-2 h-10 px-5 bg-zinc-900 hover:bg-black text-white text-xs font-semibold rounded-xl uppercase tracking-wider transition-all shadow-sm active:scale-[0.98]"
                        >
                            Done
                        </button>
                    </div>
                ) : (
                    <form onSubmit={handleSubmit} noValidate className="flex flex-col gap-4 py-2">
                        {deadline && (
                            <p className="text-[11px] text-zinc-500">You can request a return until {formatDateTime(deadline)}.</p>
                        )}

                        <div className="flex flex-col gap-1.5">
                            <label htmlFor="return-reason" className="text-xs font-semibold text-zinc-700">Reason for return *</label>
                            <select
                                id="return-reason"
                                value={reason}
                                onChange={(e) => setReason(e.target.value)}
                                aria-invalid={touched && !reasonOk}
                                className={inputClass}
                            >
                                <option value="" disabled>Choose a reason</option>
                                {RETURN_REASONS.map((r) => (
                                    <option key={r} value={r}>{r}</option>
                                ))}
                            </select>
                            {touched && !reasonOk && <p className="text-[11px] text-red-600">Please choose a reason.</p>}
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <div className="flex items-center justify-between">
                                <label htmlFor="return-description" className="text-xs font-semibold text-zinc-700">Describe the problem *</label>
                                <span className={`text-[11px] ${description.length > RETURN_DESCRIPTION_MAX ? 'text-red-600' : 'text-zinc-400'}`} aria-live="polite">
                                    {description.length}/{RETURN_DESCRIPTION_MAX}
                                </span>
                            </div>
                            <textarea
                                id="return-description"
                                rows={4}
                                value={description}
                                maxLength={RETURN_DESCRIPTION_MAX}
                                onChange={(e) => setDescription(e.target.value)}
                                placeholder="What is wrong with the product?"
                                aria-invalid={touched && !descriptionOk}
                                aria-describedby="return-description-hint"
                                className={`${inputClass} resize-none`}
                            />
                            <p id="return-description-hint" className={`text-[11px] ${touched && !descriptionOk ? 'text-red-600' : 'text-zinc-400'}`}>
                                {RETURN_DESCRIPTION_MIN} to {RETURN_DESCRIPTION_MAX} characters.
                            </p>
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <span id="return-photos-label" className="text-xs font-semibold text-zinc-700">
                                Photos * <span className="font-normal text-zinc-500">({RETURN_PHOTOS_MIN}–{RETURN_PHOTOS_MAX} photos, JPG/PNG/WEBP, max 5 MB each)</span>
                            </span>
                            <p className="text-[11px] text-zinc-500">Show the product clearly: the whole item, the damaged area, and the label/tag.</p>

                            <div
                                role="button"
                                tabIndex={0}
                                aria-labelledby="return-photos-label"
                                aria-disabled={photos.length >= RETURN_PHOTOS_MAX}
                                onClick={() => photos.length < RETURN_PHOTOS_MAX && fileInputRef.current?.click()}
                                onKeyDown={(e) => {
                                    if ((e.key === 'Enter' || e.key === ' ') && photos.length < RETURN_PHOTOS_MAX) {
                                        e.preventDefault()
                                        fileInputRef.current?.click()
                                    }
                                }}
                                onDragOver={(e) => { e.preventDefault(); setIsDragging(true) }}
                                onDragLeave={() => setIsDragging(false)}
                                onDrop={(e) => {
                                    e.preventDefault()
                                    setIsDragging(false)
                                    addFiles(e.dataTransfer.files)
                                }}
                                className={`flex flex-col items-center justify-center gap-1.5 px-4 py-6 rounded-xl border-2 border-dashed text-center transition-colors focus:outline-none focus-visible:ring-2 focus-visible:ring-zinc-900 ${photos.length >= RETURN_PHOTOS_MAX
                                    ? 'border-zinc-200 bg-zinc-50 text-zinc-400 cursor-not-allowed'
                                    : isDragging
                                        ? 'border-zinc-900 bg-zinc-100 text-zinc-800 cursor-copy'
                                        : 'border-zinc-300 bg-zinc-50 hover:bg-zinc-100 text-zinc-600 cursor-pointer'
                                    }`}
                            >
                                <ImagePlus size={22} />
                                <span className="text-xs font-semibold">
                                    {photos.length >= RETURN_PHOTOS_MAX ? 'Maximum photos added' : 'Drag photos here or tap to choose'}
                                </span>
                                <span className="text-[11px] text-zinc-400">{photos.length}/{RETURN_PHOTOS_MAX} added</span>
                            </div>
                            <input
                                ref={fileInputRef}
                                type="file"
                                accept={RETURN_PHOTO_TYPES.join(',')}
                                multiple
                                className="sr-only"
                                tabIndex={-1}
                                aria-hidden="true"
                                onChange={(e) => addFiles(e.target.files)}
                            />

                            {photos.length > 0 && (
                                <ul className="grid grid-cols-3 sm:grid-cols-5 gap-2 pt-1">
                                    {photos.map((p, i) => (
                                        <li key={p.id} className="relative aspect-square rounded-lg overflow-hidden border border-zinc-200 bg-zinc-100">
                                            {/* eslint-disable-next-line @next/next/no-img-element */}
                                            <img src={p.url} alt={`Photo ${i + 1}: ${p.file.name}`} className="w-full h-full object-cover" />
                                            <button
                                                type="button"
                                                onClick={() => removePhoto(p.id)}
                                                aria-label={`Remove photo ${i + 1}`}
                                                className="absolute top-1 right-1 w-7 h-7 rounded-full bg-black/70 hover:bg-black text-white flex items-center justify-center focus:outline-none focus-visible:ring-2 focus-visible:ring-white"
                                            >
                                                <X size={14} />
                                            </button>
                                        </li>
                                    ))}
                                </ul>
                            )}

                            <div aria-live="polite" className="space-y-0.5">
                                {photoErrors.map((err, i) => (
                                    <p key={i} className="text-[11px] text-red-600">{err}</p>
                                ))}
                                {touched && !listCheck.ok && photoErrors.length === 0 && listCheck.errors.map((err, i) => (
                                    <p key={`l${i}`} className="text-[11px] text-red-600">{err}</p>
                                ))}
                                {!touched && photos.length > 0 && photos.length < RETURN_PHOTOS_MIN && (
                                    <p className="text-[11px] text-amber-700">Add at least {RETURN_PHOTOS_MIN - photos.length} more photo{RETURN_PHOTOS_MIN - photos.length > 1 ? 's' : ''}.</p>
                                )}
                            </div>
                        </div>

                        <div className="p-3 bg-amber-50 border border-amber-200/70 rounded-xl text-xs text-amber-900 font-normal leading-relaxed">
                            Our team reviews every request within 24–48 hours and emails you the result. If approved, a pickup will be arranged.
                        </div>

                        {serverError && (
                            <p role="alert" className="p-3 bg-red-50 border border-red-200 rounded-xl text-xs text-red-700">{serverError}</p>
                        )}

                        <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2.5 pt-2">
                            <button
                                type="button"
                                onClick={handleClose}
                                disabled={isSubmitting}
                                className="h-10 px-4 rounded-xl border border-zinc-200 bg-white hover:bg-zinc-50 text-zinc-700 text-xs font-semibold uppercase tracking-wider transition-all disabled:opacity-50"
                            >
                                Cancel
                            </button>
                            <button
                                type="submit"
                                disabled={!isValid || isSubmitting}
                                className="h-10 px-5 bg-zinc-900 hover:bg-black text-white text-xs font-semibold rounded-xl uppercase tracking-wider transition-all shadow-sm flex items-center justify-center gap-2 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed"
                            >
                                {isSubmitting ? (
                                    <>
                                        <Loader2 size={14} className="animate-spin" />
                                        <span>Submitting...</span>
                                    </>
                                ) : (
                                    <span>Submit Request</span>
                                )}
                            </button>
                        </div>
                    </form>
                )}
            </DialogContent>
        </Dialog>
    )
}
