import { prisma } from "@/lib/db";
import { Errors } from "@/lib/errors";
import { parseOrThrow, bookingInputSchema } from "@/lib/validation";
import { getTravelOrThrow } from "./travel";

const DATETIME_RE = /^\d{4}-\d{2}-\d{2}( \d{2}:\d{2})?$/;

function assertBooking(input: {
  recordType: string;
  departureTime?: string | null;
  arrivalTime?: string | null;
  checkInDate?: string | null;
  checkOutDate?: string | null;
}) {
  if (input.departureTime && !DATETIME_RE.test(input.departureTime)) {
    throw Errors.invalid("出发时间格式应为 YYYY-MM-DD HH:mm");
  }
  if (input.arrivalTime && !DATETIME_RE.test(input.arrivalTime)) {
    throw Errors.invalid("到达时间格式应为 YYYY-MM-DD HH:mm");
  }
  if (input.departureTime && input.arrivalTime && input.arrivalTime < input.departureTime) {
    throw Errors.invalid("到达时间不能早于出发时间");
  }
  if (input.checkInDate && input.checkOutDate && input.checkOutDate <= input.checkInDate) {
    throw Errors.invalid("退房日期必须晚于入住日期");
  }
}

export async function listBookings(travelId: string) {
  await getTravelOrThrow(travelId);
  const rows = await prisma.booking.findMany({
    where: { travelId },
    orderBy: [{ recordType: "asc" }, { departureTime: "asc" }, { checkInDate: "asc" }],
  });
  return {
    transport: rows.filter((r) => r.recordType === "transport"),
    hotel: rows.filter((r) => r.recordType === "hotel"),
    all: rows,
  };
}

export async function createBooking(travelId: string, raw: unknown) {
  await getTravelOrThrow(travelId);
  const input = parseOrThrow(bookingInputSchema, raw);
  assertBooking(input);

  return prisma.booking.create({
    data: {
      travelId,
      recordType: input.recordType,
      name: input.name,
      transportType: input.transportType ?? null,
      departureLocation: input.departureLocation ?? null,
      arrivalLocation: input.arrivalLocation ?? null,
      departureTime: input.departureTime ?? null,
      arrivalTime: input.arrivalTime ?? null,
      checkInDate: input.checkInDate ?? null,
      checkOutDate: input.checkOutDate ?? null,
      address: input.address ?? null,
      attachmentPath: input.attachmentPath ?? null,
      notes: input.notes ?? null,
    },
  });
}

export async function updateBooking(id: string, raw: unknown) {
  const current = await prisma.booking.findUnique({ where: { id } });
  if (!current) throw Errors.notFound("交通住宿记录");

  const patch = parseOrThrow(bookingInputSchema.partial(), raw);
  assertBooking({
    recordType: patch.recordType ?? current.recordType,
    departureTime: patch.departureTime !== undefined ? patch.departureTime : current.departureTime,
    arrivalTime: patch.arrivalTime !== undefined ? patch.arrivalTime : current.arrivalTime,
    checkInDate: patch.checkInDate !== undefined ? patch.checkInDate : current.checkInDate,
    checkOutDate: patch.checkOutDate !== undefined ? patch.checkOutDate : current.checkOutDate,
  });

  const data: Record<string, unknown> = {};
  for (const key of [
    "recordType",
    "name",
    "transportType",
    "departureLocation",
    "arrivalLocation",
    "departureTime",
    "arrivalTime",
    "checkInDate",
    "checkOutDate",
    "address",
    "attachmentPath",
    "notes",
  ] as const) {
    if (patch[key] !== undefined) data[key] = patch[key];
  }

  return prisma.booking.update({ where: { id }, data });
}

export async function deleteBooking(id: string) {
  const current = await prisma.booking.findUnique({ where: { id } });
  if (!current) throw Errors.notFound("交通住宿记录");
  await prisma.booking.delete({ where: { id } });
  return { deleted: true };
}

/** 给行程时间轴用的当日交通/住宿摘要 */
export async function getBookingsOnDate(travelId: string, date: string) {
  const rows = await prisma.booking.findMany({ where: { travelId } });
  return {
    transport: rows.filter(
      (r) =>
        r.recordType === "transport" &&
        (r.departureTime?.slice(0, 10) === date || r.arrivalTime?.slice(0, 10) === date)
    ),
    hotel: rows.filter(
      (r) =>
        r.recordType === "hotel" &&
        r.checkInDate != null &&
        date >= r.checkInDate &&
        (!r.checkOutDate || date < r.checkOutDate)
    ),
  };
}
