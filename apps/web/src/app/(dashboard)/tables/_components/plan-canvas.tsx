"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { Minus, Plus, Maximize2, Grid3X3 } from "lucide-react";
import { Button } from "@restai/ui/components/button";
import { cn } from "@/lib/utils";
import { useTranslation } from "@/stores/lang-store";

/**
 * Khung sơ đồ bàn dùng chung cho 2 màn:
 *   - Bàn ăn › Sơ đồ (thu ngân): CHỈ XEM + chạm bàn để mở — không kéo được bàn.
 *   - Cài đặt › Sơ đồ bàn (quản lý): kéo bàn để đổi chỗ (`onMove`).
 *
 * Toạ độ "thế giới" = đúng `position_x/position_y` trong DB (px ở mức 100%), nên
 * sơ đồ đã xếp từ trước vẫn nằm nguyên chỗ. Màn hình = thế giới × zoom + offset.
 *
 * Cử chỉ (một bộ xử lý pointer duy nhất, chạy cả chuột lẫn cảm ứng):
 *   1 ngón trên nền  → kéo sơ đồ.
 *   1 ngón trên bàn  → chưa nhích quá NGƯỠNG = chạm (onTap); nhích quá ngưỡng thì
 *                      kéo bàn (nếu có onMove) hoặc kéo sơ đồ (nếu không).
 *   2 ngón           → phóng to/thu nhỏ quanh điểm giữa 2 ngón.
 *   Lăn chuột        → phóng to/thu nhỏ quanh con trỏ.
 */

export interface PlanItem {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Nhích dưới ngưỡng này (px màn hình) vẫn tính là CHẠM — ngón tay trên máy quầy luôn rung. */
const TAP_SLOP = 8;
const MIN_ZOOM = 0.3;
const MAX_ZOOM = 2.5;
const FIT_PAD = 24;
const TOOLBAR_ROOM = 52;
const FIT_MIN = 0.8;
export const PLAN_GRID = 20;

const clampZoom = (z: number) => Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, z));

/** Kích thước ô bàn theo sức chứa — GIỮ NGUYÊN số cũ để sơ đồ đã xếp không bị chồng. */
export function tableBoxSize(capacity: number): { w: number; h: number } {
  if (capacity <= 2) return { w: 80, h: 80 };
  if (capacity <= 4) return { w: 96, h: 80 };
  return { w: 112, h: 80 };
}

/**
 * Đặt vị trí cho từng bàn. Bàn còn ở (0,0) — giá trị mặc định khi tạo bàn — là bàn
 * CHƯA XẾP CHỖ: trước đây chúng chồng hết lên nhau ở góc trái, chỉ thấy đúng 1 bàn.
 * Giờ dồn chúng thành hàng ngay dưới các bàn đã xếp (chỉ để HIỆN, không ghi vào DB
 * — quản lý kéo bàn nào thì bàn đó mới có vị trí thật).
 */
export function layoutTables(tables: any[]): {
  items: (PlanItem & { table: any })[];
  tray: { x: number; y: number } | null;
} {
  const placed: (PlanItem & { table: any })[] = [];
  const loose: any[] = [];
  for (const tb of tables) {
    const x = Number(tb.position_x) || 0;
    const y = Number(tb.position_y) || 0;
    if (x === 0 && y === 0) loose.push(tb);
    else placed.push({ id: tb.id, x, y, ...tableBoxSize(tb.capacity), table: tb });
  }
  if (loose.length === 0) return { items: placed, tray: null };

  // Không có bàn nào đã xếp → xếp lưới từ góc, không cần nhãn "chưa xếp".
  const left = placed.length ? Math.min(...placed.map((p) => p.x)) : 0;
  const top = placed.length ? Math.max(...placed.map((p) => p.y + p.h)) + 56 : 0;
  const perRow = 6;
  const step = 112 + 16;
  const items = [...placed];
  loose.forEach((tb, i) => {
    items.push({
      id: tb.id,
      x: left + (i % perRow) * step,
      y: top + Math.floor(i / perRow) * (80 + 16),
      ...tableBoxSize(tb.capacity),
      table: tb,
    });
  });
  return { items, tray: placed.length ? { x: left, y: top - 28 } : null };
}

