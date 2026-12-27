import { FieldValue, type Firestore } from "firebase-admin/firestore";
import {
  claimUploadFiles,
  filesUsedFromData,
  uploadUsageDay,
  uploadUsagePath,
  type UploadClaim,
} from "./quota";

/** Claims files of the account's day in a transaction, so overlapping requests can't both pass. */
export async function claimUploads(
  db: Firestore,
  uid: string,
  now: Date,
  requested: number,
  filesLeft?: number,
): Promise<UploadClaim> {
  const usageRef = db.doc(uploadUsagePath(uid, now));
  return db.runTransaction(async (transaction) => {
    const used = filesUsedFromData((await transaction.get(usageRef)).data());
    const outcome = claimUploadFiles(used, requested, filesLeft);
    if (outcome.allowed) {
      transaction.set(usageRef, {
        uid,
        day: uploadUsageDay(now),
        files: outcome.used,
        updatedAt: new Date(),
      });
    }
    return outcome;
  });
}

/** Never throws: a refund that fails is logged and the answer still goes out. */
export async function refundUploads(
  db: Firestore,
  uid: string,
  now: Date,
  files: number,
): Promise<void> {
  try {
    await db
      .doc(uploadUsagePath(uid, now))
      .update({ files: FieldValue.increment(-files), updatedAt: new Date() });
  } catch (error) {
    console.error("Upload: could not return unused files to the daily limit", { uid, error });
  }
}
