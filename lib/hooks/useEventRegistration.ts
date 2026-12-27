"use client";

import { useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { ApiError } from "@budu/api-client";
import { api } from "@/lib/api";
import { canRegisterNow, countBy } from "@/lib/util";
import {
  type DateLike,
  type Opt,
  type Registration,
  RegistrationStatus,
  type WorldEvent,
} from "@/types/model";
import { toast } from "@/ui/index";

export type EventRegistrationState = {
  regs: Registration[];
  setRegs: (regs: Registration[]) => void;
  confirmedCount: number;
  reservedCount: number;
  myReg: Registration | undefined;
  canReg: boolean;
  confirmedFull: boolean;
  reserveFull: boolean;
  isPending: boolean;
  register: () => void;
  unregister: () => void;
};

const ERROR_KEYS: Record<string, string> = {
  EVENT_NOT_FOUND: "event_not_found",
  EVENT_CANCELLED: "event_cancelled",
  REGISTRATION_WINDOW_CLOSED: "too_early",
  EVENT_AND_RESERVE_FULL: "full",
};

export function useEventRegistration(
  event: Opt<WorldEvent>,
  userId: string | undefined,
  opts?: { onRegsChange?: (regs: Registration[]) => void },
): EventRegistrationState {
  const t = useTranslations("errors");
  const tr = useTranslations("register");
  const showError = (e: unknown, fallback: string) => {
    const key = e instanceof ApiError && e.code && ERROR_KEYS[e.code];
    toast.error({ title: t(key || fallback) });
  };
  const [isPending, startTransition] = useTransition();
  const [regs, setRegsState] = useState<Registration[]>(event?.regs ?? []);
  const [boundEventId, setBoundEventId] = useState(event?.id);

  if (event?.id !== boundEventId) {
    setBoundEventId(event?.id);
    setRegsState(event?.regs ?? []);
  }

  const setRegs = (next: Registration[]) => {
    setRegsState(next);
    opts?.onRegsChange?.(next);
  };

  const { confirmedCount, reservedCount, myReg, canReg } = useMemo(() => {
    const counts = countBy(regs, "status", {
      [RegistrationStatus.CONFIRMED]: 0,
      [RegistrationStatus.RESERVED]: 0,
    });
    return {
      confirmedCount: counts[RegistrationStatus.CONFIRMED],
      reservedCount: counts[RegistrationStatus.RESERVED],
      myReg: userId ? regs.find((r) => r.user_id === userId) : undefined,
      canReg: !!event && canRegisterNow(event.start_at as DateLike),
    };
  }, [userId, event, regs]);

  const confirmedCap =
    typeof event?.capacity === "number" ? event.capacity : Infinity;
  const reserveCap =
    typeof event?.reserve_capacity === "number"
      ? event.reserve_capacity
      : Infinity;
  const confirmedFull = confirmedCount >= confirmedCap;
  const reserveFull = reservedCount >= reserveCap;

  const register = () => {
    if (!event) {
      return;
    }
    startTransition(async () => {
      try {
        const { regs: next } = await api.events.register(event.id);
        setRegs(next);
      } catch (e) {
        showError(e, "register_failed");
      }
    });
  };

  const unregister = () => {
    if (!event) {
      return;
    }
    const question =
      myReg?.status === RegistrationStatus.RESERVED
        ? "confirm_leave_waitlist"
        : "confirm_leave";
    if (!confirm(tr(question))) {
      return;
    }
    startTransition(async () => {
      try {
        const { regs: next } = await api.events.unregister(event.id);
        setRegs(next);
      } catch (e) {
        showError(e, "unregister_failed");
      }
    });
  };

  return {
    regs,
    setRegs,
    confirmedCount,
    reservedCount,
    myReg,
    canReg,
    confirmedFull,
    reserveFull,
    isPending,
    register,
    unregister,
  };
}
