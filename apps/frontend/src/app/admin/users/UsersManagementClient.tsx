"use client"

import { useDeferredValue, useMemo, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { Search, X, Pencil, Trash2, Plus, Filter } from "lucide-react"
import { UserFormDialog } from "./UserFormDialog"
import { ToggleUserButton } from "./ToggleUserButton"
import { deleteUser } from "@/app/actions/users"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import {
  filterAdminUsers,
  type UserLinkScope,
  type UserStatusFilter,
} from "@/lib/users-filter"

interface UsersManagementClientProps {
  users: any[]
  allGroups: any[]
  allModules: any[]
}

export function UsersManagementClient({
  users,
  allGroups,
  allModules,
}: UsersManagementClientProps) {
  const router = useRouter()
  const [search, setSearch] = useState("")
  const [moduleId, setModuleId] = useState("all")
  const [linkScope, setLinkScope] = useState<UserLinkScope>("all")
  const [status, setStatus] = useState<UserStatusFilter>("all")
  const [deletingId, setDeletingId] = useState<string | null>(null)
  const [userToDelete, setUserToDelete] = useState<any | null>(null)
  const [deleteError, setDeleteError] = useState<string | null>(null)
  const [editingUser, setEditingUser] = useState<any | null>(null)
  const [isPending, startTransition] = useTransition()
  const deferredSearch = useDeferredValue(search)

  const groupModulesById = useMemo(() => {
    const map = new Map<string, Array<{ id: string; name: string }>>()
    for (const grp of Array.isArray(allGroups) ? allGroups : []) {
      if (!grp?.id) continue
      const mods = (Array.isArray(grp.modules) ? grp.modules : [])
        .filter((m: any) => m?.id && m?.name)
        .map((m: any) => ({ id: String(m.id), name: String(m.name) }))
      map.set(String(grp.id), mods)
    }
    return map
  }, [allGroups])

  const sortedModules = useMemo(
    () =>
      [...(Array.isArray(allModules) ? allModules : [])].sort((a, b) =>
        String(a?.name || "").localeCompare(String(b?.name || ""), "pt-BR")
      ),
    [allModules]
  )

  const filteredUsers = useMemo(
    () =>
      filterAdminUsers(users, allGroups, {
        search: deferredSearch,
        moduleId,
        linkScope,
        status,
      }),
    [users, allGroups, deferredSearch, moduleId, linkScope, status]
  )

  const hasActiveFilters =
    search.trim().length > 0 ||
    moduleId !== "all" ||
    linkScope !== "all" ||
    status !== "all"

  const clearFilters = () => {
    setSearch("")
    setModuleId("all")
    setLinkScope("all")
    setStatus("all")
  }

  const handleDeleteConfirm = () => {
    if (!userToDelete) return
    const targetId = userToDelete.id
    setDeleteError(null)
    setDeletingId(targetId)
    startTransition(async () => {
      try {
        const res = await deleteUser(targetId)
        if (!res?.success) {
          setDeleteError(res?.error || "Não foi possível excluir este usuário.")
          return
        }
        setUserToDelete(null)
        router.refresh()
      } catch (err: any) {
        setDeleteError(err?.message || "Não foi possível excluir este usuário.")
      } finally {
        setDeletingId(null)
      }
    })
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-extrabold text-navy tracking-tight">
            Usuários e Acessos
          </h1>
          <p className="text-sm text-[#5F6775] mt-1">
            Gerencie os usuários, seus grupos e sistemas disponíveis.
          </p>
        </div>
        <UserFormDialog allGroups={allGroups} allModules={allModules} mode="create">
          <Button className="bg-green-dark hover:bg-green-brand text-white gap-2 cursor-pointer">
            <Plus className="w-4 h-4" /> Novo Usuário
          </Button>
        </UserFormDialog>
      </div>

      {/* Barra de Pesquisa e Filtros por Módulos */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm p-4 space-y-3">
        <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
          {/* Pesquisa */}
          <div className="md:col-span-5 relative">
            <Search className="w-4 h-4 text-[#9AA0AC] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <Input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Pesquisar por nome, e-mail ou matrícula..."
              aria-label="Pesquisar usuários"
              className="pl-9 pr-8 h-9 text-sm bg-[#F8F9FB] border-gray-200 focus-visible:ring-navy"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch("")}
                aria-label="Limpar pesquisa"
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#9AA0AC] hover:text-navy cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* Filtro por Módulo */}
          <div className="md:col-span-3">
            <select
              value={moduleId}
              onChange={(e) => setModuleId(e.target.value)}
              aria-label="Filtrar por módulo vinculado"
              className="w-full h-9 px-3 text-xs font-medium bg-[#F8F9FB] border border-gray-200 rounded-md text-navy focus:outline-none focus:ring-2 focus:ring-navy cursor-pointer"
            >
              <option value="all">Todos os módulos</option>
              <option value="none">Sem módulos vinculados</option>
              {sortedModules.map((mod: any) => (
                <option key={mod.id} value={mod.id}>
                  {mod.name}
                </option>
              ))}
            </select>
          </div>

          {/* Origem do Vínculo (Direto / Grupo) */}
          <div className="md:col-span-2">
            <select
              value={linkScope}
              onChange={(e) => setLinkScope(e.target.value as UserLinkScope)}
              aria-label="Filtrar por tipo de vínculo"
              className="w-full h-9 px-3 text-xs font-medium bg-[#F8F9FB] border border-gray-200 rounded-md text-navy focus:outline-none focus:ring-2 focus:ring-navy cursor-pointer"
            >
              <option value="all">Vínculo: Direto ou Grupo</option>
              <option value="direct">Apenas Avulso (Direto)</option>
              <option value="group">Apenas via Grupo</option>
            </select>
          </div>

          {/* Filtro de Status */}
          <div className="md:col-span-2">
            <select
              value={status}
              onChange={(e) => setStatus(e.target.value as UserStatusFilter)}
              aria-label="Filtrar por status do usuário"
              className="w-full h-9 px-3 text-xs font-medium bg-[#F8F9FB] border border-gray-200 rounded-md text-navy focus:outline-none focus:ring-2 focus:ring-navy cursor-pointer"
            >
              <option value="all">Todos os status</option>
              <option value="active">Somente Ativos</option>
              <option value="inactive">Somente Inativos</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 pt-1 text-xs text-[#5F6775]">
          <div className="flex items-center gap-1.5">
            <Filter className="w-3.5 h-3.5 text-[#9AA0AC]" />
            <span>
              Mostrando <strong className="text-navy">{filteredUsers.length}</strong> de{" "}
              <strong className="text-navy">{users.length}</strong> usuário(s)
            </span>
          </div>
          {hasActiveFilters && (
            <button
              type="button"
              onClick={clearFilters}
              className="inline-flex items-center gap-1 text-xs font-semibold text-navy hover:text-green-dark transition-colors cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
              Limpar filtros
            </button>
          )}
        </div>
      </div>

      {/* Tabela de Usuários */}
      <div className="bg-white rounded-xl border border-gray-200 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="bg-[#F4F5F7] border-b border-gray-200">
                <th className="text-left px-5 py-3 text-[11px] font-bold text-[#5F6775] uppercase tracking-wider">
                  Usuário
                </th>
                <th className="text-left px-5 py-3 text-[11px] font-bold text-[#5F6775] uppercase tracking-wider hidden md:table-cell">
                  Grupos
                </th>
                <th className="text-left px-5 py-3 text-[11px] font-bold text-[#5F6775] uppercase tracking-wider hidden lg:table-cell">
                  Sistemas / Acesso
                </th>
                <th className="text-center px-5 py-3 text-[11px] font-bold text-[#5F6775] uppercase tracking-wider">
                  Ativo
                </th>
                <th className="text-right px-5 py-3 text-[11px] font-bold text-[#5F6775] uppercase tracking-wider">
                  Ações
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-gray-100">
              {filteredUsers.length === 0 && (
                <tr>
                  <td
                    colSpan={5}
                    className="text-center py-12 text-[#5F6775] italic"
                  >
                    {users.length === 0
                      ? "Nenhum usuário cadastrado."
                      : "Nenhum usuário encontrado com os filtros aplicados."}
                  </td>
                </tr>
              )}
              {filteredUsers.map((u: any) => {
                const directIds = new Set(
                  (Array.isArray(u.modules) ? u.modules : []).map((m: any) => String(m.id))
                )
                const inheritedMap = new Map<string, { id: string; name: string }>()
                for (const g of Array.isArray(u.groups) ? u.groups : []) {
                  const mods = groupModulesById.get(String(g.id)) || []
                  for (const mod of mods) {
                    if (!directIds.has(mod.id) && !inheritedMap.has(mod.id)) {
                      inheritedMap.set(mod.id, mod)
                    }
                  }
                }
                const inheritedModules = Array.from(inheritedMap.values())

                return (
                  <tr key={u.id} className="hover:bg-gray-50 transition-colors">
                    <td className="px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <div className="w-9 h-9 rounded-full bg-navy text-white flex items-center justify-center font-bold text-xs shrink-0">
                          {u.name
                            ?.split(" ")
                            .map((n: string) => n[0])
                            .join("")
                            .toUpperCase()
                            .slice(0, 2) || "??"}
                        </div>
                        <div>
                          <p className="font-semibold text-navy text-sm">{u.name}</p>
                          <p className="text-[11px] text-[#5F6775]">{u.email}</p>
                          {u.userid && (
                            <p className="text-[10px] font-mono text-[#5F6775]">
                              {u.userid}
                            </p>
                          )}
                        </div>
                      </div>
                    </td>
                    <td className="px-5 py-3.5 hidden md:table-cell">
                      <div className="flex flex-wrap gap-1">
                        {u.groups.length === 0 ? (
                          <span className="text-[11px] text-[#5F6775] italic">
                            Sem grupo
                          </span>
                        ) : (
                          u.groups.map((g: any) => (
                            <Badge
                              key={g.id}
                              variant="outline"
                              className="text-[10px] border-navy text-navy"
                            >
                              {g.name}
                            </Badge>
                          ))
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 hidden lg:table-cell">
                      <div className="flex flex-wrap gap-1">
                        {u.modules.length === 0 && inheritedModules.length === 0 ? (
                          <span className="text-[11px] text-[#5F6775] italic">
                            Nenhum
                          </span>
                        ) : (
                          <>
                            {u.modules.map((m: any) => (
                              <Badge
                                key={`direct-${m.id}`}
                                variant="outline"
                                title="Vínculo direto (Avulso)"
                                className="text-[10px] border-[#1976D2] text-[#1976D2]"
                              >
                                {m.name}
                              </Badge>
                            ))}
                            {inheritedModules.map((m) => (
                              <Badge
                                key={`group-${m.id}`}
                                variant="outline"
                                title="Herdado via Grupo"
                                className="text-[10px] border-slate-300 bg-slate-50 text-[#5F6775]"
                              >
                                {m.name} · Via Grupo
                              </Badge>
                            ))}
                          </>
                        )}
                      </div>
                    </td>
                    <td className="px-5 py-3.5 text-center">
                      <ToggleUserButton
                        userId={u.id}
                        isActive={!!u.isActive}
                        userLabel={u.name || u.email}
                      />
                    </td>
                    <td className="px-5 py-3.5 text-right">
                      <div className="flex gap-1 justify-end">
                        <Button
                          variant="ghost"
                          size="sm"
                          type="button"
                          onClick={() => setEditingUser(u)}
                          aria-label={`Editar ${u.name || u.email}`}
                          className="h-8 w-8 p-0 text-[#5F6775] hover:text-navy cursor-pointer"
                        >
                          <Pencil className="w-3.5 h-3.5" />
                        </Button>
                        <Button
                          variant="ghost"
                          size="sm"
                          type="button"
                          disabled={isPending && deletingId === u.id}
                          onClick={() => {
                            setDeleteError(null)
                            setUserToDelete(u)
                          }}
                          aria-label={`Excluir ${u.name || u.email}`}
                          className="h-8 w-8 p-0 text-[#5F6775] hover:text-[#E53935] cursor-pointer"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </Button>
                      </div>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Confirmação acessível de exclusão de usuário */}
      <AlertDialog
        open={Boolean(userToDelete)}
        onOpenChange={(isOpen) => {
          if (!isOpen) {
            setUserToDelete(null)
            setDeleteError(null)
          }
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>
              Excluir usuário &quot;{userToDelete?.name || userToDelete?.email}&quot;?
            </AlertDialogTitle>
            <AlertDialogDescription>
              Esta ação removerá permanentemente o usuário e todos os seus vínculos com grupos e módulos.
            </AlertDialogDescription>
            {deleteError && (
              <p className="text-xs font-medium text-red-600 mt-2">{deleteError}</p>
            )}
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isPending}>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault()
                handleDeleteConfirm()
              }}
              disabled={isPending}
              className="bg-[#E53935] hover:bg-red-700 text-white"
            >
              {isPending ? "Excluindo..." : "Excluir Usuário"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Diálogo único controlado para edição de usuário */}
      <UserFormDialog
        allGroups={allGroups}
        allModules={allModules}
        mode="edit"
        open={Boolean(editingUser)}
        onOpenChange={(isOpen) => {
          if (!isOpen) setEditingUser(null)
        }}
        userId={editingUser?.id}
        defaultName={editingUser?.name ?? ""}
        defaultEmail={editingUser?.email ?? ""}
        defaultUserid={editingUser?.userid ?? ""}
        defaultIsActive={!!editingUser?.isActive}
        defaultGroupIds={editingUser?.groups?.map((g: any) => g.id) ?? []}
        defaultModuleIds={editingUser?.modules?.map((m: any) => m.id) ?? []}
      />
    </div>
  )
}
