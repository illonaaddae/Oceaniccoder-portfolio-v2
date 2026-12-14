/**
 * Deletes files a few at a time: quicker than one by one, without sending
 * dozens of requests at once. One failure doesn't stop the rest.
 */
export async function deleteEach(
  ids: string[],
  deleteOne: (id: string) => Promise<void>,
  onProgress: (done: number) => void,
  concurrency = 4,
): Promise<{ deleted: string[]; failed: string[] }> {
  const deleted: string[] = [];
  const failed: string[] = [];
  let next = 0;
  const worker = async () => {
    while (next < ids.length) {
      const id = ids[next++];
      try {
        await deleteOne(id);
        deleted.push(id);
      } catch {
        failed.push(id);
      }
      onProgress(deleted.length + failed.length);
    }
  };
  await Promise.all(Array.from({ length: Math.min(concurrency, ids.length) }, worker));
  return { deleted, failed };
}
