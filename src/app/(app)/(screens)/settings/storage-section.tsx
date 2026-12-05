import { TriangleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
  databaseSize,
  formatStorage,
  KEEP_JOBS_DAYS,
  STORAGE_LIMIT_BYTES,
  STORAGE_WARN_BYTES,
} from "@/lib/pipeline/housekeeping";
import { profileDb } from "@/lib/profile/service";

/** Owner only: the database size against Neon's free 1 GB, with a warning while housekeeping can still free space. */
export async function StorageSection() {
  let bytes: number | null = null;
  try {
    bytes = await databaseSize(profileDb());
  } catch {
    // Shown as unknown below; the rest of Settings still works.
  }
  if (bytes === null) return <p className="text-muted-foreground">Could not read the database size. Try again later.</p>;

  return (
    <div className="space-y-4">
      <p>
        About {formatStorage(bytes)} of the {formatStorage(STORAGE_LIMIT_BYTES)} that Neon&rsquo;s free plan allows.
        Every daily search deletes closed jobs older than {KEEP_JOBS_DAYS} days that nobody saved or tailored.
      </p>
      {bytes >= STORAGE_WARN_BYTES && (
        <Alert variant="warning">
          <TriangleAlert />
          <AlertTitle>The database is almost full.</AlertTitle>
          <AlertDescription>
            At {formatStorage(STORAGE_LIMIT_BYTES)} Neon refuses every write, deletes included, so the app stops saving
            and the daily search can no longer clean up. Lower MAX_USERS, delete accounts you do not need, or move to a
            paid Neon plan before then.
          </AlertDescription>
        </Alert>
      )}
    </div>
  );
}
