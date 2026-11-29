function parseLocalDate(value) {
  if (value instanceof Date) {
    return new Date(value.getFullYear(), value.getMonth(), value.getDate());
  }

  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) throw new Error(`Invalid expense date: ${value}`);

  const [, yearText, monthText, dayText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const date = new Date(year, month - 1, day);

  if (
    date.getFullYear() !== year ||
    date.getMonth() !== month - 1 ||
    date.getDate() !== day
  ) {
    throw new Error(`Invalid expense date: ${value}`);
  }

  return date;
}

function toLocalISO(date) {
  return [
    date.getFullYear(),
    String(date.getMonth() + 1).padStart(2, "0"),
    String(date.getDate()).padStart(2, "0"),
  ].join("-");
}

export function getPeriodRange(view, anchorValue) {
  const anchor = parseLocalDate(anchorValue);
  let start = new Date(anchor);
  let end = new Date(anchor);

  if (view === "week") {
    const daysSinceMonday = (anchor.getDay() + 6) % 7;
    start.setDate(anchor.getDate() - daysSinceMonday);
    end = new Date(start);
    end.setDate(start.getDate() + 6);
  } else if (view === "month") {
    start = new Date(anchor.getFullYear(), anchor.getMonth(), 1);
    end = new Date(anchor.getFullYear(), anchor.getMonth() + 1, 0);
  } else if (view !== "day") {
    throw new Error(`Unsupported expense view: ${view}`);
  }

  return {
    start: toLocalISO(start),
    end: toLocalISO(end),
  };
}

export function movePeriod(anchorValue, view, direction) {
  if (!Number.isInteger(direction)) {
    throw new Error("Period direction must be a whole number.");
  }

  const anchor = parseLocalDate(anchorValue);
  if (view === "day") {
    anchor.setDate(anchor.getDate() + direction);
  } else if (view === "week") {
    anchor.setDate(anchor.getDate() + direction * 7);
  } else if (view === "month") {
    anchor.setDate(1);
    anchor.setMonth(anchor.getMonth() + direction);
  } else {
    throw new Error(`Unsupported expense view: ${view}`);
  }

  return toLocalISO(anchor);
}
