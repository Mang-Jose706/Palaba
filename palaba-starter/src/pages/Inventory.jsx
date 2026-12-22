import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { History, Plus, Search, Wrench } from 'lucide-react'
import Badge from '../components/Badge.jsx'
import Button from '../components/Button.jsx'
import Input from '../components/Input.jsx'
import Notice from '../components/Notice.jsx'
import PageHeader from '../components/PageHeader.jsx'
import Table, { Td, Th } from '../components/Table.jsx'
import Tabs from '../components/Tabs.jsx'
import TextButton from '../components/TextButton.jsx'
import { pageShell } from '../components/cx.js'
import useApiData from '../components/useApiData.js'
import { useAuth } from '../components/AuthProvider.jsx'
import { MachineDialog, MachineHistoryDialog, MachineStatusDialog, StockDialog, SupplyDialog, SupplyHistoryDialog } from '../dialogs/InventoryDialogs.jsx'
import { MACHINE_STATUSES, STOCK_STATUSES, getInventorySummary, listMachines, listSupplies } from '../api/index.js'
import { formatShortDate } from '../utils/format.js'

/** Inventory: supplies the shop still has, and which machines work or need repair. Owner and staff. */
export default function Inventory() {
  const { user } = useAuth()
  const isOwner = user?.role === 'owner'
  const [params, setParams] = useSearchParams()
  const tab = params.get('tab') === 'machines' ? 'machines' : 'supplies'
  const [query, setQuery] = useState('')
  const [dialog, setDialog] = useState(null) // { type, ... }
  const [notice, setNotice] = useState('')

  const supplies = useApiData(() => listSupplies(), [])
  const machines = useApiData(() => listMachines(), [])
  const summary = useApiData(() => getInventorySummary(), [])

  const q = query.trim().toLowerCase()
  const shownSupplies = (supplies.data ?? []).filter((s) => !q || s.name.toLowerCase().includes(q) || s.categoryLabel.toLowerCase().includes(q))
  const shownMachines = (machines.data ?? []).filter((m) => !q || m.name.toLowerCase().includes(q) || m.kindLabel.toLowerCase().includes(q))
  const s = summary.data
  const needBuying = s ? s.outSupplies.length + s.lowSupplies.length : 0
  const notWorking = s ? s.brokenMachines.length : 0

  const close = () => setDialog(null)
  const done = (message) => {
    setDialog(null)
    setNotice(message)
  }

  return (
    <main className={pageShell}>
      <PageHeader title="Inventory" subtitle="Supplies on the shelf and the state of your machines">
        {tab === 'supplies' ? (
          <Button icon={Plus} onClick={() => setDialog({ type: 'supply', supply: {} })}>
            Add supply
          </Button>
        ) : (
          <Button icon={Plus} onClick={() => setDialog({ type: 'machine', machine: {} })}>
            Add machine
          </Button>
        )}
      </PageHeader>

      {(needBuying > 0 || notWorking > 0) && (
        <Notice tone="warning" className="mt-5">
          {needBuying > 0 && (
            <p>
              <strong>{needBuying} {needBuying === 1 ? 'supply is' : 'supplies are'} low or out:</strong>{' '}
              {[...s.outSupplies, ...s.lowSupplies].map((x) => x.name).join(', ')}.
            </p>
          )}
          {notWorking > 0 && (
            <p>
              <strong>{notWorking} {notWorking === 1 ? 'machine isn’t' : 'machines aren’t'} working:</strong> {s.brokenMachines.map((x) => x.name).join(', ')}.
            </p>
          )}
        </Notice>
      )}

      {notice && (
        <Notice tone="success" role="status" className="mt-4">
          {notice}
        </Notice>
      )}

      <Tabs
        label="Inventory"
        variant="segment"
        className="mt-6 md:max-w-md"
        value={tab}
        onChange={(id) => {
          setQuery('')
          setNotice('')
          setParams(id === 'machines' ? { tab: 'machines' } : {}, { replace: true })
        }}
        tabs={[
          { id: 'supplies', label: 'Supplies', count: supplies.data?.length },
          { id: 'machines', label: 'Machines', count: machines.data?.length },
        ]}
      />

      <Input
        icon={Search}
        type="search"
        placeholder={tab === 'supplies' ? 'Search supplies' : 'Search machines'}
        aria-label={tab === 'supplies' ? 'Search supplies' : 'Search machines'}
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        className="mt-4 md:w-[340px]"
      />

      {tab === 'supplies' ? (
        <SuppliesList
          loading={supplies.loading}
          all={supplies.data ?? []}
          rows={shownSupplies}
          query={query}
          onAdd={() => setDialog({ type: 'supply', supply: {} })}
          onEdit={(supply) => setDialog({ type: 'supply', supply })}
          onStock={(supply, mode) => setDialog({ type: 'stock', supply, mode })}
          onHistory={(supply) => setDialog({ type: 'supplyHistory', supply })}
        />
      ) : (
        <MachinesList
          loading={machines.loading}
          all={machines.data ?? []}
          rows={shownMachines}
          query={query}
          onAdd={() => setDialog({ type: 'machine', machine: {} })}
          onEdit={(machine) => setDialog({ type: 'machine', machine })}
          onStatus={(machine, to) => setDialog({ type: 'status', machine, to })}
          onHistory={(machine) => setDialog({ type: 'machineHistory', machine })}
        />
      )}

      {dialog?.type === 'supply' && <SupplyDialog supply={dialog.supply} isOwner={isOwner} onClose={close} onDone={done} />}
      {dialog?.type === 'stock' && <StockDialog supply={dialog.supply} mode={dialog.mode} onClose={close} onDone={done} />}
      {dialog?.type === 'supplyHistory' && <SupplyHistoryDialog supply={dialog.supply} onClose={close} />}
      {dialog?.type === 'machine' && <MachineDialog machine={dialog.machine} isOwner={isOwner} onClose={close} onDone={done} />}
      {dialog?.type === 'status' && <MachineStatusDialog machine={dialog.machine} to={dialog.to} onClose={close} onDone={done} />}
      {dialog?.type === 'machineHistory' && <MachineHistoryDialog machine={dialog.machine} onClose={close} />}
    </main>
  )
}

