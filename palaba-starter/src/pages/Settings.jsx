import { useEffect, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import Tabs from '../components/Tabs.jsx'
import TextButton from '../components/TextButton.jsx'
import { Plus } from 'lucide-react'
import Badge from '../components/Badge.jsx'
import Button from '../components/Button.jsx'
import Card from '../components/Card.jsx'
import Input from '../components/Input.jsx'
import Notice from '../components/Notice.jsx'
import PageHeader from '../components/PageHeader.jsx'
import Select from '../components/Select.jsx'
import Table, { Td, Th } from '../components/Table.jsx'
import { cx, focusRing, pageShell } from '../components/cx.js'
import useApiData from '../components/useApiData.js'
import AddStaffOrRiderDialog from '../dialogs/AddStaffOrRiderDialog.jsx'
import { useConfirm } from '../components/ConfirmProvider.jsx'
import { approveUser, deleteUser, rejectSignUp, getSettings, listRiders, listStaff, updateSettings } from '../api/index.js'
import { SERVICES, SESSION_KG, extraKgPrice, formatPeso, serviceLabel } from '../utils/pricing.js'
import { formatMobile, isValidMobile } from '../utils/format.js'


function SectionCard({ title, subtitle, action, children, className }) {
  return (
    <Card as="section" className={cx('flex flex-col gap-4', className)}>
      <div className="flex items-start justify-between gap-4">
        <div>
          <h2 className="text-lg font-semibold text-navy">{title}</h2>
          {subtitle && <p className="text-[13px] text-muted">{subtitle}</p>}
        </div>
        {action}
      </div>
      {children}
    </Card>
  )
}

/** Small "Saved" message that clears itself. */
function useFlash() {
  const [msg, setMsg] = useState(null)
  useEffect(() => {
    if (!msg) return
    const t = setTimeout(() => setMsg(null), msg.tone === 'danger' ? 8000 : 2500)
    return () => clearTimeout(t)
  }, [msg])
  return [msg, setMsg]
}

function Flash({ msg }) {
  if (!msg) return null
  return (
    <Notice tone={msg.tone} role="status">
      {msg.text}
    </Notice>
  )
}

function ShopDetails({ settings }) {
  const [form, setForm] = useState({ shopName: settings.shopName, shopPhone: formatMobile(settings.shopPhone), shopAddress: settings.shopAddress, ebankInfo: settings.ebankInfo ?? '' })
  const [msg, setMsg] = useFlash()
  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  async function save(e) {
    e.preventDefault()
    if (!form.shopName.trim()) return setMsg({ tone: 'danger', text: 'Enter the shop name.' })
    if (!isValidMobile(form.shopPhone)) return setMsg({ tone: 'danger', text: 'Enter an 11-digit mobile number starting with 09.' })
    await updateSettings({ shopName: form.shopName.trim(), shopPhone: formatMobile(form.shopPhone), shopAddress: form.shopAddress.trim(), ebankInfo: form.ebankInfo.trim() })
    setMsg({ tone: 'success', text: 'Shop details saved.' })
  }
  return (
    <SectionCard title="Shop details">
      <form onSubmit={save} noValidate className="flex flex-col gap-4">
        <Input label="Shop name" value={form.shopName} onChange={set('shopName')} />
        <Input label="Mobile number" type="tel" value={form.shopPhone} onChange={set('shopPhone')} />
        <Input label="Address" value={form.shopAddress} onChange={set('shopAddress')} />
        <Input label="E-wallet / bank details" value={form.ebankInfo} onChange={set('ebankInfo')} placeholder="GCash 09XX XXX XXXX, Maya 09XX XXX XXXX" />
        <Button type="submit" fullWidth>
          Save changes
        </Button>
        <Flash msg={msg} />
      </form>
    </SectionCard>
  )
}

function Fees({ settings }) {
  const confirm = useConfirm()
  const [form, setForm] = useState({ pickupFee: String(settings.pickupFee), deliveryFee: String(settings.deliveryFee), rushFee: String(settings.rushFee ?? 0) })
  const [msg, setMsg] = useFlash()
  async function save(e) {
    e.preventDefault()
    const pickupFee = Number(form.pickupFee)
    const deliveryFee = Number(form.deliveryFee)
    const rushFee = Number(form.rushFee)
    if (![pickupFee, deliveryFee, rushFee].every((n) => n >= 0) || Object.values(form).includes('')) {
      return setMsg({ tone: 'danger', text: 'Enter 0 or more for every fee.' })
    }
    const ok = await confirm({
      title: 'Change the fees?',
      message: `New orders will use ${formatPeso(pickupFee)} pickup, ${formatPeso(deliveryFee)} delivery and ${formatPeso(rushFee)} rush.`,
      confirmLabel: 'Save fees',
      tone: 'warning',
    })
    if (!ok) return
    await updateSettings({ pickupFee, deliveryFee, rushFee })
    setMsg({ tone: 'success', text: 'Fees saved.' })
  }
  return (
    <SectionCard title="Pickup, delivery and rush fees">
      <form onSubmit={save} noValidate className="flex flex-col gap-4">
        <div className="grid grid-cols-2 gap-4">
          <Input label="Pickup fee" type="number" inputMode="numeric" min="0" icon={PesoIcon} value={form.pickupFee} onChange={(e) => setForm((f) => ({ ...f, pickupFee: e.target.value }))} />
          <Input label="Delivery fee" type="number" inputMode="numeric" min="0" icon={PesoIcon} value={form.deliveryFee} onChange={(e) => setForm((f) => ({ ...f, deliveryFee: e.target.value }))} />
          <Input label="Rush fee" type="number" inputMode="numeric" min="0" icon={PesoIcon} value={form.rushFee} onChange={(e) => setForm((f) => ({ ...f, rushFee: e.target.value }))} />
        </div>
        <Button type="submit" fullWidth>
          Save fees
        </Button>
        <Flash msg={msg} />
      </form>
    </SectionCard>
  )
}

/** "₱" as an input icon. */
function PesoIcon({ className }) {
  return (
    <span className={cx(className, 'grid place-items-center text-sm leading-none')} aria-hidden="true">
      ₱
    </span>
  )
}

function Unclaimed({ settings }) {
  const [msg, setMsg] = useFlash()
  return (
    <SectionCard title="Unclaimed orders" subtitle="Saved as soon as you choose. Flagged orders show a red badge.">
      <Select
        label="Flag an order after"
        value={String(settings.unclaimedAfterDays)}
        onChange={async (e) => {
          await updateSettings({ unclaimedAfterDays: Number(e.target.value) })
          setMsg({ tone: 'success', text: 'Saved.' })
        }}
        options={[1, 2, 3, 4, 5, 7, 10, 14].map((d) => ({ value: String(d), label: `${d} ${d === 1 ? 'day' : 'days'}` }))}
      />
      <Flash msg={msg} />
    </SectionCard>
  )
}

function Slots({ settings }) {
  const [value, setValue] = useState(String(settings.dailySessions ?? 0))
  const [msg, setMsg] = useFlash()
  async function save(e) {
    e.preventDefault()
    try {
      if (value === '') throw new Error('Enter the number of washing slots.')
      await updateSettings({ dailySessions: Number(value) })
      setMsg({ tone: 'success', text: 'Washing slots saved.' })
    } catch (err) {
      setMsg({ tone: 'danger', text: err.message })
    }
  }
  return (
    <SectionCard title="Laundry slots" subtitle={`One slot is one washing session (up to ${SESSION_KG} kg). 0 means no limit.`}>
      <form onSubmit={save} noValidate className="flex flex-col gap-4">
        <Input label="Slots per day" type="number" inputMode="numeric" min="0" step="1" value={value} onChange={(e) => setValue(e.target.value)} />
        <Button type="submit" fullWidth>
          Save slots
        </Button>
        <Flash msg={msg} />
      </form>
    </SectionCard>
  )
}

function Prices({ settings }) {
  const confirm = useConfirm()
  const [editing, setEditing] = useState(null) // service id
  const [draft, setDraft] = useState('')
  const [msg, setMsg] = useFlash()

  async function save(id) {
    const value = Number(draft)
    if (!(value > 0)) return setMsg({ tone: 'danger', text: 'Enter a price more than 0.' })
    const ok = await confirm({
      title: `Change the ${serviceLabel(id)} price?`,
      message: `${formatPeso(settings.prices[id])} → ${formatPeso(value)} per session.`,
      confirmLabel: 'Save price',
      tone: 'warning',
    })
    if (!ok) return
    await updateSettings({ prices: { [id]: value } })
    setEditing(null)
    setMsg({ tone: 'success', text: `${serviceLabel(id)} price saved.` })
  }

  return (
    <section className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold text-navy">Prices per washing session</h2>
      <Table caption="Prices per washing session">
        <thead>
          <tr>
            <Th>Service</Th>
            <Th>Price per session</Th>
            <Th>Each kg over {SESSION_KG}</Th>
            <Th>
              <span className="sr-only">Actions</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {Object.values(SERVICES).map((svc) => {
            const price = settings.prices[svc.id]
            const isEditing = editing === svc.id
            return (
              <tr key={svc.id}>
                <Td className="font-medium whitespace-nowrap text-navy">{svc.label}</Td>
                <Td>
                  {isEditing ? (
                    <Input
                      aria-label={`${svc.label} price per session`}
                      type="number"
                      inputMode="numeric"
                      min="1"
                      icon={PesoIcon}
                      value={draft}
                      onChange={(e) => setDraft(e.target.value)}
                      onKeyDown={(e) => e.key === 'Enter' && save(svc.id)}
                      className="w-32"
                      autoFocus
                    />
                  ) : (
                    formatPeso(price)
                  )}
                </Td>
                <Td className="text-navy">{formatPeso(extraKgPrice(isEditing ? Number(draft) || 0 : price))}</Td>
                <Td align="right">
                  {isEditing ? (
                    <div className="flex justify-end gap-2">
                      <Button size="sm" onClick={() => save(svc.id)}>
                        Save
                      </Button>
                      <Button size="sm" variant="secondary" onClick={() => setEditing(null)}>
                        Cancel
                      </Button>
                    </div>
                  ) : (
                    <TextButton
                      aria-label={`Edit ${svc.label} price`}
                      onClick={() => {
                        setEditing(svc.id)
                        setDraft(String(price))
                      }}
                    >
                      Edit
                    </TextButton>
                  )}
                </Td>
              </tr>
            )
          })}
        </tbody>
      </Table>
      <Flash msg={msg} />
    </section>
  )
}

function Accounts() {
  const confirm = useConfirm()
  const staff = useApiData(() => listStaff(), [])
  const riders = useApiData(() => listRiders(), [])
  const [dialog, setDialog] = useState(null) // { account? }
  const [msg, setMsg] = useFlash()
  // Sign-ups waiting for approval first.
  const people = [...(staff.data ?? []), ...(riders.data ?? [])].sort((a, b) => Number(Boolean(b.pending)) - Number(Boolean(a.pending)))
  const roleLabel = { owner: 'Owner', staff: 'Staff', rider: 'Rider' }

  return (
    <section className="flex flex-col gap-3">
      <div className="flex items-center justify-between gap-4">
        <h2 className="text-lg font-semibold text-navy">Staff and riders</h2>
        <Button variant="secondary" icon={Plus} onClick={() => setDialog({})}>
          Add staff or rider
        </Button>
      </div>
      <Flash msg={msg} />
      <Table caption="Staff and riders">
        <thead>
          <tr>
            <Th>Name</Th>
            <Th>Role</Th>
            <Th>Mobile</Th>
            <Th>Status</Th>
            <Th>
              <span className="sr-only">Actions</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {people.map((p) => (
            <tr key={p.id}>
              <Td className="font-medium whitespace-nowrap text-navy">{p.name}</Td>
              <Td className="text-navy">{roleLabel[p.role]}</Td>
              <Td className="whitespace-nowrap text-muted">{formatMobile(p.mobile)}</Td>
              <Td>
                {p.pending ? (
                  <Badge tone="warning">Waiting for approval</Badge>
                ) : p.active ? (
                  <Badge tone="info">Active</Badge>
                ) : (
                  <Badge tone="neutral">Inactive</Badge>
                )}
              </Td>
              <Td align="right">
                {p.pending && (
                  <TextButton
                    aria-label={`Approve ${p.name}`}
                    onClick={async () => {
                      const ok = await confirm({
                        title: `Approve ${p.name}?`,
                        message: `${p.name} (@${p.username}) will be able to log in as ${p.role === 'rider' ? 'a rider' : 'staff'}.`,
                        confirmLabel: 'Approve',
                        tone: 'primary',
                      })
                      if (!ok) return
                      await approveUser(p.id)
                      setMsg({ tone: 'success', text: `${p.name} can now log in.` })
                    }}
                  >
                    Approve
                  </TextButton>
                )}
                {p.pending && (
                  <TextButton
                    aria-label={`Reject ${p.name}`}
                    className="text-danger-fg hover:bg-danger-bg"
                    onClick={async () => {
                      const ok = await confirm({
                        title: `Reject ${p.name}’s sign-up?`,
                        message: `The request from @${p.username} will be deleted.`,
                        confirmLabel: 'Reject and delete',
                        tone: 'danger',
                      })
                      if (!ok) return
                      await rejectSignUp(p.id)
                      setMsg({ tone: 'neutral', text: `${p.name}’s sign-up was rejected.` })
                    }}
                  >
                    Reject
                  </TextButton>
                )}
                <TextButton
                  aria-label={`Edit ${p.name}`}
                  onClick={() => setDialog({ account: p })}
                >
                  Edit
                </TextButton>
                {p.role !== 'owner' && !p.pending && (
                  <TextButton
                    aria-label={`Delete ${p.name}`}
                    className="text-danger-fg hover:bg-danger-bg"
                    onClick={async () => {
                      const ok = await confirm({
                        title: `Delete ${p.name}’s account?`,
                        message: (
                          <>
                            <p>
                              @{p.username} will be removed and can’t log in anymore. Past orders keep their history. This can’t be
                              undone.
                            </p>
                          </>
                        ),
                        confirmLabel: 'Delete account',
                        tone: 'danger',
                      })
                      if (!ok) return
                      try {
                        await deleteUser(p.id)
                        setMsg({ tone: 'neutral', text: `${p.name}’s account was deleted.` })
                      } catch (err) {
                        setMsg({ tone: 'danger', text: err.message })
                      }
                    }}
                  >
                    Delete
                  </TextButton>
                )}
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
      {dialog && (
        <AddStaffOrRiderDialog
          key={dialog.account?.id ?? 'new'}
          account={dialog.account}
          onClose={() => setDialog(null)}
          onDone={(text) => {
            setDialog(null)
            setMsg({ tone: 'success', text })
          }}
        />
      )}
    </section>
  )
}

const TABS = [
  { id: 'shop', label: 'Shop' },
  { id: 'pricing', label: 'Pricing and rules' },
  { id: 'staff', label: 'Staff and riders' },
]

// Owner only (route guarded in App.jsx). One group of settings at a time: ?tab=shop|pricing|staff.
export default function Settings() {
  const settings = useApiData(() => getSettings(), [])
  const staff = useApiData(() => listStaff(), [])
  const riders = useApiData(() => listRiders(), [])
  const [params, setParams] = useSearchParams()
  const tabId = TABS.some((t) => t.id === params.get('tab')) ? params.get('tab') : 'shop'
  const s = settings.data
  // A sign-up waiting for approval must not hide inside another tab.
  const waiting = [...(staff.data ?? []), ...(riders.data ?? [])].filter((p) => p.pending).length
  const tabs = TABS.map((t) => (t.id === 'staff' && waiting ? { ...t, label: `Staff and riders (${waiting} waiting)` } : t))

  return (
    <main className={pageShell}>
      <PageHeader title="Settings" subtitle="Owner only" />
      <Tabs
        label="Settings"
        variant="segment"
        tabs={tabs}
        value={tabId}
        onChange={(id) => setParams(id === 'shop' ? {} : { tab: id }, { replace: true })}
        className="mt-6 md:max-w-xl"
      />
      {!s ? (
        <p className="mt-8 text-sm text-muted">Loading…</p>
      ) : (
        <div role="tabpanel" aria-label={TABS.find((t) => t.id === tabId).label} className="mt-6">
          {tabId === 'shop' && (
            <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-2">
              <ShopDetails settings={s} />
            </div>
          )}
          {tabId === 'pricing' && (
            <div className="flex flex-col gap-6">
              <Prices settings={s} />
              <div className="grid grid-cols-1 items-start gap-4 lg:grid-cols-3">
                <Fees settings={s} />
                <Slots settings={s} />
                <Unclaimed settings={s} />
              </div>
            </div>
          )}
          {tabId === 'staff' && <Accounts />}
        </div>
      )}
    </main>
  )
}
