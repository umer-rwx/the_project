import type { ComponentProps, ReactNode } from 'react'
import { Dialog } from 'radix-ui'
import { X } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'

/* ------------------------------------------------------------------ fields */

export function Input({ className, ...props }: ComponentProps<'input'>) {
  return (
    <input
      data-slot="input"
      className={cn(
        'flex h-8 w-full rounded-md border border-input bg-background px-2.5 text-sm outline-none',
        'placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/40',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  )
}

export function Textarea({ className, ...props }: ComponentProps<'textarea'>) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        'flex w-full rounded-md border border-input bg-background px-3 py-2 text-sm leading-relaxed outline-none',
        'placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-ring/40',
        'disabled:cursor-not-allowed disabled:opacity-50',
        className,
      )}
      {...props}
    />
  )
}

/* ------------------------------------------------------------------ badges */

type BadgeVariant = 'solid' | 'outline' | 'dashed' | 'muted' | 'accent'

const badgeVariants: Record<BadgeVariant, string> = {
  solid: 'bg-secondary text-secondary-foreground',
  outline: 'border border-border text-muted-foreground',
  dashed: 'border border-dashed border-primary text-primary',
  muted: 'bg-muted text-muted-foreground',
  accent: 'bg-primary text-primary-foreground',
}

type BadgeProps = ComponentProps<'span'> & { variant?: BadgeVariant }

export function Badge({ className, variant = 'solid', ...props }: BadgeProps) {
  return (
    <span
      data-slot="badge"
      data-variant={variant}
      className={cn(
        'inline-flex max-w-full wrap-anywhere items-center gap-1 rounded-md px-1.5 py-0.5 text-xs font-medium leading-4',
        badgeVariants[variant],
        className,
      )}
      {...props}
    />
  )
}

export function Kbd({ className, ...props }: ComponentProps<'kbd'>) {
  return (
    <kbd
      className={cn(
        'inline-flex h-5 shrink-0 items-center rounded border bg-muted px-1.5 font-sans text-xs font-medium text-muted-foreground',
        className,
      )}
      {...props}
    />
  )
}

/* -------------------------------------------------------------------- card */

export function Card({ className, ...props }: ComponentProps<'div'>) {
  return (
    <div
      data-slot="card"
      className={cn('rounded-xl border bg-card text-card-foreground', className)}
      {...props}
    />
  )
}

export function CardHeader({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('flex flex-col gap-1 p-4 pb-2', className)} {...props} />
}

export function CardTitle({ className, ...props }: ComponentProps<'h3'>) {
  return <h3 className={cn('text-sm font-semibold leading-tight', className)} {...props} />
}

export function CardDescription({ className, ...props }: ComponentProps<'p'>) {
  return <p className={cn('text-xs text-muted-foreground', className)} {...props} />
}

export function CardContent({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('p-4 pt-0', className)} {...props} />
}

export function CardFooter({ className, ...props }: ComponentProps<'div'>) {
  return <div className={cn('flex flex-wrap items-center justify-end gap-2 border-t px-4 py-3', className)} {...props} />
}

/* ----------------------------------------------------------------- helpers */

export function ProgressBar({ value, className, label = 'Indexing progress' }: { value: number; label?: string; className?: string }) {
  const percent = Math.min(100, Math.max(0, value))
  return (
    <div
      role="progressbar"
      aria-label={label}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-valuenow={Math.round(percent)}
      className={cn('h-1.5 w-full overflow-hidden rounded-full bg-muted', className)}
    >
      <div
        className="h-full rounded-full bg-primary transition-[width] duration-200 motion-reduce:transition-none"
        style={{ width: `${percent}%` }}
      />
    </div>
  )
}

export function PageHeader({
  title,
  subtitle,
  action,
}: {
  title: string
  subtitle?: string
  action?: ReactNode
}) {
  return (
    <header className="flex shrink-0 flex-wrap items-center justify-between gap-3 border-b px-5 py-4">
      <div className="min-w-0">
        <h1 className="editorial text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle ? <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p> : null}
      </div>
      {action}
    </header>
  )
}

/* ------------------------------------------------------------------- sheet */

type SheetProps = {
  open: boolean
  onOpenChange: (open: boolean) => void
  title: string
  description?: string
  trigger?: ReactNode
  children: ReactNode
}

/** A compact right-hand Dialog, used for Settings (and reusable on day 2). */
export function Sheet({ open, onOpenChange, title, description, trigger, children }: SheetProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      {trigger ? <Dialog.Trigger asChild>{trigger}</Dialog.Trigger> : null}
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/40" />
        <Dialog.Content onOpenAutoFocus={event => {
          const checked = (event.target as HTMLElement).querySelector<HTMLInputElement>('.segments input:checked')
          if (checked) {
            event.preventDefault()
            checked.focus({ preventScroll: true })
          }
        }} onCloseAutoFocus={event => {
          const toggle = document.getElementById('workspace-toggle')
          if (trigger && toggle?.offsetWidth && !document.getElementById('workspace-menu')?.offsetWidth) {
            event.preventDefault()
            toggle.focus()
          }
        }} className="fixed inset-y-0 right-0 z-50 flex settings-sheet w-[min(29rem,100vw)] flex-col gap-4 overflow-y-auto border-l bg-background shadow-xl">
          <Dialog.Title className="shrink-0 pr-12 wrap-anywhere text-xl font-semibold tracking-tight">{title}</Dialog.Title>
          {description ? (
            <Dialog.Description className="-mt-2 shrink-0 text-xs text-muted-foreground">
              {description}
            </Dialog.Description>
          ) : null}
          {children}
          <Dialog.Close asChild>
            <Button
              variant="ghost"
              size="icon-xs"
              aria-label="Close"
              className="absolute right-3 top-3"
            >
              <X />
            </Button>
          </Dialog.Close>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  )
}
