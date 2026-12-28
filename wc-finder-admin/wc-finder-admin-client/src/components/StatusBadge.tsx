import type { ReactNode } from "react";
import {
  parkingStatusLabel,
  photoStatusLabel,
  reportStatusLabel,
  reportTypeLabel,
  roleLabel,
  toiletStatusLabel,
  verificationStatusLabel,
} from "@/lib/format";
import type { Role } from "@/lib/permissions";
import type {
  ParkingStatus,
  PhotoStatus,
  ReportStatus,
  ReportType,
  ToiletStatus,
  VerificationStatus,
} from "@/lib/types";

export type BadgeTone = "neutral" | "success" | "warn" | "danger" | "info";

export interface StatusBadgeProps {
  tone?: BadgeTone;
  children: ReactNode;
  className?: string;
}

export default function StatusBadge({
  tone = "neutral",
  children,
  className = "",
}: StatusBadgeProps) {
  return <span className={`chip chip-${tone} ${className}`}>{children}</span>;
}

const TOILET_STATUS_TONE: Record<ToiletStatus, BadgeTone> = {
  ACTIVE: "success",
  HIDDEN: "warn",
};

export function ToiletStatusBadge({ status }: { status: ToiletStatus }) {
  return (
    <StatusBadge tone={TOILET_STATUS_TONE[status] ?? "neutral"}>
      {toiletStatusLabel(status)}
    </StatusBadge>
  );
}

const PARKING_STATUS_TONE: Record<ParkingStatus, BadgeTone> = {
  ACTIVE: "success",
  HIDDEN: "warn",
};

export function ParkingStatusBadge({ status }: { status: ParkingStatus }) {
  return (
    <StatusBadge tone={PARKING_STATUS_TONE[status] ?? "neutral"}>
      {parkingStatusLabel(status)}
    </StatusBadge>
  );
}

const VERIFICATION_TONE: Record<VerificationStatus, BadgeTone> = {
  UNVERIFIED: "neutral",
  COMMUNITY_VERIFIED: "info",
  ADMIN_VERIFIED: "success",
  REPORTED: "warn",
  CLOSED: "danger",
};

export function VerificationStatusBadge({ status }: { status: VerificationStatus }) {
  return (
    <StatusBadge tone={VERIFICATION_TONE[status] ?? "neutral"}>
      {verificationStatusLabel(status)}
    </StatusBadge>
  );
}

const PHOTO_STATUS_TONE: Record<PhotoStatus, BadgeTone> = {
  ACTIVE: "success",
  HIDDEN: "warn",
  DELETED: "danger",
};

export function PhotoStatusBadge({ status }: { status: PhotoStatus }) {
  return (
    <StatusBadge tone={PHOTO_STATUS_TONE[status] ?? "neutral"}>
      {photoStatusLabel(status)}
    </StatusBadge>
  );
}

const REPORT_STATUS_TONE: Record<ReportStatus, BadgeTone> = {
  OPEN: "warn",
  RESOLVED: "success",
  DISMISSED: "neutral",
};

export function ReportStatusBadge({ status }: { status: ReportStatus }) {
  return (
    <StatusBadge tone={REPORT_STATUS_TONE[status] ?? "neutral"}>
      {reportStatusLabel(status)}
    </StatusBadge>
  );
}

const REPORT_TYPE_TONE: Record<ReportType, BadgeTone> = {
  CLOSED: "danger",
  WRONG_LOCATION: "warn",
  WRONG_INFORMATION: "warn",
  NO_TOILET: "danger",
  DIRTY: "danger",
  NOT_ACCESSIBLE: "warn",
  DUPLICATE: "neutral",
  OTHER: "neutral",
};

export function ReportTypeBadge({ type }: { type: ReportType }) {
  return (
    <StatusBadge tone={REPORT_TYPE_TONE[type] ?? "neutral"}>
      {reportTypeLabel(type)}
    </StatusBadge>
  );
}

export function RoleBadge({ role }: { role: Role }) {
  return (
    <StatusBadge tone={role === "SUPER_ADMIN" ? "info" : "neutral"}>
      {roleLabel(role)}
    </StatusBadge>
  );
}
