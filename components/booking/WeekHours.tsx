"use client";

import { useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Box, Grid } from "@chakra-ui/react";
import { Button, Text } from "@/ui/index";
import HoursDrawer from "@/components/booking/HoursDrawer";
import { EVERY_DAY } from "@/components/fields";
import {
  calendarDayBoundaries,
  suggestHours,
  toMinutes,
  toTime,
  type WeekBlock,
  weekSegments,
  weekToRows,
} from "@/lib/bookingWeek";
import { weekdayLabels } from "@/lib/templates";

const HOUR_PX = 28;
const DAY_MINUTES = 24 * 60;
const toPx = (minutes: number) => (minutes / 60) * HOUR_PX;

function visibleDaySpan(week: WeekBlock[]) {
  const { start, end } = calendarDayBoundaries(weekToRows(week));
  const from = toMinutes(start);
  const to = end === "24:00" ? DAY_MINUTES : toMinutes(end);
  const firstHour = Math.floor(from / 60);
  const lastHour = Math.max(firstHour, Math.ceil(to / 60) - 1);
  const hours = Array.from(
    { length: lastHour - firstHour + 1 },
    (_, i) => firstHour + i,
  );
  return { from, to, hours };
}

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
  const {
    from: visibleFrom,
    to: visibleTo,
    hours: visibleHours,
  } = visibleDaySpan(week);

  const scrollRef = useRef<HTMLDivElement>(null);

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
    const { from, to } = suggestHours(week, day);
    add(day, from, to);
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

          <Box
            position="relative"
            h={`${toPx(visibleTo - visibleFrom)}px`}
            aria-hidden
          >
            {visibleHours.slice(1).map((hour) => (
              <Text
                key={hour}
                muted
                fontSize="10px"
                lineHeight="1"
                position="absolute"
                right={1}
                top={`${toPx(hour * 60 - visibleFrom) - 5}px`}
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
                h={`${toPx(visibleTo - visibleFrom)}px`}
                borderLeftWidth="1px"
                borderColor="border.subtle"
                cursor="pointer"
                data-testid={`hours-day-${day}`}
                onClick={(e) => {
                  const y =
                    e.clientY - e.currentTarget.getBoundingClientRect().top;
                  const minutes = visibleFrom + (y / HOUR_PX) * 60;
                  const hour = Math.min(
                    23,
                    Math.max(0, Math.floor(minutes / 60)),
                  );
                  add(day, hour * 60, Math.min(24, hour + 2) * 60);
                }}
              >
                {visibleHours.slice(1).map((hour) => (
                  <Box
                    key={hour}
                    position="absolute"
                    insetX={0}
                    top={`${toPx(hour * 60 - visibleFrom)}px`}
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
                    top="8px"
                    css={{ writingMode: "vertical-rl" }}
                  >
                    {t("closed_day")}
                  </Text>
                )}
                {shown.map(({ block, from, to }) => {
                  const top = Math.max(from, visibleFrom);
                  const bottom = Math.min(to, visibleTo);
                  if (top >= bottom) {
                    return null;
                  }
                  return (
                    <Box
                      asChild
                      key={`${block.day}-${from}`}
                      position="absolute"
                      insetX="1px"
                      top={`${toPx(top - visibleFrom)}px`}
                      h={`${toPx(bottom - top) - 1}px`}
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
                  );
                })}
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
