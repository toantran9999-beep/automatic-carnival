"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageHeader } from "@/components/page-header";
import { StationSettings, useIsStation } from "@/components/station-settings";
import { useBranches } from "@/hooks/use-settings";
import { cn } from "@/lib/utils";
import { useAuthStore } from "@/stores/auth-store";
import { useTranslation } from "@/stores/lang-store";
import { useStationStore } from "@/stores/station-store";
import { PhoneQr } from "./_components/phone-qr";
import { TableSessions } from "./_components/table-sessions";
import { ThisDevice, type Branch } from "./_components/this-device";

/**
 * Trang Kết nối (Đợt 4). Một chi nhánh = một Trạm quầy; điện thoại phục vụ quét mã QR
 * (hoặc chọn tay) để gửi đơn về đúng trạm. Máy là trạm thì khối Trạm quầy lên trước,
 * máy phục vụ thì "Máy này" lên trước.
 */
export default function ConnectionsPage() {
  const { lang } = useTranslation();
  const vi = lang === "vi";
  const router = useRouter();
  const queryClient = useQueryClient();
  const station = useIsStation();
  const selectedBranchId = useAuthStore((s) => s.selectedBranchId);
  const branchesQ = useBranches();
  const branches: Branch[] = branchesQ.data ?? [];
  // Xếp khối nào trước thì chốt LÚC MỞ TRANG: xếp lại ngay khi gạt nút là hai khối đổi
  // chỗ dưới ngón tay, cú bấm sau trúng nhầm nút chọn chi nhánh.
  const [stationFirst] = useState(() => useStationStore.getState().isStation);
  const [tab, setTab] = useState<"device" | "sessions">("device");

  const connect = useCallback(
    (branch: Branch) => {
      const s = useAuthStore.getState();
      // Nối lại với trạm = vào ca mới → đếm lại 8 tiếng, kể cả khi vẫn đúng chi nhánh cũ.
      s.renewSession();
      if (s.selectedBranchId !== branch.id) {
        s.setSelectedBranch(branch.id);
        // clear() chứ không invalidate: kẻo còn loé dữ liệu chi nhánh cũ (như đổi ở đầu trang).
        queryClient.clear();
      }
      toast.success(vi ? `Đã nối, đơn sẽ gửi về ${branch.name}` : `Connected. Orders go to ${branch.name}`);
    },
    [queryClient, vi],
  );

  // Quét mã QR → /connections?connect=<id chi nhánh> → tự nối rồi sang Bàn ăn.
  const handled = useRef(false);
  const { data: loadedBranches, refetch } = branchesQ;
  useEffect(() => {
    if (handled.current || !loadedBranches) return;
    const target = new URLSearchParams(window.location.search).get("connect");
    if (!target) return;
    handled.current = true;
    void (async () => {
      let branch: Branch | undefined = loadedBranches.find((b) => b.id === target);
      // Danh sách lưu trong máy có thể cũ (vừa được gán thêm chi nhánh) → hỏi lại một lần.
      if (!branch) branch = (await refetch()).data?.find((b) => b.id === target);
      if (!branch) {
        toast.error(
          vi
            ? "Tài khoản này chưa được gán vào chi nhánh vừa quét. Nhờ quản lý thêm ở trang Nhân viên."
            : "This account is not assigned to that branch. Ask a manager to add it on the Staff page.",
          { duration: 8000 },
        );
        router.replace("/connections");
        return;
      }
      connect(branch);
      router.replace("/tables");
    })();
  }, [loadedBranches, refetch, connect, router, vi]);

  const tabs = [
    { key: "device" as const, label: vi ? "Máy và trạm in" : "Devices" },
    { key: "sessions" as const, label: vi ? "Phiên bàn" : "Table sessions" },
  ];

  const deviceColumn = (
    <div key="device" className="space-y-4">
      <ThisDevice
        branches={branches}
        loading={branchesQ.isLoading}
        error={branchesQ.error}
        onRetry={() => branchesQ.refetch()}
        onConnect={connect}
        station={station}
      />
      <PhoneQr branchId={selectedBranchId} branchName={branches.find((b) => b.id === selectedBranchId)?.name} />
    </div>
  );
  const stationColumn = <StationSettings key="station" />;

  return (
    <div className="space-y-4">
      <PageHeader
        title={vi ? "Kết nối" : "Connections"}
        description={
          station
            ? vi ? "Máy này đang là Trạm quầy." : "This device is the counter station."
            : vi ? "Máy này gửi đơn về Trạm quầy của chi nhánh." : "This device sends orders to the branch counter."
        }
      />

      <div
        role="tablist"
        aria-label={vi ? "Kết nối" : "Connections"}
        className="flex gap-0.5 rounded-xl bg-muted p-1 sm:w-fit"
      >
        {tabs.map((x) => (
          <button
            key={x.key}
            type="button"
            role="tab"
            aria-selected={tab === x.key}
            onClick={() => setTab(x.key)}
            className={cn(
              "h-11 flex-1 whitespace-nowrap rounded-lg px-4 text-sm font-semibold transition-colors",
              tab === x.key ? "bg-card text-foreground shadow-sm" : "text-muted-foreground hover:text-foreground",
            )}
          >
            {x.label}
          </button>
        ))}
      </div>

      {tab === "device" ? (
        <div className="grid items-start gap-4 lg:grid-cols-2">
          {stationFirst ? [stationColumn, deviceColumn] : [deviceColumn, stationColumn]}
        </div>
      ) : (
        <TableSessions />
      )}
    </div>
  );
}
