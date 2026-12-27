"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Box, Grid } from "@chakra-ui/react";
import { Button, Text } from "@/ui/index";
import HoursDrawer from "@/components/booking/HoursDrawer";
import { EVERY_DAY } from "@/components/fields";
import {
  toMinutes,
  toTime,
  type WeekBlock,
  weekSegments,
} from "@/lib/bookingWeek";
import { weekdayLabels } from "@/lib/templates";

const HOUR_PX = 28;
const HOURS = Array.from({ length: 24 }, (_, hour) => hour);
const toPx = (minutes: number) => (minutes / 60) * HOUR_PX;

/** The opening hours of a week without dates, laid out like a calendar. */
export default function WeekHours({
  week,
  onChange,
}: {
  week: WeekBlock[];
  onChange: (week: WeekBlock[]) => void;
}) {
  const t = useTranslations("booking_admin");
  const labels = weekdayLabels(useLocale());
  const [editing, setEditing] = useState<{
    block: WeekBlock;
    isNew: boolean;
  } | null>(null);
  const segments = weekSegments(week);
  const earliest = Math.min(10 * 60, ...week.map((b) => toMinutes(b.opens_at)));

  const scrollRef = useRef<HTMLDivElement>(null);
  const [firstShown] = useState(earliest);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: toPx(firstShown) - HOUR_PX / 2 });
  }, [firstShown]);

  const add = (day: number, from: number, to: number) =>
    setEditing({
      isNew: true,
      block: {
        day,
        opens_at: toTime(from),
        closes_at: toTime(to),
        slot_minutes: week[0]?.slot_minutes ?? 60,
      },
    });

  const addToDay = (day: number) => {
    const last = week.filter((b) => b.day === day).at(-1);
    if (last) {
      const from = toMinutes(last.closes_at);
      add(day, from, from + 120);
    } else {
      add(day, 10 * 60, 22 * 60);
    }
  };

  return (
    <>
      <Box
        ref={scrollRef}
        maxH="440px"
        overflowY="auto"
        borderWidth="1px"
        borderColor="border.subtle"
        rounded="md"
        position="relative"
      >
        <Grid templateColumns="36px repeat(7, minmax(0, 1fr))">
          <Box position="sticky" top={0} zIndex={2} bg="bg.surface" />
          {EVERY_DAY.map((day) => (
            <Box
              key={day}
              position="sticky"
              top={0}
              zIndex={2}
              bg="bg.surface"
              borderLeftWidth="1px"
              borderBottomWidth="1px"
              borderColor="border.subtle"
              textAlign="center"
              pt={1}
            >
              <Text fontSize="xs" fontWeight="medium">
                {labels[day - 1]}
              </Text>
              <Button
                size="xs"
                variant="ghost"
                w="full"
                minW={0}
                px={0}
                aria-label={t("add_hours", { day: labels[day - 1] })}
                onClick={() => addToDay(day)}
              >
                +
              </Button>
            </Box>
          ))}

          <Box position="relative" h={`${24 * HOUR_PX}px`} aria-hidden>
            {HOURS.slice(1).map((hour) => (
              <Text
                key={hour}
                muted
                fontSize="10px"
                lineHeight="1"
                position="absolute"
                right={1}
                top={`${hour * HOUR_PX - 5}px`}
              >
                {toTime(hour * 60)}
              </Text>
            ))}
          </Box>
          {EVERY_DAY.map((day) => {
            const shown = segments.filter((s) => s.day === day);
            return (
              // Keyboard users add hours with "+" above.
              <Box
                key={day}
                position="relative"
                borderLeftWidth="1px"
                borderColor="border.subtle"
                cursor="pointer"
                data-testid={`hours-day-${day}`}
                onClick={(e) => {
                  const y =
                    e.clientY - e.currentTarget.getBoundingClientRect().top;
                  const hour = Math.min(
                    23,
                    Math.max(0, Math.floor(y / HOUR_PX)),
                  );
                  add(day, hour * 60, Math.min(24, hour + 2) * 60);
                }}
              >
                {HOURS.slice(1).map((hour) => (
                  <Box
                    key={hour}
                    position="absolute"
                    insetX={0}
                    top={`${hour * HOUR_PX}px`}
                    borderTopWidth="1px"
                    borderColor="border.subtle"
                    opacity={0.5}
                  />
                ))}
                {shown.length === 0 && (
                  <Text
                    muted
                    fontSize="xs"
                    position="absolute"
                    left="50%"
                    transform="translateX(-50%)"
                    top={`${toPx(earliest) + 8}px`}
                    css={{ writingMode: "vertical-rl" }}
                  >
                    {t("closed_day")}
                  </Text>
                )}
                {shown.map(({ block, from, to }) => (
                  <Box
                    asChild
                    key={`${block.day}-${from}`}
                    position="absolute"
                    insetX="1px"
                    top={`${toPx(from)}px`}
                    h={`${toPx(to - from) - 1}px`}
                    overflow="hidden"
                    rounded="sm"
                    borderWidth="1px"
                    borderColor="blue.solid"
                    bg="blue.subtle"
                    color="blue.fg"
                    fontSize="10px"
                    lineHeight="1.3"
                    cursor="pointer"
                    _focusVisible={{
                      outline: "2px solid",
                      outlineColor: "blue.solid",
                    }}
                  >
                    <button
                      type="button"
                      aria-label={`${labels[block.day - 1]} ${block.opens_at}–${block.closes_at}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setEditing({ block, isNew: false });
                      }}
                    >
                      {block.opens_at}
                      <br />
                      {block.closes_at}
                    </button>
                  </Box>
                ))}
              </Box>
            );
          })}
        </Grid>
      </Box>
      {editing && (
        <HoursDrawer
          week={week}
          block={editing.block}
          isNew={editing.isNew}
          onChange={onChange}
          onClose={() => setEditing(null)}
        />
      )}
    </>
  );
}
