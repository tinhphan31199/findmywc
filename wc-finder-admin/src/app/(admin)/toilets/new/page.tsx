"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useQueryClient } from "@tanstack/react-query";
import { useAuth } from "@/components/AuthProvider";
import EmptyState from "@/components/EmptyState";
import PageHeader from "@/components/PageHeader";
import ToiletForm from "@/components/ToiletForm";
import { useToast } from "@/components/ToastProvider";
import { IconChevronLeft, IconLock } from "@/components/icons";
import type { ToiletDetail } from "@/lib/types";

export default function NewToiletPage() {
  const { can } = useAuth();
  const { toast } = useToast();
  const queryClient = useQueryClient();
  const router = useRouter();
  const canWrite = can("toilets.write");

  async function handleSaved(toilet: ToiletDetail) {
    queryClient.setQueryData(["toilet", toilet.id], toilet);
    await Promise.all([
      queryClient.invalidateQueries({ queryKey: ["toilets"] }),
      queryClient.invalidateQueries({ queryKey: ["dashboard"] }),
    ]).catch(() => {});
    toast("Đã tạo WC mới.", "success");
    router.replace(`/toilets/${toilet.id}`);
  }

  if (!canWrite) {
    return (
      <div>
        <PageHeader
          kicker="WC Finder · Địa điểm"
          title="Thêm WC mới"
          description="Tạo hồ sơ địa điểm WC mới để hiển thị trên bản đồ và ứng dụng."
        />
        <EmptyState
          className="mt-6"
          icon={<IconLock className="h-5 w-5" />}
          title="Không có quyền tạo WC"
          description="Vai trò của bạn không được phép thêm địa điểm WC mới. Liên hệ quản trị viên nếu bạn cần quyền này."
          action={
            <Link href="/toilets" className="btn btn-secondary btn-sm">
              <IconChevronLeft />
              Quay lại danh sách
            </Link>
          }
        />
      </div>
    );
  }

  return (
    <div>
      <PageHeader
        kicker="WC Finder · Địa điểm"
        title="Thêm WC mới"
        description="Điền thông tin địa điểm, chọn vị trí trên bản đồ rồi lưu để mở hồ sơ chi tiết."
        actions={
          <Link href="/toilets" className="btn btn-secondary btn-sm">
            <IconChevronLeft />
            Danh sách WC
          </Link>
        }
      />
      <ToiletForm
        mode="create"
        cancelHref="/toilets"
        onSaved={handleSaved}
      />
    </div>
  );
}
