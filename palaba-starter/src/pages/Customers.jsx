import { useState } from 'react'
import TextButton from '../components/TextButton.jsx'
import { Link, useNavigate } from 'react-router-dom'
import { Plus, Search } from 'lucide-react'
import Badge from '../components/Badge.jsx'
import Button from '../components/Button.jsx'
import Input from '../components/Input.jsx'
import Notice from '../components/Notice.jsx'
import PageHeader from '../components/PageHeader.jsx'
import Table, { Td, Th } from '../components/Table.jsx'
import { cx, focusRing, pageShell } from '../components/cx.js'
import useApiData from '../components/useApiData.js'
import { useAuth } from '../components/AuthProvider.jsx'
import EditCustomerDialog from '../dialogs/EditCustomerDialog.jsx'
import { listCustomers } from '../api/index.js'
import { formatPeso } from '../utils/pricing.js'
import { formatMobile, formatShortDate } from '../utils/format.js'
import { rebookLink } from '../utils/rebook.js'

export default function Customers() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [query, setQuery] = useState('')
  const [editing, setEditing] = useState(null) // customer object, or {} for a new one
  const [notice, setNotice] = useState('')
  const all = useApiData(() => listCustomers(), [])
  const customers = (all.data ?? []).filter((c) => {
    const q = query.trim().toLowerCase()
    if (!q) return true
    return c.name.toLowerCase().includes(q) || c.mobile.includes(q.replace(/\D/g, '') || '\u0000')
  })

  return (
    <main className={pageShell}>
      <PageHeader
        title="Customers"
        subtitle={`${all.data?.length ?? 0} customers`}
      >
        <Button icon={Plus} onClick={() => setEditing({})}>
          Add customer
        </Button>
      </PageHeader>

      <Input
        icon={Search}
        type="search"
        placeholder="Search name or mobile"
        aria-label="Search customers"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="mt-6 md:w-[340px]"
      />

      {notice && (
        <Notice tone="success" role="status" className="mt-4">
          {notice}
        </Notice>
      )}

      {/* Phones: cards instead of the wide table */}
      <ul className="mt-4 flex flex-col gap-3 md:hidden">
        {customers.map((c) => (
          <li key={c.id} className="flex items-start justify-between gap-3 rounded-card border border-line bg-surface p-4">
            <div className="min-w-0">
              <Link
                to={`/orders?q=${encodeURIComponent(c.mobile)}&period=all`}
                className={cx('rounded-sm font-medium text-navy hover:text-accent', focusRing)}
              >
                {c.name}
              </Link>
              <p className="text-sm text-muted">{formatMobile(c.mobile)}</p>
              <p className="mt-1 text-[13px] text-muted">
                {c.orderCount} {c.orderCount === 1 ? 'order' : 'orders'}
                {c.loyalty && ` · loyalty ${c.loyalty.percent}% off`}
                {c.lastOrderAt && ` · last ${formatShortDate(c.lastOrderAt)}`}
              </p>
            </div>
            <div className="flex shrink-0 flex-col items-end gap-1">
              {c.unpaidDue > 0 && <Badge tone="warning">{formatPeso(c.unpaidDue)} due</Badge>}
              {c.lastOrder && (
                <TextButton onClick={() => navigate(rebookLink(c.lastOrder))} aria-label={`Rebook ${c.name}`}>
                  Rebook
                </TextButton>
              )}
              <TextButton
                onClick={() => setEditing(c)}
                aria-label={`Edit ${c.name}`}
              >
                Edit
              </TextButton>
            </div>
          </li>
        ))}
      </ul>

      <Table caption="Customers" className="mt-5 max-md:hidden">
        <thead>
          <tr>
            <Th>Customer</Th>
            <Th>Mobile number</Th>
            <Th>Address for pickups</Th>
            <Th>Orders</Th>
            <Th>Last order</Th>
            <Th>Amount due</Th>
            <Th>
              <span className="sr-only">Actions</span>
            </Th>
          </tr>
        </thead>
        <tbody>
          {all.loading && (
            <tr>
              <Td colSpan={7} className="py-10 text-center text-muted">
                Loading customers…
              </Td>
            </tr>
          )}
          {!all.loading && customers.length === 0 && (
            <tr>
              <Td colSpan={7} className="py-10 text-center text-muted">
                No customers match “{query}”.
              </Td>
            </tr>
          )}
          {customers.map((c) => (
            <tr key={c.id}>
              <Td>
                <Link
                  to={`/orders?q=${encodeURIComponent(c.mobile)}&period=all`}
                  title={`See ${c.name}'s orders`}
                  className={cx('rounded-sm font-medium whitespace-nowrap text-navy hover:text-accent hover:underline', focusRing)}
                >
                  {c.name}
                </Link>
                {c.loyalty && <Badge tone="success" className="ml-2">Loyalty {c.loyalty.percent}%</Badge>}
              </Td>
              <Td className="whitespace-nowrap text-navy">{formatMobile(c.mobile)}</Td>
              <Td className="text-muted">{c.address || '—'}</Td>
              <Td className="text-navy">{c.orderCount}</Td>
              <Td className="whitespace-nowrap text-muted">{c.lastOrderAt ? formatShortDate(c.lastOrderAt) : '—'}</Td>
              <Td>
                {c.unpaidDue > 0 ? (
                  <Badge tone="warning">{formatPeso(c.unpaidDue)}</Badge>
                ) : (
                  <span className="text-muted">{formatPeso(0)}</span>
                )}
              </Td>
              <Td align="right" className="whitespace-nowrap">
                {c.lastOrder && (
                  <TextButton onClick={() => navigate(rebookLink(c.lastOrder))} aria-label={`Rebook ${c.name}`}>
                    Rebook
                  </TextButton>
                )}
                <TextButton
                  onClick={() => setEditing(c)}
                  aria-label={`Edit ${c.name}`}
                >
                  Edit
                </TextButton>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>

      {editing && (
        <EditCustomerDialog
          key={editing.id ?? 'new'}
          customer={editing}
          user={user}
          onClose={() => setEditing(null)}
          onDone={(text) => {
            setEditing(null)
            setNotice(text)
          }}
        />
      )}
    </main>
  )
}
