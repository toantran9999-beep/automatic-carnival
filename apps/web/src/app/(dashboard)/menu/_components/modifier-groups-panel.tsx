"use client";

import { useMemo, useState } from "react";
import { toast } from "sonner";
import { ChevronDown, ChevronUp, Edit, Plus, Trash2 } from "lucide-react";
import { Button } from "@restai/ui/components/button";
import { ActionsMenu, type ActionItem } from "@/components/actions-menu";
import { ConfirmDialog } from "@/components/confirm-dialog";
import { useDeleteModifierGroup, useModifierGroups, useUpdateModifierGroup } from "@/hooks/use-menu";
import { cn } from "@/lib/utils";
import { ModifierGroupDialog } from "./modifier-group-dialog";
import { SquareButton, deltaText, numericRange } from "./menu-shared";

/**
 * Tab "Tùy chọn" — mỗi nhóm một thẻ, lựa chọn hiện sẵn (không phải bấm mở).
 *
 * Chỉ đổi cách HIỂN THỊ. Logic nhóm tùy chọn / cộng trừ tiền là của anh Toàn —
 * thêm, sửa, xoá lựa chọn vẫn đi qua `ModifierGroupDialog` như cũ. Đổi thứ tự
 * lựa chọn trong nhóm: mở "Sửa nhóm" (đã có ↑ ↓ ở đó).
 *
 * "Dùng cho N món" đếm từ bảng nhóm-theo-món mà màn Bán hàng đã tải sẵn, không
 * gọi thêm API.
 */
