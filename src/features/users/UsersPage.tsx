import { useState } from 'react'
import { KeyRoundIcon, MoreVerticalIcon, PencilIcon, PlusIcon, PowerIcon, PowerOffIcon, SearchIcon, UsersIcon } from 'lucide-react'
import { toast } from 'sonner'
import { ROLE_LABELS, USER_ROLES, type UserDto, type UserListFilters, type UserRole } from '@/api/types'
import { useAuth } from '@/auth/auth-context'
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog'
import { Badge } from '@/components/ui/badge'
import { Button } from '@/components/ui/button'
import { Card } from '@/components/ui/card'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Input } from '@/components/ui/input'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select'
import { Skeleton } from '@/components/ui/skeleton'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { UserAvatar } from '@/components/layout/UserAvatar'
import { useDebouncedValue } from '@/lib/use-debounced-value'
import { formatDateTime } from '@/lib/utils'
import { useSetUserActive, useUsers } from './api'
import { ResetPasswordDialog } from './ResetPasswordDialog'
import { UserFormDialog } from './UserFormDialog'

const ALL = 'all'
type StatusFilter = 'active' | 'inactive' | typeof ALL

const ROLE_BADGE: Record<UserRole, 'default' | 'secondary' | 'outline'> = {
  Admin: 'default',
  Warehouse: 'secondary',
  Salesperson: 'outline',
}

function StatusBadge({ active }: { active: boolean }) {
  return active ? <Badge variant="success">Activo</Badge> : <Badge variant="destructive">Inactivo</Badge>
}

interface RowActionsProps {
  user: UserDto
  isSelf: boolean
  onEdit: () => void
  onResetPassword: () => void
  onToggleActive: () => void
}

