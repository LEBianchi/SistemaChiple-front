import { useState } from 'react'
import { ClipboardCheckIcon, PlayIcon } from 'lucide-react'
import { Link, useNavigate } from 'react-router'
import { toast } from 'sonner'
import { getErrorMessage } from '@/api/errors'
import { STOCK_COUNT_STATUS_LABELS } from '@/api/types'
import { EmptyCard, ErrorCard, LoadingCard, PageHeader } from '@/components/layout/PageStates'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Field } from '@/components/ui/field'
import { Input } from '@/components/ui/input'
import { Pagination } from '@/components/ui/pagination'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { formatDateTime, formatNumber } from '@/lib/utils'
import { useStartStockCount, useStockCounts } from './counts-api'
import { COUNT_STATUS_BADGE } from './stock-format'

/** Cortes de stock (Admin + Depósito). Un solo corte abierto a la vez. */
export function StockCountsPage() {
  const navigate = useNavigate()
  const [page, setPage] = useState(1)
  const [startOpen, setStartOpen] = useState(false)
  const counts = useStockCounts(undefined, page)
  const open = useStockCounts('Open')
  const current = open.data?.items[0]

  return (
    <div className="grid gap-6">
      <PageHeader
        title="Cortes de stock"
        description="Contá el depósito (todo o una parte) y ajustá las diferencias. Se puede seguir vendiendo mientras contás."
        actions={
          current ? (
            <Button asChild>
              <Link to={`/admin/stock/cortes/${current.id}`}>
                <ClipboardCheckIcon /> Seguir contando
              </Link>
            </Button>
          ) : (
            <Button onClick={() => setStartOpen(true)} disabled={open.isPending}>
              <PlayIcon /> Nuevo corte
            </Button>
          )
        }
      />

      {current && (
        <Card className="flex flex-wrap items-center justify-between gap-3 border-warning bg-warning/10 p-4">
          <div>
            <p className="font-semibold">Hay un corte abierto{current.notes ? `: ${current.notes}` : ''}</p>
            <p className="text-sm text-muted-foreground">
              Lo empezó {current.startedByName} el {formatDateTime(current.startedAt)} · {formatNumber(current.lineCount)} productos contados
            </p>
          </div>
          <Button variant="outline" asChild>
            <Link to={`/admin/stock/cortes/${current.id}`}>Abrir</Link>
          </Button>
        </Card>
      )}

      {counts.isPending ? (
        <LoadingCard />
      ) : counts.isError ? (
        <ErrorCard message="No se pudieron cargar los cortes." onRetry={() => void counts.refetch()} />
      ) : counts.data.items.length === 0 ? (
        <EmptyCard icon={ClipboardCheckIcon} title="Todavía no hiciste ningún corte de stock.">
          <p className="text-sm text-muted-foreground">Empezá uno para comparar lo que hay en el depósito con lo que dice el sistema.</p>
        </EmptyCard>
      ) : (
        <>
          <Card className="py-0">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Corte</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead className="text-right">Contados</TableHead>
                  <TableHead className="text-right">Con diferencia</TableHead>
                  <TableHead className="hidden md:table-cell">Cerrado</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {counts.data.items.map((c) => (
                  <TableRow key={c.id} className="cursor-pointer" onClick={() => navigate(`/admin/stock/cortes/${c.id}`)}>
                    <TableCell className="whitespace-normal">
                      <Link to={`/admin/stock/cortes/${c.id}`} className="font-medium hover:underline" onClick={(e) => e.stopPropagation()}>
                        {c.notes || 'Corte de stock'}
                      </Link>
                      <div className="text-xs text-muted-foreground">
                        {formatDateTime(c.startedAt)} · {c.startedByName}
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={COUNT_STATUS_BADGE[c.status]}>{STOCK_COUNT_STATUS_LABELS[c.status]}</Badge>
                    </TableCell>
                    <TableCell className="text-right tabular-nums">{formatNumber(c.lineCount)}</TableCell>
                    <TableCell className="text-right tabular-nums">{formatNumber(c.linesWithDifference)}</TableCell>
                    <TableCell className="hidden text-sm text-muted-foreground md:table-cell">
                      {c.closedAt ? `${formatDateTime(c.closedAt)} · ${c.closedByName ?? ''}` : '—'}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>
          <Pagination page={page} pageSize={counts.data.pageSize} total={counts.data.total} onPageChange={setPage} />
        </>
      )}

      <StartCountDialog open={startOpen} onOpenChange={setStartOpen} onStarted={(id) => void navigate(`/admin/stock/cortes/${id}`)} />
    </div>
  )
}

function StartCountDialog({ open, onOpenChange, onStarted }: { open: boolean; onOpenChange: (o: boolean) => void; onStarted: (id: string) => void }) {
  const [notes, setNotes] = useState('Total')
  const [error, setError] = useState<string | null>(null)
  const start = useStartStockCount()

  async function submit() {
    try {
      const count = await start.mutateAsync(notes.trim() || null)
      onOpenChange(false)
      toast.success('Corte abierto. Ya podés empezar a contar.')
      onStarted(count.id)
    } catch (e) {
      setError(getErrorMessage(e))
    }
  }

  return (
    <Dialog open={open} onOpenChange={(o) => (onOpenChange(o), setError(null))}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Nuevo corte de stock</DialogTitle>
          <DialogDescription>
            Podés contar todo el depósito o solo una parte: lo que no cuentes no se toca. Las ventas siguen funcionando.
          </DialogDescription>
        </DialogHeader>
        <form
          className="grid gap-4"
          onSubmit={(e) => {
            e.preventDefault()
            void submit()
          }}
        >
          <Field label="¿Qué vas a contar?" htmlFor="count-notes" error={error ?? undefined} hint='Ej: "Total", "Alfajores", "Góndola 3".'>
            <Input id="count-notes" value={notes} maxLength={500} onChange={(e) => (setNotes(e.target.value), setError(null))} autoFocus />
          </Field>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)}>
              Cancelar
            </Button>
            <Button type="submit" disabled={start.isPending}>
              <PlayIcon /> {start.isPending ? 'Abriendo…' : 'Empezar'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