function Empty({ children }) {
  return <div className="mt-5 rounded-card border border-dashed border-line bg-surface px-6 py-12 text-center text-sm text-muted">{children}</div>
}

function StockBadge({ status }) {
  const st = STOCK_STATUSES[status]
  return <Badge tone={st.tone}>{st.label}</Badge>
}

function SuppliesList({ loading, all, rows, query, onAdd, onEdit, onStock, onHistory }) {
  if (loading) return <p className="py-10 text-center text-sm text-muted">Loading supplies…</p>
  if (all.length === 0) {
    return (
      <Empty>
        No supplies yet. Add the detergent, softener and bags you use, then record each time you buy or use some.
        <span className="mt-3 block">
          <Button onClick={onAdd} icon={Plus}>Add your first supply</Button>
        </span>
      </Empty>
    )
  }
  if (rows.length === 0) return <Empty>No supplies match “{query}”.</Empty>

  return (
    <>
      {/* Phones: cards */}
      <ul className="mt-4 flex flex-col gap-3 md:hidden">
        {rows.map((x) => (
          <li key={x.id} className="rounded-card border border-line bg-surface p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium text-navy">{x.name}</p>
                <p className="text-[13px] text-muted">{x.categoryLabel}</p>
              </div>
              <StockBadge status={x.status} />
            </div>
            <p className="mt-2 text-2xl font-bold text-navy">
              {x.qty} <span className="text-sm font-normal text-muted">{x.unit}</span>
            </p>
            {x.lowAt > 0 && <p className="text-[13px] text-muted">Running low at {x.lowAt} {x.unit}</p>}
            {x.perSession > 0 && <p className="text-[13px] text-muted">Auto: {x.perSession} {x.unit} per washing session</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" onClick={() => onStock(x, 'restock')}>Add stock</Button>
              <Button size="sm" variant="secondary" onClick={() => onStock(x, 'used')} disabled={x.qty <= 0}>Use</Button>
              <TextButton onClick={() => onStock(x, 'count')}>Count</TextButton>
              <TextButton onClick={() => onHistory(x)}>History</TextButton>
              <TextButton onClick={() => onEdit(x)} aria-label={`Edit ${x.name}`}>Edit</TextButton>
            </div>
          </li>
        ))}
      </ul>

      <Table caption="Supplies" className="mt-5 max-md:hidden">
        <thead>
          <tr>
            <Th>Supply</Th>
            <Th>Category</Th>
            <Th align="right">In stock</Th>
            <Th>Running low at</Th>
            <Th>Used per session</Th>
            <Th>Status</Th>
            <Th><span className="sr-only">Actions</span></Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((x) => (
            <tr key={x.id}>
              <Td className="font-medium text-navy">{x.name}</Td>
              <Td className="text-muted">{x.categoryLabel}</Td>
              <Td align="right" className="font-semibold text-navy whitespace-nowrap">{x.qty} <span className="font-normal text-muted">{x.unit}</span></Td>
              <Td className="text-muted">{x.lowAt > 0 ? `${x.lowAt} ${x.unit}` : '—'}</Td>
              <Td className="text-muted">{x.perSession > 0 ? `${x.perSession} ${x.unit}` : 'By hand'}</Td>
              <Td><StockBadge status={x.status} /></Td>
              <Td>
                <div className="flex justify-end gap-1">
                  <Button size="sm" variant="secondary" onClick={() => onStock(x, 'restock')} aria-label={`Add stock of ${x.name}`}>Add stock</Button>
                  <Button size="sm" variant="secondary" onClick={() => onStock(x, 'used')} disabled={x.qty <= 0} aria-label={`Use ${x.name}`}>Use</Button>
                  <TextButton onClick={() => onStock(x, 'count')} aria-label={`Count ${x.name}`}>Count</TextButton>
                  <TextButton onClick={() => onHistory(x)} aria-label={`History of ${x.name}`}><History className="size-4" aria-hidden="true" /></TextButton>
                  <TextButton onClick={() => onEdit(x)} aria-label={`Edit ${x.name}`}>Edit</TextButton>
                </div>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  )
}

function MachinesList({ loading, all, rows, query, onAdd, onEdit, onStatus, onHistory }) {
  if (loading) return <p className="py-10 text-center text-sm text-muted">Loading machines…</p>
  if (all.length === 0) {
    return (
      <Empty>
        No machines yet. Add your washers and dryers so everyone can see which ones work and which need repair.
        <span className="mt-3 block">
          <Button onClick={onAdd} icon={Plus}>Add your first machine</Button>
        </span>
      </Empty>
    )
  }
  if (rows.length === 0) return <Empty>No machines match “{query}”.</Empty>

  const stateActions = (m) => (
    <>
      {m.status === 'working' && (
        <Button size="sm" variant="danger" icon={Wrench} onClick={() => onStatus(m, 'needs_repair')}>Report problem</Button>
      )}
      {m.status === 'needs_repair' && (
        <Button size="sm" variant="secondary" onClick={() => onStatus(m, 'under_repair')}>Repair started</Button>
      )}
      {m.status !== 'working' && (
        <Button size="sm" variant="secondary" onClick={() => onStatus(m, 'working')}>Works again</Button>
      )}
    </>
  )
  const since = (m) => (m.status === 'working' ? (m.lastServicedAt ? `Last fixed ${formatShortDate(m.lastServicedAt)}` : '') : `Since ${formatShortDate(m.updatedAt)}`)

  return (
    <>
      <ul className="mt-4 flex flex-col gap-3 md:hidden">
        {rows.map((m) => (
          <li key={m.id} className="rounded-card border border-line bg-surface p-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="font-medium text-navy">{m.name}</p>
                <p className="text-[13px] text-muted">{m.kindLabel}</p>
              </div>
              <Badge tone={MACHINE_STATUSES[m.status].tone}>{MACHINE_STATUSES[m.status].label}</Badge>
            </div>
            {m.note && <p className="mt-2 text-sm text-navy">{m.note}</p>}
            {since(m) && <p className="mt-1 text-[13px] text-muted">{since(m)}</p>}
            <div className="mt-3 flex flex-wrap gap-2">
              {stateActions(m)}
              <TextButton onClick={() => onHistory(m)}>History</TextButton>
              <TextButton onClick={() => onEdit(m)} aria-label={`Edit ${m.name}`}>Edit</TextButton>
            </div>
          </li>
        ))}
      </ul>

      <Table caption="Machines" className="mt-5 max-md:hidden">
        <thead>
          <tr>
            <Th>Machine</Th>
            <Th>Kind</Th>
            <Th>State</Th>
            <Th>What is wrong</Th>
            <Th>Since</Th>
            <Th><span className="sr-only">Actions</span></Th>
          </tr>
        </thead>
        <tbody>
          {rows.map((m) => (
            <tr key={m.id}>
              <Td className="font-medium text-navy">{m.name}</Td>
              <Td className="text-muted">{m.kindLabel}</Td>
              <Td><Badge tone={MACHINE_STATUSES[m.status].tone}>{MACHINE_STATUSES[m.status].label}</Badge></Td>
              <Td className="max-w-[260px] text-navy">{m.note || <span className="text-muted">—</span>}</Td>
              <Td className="text-muted whitespace-nowrap">{since(m) || '—'}</Td>
              <Td>
                <div className="flex justify-end gap-1">
                  {stateActions(m)}
                  <TextButton onClick={() => onHistory(m)} aria-label={`History of ${m.name}`}><History className="size-4" aria-hidden="true" /></TextButton>
                  <TextButton onClick={() => onEdit(m)} aria-label={`Edit ${m.name}`}>Edit</TextButton>
                </div>
              </Td>
            </tr>
          ))}
        </tbody>
      </Table>
    </>
  )
}
