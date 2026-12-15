export type RecordData = Record<string, any>;

export type FlattenedEntryMeta = {
  key: string;
  kind: string;
  ownerId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type Row = FlattenedEntryMeta & RecordData;

export const active = (row: Row): boolean =>
  row.published === true && row.archived !== true;

export const sorted = (rows: Row[]): Row[] =>
  rows.toSorted((a, b) => (a.sort ?? 0) - (b.sort ?? 0));

export const dayInIndia = (date = new Date()): string =>
  new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Asia/Kolkata',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(date);

export const amountINR = (paise: number): string =>
  new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR' }).format(
    (paise ?? 0) / 100,
  );

export const currentRate = (row: RecordData, now = Date.now()) =>
  row.scheduledAt && Date.parse(row.scheduledAt) <= now && row.scheduledPrice != null
    ? row.scheduledPrice
    : row.salePrice ?? row.price;
