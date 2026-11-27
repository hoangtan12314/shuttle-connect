import { Area, City } from '@shuttle-connect/types';

// The only place that builds a GSI key. Keys are entity-type-prefixed so GSI1 can hold both
// sessions and courts in separate partitions, and GSI2 can hold both a user's hosted sessions and
// their join requests in one partition, sorted together. Index membership is controlled purely by
// whether a mapper/repository calls one of these for a given item -- never by field naming, unlike
// the table's previous semantic-key design.

// The sort-key halves are exported on their own because a reschedule that keeps the court only
// rewrites the sort key (the partition key doesn't move) -- and it must do so through here, not by
// re-spelling the format at the call site.
export const sessionGsi1Sk = (startTime: number) => startTime;
export const sessionGsi2Sk = (startTime: number) => `SESSION#${startTime}`;
export const requestGsi2Sk = (sessionStartTime: number) => `REQUEST#${sessionStartTime}`;

export const sessionGsi1 = (city: City, district: Area, startTime: number) => ({
  GSI1PK: `SLOC#${city}#${district}`,
  GSI1SK: sessionGsi1Sk(startTime),
});

export const courtGsi1 = (city: City, district: Area, createdAt: number) => ({
  GSI1PK: `CLOC#${city}#${district}`,
  GSI1SK: createdAt,
});

export const courtLocationKey = (city: City, district: Area): string => `CLOC#${city}#${district}`;

export const sessionGsi2 = (hostId: string, startTime: number) => ({
  GSI2PK: `USER#${hostId}`,
  GSI2SK: sessionGsi2Sk(startTime),
});

export const requestGsi2 = (userId: string, sessionStartTime: number) => ({
  GSI2PK: `USER#${userId}`,
  GSI2SK: requestGsi2Sk(sessionStartTime),
});
