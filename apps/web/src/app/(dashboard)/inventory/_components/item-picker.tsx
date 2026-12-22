"use client";

import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { Button } from "@restai/ui/components/button";
import { SearchInput } from "@/components/search-input";
import { buildSearchIndex, searchMenu } from "@/lib/menu-search";
import { formatQty } from "@/lib/utils";
import { stockState } from "./stock-shared";

/**
 * Chọn nguyên liệu bằng cách gõ tên (không dấu / chữ đầu) — thay cho hộp chọn sổ
 * thẳng cả kho phải lăn tay tìm. "Xem hết" vẫn có cho ai không nhớ tên.
 */
export function ItemPicker({ items, onPick, vi }: { items: any[]; onPick: (item: any) => void; vi: boolean }) {
  const [query, setQuery] = useState("");
  const [all, setAll] = useState(false);
  const index = useMemo(() => buildSearchIndex(items), [items]);
  const hits = searchMenu(index, query);
  const list: any[] | null = hits ? hits.map((h) => h.entry.item) : all ? items : null;

  return (
    <div className="space-y-2">
      <div className="flex gap-2">
        <SearchInput
          value={query}
          onChange={setQuery}
          placeholder={vi ? "Gõ tên nguyên liệu…" : "Type an ingredient…"}
          className="min-w-0 flex-1"
        />
        <Button variant="outline" className="shrink-0" onClick={() => { setAll(!all); setQuery(""); }}>
          {all ? (vi ? "Đóng" : "Close") : vi ? "Xem hết" : "Browse"}
        </Button>
      </div>
      {list && (
        <ul className="max-h-72 divide-y divide-border overflow-y-auto rounded-xl border border-border">
          {list.length === 0 && (
            <li className="p-4 text-center text-sm text-muted-foreground">
              {vi ? "Không có nguyên liệu nào khớp." : "No match."}
            </li>
          )}
          {list.map((it) => (
            <li key={it.id}>
              <button
                type="button"
                onClick={() => {
                  onPick(it);
                  setQuery("");
                }}
                className="flex min-h-11 w-full items-center gap-3 px-3 py-1.5 text-left text-sm hover:bg-muted"
              >
                <Plus className="h-4 w-4 shrink-0 text-accent-text" aria-hidden />
                <span className="min-w-0 flex-1 font-medium">{it.name}</span>
                <span className="shrink-0 text-xs tabular-nums text-muted-foreground">
                  {stockState(it) === "none" ? it.unit : `${vi ? "tồn" : "stock"} ${formatQty(it.current_stock)} ${it.unit}`}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
