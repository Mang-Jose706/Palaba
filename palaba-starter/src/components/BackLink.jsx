import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { cx, focusRing } from './cx.js'

/** "← Back" link above page titles. Pulled up on desktop so the title below sits close to where other pages put theirs. */
export default function BackLink({ to = '/', children = 'Back', className }) {
  return (
    <Link
      to={to}
      className={cx('inline-flex min-h-control items-center md:-mt-4 gap-1.5 rounded-sm text-[13px] font-medium text-navy hover:text-accent', focusRing, className)}
    >
      <ArrowLeft className="size-4" aria-hidden="true" />
      {children}
    </Link>
  )
}