function RowActions({ user, isSelf, onEdit, onResetPassword, onToggleActive }: RowActionsProps) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Acciones para ${user.fullName}`}>
          <MoreVerticalIcon className="size-5" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuItem onSelect={onEdit}>
          <PencilIcon /> Editar
        </DropdownMenuItem>
        <DropdownMenuItem onSelect={onResetPassword}>
          <KeyRoundIcon /> Blanquear contraseña
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        {user.isActive ? (
          <DropdownMenuItem variant="destructive" disabled={isSelf} onSelect={onToggleActive}>
            <PowerOffIcon /> Desactivar
          </DropdownMenuItem>
        ) : (
          <DropdownMenuItem onSelect={onToggleActive}>
            <PowerIcon /> Activar
          </DropdownMenuItem>
        )}
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export function UsersPage() {
  const { user: me } = useAuth()
  const [search, setSearch] = useState('')
  const [role, setRole] = useState<UserRole | typeof ALL>(ALL)
  const [status, setStatus] = useState<StatusFilter>(ALL)
  const debouncedSearch = useDebouncedValue(search.trim(), 300)

  const filters: UserListFilters = {
    search: debouncedSearch || undefined,
    role: role === ALL ? undefined : role,
    isActive: status === ALL ? undefined : status === 'active',
  }
  const users = useUsers(filters)
  const setActive = useSetUserActive()

  const [formOpen, setFormOpen] = useState(false)
  const [editing, setEditing] = useState<UserDto | null>(null)
  const [resetting, setResetting] = useState<UserDto | null>(null)
  const [deactivating, setDeactivating] = useState<UserDto | null>(null)

  const openCreate = () => {
    setEditing(null)
    setFormOpen(true)
  }
  const openEdit = (user: UserDto) => {
    setEditing(user)
    setFormOpen(true)
  }
  const toggleActive = (user: UserDto) => {
    if (user.isActive) {
      setDeactivating(user)
      return
    }
    setActive.mutate({ id: user.id, active: true }, { onSuccess: () => toast.success(`${user.fullName} fue activado.`) })
  }
  const confirmDeactivate = () => {
    if (!deactivating) return
    const target = deactivating
    setActive.mutate(
      { id: target.id, active: false },
      { onSuccess: () => toast.success(`${target.fullName} fue desactivado y se cerraron sus sesiones.`) },
    )
    setDeactivating(null)
  }

  const rows = users.data ?? []

  return (
    <div className="grid gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Usuarios</h1>
          <p className="text-sm text-muted-foreground">Quién entra al sistema y con qué rol.</p>
        </div>
        <Button onClick={openCreate}>
          <PlusIcon /> Nuevo usuario
        </Button>
      </div>

      <div className="grid gap-3 sm:grid-cols-[1fr_180px_160px]">
        <div className="relative">
          <SearchIcon className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input
            type="search"
            placeholder="Buscar por nombre o usuario"
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label="Buscar usuarios"
          />
        </div>
        <Select value={role} onValueChange={(v) => setRole(v as UserRole | typeof ALL)}>
          <SelectTrigger aria-label="Filtrar por rol">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todos los roles</SelectItem>
            {USER_ROLES.map((r) => (
              <SelectItem key={r} value={r}>
                {ROLE_LABELS[r]}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        <Select value={status} onValueChange={(v) => setStatus(v as StatusFilter)}>
          <SelectTrigger aria-label="Filtrar por estado">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>Todos</SelectItem>
            <SelectItem value="active">Activos</SelectItem>
            <SelectItem value="inactive">Inactivos</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {users.isPending ? (
        <Card className="gap-3 p-4">
          {Array.from({ length: 4 }, (_, i) => (
            <Skeleton key={i} className="h-12 w-full" />
          ))}
        </Card>
      ) : users.isError ? (
        <Card className="items-center gap-3 p-8 text-center">
          <p className="text-muted-foreground">No se pudo cargar la lista de usuarios.</p>
          <Button variant="outline" onClick={() => void users.refetch()}>
            Reintentar
          </Button>
        </Card>
      ) : rows.length === 0 ? (
        <Card className="items-center gap-2 p-10 text-center">
          <UsersIcon className="size-10 text-muted-foreground" />
          <p className="font-medium">No hay usuarios con esos filtros.</p>
        </Card>
      ) : (
        <>
          {/* PC: tabla */}
          <Card className="hidden py-0 md:flex">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Usuario</TableHead>
                  <TableHead>Rol</TableHead>
                  <TableHead>Estado</TableHead>
                  <TableHead>Último ingreso</TableHead>
                  <TableHead className="w-12">
                    <span className="sr-only">Acciones</span>
                  </TableHead>
                </TableRow>
              </TableHeader>
              <TableBody className={users.isPlaceholderData ? 'opacity-60' : undefined}>
                {rows.map((u) => (
                  <TableRow key={u.id}>
                    <TableCell>
                      <div className="flex items-center gap-3">
                        <UserAvatar name={u.fullName} />
                        <div className="min-w-0">
                          <div className="font-medium">
                            {u.fullName} {u.id === me?.id && <span className="text-xs text-muted-foreground">(vos)</span>}
                          </div>
                          <div className="text-xs text-muted-foreground">@{u.username}</div>
                        </div>
                      </div>
                    </TableCell>
                    <TableCell>
                      <Badge variant={ROLE_BADGE[u.role]}>{ROLE_LABELS[u.role]}</Badge>
                    </TableCell>
                    <TableCell>
                      <StatusBadge active={u.isActive} />
                    </TableCell>
                    <TableCell className="text-muted-foreground">{formatDateTime(u.lastLoginAt)}</TableCell>
                    <TableCell>
                      <RowActions
                        user={u}
                        isSelf={u.id === me?.id}
                        onEdit={() => openEdit(u)}
                        onResetPassword={() => setResetting(u)}
                        onToggleActive={() => toggleActive(u)}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </Card>

          {/* Celular: tarjetas */}
          <ul className="grid gap-3 md:hidden">
            {rows.map((u) => (
              <li key={u.id}>
                <Card className="flex-row items-center gap-3 px-4 py-3">
                  <UserAvatar name={u.fullName} />
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-medium">{u.fullName}</div>
                    <div className="truncate text-xs text-muted-foreground">@{u.username}</div>
                    <div className="mt-1.5 flex gap-1.5">
                      <Badge variant={ROLE_BADGE[u.role]}>{ROLE_LABELS[u.role]}</Badge>
                      <StatusBadge active={u.isActive} />
                    </div>
                  </div>
                  <RowActions
                    user={u}
                    isSelf={u.id === me?.id}
                    onEdit={() => openEdit(u)}
                    onResetPassword={() => setResetting(u)}
                    onToggleActive={() => toggleActive(u)}
                  />
                </Card>
              </li>
            ))}
          </ul>
        </>
      )}

      <UserFormDialog open={formOpen} onOpenChange={setFormOpen} user={editing} />
      <ResetPasswordDialog user={resetting} onClose={() => setResetting(null)} />

      <AlertDialog open={deactivating !== null} onOpenChange={(open) => !open && setDeactivating(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>¿Desactivar a {deactivating?.fullName}?</AlertDialogTitle>
            <AlertDialogDescription>
              No va a poder ingresar y se cierran sus sesiones abiertas. Podés volver a activarlo cuando quieras.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction className="bg-destructive hover:bg-destructive/90" onClick={confirmDeactivate}>
              Desactivar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
