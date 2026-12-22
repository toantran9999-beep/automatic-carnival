"use client";

import { useMemo } from "react";
import { KeyRound, Pencil, RotateCcw, UserCheck, UserX } from "lucide-react";
import { NativeSelect } from "@restai/ui/components/select";
import { ActionsMenu, type ActionItem } from "@/components/actions-menu";
import { SearchInput } from "@/components/search-input";
import { buildSearchIndex, normalizeVi, searchMenu } from "@/lib/menu-search";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { STAFF_ROLES, canManageRole, initials, roleLevel, staffRoleName } from "./staff-shared";

export type StaffFilters = { search: string; role: string; branch: string; status: "active" | "off" };
export const DEFAULT_STAFF_FILTERS: StaffFilters = { search: "", role: "", branch: "", status: "active" };

/** Danh sách tài khoản: tìm, lọc theo vai trò / chi nhánh / trạng thái. */
export function StaffList({
  staff,
  vi,
  filters,
  setFilters,
  onEdit,
  onPassword,
  onToggleActive,
}: {
  staff: any[];
  vi: boolean;
  filters: StaffFilters;
  setFilters: (f: StaffFilters) => void;
  onEdit: (member: any) => void;
  onPassword: (member: any) => void;
  onToggleActive: (member: any) => void;
}) {
  const me = useAuthStore((s) => s.user);
  const { search, role, branch, status } = filters;

  const sorted = useMemo(
    () =>
      [...staff].sort(
        (a, b) => roleLevel(a.role) - roleLevel(b.role) || String(a.name).localeCompare(String(b.name), "vi"),
      ),
    [staff],
  );
  const index = useMemo(() => buildSearchIndex(sorted), [sorted]);
  const branches = useMemo(() => {
    const m = new Map<string, string>();
    for (const s of staff) for (const b of s.branches ?? []) m.set(b.id, b.name);
    return [...m].sort((a, b) => a[1].localeCompare(b[1], "vi"));
  }, [staff]);

  const matched = useMemo(() => {
    const hits = searchMenu(index, search);
    if (!hits) return sorted;
    const byName = hits.map((h) => h.entry.item);
    const seen = new Set(byName.map((m) => m.id));
    const q = search.trim().toLowerCase();
    return [...byName, ...sorted.filter((m) => !seen.has(m.id) && String(m.email ?? "").toLowerCase().includes(q))];
  }, [index, sorted, search]);

  const narrowed = matched.filter(
    (m) => (!role || m.role === role) && (!branch || (m.branches ?? []).some((b: any) => b.id === branch)),
  );
  const visible = narrowed.filter((m) => (status === "active" ? m.isActive : !m.isActive));
  const filtered = normalizeVi(search) !== "" || !!role || !!branch || status !== "active";

  const cols = "@[46rem]:grid-cols-[minmax(0,1.4fr)_7.5rem_minmax(0,1fr)_7rem]";

  return (
    <div className="space-y-3">
      <section className="@container space-y-2 rounded-2xl border border-border bg-card p-3 shadow-sm">
        <div className="flex flex-col gap-2 @[40rem]:flex-row">
          <SearchInput
            value={search}
            onChange={(v) => setFilters({ ...filters, search: v })}
            placeholder={vi ? "Tìm tên không dấu hoặc email…" : "Search name or email…"}
            className="min-w-0 flex-1"
          />
          <div className="flex gap-2">
            <NativeSelect
              aria-label={vi ? "Lọc vai trò" : "Role"}
              className="h-11 min-w-0 flex-1 @[40rem]:w-36"
              value={role}
              onChange={(e) => setFilters({ ...filters, role: e.target.value })}
            >
              <option value="">{vi ? "Mọi vai trò" : "All roles"}</option>
              {STAFF_ROLES.filter((r) => staff.some((m) => m.role === r)).map((r) => (
                <option key={r} value={r}>
                  {staffRoleName(r, vi)}
                </option>
              ))}
            </NativeSelect>
            {branches.length > 1 && (
              <NativeSelect
                aria-label={vi ? "Lọc chi nhánh" : "Branch"}
                className="h-11 min-w-0 flex-1 @[40rem]:w-48"
                value={branch}
                onChange={(e) => setFilters({ ...filters, branch: e.target.value })}
              >
                <option value="">{vi ? "Mọi chi nhánh" : "All branches"}</option>
                {branches.map(([id, name]) => (
                  <option key={id} value={id}>
                    {name}
                  </option>
                ))}
              </NativeSelect>
            )}
          </div>
        </div>
        <div role="group" aria-label={vi ? "Lọc trạng thái" : "Status"} className="flex flex-wrap gap-1.5">
          {(["active", "off"] as const).map((k) => {
            const active = status === k;
            const n = narrowed.filter((m) => (k === "active" ? m.isActive : !m.isActive)).length;
            return (
              <button
                key={k}
                type="button"
                aria-pressed={active}
                onClick={() => setFilters({ ...filters, status: k })}
                className={cn(
                  "tap-44 inline-flex h-9 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-sm font-medium transition-colors",
                  active
                    ? "border-primary bg-primary text-primary-foreground"
                    : "border-border bg-background text-foreground hover:bg-muted",
                )}
              >
                {k === "active" ? (vi ? "Đang dùng" : "Active") : vi ? "Đã khoá" : "Disabled"}
                <span className={cn("text-xs tabular-nums", active ? "opacity-80" : "text-muted-foreground")}>{n}</span>
              </button>
            );
          })}
          {filtered && (
            <button
              type="button"
              onClick={() => setFilters(DEFAULT_STAFF_FILTERS)}
              className="tap-44 ml-1 inline-flex items-center gap-1 text-sm font-medium text-accent-text hover:underline"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              {vi ? "Bỏ lọc" : "Reset"}
            </button>
          )}
        </div>
      </section>

      {visible.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
          {status === "off" && !normalizeVi(search) && !role && !branch
            ? vi ? "Không có tài khoản nào bị khoá." : "No disabled accounts."
            : vi ? "Không có nhân viên nào khớp." : "No staff match."}
        </div>
      ) : (
        <div className="@container overflow-hidden rounded-2xl border border-border bg-card shadow-sm">
          <div
            className={cn(
              "hidden gap-3 border-b border-border bg-muted/40 py-2 pl-3 pr-[4.25rem] text-xs font-semibold uppercase tracking-wide text-muted-foreground @[46rem]:grid",
              cols,
            )}
          >
            <span>{vi ? "Nhân viên" : "Staff"}</span>
            <span>{vi ? "Vai trò" : "Role"}</span>
            <span>{vi ? "Chi nhánh" : "Branches"}</span>
            <span>{vi ? "Trạng thái" : "Status"}</span>
          </div>
          {visible.map((m) => {
            const allowed = canManageRole(me?.role, m.role);
            const isSelf = m.id === me?.id;
            const branchNames = (m.branches ?? []).map((b: any) => b.name).join(", ");
            const actions: ActionItem[] = [
              { key: "edit", label: vi ? "Sửa thông tin" : "Edit", icon: Pencil, onSelect: () => onEdit(m) },
              { key: "password", label: vi ? "Đổi mật khẩu" : "Change password", icon: KeyRound, onSelect: () => onPassword(m) },
              // Tự khoá chính mình là văng ra, không ai mở lại giúp nếu chỉ có một Admin.
              ...(isSelf
                ? []
                : [
                    m.isActive
                      ? {
                          key: "off",
                          label: vi ? "Khoá tài khoản" : "Disable account",
                          icon: UserX,
                          destructive: true,
                          onSelect: () => onToggleActive(m),
                        }
                      : {
                          key: "on",
                          label: vi ? "Mở lại tài khoản" : "Enable account",
                          icon: UserCheck,
                          onSelect: () => onToggleActive(m),
                        },
                  ]),
            ];
            return (
              <div
                key={m.id}
                className="flex items-center gap-3 border-b border-border px-3 py-2 transition-colors last:border-0 hover:bg-muted/40"
              >
                <button
                  type="button"
                  disabled={!allowed}
                  aria-label={`${vi ? "Sửa" : "Edit"} ${m.name}`}
                  onClick={() => onEdit(m)}
                  className={cn(
                    "grid min-h-11 min-w-0 flex-1 grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    cols,
                  )}
                >
                  <span className="flex min-w-0 items-center gap-3">
                    <span
                      aria-hidden
                      className={cn(
                        "flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-sm font-bold",
                        m.isActive ? "bg-primary/10 text-accent-text" : "bg-muted text-muted-foreground",
                      )}
                    >
                      {initials(m.name)}
                    </span>
                    <span className="min-w-0">
                      <span className="line-clamp-2 text-sm font-semibold">
                        {m.name}
                        {isSelf && <span className="font-normal text-muted-foreground"> ({vi ? "bạn" : "you"})</span>}
                      </span>
                      <span className="block truncate text-xs text-muted-foreground">{m.email}</span>
                      <span className="line-clamp-2 text-xs text-muted-foreground @[46rem]:hidden">
                        {branchNames || (vi ? "Chưa gán chi nhánh" : "No branches")}
                      </span>
                    </span>
                  </span>
                  <span className="flex flex-col items-end gap-1 @[46rem]:items-start">
                    <span
                      className={cn(
                        "whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold",
                        roleLevel(m.role) <= 2 ? "bg-primary/10 text-accent-text" : "bg-muted text-foreground",
                      )}
                    >
                      {staffRoleName(m.role, vi)}
                    </span>
                    {!m.isActive && (
                      <span className="text-xs font-semibold text-destructive @[46rem]:hidden">
                        {vi ? "Đã khoá" : "Disabled"}
                      </span>
                    )}
                  </span>
                  <span className="hidden text-sm text-muted-foreground @[46rem]:line-clamp-2">
                    {branchNames || (vi ? "Chưa gán chi nhánh" : "No branches")}
                  </span>
                  <span
                    className={cn(
                      "hidden text-sm font-medium @[46rem]:block",
                      m.isActive ? "text-muted-foreground" : "text-destructive",
                    )}
                  >
                    {m.isActive ? (vi ? "Đang dùng" : "Active") : vi ? "Đã khoá" : "Disabled"}
                  </span>
                </button>
                {allowed ? (
                  <ActionsMenu label={`${vi ? "Thao tác" : "Actions"}: ${m.name}`} items={actions} />
                ) : (
                  <span className="w-11 shrink-0" aria-hidden />
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