type Gesture =
  | { kind: "none" }
  | { kind: "pan"; sx: number; sy: number; ox: number; oy: number }
  | { kind: "press"; id: string; sx: number; sy: number; wx: number; wy: number; moving: boolean }
  | { kind: "pinch"; dist: number; zoom: number; mx: number; my: number; ox: number; oy: number };

export function PlanCanvas<T extends PlanItem>({
  items,
  renderItem,
  onTap,
  onMove,
  tray,
  trayLabel,
  showGridToggle = false,
  emptyText,
  hint,
}: {
  items: T[];
  renderItem: (item: T, state: { dragging: boolean }) => ReactNode;
  onTap?: (item: T) => void;
  /** Có thì bàn kéo được; gọi khi thả, toạ độ đã làm tròn (và bám lưới nếu bật). */
  onMove?: (item: T, x: number, y: number) => void;
  tray?: { x: number; y: number } | null;
  trayLabel?: string;
  /** Hiện nút lưới (= bám lưới khi kéo). Chỉ có nghĩa ở màn sắp chỗ. */
  showGridToggle?: boolean;
  emptyText: string;
  hint?: string;
}) {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const surfaceRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(420);
  const [view, setView] = useState({ x: 0, y: 0, zoom: 1 });
  const viewRef = useRef(view);
  viewRef.current = view;
  const [grid, setGrid] = useState(true);
  const [drag, setDragState] = useState<{ id: string; x: number; y: number } | null>(null);
  // Bản sao ĐỒNG BỘ của `drag`: lúc thả tay phải đọc vị trí MỚI NHẤT. Đọc từ state
  // là đọc bản của lần vẽ trước — di lần cuối và thả cùng một khung hình (chuột
  // nhanh, máy chậm) thì state còn null → bàn không được lưu. Đã dính khi thử.
  const dragRef = useRef<{ id: string; x: number; y: number } | null>(null);
  const setDrag = (d: { id: string; x: number; y: number } | null) => {
    dragRef.current = d;
    setDragState(d);
  };
  // Người dùng đã tự kéo/phóng → thôi tự canh vừa khung khi đổi cỡ màn.
  const userMoved = useRef(false);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const gesture = useRef<Gesture>({ kind: "none" });

  /**
   * Chiều cao khung = phần còn lại của vùng cuộn `<main>` tính từ mép trên khung,
   * trừ đệm đáy của main (đã gồm thanh menu dưới + vạch gạt). Đo thật thay vì
   * calc(100dvh - Nrem) đoán mò: tiêu đề/tab khu/hàng lọc cao thấp theo máy.
   */
  useLayoutEffect(() => {
    const el = wrapRef.current;
    const main = el?.closest("main");
    if (!el || !main) return;
    const measure = () => {
      const pb = parseFloat(getComputedStyle(main).paddingBottom) || 0;
      const offset = el.getBoundingClientRect().top - main.getBoundingClientRect().top + main.scrollTop;
      const hintRoom = hint ? 32 : 0;
      setHeight(Math.max(260, Math.floor(main.clientHeight - pb - offset - hintRoom)));
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(main);
    return () => ro.disconnect();
  }, [hint]);

  const bounds = useMemo(() => {
    if (items.length === 0) return null;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const it of items) {
      x0 = Math.min(x0, it.x);
      y0 = Math.min(y0, it.y);
      x1 = Math.max(x1, it.x + it.w);
      y1 = Math.max(y1, it.y + it.h);
    }
    if (tray) y0 = Math.min(y0, tray.y);
    return { x0, y0, x1, y1 };
  }, [items, tray]);

  const fit = useCallback(() => {
    const el = surfaceRef.current;
    if (!el || !bounds) return;
    const cw = el.clientWidth;
    // Chừa dải trên cho thanh công cụ nổi, kẻo nó che mất bàn hàng đầu.
    const ch = el.clientHeight - TOOLBAR_ROOM;
    const bw = bounds.x1 - bounds.x0 + FIT_PAD * 2;
    const bh = bounds.y1 - bounds.y0 + FIT_PAD * 2;
    // Không phóng quá 1.4: sơ đồ ít bàn mà phóng to hết khung thì ô bàn to lố.
    // Không thu dưới FIT_MIN: nhỏ hơn là chữ "4 chỗ"/tiền trong ô bàn không đọc nổi
    // (thử 56% trên màn ngang: chữ ~6px). Sơ đồ lớn hơn khung thì kéo để xem tiếp.
    const zoom = clampZoom(Math.max(FIT_MIN, Math.min(cw / bw, ch / bh, 1.4)));
    const w = (bounds.x1 - bounds.x0) * zoom;
    const h = (bounds.y1 - bounds.y0) * zoom;
    // Vừa khung thì canh giữa; tràn thì bám mép trái/trên (thấy góc đầu sơ đồ).
    setView({
      zoom,
      x: (w <= cw ? (cw - w) / 2 : FIT_PAD) - bounds.x0 * zoom,
      y: TOOLBAR_ROOM + (h <= ch ? (ch - h) / 2 : FIT_PAD) - bounds.y0 * zoom,
    });
  }, [bounds]);

  // Canh vừa khung khi: lần đầu, đổi tập bàn (đổi khu), đổi cỡ khung.
  // KHÔNG canh lại khi chỉ đổi toạ độ một bàn (vừa kéo xong) — sơ đồ sẽ nhảy.
  // Sắp theo id: kéo một bàn từ hàng "chưa xếp" lên sơ đồ làm ĐỔI THỨ TỰ mảng
  // (layoutTables đưa bàn đã xếp lên trước) — không sắp là sơ đồ nhảy ngay khi thả.
  const idsKey = useMemo(() => items.map((i) => i.id).sort().join(","), [items]);
  const fitRef = useRef(fit);
  fitRef.current = fit;
  useLayoutEffect(() => {
    userMoved.current = false;
    fitRef.current();
  }, [idsKey]);
  useLayoutEffect(() => {
    if (!userMoved.current) fitRef.current();
  }, [height]);
  useEffect(() => {
    const el = surfaceRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      if (!userMoved.current) fitRef.current();
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  /** Phóng quanh một điểm màn hình (px trong khung) — điểm đó đứng yên. */
  const zoomAt = useCallback((nextZoom: number, px: number, py: number) => {
    const v = viewRef.current;
    const z = clampZoom(nextZoom);
    const wx = (px - v.x) / v.zoom;
    const wy = (py - v.y) / v.zoom;
    userMoved.current = true;
    setView({ zoom: z, x: px - wx * z, y: py - wy * z });
  }, []);

  // Lăn chuột: gắn listener thật với passive:false — onWheel của React là passive,
  // preventDefault không có tác dụng và cả trang sẽ cuộn theo.
  useEffect(() => {
    const el = surfaceRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const r = el.getBoundingClientRect();
      const factor = Math.exp(-e.deltaY * 0.0015);
      zoomAt(viewRef.current.zoom * factor, e.clientX - r.left, e.clientY - r.top);
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, [zoomAt]);

  const local = (e: { clientX: number; clientY: number }) => {
    const r = surfaceRef.current!.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  };

  const startPinch = () => {
    const [a, b] = [...pointers.current.values()];
    const v = viewRef.current;
    gesture.current = {
      kind: "pinch",
      dist: Math.hypot(a.x - b.x, a.y - b.y) || 1,
      zoom: v.zoom,
      mx: (a.x + b.x) / 2,
      my: (a.y + b.y) / 2,
      ox: v.x,
      oy: v.y,
    };
    setDrag(null);
  };

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (e.pointerType === "mouse" && e.button !== 0) return;
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // Một số WebView cũ từ chối giữ con trỏ — vẫn chạy được, chỉ mất khi kéo ra ngoài khung.
    }
    if (pointers.current.size === 2) return startPinch();
    if (pointers.current.size > 2) return;

    const hit = (e.target as HTMLElement).closest<HTMLElement>("[data-plan-id]");
    const item = hit ? items.find((i) => i.id === hit.dataset.planId) : undefined;
    const v = viewRef.current;
    gesture.current = item
      ? { kind: "press", id: item.id, sx: p.x, sy: p.y, wx: item.x, wy: item.y, moving: false }
      : { kind: "pan", sx: p.x, sy: p.y, ox: v.x, oy: v.y };
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(e.pointerId)) return;
    const p = local(e);
    pointers.current.set(e.pointerId, p);
    const g = gesture.current;

    if (g.kind === "pinch" && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const z = clampZoom(g.zoom * (dist / g.dist));
      const mx = (a.x + b.x) / 2;
      const my = (a.y + b.y) / 2;
      // Điểm thế giới dưới tâm 2 ngón lúc bắt đầu → giữ nó dưới tâm hiện tại.
      const wx = (g.mx - g.ox) / g.zoom;
      const wy = (g.my - g.oy) / g.zoom;
      userMoved.current = true;
      setView({ zoom: z, x: mx - wx * z, y: my - wy * z });
      return;
    }
    if (g.kind === "pan") {
      const dx = p.x - g.sx;
      const dy = p.y - g.sy;
      if (Math.abs(dx) + Math.abs(dy) > 2) userMoved.current = true;
      setView((v) => ({ ...v, x: g.ox + dx, y: g.oy + dy }));
      return;
    }
    if (g.kind === "press") {
      const dx = p.x - g.sx;
      const dy = p.y - g.sy;
      if (!g.moving && Math.hypot(dx, dy) < TAP_SLOP) return;
      if (!onMove) {
        // Màn chỉ xem: vuốt từ trên một bàn = kéo sơ đồ, không phải chạm.
        const v = viewRef.current;
        gesture.current = { kind: "pan", sx: g.sx, sy: g.sy, ox: v.x, oy: v.y };
        userMoved.current = true;
        setView((cur) => ({ ...cur, x: v.x + dx, y: v.y + dy }));
        return;
      }
      g.moving = true;
      const z = viewRef.current.zoom;
      setDrag({ id: g.id, x: g.wx + dx / z, y: g.wy + dy / z });
    }
  };

  const finish = (e: React.PointerEvent<HTMLDivElement>, cancelled: boolean) => {
    pointers.current.delete(e.pointerId);
    const g = gesture.current;
    if (g.kind === "press") {
      const item = items.find((i) => i.id === g.id);
      if (item && !cancelled) {
        if (!g.moving) onTap?.(item);
        else if (onMove && dragRef.current) {
          const drag = dragRef.current;
          const snap = (n: number) => (grid ? Math.round(n / PLAN_GRID) * PLAN_GRID : Math.round(n));
          // Không cho về đúng (0,0): đó là dấu hiệu "chưa xếp chỗ" (xem layoutTables).
          let x = Math.max(0, snap(drag.x));
          const y = Math.max(0, snap(drag.y));
          if (x === 0 && y === 0) x = grid ? PLAN_GRID : 1;
          if (x !== item.x || y !== item.y) onMove(item, x, y);
        }
      }
      setDrag(null);
      gesture.current = { kind: "none" };
      return;
    }
    if (g.kind === "pinch") {
      // Nhấc 1 ngón sau khi bóp: ngón còn lại tiếp tục kéo sơ đồ, không nhảy.
      const rest = [...pointers.current.values()][0];
      const v = viewRef.current;
      gesture.current = rest ? { kind: "pan", sx: rest.x, sy: rest.y, ox: v.x, oy: v.y } : { kind: "none" };
      return;
    }
    if (pointers.current.size === 0) gesture.current = { kind: "none" };
  };

  const zoomButton = (factor: number) => {
    const el = surfaceRef.current;
    if (!el) return;
    zoomAt(viewRef.current.zoom * factor, el.clientWidth / 2, el.clientHeight / 2);
  };

  const g = PLAN_GRID * view.zoom;
  // Màn sắp chỗ: kẻ ô (thấy được lưới đang bám). Màn bán hàng: chấm mờ, chỉ để có chiều sâu.
  const background =
    showGridToggle && grid
      ? {
          backgroundImage:
            "linear-gradient(to right, color-mix(in oklab, var(--border) 80%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in oklab, var(--border) 80%, transparent) 1px, transparent 1px)",
          backgroundSize: `${g}px ${g}px`,
          backgroundPosition: `${view.x}px ${view.y}px`,
        }
      : {
          backgroundImage: "radial-gradient(color-mix(in oklab, var(--muted-foreground) 28%, transparent) 1px, transparent 1.2px)",
          backgroundSize: `${g * 2}px ${g * 2}px`,
          backgroundPosition: `${view.x}px ${view.y}px`,
        };

  return (
    <div ref={wrapRef} className="flex flex-col gap-2">
      <div className="relative overflow-hidden rounded-2xl border border-border bg-muted/30" style={{ height }}>
        <div
          ref={surfaceRef}
          className={cn("absolute inset-0 select-none", gesture.current.kind === "pan" ? "cursor-grabbing" : "cursor-grab")}
          style={{ touchAction: "none", ...background }}
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={(e) => finish(e, false)}
          onPointerCancel={(e) => finish(e, true)}
        >
          <div
            className="absolute left-0 top-0"
            style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.zoom})`, transformOrigin: "0 0" }}
          >
            {tray && trayLabel && (
              <div
                className="absolute whitespace-nowrap text-xs font-bold uppercase tracking-wide text-muted-foreground"
                style={{ transform: `translate(${tray.x}px, ${tray.y}px)` }}
              >
                {trayLabel}
              </div>
            )}
            {items.map((item) => {
              const dragging = drag?.id === item.id;
              const x = dragging ? drag.x : item.x;
              const y = dragging ? drag.y : item.y;
              return (
                <div
                  key={item.id}
                  data-plan-id={item.id}
                  // Bàn phím: Tab tới bàn rồi Enter = như chạm. Không dùng onClick vì
                  // khung đang giữ pointer → cú chạm đã xử lý ở onPointerUp.
                  tabIndex={onTap ? 0 : undefined}
                  role={onTap ? "button" : undefined}
                  onKeyDown={
                    onTap
                      ? (e) => {
                          if (e.key === "Enter" || e.key === " ") {
                            e.preventDefault();
                            onTap(item);
                          }
                        }
                      : undefined
                  }
                  className={cn(
                    "absolute left-0 top-0 rounded-xl outline-none focus-visible:ring-2 focus-visible:ring-ring",
                    dragging && "z-10",
                  )}
                  style={{ width: item.w, height: item.h, transform: `translate(${x}px, ${y}px)` }}
                >
                  {renderItem(item, { dragging })}
                </div>
              );
            })}
          </div>

          {items.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center p-6 text-center">
              <p className="text-sm text-muted-foreground">{emptyText}</p>
            </div>
          )}
        </div>

        {/* Thanh công cụ nổi — nằm NGOÀI vùng bắt cử chỉ: vùng đó giữ pointer
            (setPointerCapture) nên nút đặt bên trong sẽ không nhận được cú bấm. */}
        <div className="absolute right-2 top-2 flex items-center gap-1 rounded-xl border border-border bg-background/95 p-1 shadow-sm backdrop-blur">
          <Button variant="ghost" size="icon" aria-label={vi ? "Thu nhỏ" : "Zoom out"} onClick={() => zoomButton(1 / 1.25)}>
            <Minus className="h-4 w-4" />
          </Button>
          <span className="w-11 text-center text-xs font-semibold tabular-nums text-muted-foreground">
            {Math.round(view.zoom * 100)}%
          </span>
          <Button variant="ghost" size="icon" aria-label={vi ? "Phóng to" : "Zoom in"} onClick={() => zoomButton(1.25)}>
            <Plus className="h-4 w-4" />
          </Button>
          <Button
            variant="ghost"
            size="icon"
            aria-label={vi ? "Vừa khung" : "Fit to view"}
            onClick={() => {
              userMoved.current = false;
              fit();
            }}
          >
            <Maximize2 className="h-4 w-4" />
          </Button>
          {showGridToggle && (
            <Button
              variant={grid ? "default" : "ghost"}
              size="icon"
              aria-pressed={grid}
              aria-label={vi ? "Lưới (bám lưới khi kéo)" : "Grid (snap while dragging)"}
              onClick={() => setGrid((v) => !v)}
            >
              <Grid3X3 className="h-4 w-4" />
            </Button>
          )}
        </div>
      </div>
      {hint && <p className="px-1 text-xs text-muted-foreground">{hint}</p>}
    </div>
  );
}