export function ModifierGroupsPanel({
  vi,
  groupsByItem,
}: {
  vi: boolean;
  groupsByItem: Record<string, any[]> | undefined;
}) {
  const { data: groups, isLoading } = useModifierGroups();
  const deleteGroup = useDeleteModifierGroup();
  const updateGroup = useUpdateModifierGroup();

  const [editGroup, setEditGroup] = useState<any>(null);
  const [createOpen, setCreateOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<any>(null);
  const [movingId, setMovingId] = useState<string | null>(null);

  const groupList: any[] = useMemo(
    () =>
      [...((groups as any[]) ?? [])].sort(
        (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || String(a.name).localeCompare(String(b.name), "vi"),
      ),
    [groups],
  );

  const usage = useMemo(() => {
    const m = new Map<string, number>();
    for (const list of Object.values(groupsByItem ?? {})) {
      for (const g of list) m.set(g.id, (m.get(g.id) ?? 0) + 1);
    }
    return m;
  }, [groupsByItem]);

  const move = async (idx: number, dir: -1 | 1) => {
    const j = idx + dir;
    if (j < 0 || j >= groupList.length) return;
    const next = [...groupList];
    [next[idx], next[j]] = [next[j], next[idx]];
    setMovingId(groupList[idx].id);
    try {
      await Promise.all(
        next.map((g, order) =>
          (g.sort_order ?? 0) === order ? Promise.resolve() : updateGroup.mutateAsync({ id: g.id, sortOrder: order }),
        ),
      );
    } catch (err: any) {
      toast.error(err?.message || (vi ? "Lưu thứ tự không được" : "Could not save order"));
    } finally {
      setMovingId(null);
    }
  };

  const handleDelete = async () => {
    if (!confirmDelete) return;
    try {
      await deleteGroup.mutateAsync(confirmDelete.id);
      toast.success(vi ? "Đã xóa nhóm" : "Group deleted");
      setConfirmDelete(null);
    } catch (err: any) {
      toast.error(err?.message || (vi ? "Xóa không được" : "Delete failed"));
    }
  };

  if (isLoading) {
    return (
      <div className="grid gap-3 @[48rem]:grid-cols-2">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="h-32 animate-pulse rounded-2xl bg-muted" />
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="min-w-0 flex-1 text-sm text-muted-foreground">
          {vi
            ? "Thứ tự nhóm ở đây là thứ tự hỏi khi bấm món. Không bấm gì = pha theo công thức chuẩn; chỉ nhóm Bắt buộc mới tự chọn sẵn lựa chọn đầu."
            : "Group order here is the order asked on the POS. Only required groups pre-select their first option."}
        </p>
        <Button onClick={() => setCreateOpen(true)}>
          <Plus className="h-4 w-4" />
          {vi ? "Thêm nhóm" : "Add group"}
        </Button>
      </div>

      {groupList.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border px-4 py-10 text-center text-sm text-muted-foreground">
          {vi ? "Chưa có nhóm tùy chọn nào (vd: Đường, Đá, Size)." : "No option groups yet."}
        </div>
      ) : (
        <div className="@container">
          <ol className="grid gap-3 @[48rem]:grid-cols-2">
            {groupList.map((group, gidx) => {
              const mods: any[] = [...(group.modifiers ?? [])].sort(
                (a, b) => (a.sort_order ?? 0) - (b.sort_order ?? 0) || String(a.name).localeCompare(String(b.name), "vi"),
              );
              const used = usage.get(group.id) ?? 0;
              const actions: ActionItem[] = [
                { key: "edit", label: vi ? "Sửa nhóm" : "Edit group", icon: Edit, onSelect: () => setEditGroup(group) },
                {
                  key: "delete",
                  label: vi ? "Xóa nhóm" : "Delete group",
                  icon: Trash2,
                  destructive: true,
                  onSelect: () => setConfirmDelete({ ...group, used }),
                },
              ];
              // "Chọn tối thiểu" chỉ có tác dụng khi nhóm bắt buộc (modifier-dialog bỏ qua min ở nhóm tự chọn).
              const pick =
                group.max_selections > 1
                  ? group.is_required
                    ? vi ? `chọn ${Math.max(1, group.min_selections)}–${group.max_selections}` : `pick ${Math.max(1, group.min_selections)}–${group.max_selections}`
                    : vi ? `chọn tối đa ${group.max_selections}` : `up to ${group.max_selections}`
                  : vi ? "chọn 1" : "pick 1";
              // Màn Bán hàng CHỈ tự chọn sẵn lựa chọn đầu (còn bán) khi nhóm bắt buộc + chọn 1.
              const autoPickId =
                group.is_required && group.max_selections === 1
                  ? mods.find((m) => m.is_available !== false && m.input_type !== "number")?.id
                  : undefined;
              return (
                <li key={group.id} className="flex flex-col rounded-2xl border border-border bg-card shadow-sm">
                  <div className="flex items-start gap-2 px-3 pb-1 pt-2">
                    <span className="mt-2.5 w-5 shrink-0 text-center text-sm font-semibold tabular-nums text-muted-foreground">
                      {gidx + 1}
                    </span>
                    <button
                      type="button"
                      onClick={() => setEditGroup(group)}
                      className="min-w-0 flex-1 rounded-md py-1.5 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      <p className="font-semibold">{group.name}</p>
                      <p className="mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1 text-xs text-muted-foreground">
                        <span
                          className={cn(
                            "rounded-full px-1.5 py-0.5 font-semibold",
                            group.is_required ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-muted",
                          )}
                        >
                          {group.is_required ? (vi ? "Bắt buộc" : "Required") : vi ? "Không bắt buộc" : "Optional"}
                        </span>
                        <span>{pick}</span>
                        <span>·</span>
                        <span>
                          {used > 0 ? (vi ? `dùng cho ${used} món` : `used by ${used} items`) : vi ? "chưa gắn món nào" : "not linked"}
                        </span>
                      </p>
                    </button>
                    <div className="flex shrink-0 items-center">
                      <SquareButton
                        label={vi ? `Đưa nhóm ${group.name} lên` : "Move up"}
                        disabled={gidx === 0 || movingId !== null}
                        onClick={() => move(gidx, -1)}
                      >
                        <ChevronUp className="h-5 w-5" />
                      </SquareButton>
                      <SquareButton
                        label={vi ? `Đưa nhóm ${group.name} xuống` : "Move down"}
                        disabled={gidx === groupList.length - 1 || movingId !== null}
                        onClick={() => move(gidx, 1)}
                      >
                        <ChevronDown className="h-5 w-5" />
                      </SquareButton>
                      <ActionsMenu label={`${vi ? "Thao tác" : "Actions"} — ${group.name}`} items={actions} />
                    </div>
                  </div>

                  <div className="flex flex-wrap gap-1.5 border-t border-border px-3 py-2.5">
                    {mods.length === 0 ? (
                      <span className="text-xs text-muted-foreground">{vi ? "Chưa có lựa chọn nào" : "No options"}</span>
                    ) : (
                      mods.map((m) => {
                        const isDefault = m.id === autoPickId;
                        const extra =
                          m.input_type === "number"
                            ? `${vi ? "gõ số" : "number"}${numericRange(m) ? ` ${numericRange(m)}` : ""}`
                            : deltaText(m.price);
                        return (
                          <span
                            key={m.id}
                            className={cn(
                              "inline-flex items-center gap-1 rounded-lg border px-2 py-1 text-sm",
                              isDefault ? "border-primary/50 bg-primary/5" : "border-border",
                              m.is_available === false && "opacity-50 line-through",
                            )}
                          >
                            {m.name}
                            {extra && (
                              <span
                                className={cn(
                                  "text-xs tabular-nums",
                                  m.input_type !== "number" && m.price < 0
                                    ? "text-emerald-700 dark:text-emerald-400"
                                    : "text-muted-foreground",
                                )}
                              >
                                {extra}
                              </span>
                            )}
                            {isDefault && (
                              <span className="text-[11px] font-semibold text-accent-text">{vi ? "tự chọn sẵn" : "pre-selected"}</span>
                            )}
                          </span>
                        );
                      })
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        </div>
      )}

      {createOpen && <ModifierGroupDialog open={createOpen} onOpenChange={setCreateOpen} />}
      {editGroup && (
        <ModifierGroupDialog
          open={!!editGroup}
          onOpenChange={(v) => {
            if (!v) setEditGroup(null);
          }}
          initial={editGroup}
        />
      )}
      {confirmDelete && (
        <ConfirmDialog
          open
          onOpenChange={(v) => !v && setConfirmDelete(null)}
          title={vi ? `Xóa nhóm “${confirmDelete.name}”?` : `Delete “${confirmDelete.name}”?`}
          description={
            confirmDelete.used > 0
              ? vi
                ? `Nhóm đang gắn với ${confirmDelete.used} món — xóa xong các món đó sẽ KHÔNG còn hỏi “${confirmDelete.name}” khi bán. Không lấy lại được.`
                : `Linked to ${confirmDelete.used} items. This cannot be undone.`
              : vi
                ? "Nhóm chưa gắn món nào. Xóa xong không lấy lại được."
                : "Not linked to any item. This cannot be undone."
          }
          confirmLabel={vi ? "Xóa nhóm" : "Delete"}
          onConfirm={handleDelete}
          loading={deleteGroup.isPending}
        />
      )}
    </div>
  );
}
