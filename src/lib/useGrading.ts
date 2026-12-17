import { useCallback, useEffect, useState } from "react";
import { cancelGrading, gradePhotos, gradingState, onGrading, type GradingProgress, type JobStatus } from "./api";

/**
 * Follows the grading queue. `statuses` holds live statuses by
 * "albumId/photoId" so tiles update without rescanning the folder;
 * `onPhotoFinished` lets the album reload the photo's job.json.
 */
export function useGrading(onPhotoFinished: (albumId: string) => void) {
  const [progress, setProgress] = useState<GradingProgress | null>(null);
  const [statuses, setStatuses] = useState<Record<string, { status: JobStatus; error: string | null }>>({});

  useEffect(() => {
    let stop: (() => void) | undefined;
    let alive = true;
    void gradingState().then((p) => alive && setProgress(p));
    void onGrading((p) => {
      setProgress(p);
      if (p.albumId && p.photoId && p.status) {
        const key = `${p.albumId}/${p.photoId}`;
        setStatuses((s) => ({ ...s, [key]: { status: p.status!, error: p.error } }));
        if (p.status === "done" || p.status === "failed") onPhotoFinished(p.albumId);
      }
    }).then((fn) => (alive ? (stop = fn) : fn()));
    return () => {
      alive = false;
      stop?.();
    };
  }, [onPhotoFinished]);

  const start = useCallback(async (albumId: string, photoIds: string[]) => {
    await gradePhotos(albumId, photoIds);
  }, []);

  return { progress, statuses, start, cancel: cancelGrading };
}
