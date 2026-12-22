// app/invitations/continue/ClaimSubmitButton.tsx

'use client'

import { useFormStatus } from 'react-dom'

type ClaimSubmitButtonProps = {
  className: string
}

export default function ClaimSubmitButton({
  className,
}: ClaimSubmitButtonProps) {
  const { pending } = useFormStatus()

  return (
    <button
      type="submit"
      disabled={pending}
      aria-disabled={pending}
      aria-busy={pending}
      className={className}
    >
      <span
        role="status"
        aria-live="polite"
        aria-atomic="true"
      >
        {pending
          ? 'Preparing your Collection...'
          : 'Make it mine'}
      </span>

      {pending ? (
        <span
          aria-hidden="true"
          className="ml-5 h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-current border-r-transparent motion-reduce:animate-none"
        />
      ) : (
        <span
          aria-hidden="true"
          className="ml-5 text-base"
        >
          →
        </span>
      )}
    </button>
  )
}