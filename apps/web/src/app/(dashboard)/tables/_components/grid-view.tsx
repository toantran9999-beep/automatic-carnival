"use client";

import { cn } from "@/lib/utils";
import { useNow } from "@/hooks/use-now";
import { TableCard } from "./table-card";

/**
 * Lưới thẻ tự chia cột theo bề rộng KHUNG chứa (auto-fill), không theo bề rộng màn
 * hình: thanh bên mở/thu gọn là số cột tự đổi theo, khỏi phải đoán breakpoint.
 * 9.5rem: điện thoại 390px vẫn ra 2 cột (10.5rem là rơi về 1 cột — đã đo), mà nút
 * 44px + số tiền 7 chữ số vẫn nằm gọn trong thẻ.
 *
 * auto-rows-fr: kéo MỌI hàng bằng hàng cao nhất. Không có nó thì hàng toàn bàn trống
 * thấp hơn hàng có khách — cùng là "bàn trống" mà cao thấp khác nhau tuỳ nằm hàng nào.
 */
export const CARD_GRID =
  "grid auto-rows-fr gap-2.5 sm:gap-3 grid-cols-[repeat(auto-fill,minmax(9.5rem,1fr))]";

/** Tiêu đề một khu: chữ nhỏ + vạch kẻ chạy hết dòng. */
export function ZoneHeading({ title, note }: { title: string; note?: string }) {
  return (
    <h2 className="mb-2.5 flex items-center gap-2.5 text-sm font-bold text-foreground/80">
      <span className="shrink-0">{title}</span>
      {note && <span className="min-w-0 truncate text-xs font-medium text-muted-foreground">{note}</span>}
      <span aria-hidden className="h-px flex-1 bg-border" />
    </h2>
  );
}

function Skeleton() {
  return (
    <div className="flex min-h-[11.5rem] animate-pulse flex-col gap-3 rounded-2xl border-[1.5px] border-dashed p-3 sm:min-h-[13.5rem]">
      <div className="h-7 w-16 rounded bg-muted" />
      <div className="h-5 w-20 rounded-full bg-muted" />
      <div className="mt-auto h-11 w-full rounded-xl bg-muted" />
    </div>
  );
}

export interface TableSection {
  key: string;
  /** Không có tiêu đề = một lưới trơn (đang đứng trong đúng một khu). */
  title?: string;
  note?: string;
  tables: any[];
}

interface GridViewProps {
  sections: TableSection[];
  isLoading: boolean;
  /** Câu hiện khi lọc xong không còn bàn nào. */
  emptyText: string;
  canManage?: boolean;
  /** false = chỉ xem dữ liệu đang bán hàng (quản lý/admin). Xem `canTouchLiveOps`. */
  canOperate?: boolean;
  statusChangePending: boolean;
  onHistory: (table: any) => void;
  onDelete: (table: any) => void;
  onOperations?: (table: any) => void;
  onStatusChange: (tableId: string, status: string) => void;
  onCardClick?: (table: any) => void;
  onPay?: (table: any) => void;
  /** Bàn đang tải phiên để mở hộp thoại thanh toán — thẻ đó hiện vòng quay. */
  payingTableId?: string | null;
  onVoid?: (table: any) => void;
  onReprint?: (table: any) => void;
}

export function GridView({
  sections,
  isLoading,
  emptyText,
  canManage,
  canOperate = true,
  statusChangePending,
  onHistory,
  onDelete,
  onOperations,
  onStatusChange,
  onCardClick,
  onPay,
  payingTableId,
  onVoid,
  onReprint,
}: GridViewProps) {
  // 1 đồng hồ chung cho mọi thẻ (hiện thời gian ngồi), tick mỗi 30s
  const now = useNow();

  if (isLoading) {
    return (
      <div className={cn(CARD_GRID, "mt-4")}>
        {Array.from({ length: 12 }).map((_, i) => (
          <Skeleton key={i} />
        ))}
      </div>
    );
  }

  const visible = sections.filter((s) => s.tables.length > 0);
  if (visible.length === 0) {
    return (
      <p className="mt-4 rounded-2xl border-[1.5px] border-dashed px-4 py-10 text-center text-sm text-muted-foreground">
        {emptyText}
      </p>
    );
  }

  return (
    <div className="mt-4 space-y-6">
      {visible.map((section) => (
        <section key={section.key}>
          {section.title && <ZoneHeading title={section.title} note={section.note} />}
          <div className={CARD_GRID}>
            {section.tables.map((table: any) => (
              <TableCard
                key={table.id}
                table={table}
                now={now}
                canManage={canManage}
                canOperate={canOperate}
                statusChangePending={statusChangePending}
                onHistory={onHistory}
                onDelete={onDelete}
                onOperations={onOperations}
                onStatusChange={onStatusChange}
                onCardClick={onCardClick}
                onPay={onPay}
                paying={payingTableId === table.id}
                onVoid={onVoid}
                onReprint={onReprint}
              />
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
