import type { Assessment, BestOf } from "../types/assessment";

export const MAX_BEST_OF_COUNT = 100;

export const isBestOfCount = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value) && value >= 1 && value <= MAX_BEST_OF_COUNT;

/**
 * Groups items that carry a best-of key, scoped by course so the same key in two courses stays
 * separate. Uses nested maps so any characters in a course name or key can never collide.
 */
export function bestOfGroups<T extends { courseName: string; bestOf?: { group: string } }>(
  list: readonly T[],
): T[][] {
  const byCourse = new Map<string, Map<string, T[]>>();
  const groups: T[][] = [];
  for (const item of list) {
    const key = item.bestOf?.group;
    if (!key) continue;
    let courseGroups = byCourse.get(item.courseName);
    if (!courseGroups) {
      courseGroups = new Map();
      byCourse.set(item.courseName, courseGroups);
    }
    let members = courseGroups.get(key);
    if (!members) {
      members = [];
      courseGroups.set(key, members);
      groups.push(members);
    }
    members.push(item);
  }
  return groups;
}

/**
 * The count most members agree on, with ties going to the larger count. Members only disagree
 * after undoing an older delete or adding a member from another device.
 */
export function sharedCount(counts: readonly number[]): number {
  const tally = new Map<number, number>();
  for (const count of counts) tally.set(count, (tally.get(count) ?? 0) + 1);
  let winner = counts[0] ?? 1;
  let bestTally = 0;
  for (const [count, hits] of tally) {
    if (hits > bestTally || (hits === bestTally && count > winner)) {
      winner = count;
      bestTally = hits;
    }
  }
  return winner;
}

/**
 * Resolves each best-of group's shared count and live member count (`of`). Ungrouped assessments
 * are returned as the same objects so downstream memoization sees no change.
 */
export function settleBestOf(assessments: Assessment[]): Assessment[] {
  const grouped = assessments.filter((a) => !a.isBonus && a.bestOf);
  if (grouped.length === 0) return assessments;

  const resolved = new Map<Assessment, BestOf>();
  for (const members of bestOfGroups(grouped)) {
    const count = sharedCount(members.map((m) => m.bestOf!.count));
    const of = members.length;
    for (const member of members) {
      resolved.set(member, { group: member.bestOf!.group, count, of });
    }
  }

  return assessments.map((assessment) => {
    const next = resolved.get(assessment);
    if (!next) return assessment;
    const current = assessment.bestOf;
    if (current && current.count === next.count && current.of === next.of) return assessment;
    return { ...assessment, bestOf: next };
  });
}

export const bestOfText = ({ count, of }: BestOf): string =>
  of <= count ? `Best ${count}` : `Best ${count} of ${of}`;

export function sumOfLargest(values: readonly number[], count: number): number {
  if (count <= 0 || values.length === 0) return 0;
  return [...values]
    .sort((a, b) => b - a)
    .slice(0, count)
    .reduce((sum, value) => sum + value, 0);
}

export function parseBestOfCount(raw: string): number | null {
  const trimmed = raw.trim();
  if (!/^\d+$/.test(trimmed)) return null;
  const parsed = Number(trimmed);
  return isBestOfCount(parsed) ? parsed : null;
}

const seriesPrefix = (name: string): string | null => {
  const match = /^([^\d]*)\d/.exec(name);
  if (!match) return null;
  const prefix = match[1].trim().toLowerCase();
  return prefix.length > 0 ? prefix : null;
};

/**
 * IDs in the same course that belong to the same numbered series as `opened` ("Quiz 1" -> every
 * "Quiz N"), excluding bonus work and items already in another group. Always includes `opened`,
 * and only `opened` when its name has no number.
 */
export function sameSeries(assessments: readonly Assessment[], opened: Assessment): string[] {
  const openedId = opened.id;
  const prefix = seriesPrefix(opened.assignmentName);
  if (!prefix) return openedId ? [openedId] : [];

  const openedGroup = opened.bestOf?.group;
  const ids: string[] = [];
  for (const assessment of assessments) {
    if (!assessment.id) continue;
    if (assessment.id === openedId) {
      ids.push(assessment.id);
      continue;
    }
    if (assessment.courseName !== opened.courseName) continue;
    if (assessment.isBonus) continue;
    if (assessment.bestOf && assessment.bestOf.group !== openedGroup) continue;
    if (seriesPrefix(assessment.assignmentName) === prefix) ids.push(assessment.id);
  }
  if (openedId && !ids.includes(openedId)) ids.unshift(openedId);
  return ids;
}
